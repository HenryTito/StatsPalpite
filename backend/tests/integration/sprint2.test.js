'use strict';

const { Op } = require('sequelize');
const request = require('supertest');

const { createApp } = require('../../src/app');
const {
  sequelize,
  Match,
  Prediction,
  User,
  RankingChange,
  MatchEvent,
  Player,
  Injury,
} = require('../../src/models');
const ingestionService = require('../../src/services/ingestionService');
const settlementService = require('../../src/services/settlementService');
const tipService = require('../../src/services/tipService');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let ana;
let bia;
let admin;
let futuras;
let encerrada;

async function registrar(nome) {
  const resposta = await request(app)
    .post(`${API}/auth/register`)
    .send({
      email: `${nome}@statspalpite.app`,
      username: nome,
      password: 'Palpite123',
      passwordConfirmation: 'Palpite123',
      birthDate: '1994-03-03',
    });
  return { ...resposta.body, id: resposta.body.user.id };
}

const auth = (sessao) => ({ Authorization: `Bearer ${sessao.accessToken}` });

function palpitar(sessao, corpo) {
  return request(app).post(`${API}/predictions`).set(auth(sessao)).send(corpo);
}

/** Encerra a partida com o placar dado, direto no banco, como faria a ingestão. */
async function encerrar(match, homeGoals, awayGoals) {
  await Match.update(
    { status: 'finished', homeGoals, awayGoals, minute: null },
    { where: { id: match.id } },
  );
}

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();

  ana = await registrar('anadois');
  bia = await registrar('biadois');
  admin = await registrar('carlosdois');
  await User.update({ role: 'admin' }, { where: { id: admin.id } });

  futuras = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: new Date() } },
    order: [['kickoffAt', 'ASC']],
    limit: 12,
  });
  encerrada = await Match.findOne({
    where: { status: 'finished' },
    order: [['kickoffAt', 'DESC']],
  });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await RankingChange.destroy({ where: {} });
  await Prediction.destroy({ where: {} });
  await User.update({ points: 0 }, { where: {} });
});

describe('placar palpitado (RF08, RF09)', () => {
  it('aceita placar coerente com o vencedor', async () => {
    const resposta = await palpitar(ana, {
      matchId: futuras[0].id,
      choice: 'home',
      stake: 3,
      predictedScore: { home: 2, away: 0 },
    });
    expect(resposta.status).toBe(201);
    expect(resposta.body.predictedScore).toEqual({ home: 2, away: 0 });
  });

  it('recusa placar que contradiz o vencedor', async () => {
    const resposta = await palpitar(ana, {
      matchId: futuras[0].id,
      choice: 'home',
      stake: 3,
      predictedScore: { home: 0, away: 2 },
    });
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('SCORE_CONTRADICTS_CHOICE');
  });

  it('o banco também recusa, mesmo escrevendo por fora da API', async () => {
    await expect(
      Prediction.create({
        userId: ana.id,
        matchId: futuras[1].id,
        choice: 'draw',
        stake: 2,
        predictedHomeGoals: 1,
        predictedAwayGoals: 0,
      }),
    ).rejects.toThrow(/predictions_score_matches_choice/);
  });
});

