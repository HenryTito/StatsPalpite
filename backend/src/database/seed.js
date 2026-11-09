'use strict';

const bcrypt = require('bcryptjs');

const logger = require('../config/logger');
const { Op } = require('sequelize');

const {
  sequelize,
  User,
  Match,
  Prediction,
  RankingSnapshot,
  RankingChange,
  Follow,
  PredictionLike,
  PredictionReaction,
} = require('../models');
const ingestionService = require('../services/ingestionService');

/**
 * Popula o banco para desenvolvimento e demonstração.
 *
 * O catálogo (ligas, times, partidas, estatísticas) vem do motor de ingestão,
 * exatamente pelo mesmo caminho que usará a API externa. Aqui só acrescentamos
 * o que não existe na fonte: usuários, palpites e o histórico de ranking.
 */

const DEMO_PASSWORD = 'Palpite123';

/**
 * Os pontos NÃO são fixados aqui.
 *
 * Números escolhidos a dedo criam uma incoerência que qualquer consulta
 * revela: um usuário com 1204 pontos no perfil cujos palpites somam 44. A
 * pontuação é derivada dos palpites depois que eles existem, do mesmo jeito
 * que a apuração da Sprint 2 fará.
 */
const DEMO_USERS = [
  { username: 'henrytito', email: 'henry@statspalpite.app', role: 'admin' },
  { username: 'marcosbet', email: 'marcos@statspalpite.app', role: 'user' },
  { username: 'ana_stats', email: 'ana@statspalpite.app', role: 'user' },
  { username: 'jp_futebol', email: 'jp@statspalpite.app', role: 'user' },
  { username: 'tatica10', email: 'tatica@statspalpite.app', role: 'user' },
  { username: 'gol_de_placa', email: 'gol@statspalpite.app', role: 'user' },
  { username: 'bia_palpites', email: 'bia@statspalpite.app', role: 'user' },
  { username: 'zagueiro77', email: 'zagueiro@statspalpite.app', role: 'user' },
];

const CHOICES = ['home', 'draw', 'away'];

async function seedUsers() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = [];

  for (const demo of DEMO_USERS) {
    const [user] = await User.findOrCreate({
      where: { email: demo.email },
      defaults: {
        email: demo.email,
        username: demo.username,
        passwordHash,
        // Todos maiores de 18, para não esbarrarem no RF31.
        birthDate: '1998-04-12',
        role: demo.role,
      },
    });
    users.push(user);
  }

  return users;
}

/**
 * Gera palpites para que os agregados do RF53, do RF77 e do RF24 tenham o que
 * somar. Determinístico pela posição do usuário e da partida, então o seed
 * produz sempre o mesmo cenário.
 */
async function seedPredictions(users) {
  // Partidas encerradas rendem palpites apurados, que é o que alimenta o
  // ranking; as futuras rendem os pendentes que aparecem em "meus palpites".
  const matches = await Match.findAll({ order: [['kickoffAt', 'DESC']], limit: 80 });
  if (!matches.length) return 0;

  let created = 0;

  for (const [userIndex, user] of users.entries()) {
    for (const [matchIndex, match] of matches.entries()) {
      // Nem todo usuário palpita em tudo: espalha para variar os volumes.
      if ((userIndex + matchIndex) % 3 !== 0) continue;

      // O filtro acima só deixa passar (userIndex + matchIndex) múltiplo de 3.
      // Qualquer combinação linear dos dois índices fica então constante por
      // usuário (cada um palpitaria sempre a mesma opção). A divisão inteira
      // quebra essa regularidade e espalha as três opções para todos.
      const choice = CHOICES[(userIndex + Math.floor(matchIndex / 3)) % CHOICES.length];
      const stake = ((userIndex + matchIndex) % 10) + 1;
      const actual = match.outcome();

      // Partida que já começou e ainda não foi apurada não aceita palpite
      // pendente: o gatilho do banco recusa, e com razão.
      const alreadyStarted = new Date(match.kickoffAt) <= new Date();
      if (!actual && alreadyStarted) continue;

      let status = 'pending';
      let pointsAwarded = null;
      let settledAt = null;

      if (actual) {
        const hit = actual === choice;
        status = hit ? 'won' : 'lost';
        // Regra do RF09: acerto do vencedor paga 2x a aposta.
        pointsAwarded = hit ? stake * 2 : 0;
        settledAt = match.kickoffAt;
      }

      // A data do palpite fica no passado, como seria de verdade: um dia
      // antes do jogo, ou alguns dias atrás para jogos futuros. Criar tudo
      // "agora" faria o orçamento de hoje (RF47) aparecer estourado.
      const createdAt = actual
        ? new Date(new Date(match.kickoffAt).getTime() - 86400000)
        : new Date(Date.now() - (1 + (matchIndex % 4)) * 86400000);

      const [, wasCreated] = await Prediction.findOrCreate({
        where: { userId: user.id, matchId: match.id },
        defaults: {
          userId: user.id,
          matchId: match.id,
          choice,
          stake,
          status,
          pointsAwarded,
          settledAt,
          justification: matchIndex % 5 === 0 ? 'Mando de campo e forma recente favorecem.' : null,
          createdAt,
        },
      });
      if (wasCreated) created += 1;
    }
  }

  return created;
}

