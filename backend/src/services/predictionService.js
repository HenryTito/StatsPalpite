'use strict';

const { Op, QueryTypes } = require('sequelize');

const {
  sequelize,
  Prediction,
  Match,
  Team,
  League,
  User,
  Injury,
  PredictionLike,
  PredictionReaction,
} = require('../models');
const AppError = require('../utils/AppError');
const matchService = require('./matchService');

/**
 * Registro e consulta de palpites (RF08, RF11, RF30, RF35, RF41, RF47, RF55).
 *
 * As invariantes também estão no banco — índice único, faixa da aposta,
 * coerência do placar com o vencedor e um gatilho de janela de tempo. A
 * validação aqui existe para devolver uma mensagem que o usuário entenda; o
 * banco é a rede de proteção para quem escrever por fora da API.
 */

/** Faixa da aposta simbólica, conforme o RF08. */
const MIN_STAKE = 1;
const MAX_STAKE = 10;

/** Orçamento diário de pontos apostados (RF47). O seed já respeitava este teto. */
const DAILY_BUDGET = 30;

/** Quantas partidas cabem num palpite múltiplo (RF35). */
const MAX_BATCH = 10;

const MATCH_INCLUDES = [
  { model: League, as: 'league' },
  { model: Team, as: 'homeTeam' },
  { model: Team, as: 'awayTeam' },
];

/** Formato devolvido ao app, estável independentemente do model. */
function present(prediction) {
  const match = prediction.match;
  const hasScore =
    prediction.predictedHomeGoals !== null && prediction.predictedHomeGoals !== undefined;

  return {
    id: prediction.id,
    choice: prediction.choice,
    stake: prediction.stake,
    predictedScore: hasScore
      ? { home: prediction.predictedHomeGoals, away: prediction.predictedAwayGoals }
      : null,
    justification: prediction.justification,
    status: prediction.status,
    pointsAwarded: prediction.pointsAwarded,
    settledAt: prediction.settledAt,
    createdAt: prediction.createdAt,
    hasReplay: Boolean(prediction.snapshot),
    /** RF85: o dono vê o próprio texto, mas sabe se a moderação o ocultou. */
    moderationStatus: prediction.moderationStatus ?? 'visible',
    match: match
      ? {
          id: match.id,
          league: match.league?.name ?? null,
          homeTeam: match.homeTeam?.name ?? null,
          awayTeam: match.awayTeam?.name ?? null,
          homeCrest: match.homeTeam?.logoUrl ?? null,
          awayCrest: match.awayTeam?.logoUrl ?? null,
          kickoffAt: match.kickoffAt,
          status: match.status,
          score: { home: match.homeGoals, away: match.awayGoals },
        }
      : null,
  };
}

/** Intervalo UTC do dia corrente, usado pelo orçamento. */
function todayRange(now = new Date()) {
  return matchService.dayRange(now);
}

/** Soma das apostas que já consumiram o orçamento do dia (RF47). */
async function usedToday(userId, { transaction = null, now = new Date() } = {}) {
  const { start, end } = todayRange(now);
  const total = await Prediction.sum('stake', {
    where: {
      userId,
      status: { [Op.ne]: 'cancelled' },
      createdAt: { [Op.gte]: start, [Op.lt]: end },
    },
    transaction,
  });
  return total || 0;
}

/** Orçamento do dia para exibir antes de palpitar. */
async function getBudget(userId) {
  const used = await usedToday(userId);
  const { end } = todayRange();
  return {
    limit: DAILY_BUDGET,
    used,
    remaining: Math.max(0, DAILY_BUDGET - used),
    resetsAt: end,
  };
}

/** Recusa a partida que não aceita mais palpite, com um código para cada motivo. */
function assertOpen(match) {
  // Ao vivo já começou; encerrada/cancelada está fechada. O app mostra textos diferentes.
  if (match.status === 'live') {
    throw AppError.unprocessable('A partida já começou', {
      code: 'MATCH_STARTED',
      details: { matchId: match.id, status: match.status },
    });
  }

  if (!['scheduled', 'postponed'].includes(match.status)) {
    throw AppError.unprocessable('Esta partida não aceita mais palpites', {
      code: 'MATCH_CLOSED',
      details: { matchId: match.id, status: match.status },
    });
  }

  if (new Date(match.kickoffAt) <= new Date()) {
    throw AppError.unprocessable('A partida já começou', {
      code: 'MATCH_STARTED',
      details: { matchId: match.id },
    });
  }
}

/** O placar palpitado precisa concordar com o vencedor escolhido. */
function assertScoreMatchesChoice({ choice, predictedScore }) {
  if (!predictedScore) return;
  const { home, away } = predictedScore;
  const coherent =
    (choice === 'home' && home > away) ||
    (choice === 'away' && home < away) ||
    (choice === 'draw' && home === away);
  if (!coherent) {
    throw AppError.unprocessable('O placar não confere com o vencedor escolhido', {
      code: 'SCORE_CONTRADICTS_CHOICE',
      details: { choice, predictedScore },
    });
  }
}