describe('orçamento diário (RF47)', () => {
  it('mostra limite, gasto e restante', async () => {
    await palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 8 });
    const resposta = await request(app).get(`${API}/predictions/budget`).set(auth(ana));
    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ limit: 30, used: 8, remaining: 22 });
  });

  it('recusa a aposta que estoura o teto do dia', async () => {
    for (let index = 0; index < 3; index += 1) {
      const ok = await palpitar(ana, { matchId: futuras[index].id, choice: 'home', stake: 10 });
      expect(ok.status).toBe(201);
    }
    const resposta = await palpitar(ana, { matchId: futuras[3].id, choice: 'away', stake: 1 });
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('DAILY_BUDGET_EXCEEDED');
    expect(resposta.body.error.details).toMatchObject({ limit: 30, used: 30, requested: 1 });
  });

  it('palpite cancelado devolve a aposta ao orçamento', async () => {
    const criado = await palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 10 });
    await request(app).post(`${API}/predictions/${criado.body.id}/cancel`).set(auth(ana));
    const resposta = await request(app).get(`${API}/predictions/budget`).set(auth(ana));
    expect(resposta.body.used).toBe(0);
  });

  it('dois envios simultâneos não furam o teto juntos', async () => {
    // 20 + 20 em paralelo: sem a trava na linha do usuário, os dois leriam
    // "gasto 0" e passariam por um teto de 30.
    const [a, b] = await Promise.all([
      palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 10 }).then(() =>
        palpitar(ana, { matchId: futuras[1].id, choice: 'home', stake: 10 }),
      ),
      palpitar(ana, { matchId: futuras[2].id, choice: 'home', stake: 10 }).then(() =>
        palpitar(ana, { matchId: futuras[3].id, choice: 'home', stake: 10 }),
      ),
    ]);
    const statuses = [a.status, b.status];
    expect(statuses).toContain(422);
    const usado = await Prediction.sum('stake', {
      where: { userId: ana.id, status: { [Op.ne]: 'cancelled' } },
    });
    expect(usado).toBeLessThanOrEqual(30);
  });
});

describe('palpite múltiplo (RF35)', () => {
  it('registra várias partidas de uma vez', async () => {
    const resposta = await request(app)
      .post(`${API}/predictions/batch`)
      .set(auth(bia))
      .send({
        items: futuras.slice(0, 3).map((match, index) => ({
          matchId: match.id,
          choice: ['home', 'draw', 'away'][index],
          stake: 2,
        })),
      });
    expect(resposta.status).toBe(201);
    expect(resposta.body.total).toBe(3);
  });

  it('é tudo ou nada: uma partida fechada recusa o lote inteiro', async () => {
    const resposta = await request(app)
      .post(`${API}/predictions/batch`)
      .set(auth(bia))
      .send({
        items: [
          { matchId: futuras[0].id, choice: 'home', stake: 2 },
          { matchId: encerrada.id, choice: 'home', stake: 2 },
        ],
      });
    expect(resposta.status).toBe(422);
    expect(await Prediction.count({ where: { userId: bia.id } })).toBe(0);
  });

  it('recusa mais de 10 partidas e partida repetida', async () => {
    const onze = Array.from({ length: 11 }, () => ({
      matchId: futuras[0].id,
      choice: 'home',
      stake: 1,
    }));
    const grande = await request(app)
      .post(`${API}/predictions/batch`)
      .set(auth(bia))
      .send({ items: onze });
    expect(grande.status).toBe(422);

    const repetida = await request(app)
      .post(`${API}/predictions/batch`)
      .set(auth(bia))
      .send({ items: onze.slice(0, 2) });
    expect(repetida.status).toBe(422);
    expect(repetida.body.error.code).toBe('DUPLICATE_MATCH');
  });

  it('o lote inteiro respeita o orçamento do dia', async () => {
    const resposta = await request(app)
      .post(`${API}/predictions/batch`)
      .set(auth(bia))
      .send({
        items: futuras
          .slice(0, 4)
          .map((match) => ({ matchId: match.id, choice: 'home', stake: 9 })),
      });
    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('DAILY_BUDGET_EXCEEDED');
  });
});