/**
 * Deriva a pontuação de cada usuário da soma dos palpites apurados.
 *
 * É a mesma conta que a apuração da Sprint 2 fará a cada partida encerrada.
 * Fazendo aqui, o ranking passa a ser verificável: a soma bate com o perfil.
 */
async function recalculatePoints(users) {
  for (const user of users) {
    const total = await Prediction.sum('pointsAwarded', {
      where: { userId: user.id, status: ['won', 'lost'] },
    });
    await user.update({ points: total || 0 });
  }
  return users.length;
}

/**
 * Histórico de 30 dias para o gráfico do RF71.
 *
 * Cada dia guarda a pontuação que o usuário TINHA naquele dia, somando os
 * palpites apurados até ali. Gravar a pontuação de hoje em todos os trinta e
 * um dias produziria uma linha reta e um gráfico de evolução que não evolui.
 */
async function seedRankingHistory(users) {
  let days = 0;

  for (let offset = 30; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setUTCHours(23, 59, 59, 999);
    date.setUTCDate(date.getUTCDate() - offset);

    // Pontuação acumulada de cada usuário até o fim daquele dia.
    const totals = await Promise.all(
      users.map(async (user) => ({
        user,
        points:
          (await Prediction.sum('pointsAwarded', {
            where: {
              userId: user.id,
              status: ['won', 'lost'],
              settledAt: { [Op.lte]: date },
            },
          })) || 0,
      })),
    );

    // Mais pontos primeiro; empate desfeito pela ordem de criação da conta.
    totals.sort((a, b) => b.points - a.points || a.user.createdAt - b.user.createdAt);

    const capturedOn = date.toISOString().slice(0, 10);
    for (const [index, entry] of totals.entries()) {
      const payload = {
        userId: entry.user.id,
        capturedOn,
        position: index + 1,
        points: entry.points,
      };
      await RankingSnapshot.findOrCreate({
        where: { userId: entry.user.id, capturedOn },
        defaults: payload,
      }).then(([snapshot, created]) => (created ? snapshot : snapshot.update(payload)));
    }

    days += 1;
  }

  return { days, users: users.length };
}

/**
 * Rede social de demonstração (RF13, RF46, RF65): cada usuário segue os três
 * seguintes da lista, e curte e reage a alguns palpites certeiros de quem
 * segue. Sem isso, o feed e o destaque da rodada abrem vazios na demo.
 */
async function seedSocial(users) {
  const emojis = PredictionReaction.REACTIONS;
  let follows = 0;
  let likes = 0;

  for (const [index, user] of users.entries()) {
    const followees = [1, 2, 3].map((step) => users[(index + step) % users.length]);
    for (const followee of followees) {
      const [, created] = await Follow.findOrCreate({
        where: { followerId: user.id, followeeId: followee.id },
      });
      if (created) follows += 1;

      const hits = await Prediction.findAll({
        where: { userId: followee.id, status: 'won' },
        order: [['settledAt', 'DESC']],
        limit: 3,
      });
      for (const [hitIndex, hit] of hits.entries()) {
        if ((index + hitIndex) % 2 === 0) {
          const [, liked] = await PredictionLike.findOrCreate({
            where: { userId: user.id, predictionId: hit.id },
          });
          if (liked) likes += 1;
        }
        await PredictionReaction.findOrCreate({
          where: {
            userId: user.id,
            predictionId: hit.id,
            emoji: emojis[(index + hitIndex) % emojis.length],
          },
        });
      }
    }
  }

  return { follows, likes };
}