/**
 * Retrato do que o usuário via ao palpitar (RF55).
 *
 * Guardar o retrato em JSON, em vez de versionar todo o histórico estatístico,
 * é a simplificação documentada na planilha: o replay mostra exatamente os
 * números da tela daquele momento, sem reconstruir o banco no passado.
 */
async function captureSnapshot(match) {
  const summary = await matchService.summarize(match);
  const injuries = await Injury.findAll({
    attributes: ['teamId'],
    where: { teamId: { [Op.in]: [match.homeTeamId, match.awayTeamId] } },
  });

  return {
    capturedAt: new Date().toISOString(),
    probability: summary.probability,
    form: summary.form,
    formIndex: summary.formIndex,
    trend: summary.trend,
    injuries: {
      home: injuries.filter((injury) => injury.teamId === match.homeTeamId).length,
      away: injuries.filter((injury) => injury.teamId === match.awayTeamId).length,
    },
  };
}

/**
 * Registra um ou mais palpites numa única transação (RF08, RF35, RF47).
 *
 * Tudo ou nada: num palpite múltiplo, uma partida fechada recusa o lote
 * inteiro, para o usuário não ficar com metade das apostas feitas sem saber
 * quais.
 */
async function createMany({ userId, items }) {
  if (!items.length) throw AppError.badRequest('Nenhum palpite enviado');
  if (items.length > MAX_BATCH) {
    throw AppError.unprocessable(`Um palpite múltiplo aceita até ${MAX_BATCH} partidas`, {
      code: 'BATCH_TOO_LARGE',
    });
  }

  const matchIds = items.map((item) => item.matchId);
  if (new Set(matchIds).size !== matchIds.length) {
    throw AppError.unprocessable('A mesma partida aparece duas vezes no palpite múltiplo', {
      code: 'DUPLICATE_MATCH',
    });
  }

  items.forEach((item) => {
    if (item.stake < MIN_STAKE || item.stake > MAX_STAKE) {
      throw AppError.unprocessable(
        `A aposta precisa ficar entre ${MIN_STAKE} e ${MAX_STAKE} pontos`,
        { code: 'STAKE_OUT_OF_RANGE' },
      );
    }
    assertScoreMatchesChoice(item);
  });

  const matches = await Match.findAll({
    where: { id: { [Op.in]: matchIds } },
    include: MATCH_INCLUDES,
  });
  const byId = new Map(matches.map((match) => [match.id, match]));

  items.forEach((item) => {
    const match = byId.get(item.matchId);
    if (!match) {
      throw AppError.notFound('Partida não encontrada', { details: { matchId: item.matchId } });
    }
    assertOpen(match);
  });

  // O retrato é leitura pura; fica fora da transação para não segurar a trava.
  const snapshots = new Map();
  for (const match of matches) {
    snapshots.set(match.id, await captureSnapshot(match).catch(() => null));
  }

  const created = await sequelize.transaction(async (transaction) => {
    // Trava a linha do usuário: serializa os envios dele, e o orçamento lido
    // abaixo não muda até o commit. Sem isso, dois palpites simultâneos de 20
    // pontos passariam juntos por um teto de 30.
    await sequelize.query('SELECT id FROM users WHERE id = :userId FOR UPDATE', {
      replacements: { userId },
      type: QueryTypes.SELECT,
      transaction,
    });

    const used = await usedToday(userId, { transaction });
    const requested = items.reduce((sum, item) => sum + item.stake, 0);
    if (used + requested > DAILY_BUDGET) {
      throw AppError.unprocessable(
        `Seu orçamento de hoje é de ${DAILY_BUDGET} pontos; restam ${Math.max(0, DAILY_BUDGET - used)}`,
        {
          code: 'DAILY_BUDGET_EXCEEDED',
          details: { limit: DAILY_BUDGET, used, requested, remaining: DAILY_BUDGET - used },
        },
      );
    }

    const existing = await Prediction.findAll({
      where: { userId, matchId: { [Op.in]: matchIds } },
      transaction,
    });
    const existingByMatch = new Map(existing.map((prediction) => [prediction.matchId, prediction]));

    const results = [];
    for (const item of items) {
      const previous = existingByMatch.get(item.matchId);
      if (previous && previous.status !== 'cancelled') {
        throw AppError.conflict('Você já palpitou nesta partida', {
          code: 'ALREADY_PREDICTED',
          details: { predictionId: previous.id, matchId: item.matchId },
        });
      }

      const fields = {
        choice: item.choice,
        stake: item.stake,
        predictedHomeGoals: item.predictedScore?.home ?? null,
        predictedAwayGoals: item.predictedScore?.away ?? null,
        justification: item.justification?.trim() || null,
        snapshot: snapshots.get(item.matchId),
      };

      let prediction;
      if (previous) {
        // Palpite cancelado: o índice único impede uma segunda linha, então o
        // mesmo registro volta a valer com os novos dados.
        await previous.update(
          {
            ...fields,
            status: 'pending',
            pointsAwarded: null,
            settledAt: null,
            createdAt: new Date(),
          },
          { transaction },
        );
        prediction = previous;
      } else {
        prediction = await Prediction.create(
          { userId, matchId: item.matchId, ...fields },
          { transaction },
        );
      }
      prediction.match = byId.get(item.matchId);
      results.push(prediction);
    }

    return results;
  });

  return created.map(present);
}