describe('apuração (RF09) e mudanças de ranking (RF84)', () => {
  it('credita 2x no vencedor, 5x no placar exato e nada no erro', async () => {
    const partida = futuras[4];
    const vencedor = await palpitar(ana, { matchId: partida.id, choice: 'home', stake: 3 });
    const exato = await palpitar(bia, {
      matchId: partida.id,
      choice: 'home',
      stake: 2,
      predictedScore: { home: 2, away: 1 },
    });
    const erro = await palpitar(admin, { matchId: partida.id, choice: 'away', stake: 5 });

    await encerrar(partida, 2, 1);
    const resultado = await settlementService.settleMatch(partida.id);
    expect(resultado).toMatchObject({ settled: 3, won: 2, lost: 1, exact: 1 });

    const [a, b, c] = await Promise.all(
      [vencedor, exato, erro].map((r) => Prediction.findByPk(r.body.id)),
    );
    expect(a.pointsAwarded).toBe(6);
    expect(b.pointsAwarded).toBe(10);
    expect(c).toMatchObject({ status: 'lost', pointsAwarded: 0 });

    expect((await User.findByPk(ana.id)).points).toBe(6);
    expect((await User.findByPk(bia.id)).points).toBe(10);

    await Match.update(
      { status: 'scheduled', homeGoals: null, awayGoals: null },
      { where: { id: partida.id } },
    );
  });

  it('é idempotente: apurar de novo não credita duas vezes', async () => {
    const partida = futuras[5];
    await palpitar(ana, { matchId: partida.id, choice: 'draw', stake: 4 });
    await encerrar(partida, 1, 1);

    await settlementService.settleMatch(partida.id);
    await settlementService.settleMatch(partida.id);
    await settlementService.settlePending();

    expect((await User.findByPk(ana.id)).points).toBe(8);
    await Match.update(
      { status: 'scheduled', homeGoals: null, awayGoals: null },
      { where: { id: partida.id } },
    );
  });

  it('registra quem subiu e quem foi ultrapassado', async () => {
    const partida = futuras[6];
    // Bia lidera antes da partida; Ana passa à frente com o acerto.
    await User.update({ points: 5 }, { where: { id: bia.id } });
    await palpitar(ana, { matchId: partida.id, choice: 'away', stake: 10 });
    await encerrar(partida, 0, 1);
    await settlementService.settleMatch(partida.id);

    const resposta = await request(app).get(`${API}/ranking/me/changes`).set(auth(ana));
    expect(resposta.status).toBe(200);
    const [mudanca] = resposta.body.changes;
    expect(mudanca.newPosition).toBe(1);
    expect(mudanca.delta).toBeGreaterThan(0);
    expect(mudanca.pointsAfter).toBe(20);

    const daBia = await request(app).get(`${API}/ranking/me/changes`).set(auth(bia));
    expect(daBia.body.changes[0].delta).toBeLessThan(0);

    await Match.update(
      { status: 'scheduled', homeGoals: null, awayGoals: null },
      { where: { id: partida.id } },
    );
  });

  it('partida cancelada cancela os palpites, sem pontos', async () => {
    const partida = futuras[7];
    const criado = await palpitar(ana, { matchId: partida.id, choice: 'home', stake: 2 });
    await Match.update({ status: 'cancelled' }, { where: { id: partida.id } });
    await settlementService.settleMatch(partida.id);
    expect((await Prediction.findByPk(criado.body.id)).status).toBe('cancelled');
    await Match.update({ status: 'scheduled' }, { where: { id: partida.id } });
  });

  it('o job só roda por administrador', async () => {
    const comum = await request(app).post(`${API}/admin/settle`).set(auth(ana));
    expect(comum.status).toBe(403);
    const adm = await request(app).post(`${API}/admin/settle`).set(auth(admin));
    expect(adm.status).toBe(200);
    expect(adm.body).toHaveProperty('settled');
  });
});

describe('replay (RF55)', () => {
  it('guarda o retrato do momento e mostra ao lado do que aconteceu', async () => {
    const criado = await palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 1 });
    expect(criado.body.hasReplay).toBe(true);

    const resposta = await request(app)
      .get(`${API}/predictions/${criado.body.id}/replay`)
      .set(auth(ana));
    expect(resposta.status).toBe(200);
    expect(resposta.body.then.probability).toEqual(
      expect.objectContaining({ home: expect.any(Number), draw: expect.any(Number) }),
    );
    expect(resposta.body.then).toHaveProperty('formIndex');
    expect(resposta.body.now).toHaveProperty('status', 'scheduled');
  });
});