/**
 * Mudanças de posição (RF84) dos palpites já apurados pelo seed.
 *
 * O seed grava os palpites prontos, sem passar pela apuração, e só a apuração
 * registra mudanças de posição. Sem isto, o histórico de posições abria vazio
 * para todo mundo. Aqui as partidas são refeitas em ordem cronológica, com a
 * mesma regra do settlementService: o ranking antes e depois de cada partida,
 * desempatado pela antiguidade da conta, e uma linha para cada usuário que
 * mudou de posição ou de pontos, inclusive quem foi ultrapassado.
 */
async function seedRankingChanges(users) {
  await RankingChange.destroy({ where: { userId: users.map((user) => user.id) } });

  const settled = await Prediction.findAll({
    attributes: ['userId', 'matchId', 'pointsAwarded', 'settledAt'],
    where: { userId: users.map((user) => user.id), status: ['won', 'lost'] },
    order: [
      ['settledAt', 'ASC'],
      ['matchId', 'ASC'],
    ],
  });

  // Agrupa por partida mantendo a ordem de apuração.
  const byMatch = new Map();
  for (const prediction of settled) {
    if (!byMatch.has(prediction.matchId)) {
      byMatch.set(prediction.matchId, { settledAt: prediction.settledAt, credits: [] });
    }
    byMatch.get(prediction.matchId).credits.push(prediction);
  }

  const points = new Map(users.map((user) => [user.id, 0]));
  const rank = () =>
    new Map(
      [...users]
        .sort((a, b) => points.get(b.id) - points.get(a.id) || a.createdAt - b.createdAt)
        .map((user, index) => [user.id, { position: index + 1, points: points.get(user.id) }]),
    );

  const changes = [];
  for (const [matchId, { settledAt, credits }] of byMatch) {
    const before = rank();
    for (const prediction of credits) {
      points.set(prediction.userId, points.get(prediction.userId) + (prediction.pointsAwarded ?? 0));
    }
    const after = rank();
    after.forEach((now, userId) => {
      const previous = before.get(userId);
      if (previous.position === now.position && previous.points === now.points) return;
      changes.push({
        userId,
        matchId,
        previousPosition: previous.position,
        newPosition: now.position,
        pointsBefore: previous.points,
        pointsAfter: now.points,
        createdAt: settledAt,
      });
    });
  }

  if (changes.length) await RankingChange.bulkCreate(changes);
  return changes.length;
}

async function run() {
  logger.info('seed: sincronizando catálogo pelo motor de ingestão');
  const from = new Date();
  from.setUTCDate(from.getUTCDate() - 30);
  const to = new Date();
  to.setUTCDate(to.getUTCDate() + 7);
  const ingestion = await ingestionService.syncAll({ from, to });

  logger.info('seed: criando usuários');
  const users = await seedUsers();

  logger.info('seed: criando palpites');
  const predictions = await seedPredictions(users);

  logger.info('seed: criando a rede social de demonstração');
  const social = await seedSocial(users);

  logger.info('seed: recalculando pontuação a partir dos palpites');
  await recalculatePoints(users);

  // O histórico lê a pontuação já consolidada, então vem por último.
  logger.info('seed: gravando histórico de ranking');
  const history = await seedRankingHistory(users);

  logger.info('seed: gravando mudanças de posição');
  const rankingChanges = await seedRankingChanges(users);

  return { ingestion, users: users.length, predictions, social, history, rankingChanges };
}

if (require.main === module) {
  run()
    .then(async (summary) => {
      // eslint-disable-next-line no-console
      console.log(JSON.stringify(summary, null, 2));
      await sequelize.close();
      process.exit(0);
    })
    .catch(async (error) => {
      // eslint-disable-next-line no-console
      console.error('seed falhou:', error);
      await sequelize.close();
      process.exit(1);
    });
}

module.exports = { run, seedSocial, seedRankingChanges, DEMO_PASSWORD, DEMO_USERS };