/** Registra um palpite (RF08). */
async function create({ userId, ...item }) {
  const [prediction] = await createMany({ userId, items: [item] });
  return prediction;
}

/** Palpites do usuário, do mais recente para o mais antigo (RF11). */
async function listForUser(userId, { status = null } = {}) {
  const where = { userId };

  if (status === 'pending') where.status = 'pending';
  if (status === 'settled') where.status = { [Op.in]: ['won', 'lost'] };

  const predictions = await Prediction.findAll({
    where,
    include: [{ model: Match, as: 'match', include: MATCH_INCLUDES }],
    order: [['createdAt', 'DESC']],
    limit: 100,
  });

  return predictions.map(present);
}

/**
 * Cancela um palpite antes do início da partida (RF41).
 *
 * O registro não é apagado: vira 'cancelled', o que preserva o histórico e
 * devolve a aposta ao orçamento do dia. Enquanto a partida não começa, o
 * usuário pode palpitar de novo: o mesmo registro é reativado.
 */
async function cancel({ userId, predictionId }) {
  const prediction = await Prediction.findOne({
    where: { id: predictionId, userId },
    include: [{ model: Match, as: 'match', include: MATCH_INCLUDES }],
  });

  if (!prediction) throw AppError.notFound('Palpite não encontrado');

  if (prediction.status !== 'pending') {
    throw AppError.unprocessable('Este palpite já foi apurado ou cancelado', {
      code: 'NOT_CANCELLABLE',
      details: { status: prediction.status },
    });
  }

  const { match } = prediction;
  if (
    new Date(match.kickoffAt) <= new Date() ||
    !['scheduled', 'postponed'].includes(match.status)
  ) {
    throw AppError.unprocessable('A partida já começou; não é possível cancelar', {
      code: 'MATCH_STARTED',
    });
  }

  await prediction.update({ status: 'cancelled' });
  return present(prediction);
}

/**
 * Replay do palpite (RF55): o que a tela mostrava no momento do palpite,
 * lado a lado com o que aconteceu.
 */
async function getReplay({ predictionId }) {
  const prediction = await Prediction.findByPk(predictionId, {
    include: [
      { model: Match, as: 'match', include: MATCH_INCLUDES },
      { model: User, as: 'user', attributes: ['id', 'username'] },
    ],
  });
  if (!prediction) throw AppError.notFound('Palpite não encontrado');
  if (!prediction.snapshot) {
    throw AppError.notFound('Este palpite foi feito antes do replay existir', {
      code: 'NO_SNAPSHOT',
    });
  }

  const match = prediction.match;
  // O retrato de agora usa a mesma montagem do retrato gravado, para as duas
  // colunas da tela serem comparáveis campo a campo.
  const current = await captureSnapshot(match);

  return {
    prediction: present(prediction),
    username: prediction.user?.username ?? null,
    then: prediction.snapshot,
    now: {
      probability: current.probability,
      formIndex: current.formIndex,
      trend: current.trend,
      injuries: current.injuries,
      status: match.status,
      score: { home: match.homeGoals, away: match.awayGoals },
      outcome: match.outcome(),
    },
  };
}

/** Contadores sociais de uma lista de palpites (RF46, RF65). */
async function socialCounters(predictionIds, viewerId = null) {
  if (!predictionIds.length) return new Map();

  const [likes, reactions] = await Promise.all([
    PredictionLike.findAll({ where: { predictionId: { [Op.in]: predictionIds } }, raw: true }),
    PredictionReaction.findAll({ where: { predictionId: { [Op.in]: predictionIds } }, raw: true }),
  ]);

  const counters = new Map(
    predictionIds.map((id) => [id, { likes: 0, likedByMe: false, reactions: {}, myReactions: [] }]),
  );
  likes.forEach((like) => {
    const entry = counters.get(like.predictionId);
    entry.likes += 1;
    if (like.userId === viewerId) entry.likedByMe = true;
  });
  reactions.forEach((reaction) => {
    const entry = counters.get(reaction.predictionId);
    entry.reactions[reaction.emoji] = (entry.reactions[reaction.emoji] ?? 0) + 1;
    if (reaction.userId === viewerId) entry.myReactions.push(reaction.emoji);
  });
  return counters;
}

module.exports = {
  create,
  createMany,
  listForUser,
  cancel,
  getBudget,
  getReplay,
  usedToday,
  socialCounters,
  present,
  captureSnapshot,
  MIN_STAKE,
  MAX_STAKE,
  DAILY_BUDGET,
  MAX_BATCH,
  MATCH_INCLUDES,
};