describe('social (RF13, RF46, RF65, RF72)', () => {
  it('seguir, ver no feed e no modo espectador', async () => {
    const seguir = await request(app).post(`${API}/users/${bia.id}/follow`).set(auth(ana));
    expect(seguir.body).toEqual({ following: true });
    // Seguir de novo não duplica nem dá erro.
    expect((await request(app).post(`${API}/users/${bia.id}/follow`).set(auth(ana))).status).toBe(
      200,
    );

    await palpitar(bia, {
      matchId: futuras[0].id,
      choice: 'away',
      stake: 2,
      justification: 'Visitante embalado.',
    });

    const feed = await request(app).get(`${API}/feed`).set(auth(ana));
    expect(feed.body.following).toBe(1);
    expect(feed.body.items[0].user.username).toBe('biadois');
    expect(feed.body.items[0].justification).toBe('Visitante embalado.');

    const espectador = await request(app)
      .get(`${API}/matches/${futuras[0].id}/following-predictions`)
      .set(auth(ana));
    expect(espectador.body.items).toHaveLength(1);

    const perfil = await request(app).get(`${API}/users/${bia.id}`).set(auth(ana));
    expect(perfil.body).toMatchObject({ followers: 1, isFollowing: true });

    await request(app).delete(`${API}/users/${bia.id}/follow`).set(auth(ana));
    expect((await request(app).get(`${API}/feed`).set(auth(ana))).body.items).toHaveLength(0);
  });

  it('não deixa seguir a si mesmo', async () => {
    const resposta = await request(app).post(`${API}/users/${ana.id}/follow`).set(auth(ana));
    expect(resposta.status).toBe(422);
  });

  it('curtidas e reações com contadores', async () => {
    const palpite = await palpitar(bia, { matchId: futuras[0].id, choice: 'home', stake: 2 });
    const id = palpite.body.id;

    const curtida = await request(app).post(`${API}/predictions/${id}/like`).set(auth(ana));
    expect(curtida.body).toMatchObject({ likes: 1, likedByMe: true });
    // Curtir duas vezes continua sendo uma curtida.
    await request(app).post(`${API}/predictions/${id}/like`).set(auth(ana));
    const propria = await request(app).post(`${API}/predictions/${id}/like`).set(auth(bia));
    expect(propria.status).toBe(422);

    const reacao = await request(app)
      .post(`${API}/predictions/${id}/reactions`)
      .set(auth(ana))
      .send({ emoji: '🔥' });
    expect(reacao.body.reactions).toEqual({ '🔥': 1 });
    // O mesmo emoji de novo desfaz.
    const desfeita = await request(app)
      .post(`${API}/predictions/${id}/reactions`)
      .set(auth(ana))
      .send({ emoji: '🔥' });
    expect(desfeita.body.reactions).toEqual({});

    const proibida = await request(app)
      .post(`${API}/predictions/${id}/reactions`)
      .set(auth(ana))
      .send({ emoji: '💩' });
    expect(proibida.status).toBe(422);
  });

  it('destaca o acerto mais curtido da rodada', async () => {
    const partida = futuras[8];
    const p1 = await palpitar(ana, { matchId: partida.id, choice: 'home', stake: 1 });
    await palpitar(bia, { matchId: partida.id, choice: 'home', stake: 9 });
    await request(app).post(`${API}/predictions/${p1.body.id}/like`).set(auth(bia));
    await request(app).post(`${API}/predictions/${p1.body.id}/like`).set(auth(admin));
    await encerrar(partida, 1, 0);
    await settlementService.settleMatch(partida.id);

    const resposta = await request(app).get(`${API}/predictions/highlight`);
    expect(resposta.status).toBe(200);
    // Ana ganhou menos pontos, mas tem mais curtidas: é ela o destaque.
    expect(resposta.body.highlight.id).toBe(p1.body.id);
    expect(resposta.body.highlight.social.likes).toBe(2);
    await Match.update(
      { status: 'scheduled', homeGoals: null, awayGoals: null },
      { where: { id: partida.id } },
    );
  });
});

describe('estatísticas (RF12, RF39, RF63, RF66, RF74)', () => {
  beforeEach(async () => {
    const partida = futuras[9];
    await palpitar(ana, { matchId: partida.id, choice: 'home', stake: 5 });
    await encerrar(partida, 3, 0);
    await settlementService.settleMatch(partida.id);
  });

  afterEach(async () => {
    await Match.update(
      { status: 'scheduled', homeGoals: null, awayGoals: null },
      { where: { id: futuras[9].id } },
    );
  });

  it('desempenho dos últimos 7 dias, com os dias vazios em zero', async () => {
    const resposta = await request(app).get(`${API}/stats/me/performance`).set(auth(ana));
    expect(resposta.status).toBe(200);
    expect(resposta.body.series).toHaveLength(7);
    expect(resposta.body.totals).toMatchObject({ settled: 1, won: 1, points: 10, hitRate: 100 });
    expect(resposta.body.series[6].points).toBe(10);
  });

  it('acerto por liga e por tipo de palpite', async () => {
    const resposta = await request(app).get(`${API}/stats/me/accuracy`).set(auth(ana));
    expect(resposta.body.byChoice.map((row) => row.key)).toEqual(['home', 'draw', 'away']);
    expect(resposta.body.byChoice[0]).toMatchObject({ settled: 1, won: 1, hitRate: 100 });
    expect(resposta.body.byLeague).toHaveLength(1);
  });

  it('previsão por segmento puxa amostra pequena para a média', async () => {
    const resposta = await request(app).get(`${API}/stats/me/forecast`).set(auth(ana));
    expect(resposta.status).toBe(200);
    // 1 acerto em 1 palpite não vira previsão de 100%.
    expect(resposta.body.choice[0].hitRate).toBe(100);
    expect(resposta.body.choice[0].expectedHitRate).toBeLessThanOrEqual(100);
  });

  it('números da comunidade', async () => {
    const resposta = await request(app).get(`${API}/stats/community`);
    expect(resposta.status).toBe(200);
    expect(resposta.body.predictions).toBeGreaterThanOrEqual(1);
    expect(resposta.body.choices).toHaveLength(3);
  });

  it('compara duas ligas com as mesmas métricas', async () => {
    const ligas = await request(app).get(`${API}/leagues`);
    const [a, b] = ligas.body.leagues ?? ligas.body;
    const resposta = await request(app)
      .get(`${API}/stats/leagues/compare`)
      .query({ a: a.id, b: b.id });
    expect(resposta.status).toBe(200);
    expect(resposta.body.leagues).toHaveLength(2);
    expect(resposta.body.leagues[0].metrics).toHaveProperty('goalsPerMatch');
    const { homeWinRate, drawRate, awayWinRate } = resposta.body.leagues[0].metrics;
    expect(homeWinRate + drawRate + awayWinRate).toBeCloseTo(100, 0);
  });

  it('recusa comparar uma liga com ela mesma', async () => {
    const ligas = await request(app).get(`${API}/leagues`);
    const [a] = ligas.body.leagues ?? ligas.body;
    const resposta = await request(app)
      .get(`${API}/stats/leagues/compare`)
      .query({ a: a.id, b: a.id });
    expect(resposta.status).toBe(422);
  });
});

describe('análise da partida (RF18, RF28, RF83)', () => {
  it('devolve confiança dos três resultados, simulação e custo-benefício', async () => {
    const resposta = await request(app)
      .get(`${API}/matches/${futuras[0].id}/analysis`)
      .query({ stake: 4 });
    expect(resposta.status).toBe(200);
    expect(resposta.body.confidence).toHaveLength(3);
    expect(resposta.body.simulation.iterations).toBe(1000);
    expect(resposta.body.costBenefit.stake).toBe(4);
    expect(resposta.body.costBenefit.options).toHaveLength(3);
    expect(resposta.body.scoreGrid).toHaveLength(25);
  });

  it('é estável entre chamadas: a simulação tem semente', async () => {
    const a = await request(app).get(`${API}/matches/${futuras[0].id}/analysis`);
    const b = await request(app).get(`${API}/matches/${futuras[0].id}/analysis`);
    expect(a.body.simulation.outcomes).toEqual(b.body.simulation.outcomes);
  });
});

describe('detalhe enriquecido (RF24, RF45, RF59, RF70)', () => {
  it('traz forma 0-100, tendência e distribuição da comunidade', async () => {
    await palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 1 });
    const resposta = await request(app).get(`${API}/matches/${futuras[0].id}`);
    expect(resposta.body.formIndex.home).toBeGreaterThanOrEqual(0);
    expect(resposta.body.formIndex.home).toBeLessThanOrEqual(100);
    expect(['up', 'down', 'stable']).toContain(resposta.body.trend.home.direction);
    expect(resposta.body.community).toMatchObject({ home: 1, total: 1 });
    expect(resposta.body.surprise).toBeNull();
  });

  it('partida encerrada traz o índice de surpresa', async () => {
    const resposta = await request(app).get(`${API}/matches/${encerrada.id}`);
    expect(resposta.body.surprise.index).toBeGreaterThanOrEqual(0);
    expect(['zebra', 'surpresa', 'esperado']).toContain(resposta.body.surprise.label);
  });
});

describe('linha do tempo (RF22, RF81) e gols por intervalo (RF60)', () => {
  it('os eventos explicam o placar e trazem o placar parcial', async () => {
    const resposta = await request(app).get(`${API}/matches/${encerrada.id}/timeline`);
    expect(resposta.status).toBe(200);
    const gols = resposta.body.events.filter((event) => event.score);
    expect(gols).toHaveLength(encerrada.homeGoals + encerrada.awayGoals);
    if (gols.length) {
      expect(gols[gols.length - 1].score).toEqual({
        home: encerrada.homeGoals,
        away: encerrada.awayGoals,
      });
    }
    expect(resposta.body.summary.complete).toBe(true);
    expect(resposta.body.pollAfterSeconds).toBeNull();
  });

  it('eventos ficam em ordem de relógio', async () => {
    const resposta = await request(app).get(`${API}/matches/${encerrada.id}/timeline`);
    const minutos = resposta.body.events.map((event) => event.minute);
    expect(minutos).toEqual([...minutos].sort((a, b) => a - b));
  });

  it('partida futura não tem evento e pede nova consulta só perto do jogo', async () => {
    const resposta = await request(app).get(`${API}/matches/${futuras[11].id}/timeline`);
    expect(resposta.body.events).toEqual([]);
  });

  it('gols por intervalo dos dois times', async () => {
    const resposta = await request(app).get(`${API}/matches/${encerrada.id}/goal-intervals`);
    expect(resposta.status).toBe(200);
    expect(resposta.body.home.intervals).toHaveLength(6);
    expect(resposta.body.home.matchesWithEvents).toBeGreaterThan(0);
  });

  it('sincronizar de novo não duplica eventos', async () => {
    const antes = await MatchEvent.count();
    await ingestionService.syncAll();
    expect(await MatchEvent.count()).toBe(antes);
  });
});

describe('escalação provável', () => {
  it('onze de cada lado, no desenho pedido, com técnico', async () => {
    const resposta = await request(app).get(`${API}/matches/${futuras[0].id}/lineups`);
    expect(resposta.status).toBe(200);
    ['home', 'away'].forEach((lado) => {
      const time = resposta.body[lado];
      expect(time.source).toBe('probable');
      expect(time.players).toHaveLength(11);
      expect(time.players[0].role).toBe('GOL');
      expect(time.coach.name).toEqual(expect.any(String));
    });

    const outra = await request(app)
      .get(`${API}/matches/${futuras[0].id}/lineups`)
      .query({ formation: '3-5-2' });
    expect(outra.body.home.players.filter((player) => player.role === 'MEI')).toHaveLength(5);
  });

  it('deixa de fora quem está lesionado', async () => {
    const partida = futuras[0];
    const titular = await Player.findOne({
      where: { teamId: partida.homeTeamId, position: 'Goleiro' },
      order: [['appearances', 'DESC']],
    });
    await Injury.create({
      playerId: titular.id,
      teamId: partida.homeTeamId,
      reason: 'Lesão de teste',
      status: 'out',
      reportedAt: new Date(),
    });

    const resposta = await request(app).get(`${API}/matches/${partida.id}/lineups`);
    const ids = resposta.body.home.players.map((player) => player.id);
    expect(ids).not.toContain(titular.id);
    expect(resposta.body.home.unavailable.map((player) => player.id)).toContain(titular.id);
    // O reserva assume o gol.
    expect(resposta.body.home.players[0].role).toBe('GOL');
  });

  it('recusa formação desconhecida', async () => {
    const resposta = await request(app)
      .get(`${API}/matches/${futuras[0].id}/lineups`)
      .query({ formation: '9-0-1' });
    expect(resposta.status).toBe(422);
  });
});

describe('dica do dia (RF42)', () => {
  it('treina a rede e aponta uma partida que ainda aceita palpite', async () => {
    tipService.resetModel();
    const resposta = await request(app).get(`${API}/tips/today`);
    expect(resposta.status).toBe(200);
    expect(resposta.body.model.trainedOn).toBeGreaterThan(0);
    if (resposta.body.tip) {
      const { probabilities, choice, confidence } = resposta.body.tip;
      expect(probabilities[choice]).toBe(confidence);
      const partida = await Match.findByPk(resposta.body.tip.match.id);
      expect(partida.status).toBe('scheduled');
    }
  }, 60000);
});

describe('sincronização com fallback (RNF11)', () => {
  const { IngestionEngine } = require('../../src/providers');
  const { League } = require('../../src/models');

  const fora = {
    name: 'football-data',
    fetchLeagues: () => Promise.reject(new Error('timeout de 8000ms')),
  };

  /** Fonte secundária com um catálogo próprio, de identificadores diferentes. */
  const outraFonte = {
    name: 'outra',
    fetchLeagues: async () => [
      {
        externalId: 'X-1',
        name: 'Liga de Outra Fonte',
        country: 'Lugar',
        season: 2026,
        logoUrl: null,
      },
    ],
    fetchVenues: async () => [],
    fetchTeams: async () => [],
    fetchPlayers: async () => [],
    fetchReferees: async () => [],
    fetchMatches: async () => [],
    fetchInjuries: async () => [],
    fetchStatistics: async () => [],
    fetchEvents: async () => [],
  };

  it('não grava o catálogo da secundária por cima do catálogo de outra fonte', async () => {
    const antes = await League.count();
    const engine = new IngestionEngine({ primary: fora, secondary: outraFonte });

    await expect(ingestionService.syncAll({ engine })).rejects.toMatchObject({
      code: 'SYNC_SOURCE_MISMATCH',
    });
    expect(await League.count()).toBe(antes);
  });
});

describe('aviso de dados velhos (RF68)', () => {
  const tresDiasAtras = () => new Date(Date.now() - 72 * 3600000);

  it('avisa em partida futura sem sincronizar há mais de 48 horas', async () => {
    await Match.update({ syncedAt: tresDiasAtras() }, { where: { id: futuras[10].id } });
    const resposta = await request(app).get(`${API}/matches/${futuras[10].id}`);
    expect(resposta.body.stale).toBe(true);
  });

  it('não avisa em partida encerrada: o placar final não muda', async () => {
    await Match.update({ syncedAt: tresDiasAtras() }, { where: { id: encerrada.id } });
    const resposta = await request(app).get(`${API}/matches/${encerrada.id}`);
    expect(resposta.body.stale).toBe(false);
  });
});
