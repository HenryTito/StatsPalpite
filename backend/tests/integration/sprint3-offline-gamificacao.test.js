'use strict';

const { Op } = require('sequelize');
const request = require('supertest');

const { createApp } = require('../../src/app');
const {
  sequelize,
  Match,
  Prediction,
  User,
  Venue,
  DailyChallenge,
  UserReward,
  PracticePrediction,
  SyncItem,
  RankingChange,
} = require('../../src/models');
const ingestionService = require('../../src/services/ingestionService');
const settlementService = require('../../src/services/settlementService');
const challengeService = require('../../src/services/gamification/challengeService');
const { geocodeMissingVenues } = require('../../src/services/venueGeocodingService');
const { checksumOf } = require('../../src/services/syncService');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let ana;
let bia;
let futuras;
let encerradas;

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

const palpitar = (sessao, corpo) =>
  request(app).post(`${API}/predictions`).set(auth(sessao)).send(corpo);

async function encerrar(match, homeGoals, awayGoals) {
  await Match.update(
    { status: 'finished', homeGoals, awayGoals, minute: null },
    { where: { id: match.id } },
  );
}

async function reabrir(match) {
  await Match.update(
    { status: 'scheduled', homeGoals: null, awayGoals: null },
    { where: { id: match.id } },
  );
}

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();
  ana = await registrar('anatres');
  bia = await registrar('biatres');

  futuras = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: new Date() } },
    order: [['kickoffAt', 'ASC']],
    limit: 6,
  });
  encerradas = await Match.findAll({
    where: { status: 'finished', homeGoals: { [Op.ne]: null } },
    order: [['kickoffAt', 'DESC']],
    limit: 15,
  });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await UserReward.destroy({ where: {} });
  await DailyChallenge.destroy({ where: {} });
  await RankingChange.destroy({ where: {} });
  await Prediction.destroy({ where: {} });
  await User.update({ points: 0 }, { where: {} });
  for (const match of futuras) await reabrir(match);
});

describe('conquistas (RF19) pelo motor de regras (B081)', () => {
  it('primeiro palpite e primeiro acerto viram selos, uma vez só', async () => {
    const antes = await request(app).get(`${API}/achievements/me`).set(auth(ana));
    expect(antes.status).toBe(200);
    expect(antes.body.unlockedCount).toBe(0);
    expect(antes.body.achievements.find((a) => a.code === 'ten_predictions').progress).toBe(0);

    await palpitar(ana, { matchId: futuras[0].id, choice: 'home', stake: 5 });
    await encerrar(futuras[0], 2, 0);
    await settlementService.settleMatch(futuras[0].id);

    const depois = await request(app).get(`${API}/achievements/me`).set(auth(ana));
    const ganhos = depois.body.achievements.filter((a) => a.unlocked).map((a) => a.code);
    expect(ganhos).toEqual(expect.arrayContaining(['first_prediction', 'first_win']));
    expect(depois.body.achievements.find((a) => a.code === 'ten_predictions').progress).toBe(0.1);

    // Avaliar de novo não duplica.
    await request(app).get(`${API}/achievements/me`).set(auth(ana));
    const linhas = await UserReward.count({ where: { userId: ana.id, ruleCode: 'first_win' } });
    expect(linhas).toBe(1);
  });

  it('exige autenticação', async () => {
    const resposta = await request(app).get(`${API}/achievements/me`);
    expect(resposta.status).toBe(401);
  });
});

describe('desafio diário (RF61)', () => {
  it('sorteia a mesma partida para o mesmo dia, entre as que ainda não começaram', async () => {
    const alvo = futuras[0];
    const now = new Date(new Date(alvo.kickoffAt).getTime() - 60000);
    const primeiro = await challengeService.getOrCreate({ now });
    const segundo = await challengeService.getOrCreate({ now });

    expect(primeiro.id).toBe(segundo.id);
    expect(primeiro.day).toBe(now.toISOString().slice(0, 10));
    const escolhida = await Match.findByPk(primeiro.matchId);
    expect(new Date(escolhida.kickoffAt).getTime()).toBeGreaterThan(now.getTime());
  });

  it('dia sem partida aberta fica sem desafio', async () => {
    const challenge = await challengeService.getOrCreate({ now: new Date('2031-01-01T12:00:00Z') });
    expect(challenge).toBeNull();
  });

  it('acerto na partida do desafio paga o bônus uma vez, e a apuração repetida não paga de novo', async () => {
    const alvo = futuras[1];
    const day = new Date(alvo.kickoffAt).toISOString().slice(0, 10);
    await DailyChallenge.create({ day, matchId: alvo.id, bonusPoints: 10 });

    await palpitar(ana, { matchId: alvo.id, choice: 'home', stake: 5 });
    await palpitar(bia, { matchId: alvo.id, choice: 'away', stake: 5 });
    await encerrar(alvo, 1, 0);

    const tally = await settlementService.settleMatch(alvo.id);
    expect(tally.bonus).toBe(1);
    expect((await User.findByPk(ana.id)).points).toBe(5 * 2 + 10);
    expect((await User.findByPk(bia.id)).points).toBe(0);

    // A mudança de ranking já inclui o bônus.
    const mudanca = await RankingChange.findOne({ where: { userId: ana.id, matchId: alvo.id } });
    expect(mudanca.pointsAfter).toBe(20);

    await settlementService.settleMatch(alvo.id);
    expect((await User.findByPk(ana.id)).points).toBe(20);
    expect(await UserReward.count({ where: { ruleCode: 'daily_challenge' } })).toBe(1);

    const visao = await challengeService.getToday({
      userId: ana.id,
      now: new Date(`${day}T00:00:01Z`),
    });
    expect(visao.challenge.bonusAwarded).toBe(10);
    expect(visao.challenge.myPrediction.status).toBe('won');
  });

  it('partida fora do desafio não paga bônus', async () => {
    const alvo = futuras[2];
    await palpitar(ana, { matchId: alvo.id, choice: 'home', stake: 5 });
    await encerrar(alvo, 3, 1);
    const tally = await settlementService.settleMatch(alvo.id);
    expect(tally.bonus).toBe(0);
    expect((await User.findByPk(ana.id)).points).toBe(10);
  });

  it('a rota responde mesmo sem login', async () => {
    const resposta = await request(app).get(`${API}/challenges/today`);
    expect(resposta.status).toBe(200);
    expect(resposta.body).toHaveProperty('challenge');
  });
});

describe('modo prática (RF79)', () => {
  beforeEach(async () => {
    await PracticePrediction.destroy({ where: {} });
  });

  it('lista partidas encerradas sem revelar o placar', async () => {
    const resposta = await request(app).get(`${API}/practice/matches?limit=5`).set(auth(ana));
    expect(resposta.status).toBe(200);
    expect(resposta.body.matches.length).toBeGreaterThan(0);
    expect(resposta.body.matches[0]).not.toHaveProperty('score');
    expect(resposta.body.matches[0]).not.toHaveProperty('homeGoals');
  });

  it('apura na hora e não toca pontos, orçamento nem ranking', async () => {
    const partida = encerradas[0];
    const vencedor =
      partida.homeGoals > partida.awayGoals
        ? 'home'
        : partida.homeGoals < partida.awayGoals
          ? 'away'
          : 'draw';

    const resposta = await request(app)
      .post(`${API}/practice/predictions`)
      .set(auth(ana))
      .send({
        matchId: partida.id,
        choice: vencedor,
        predictedScore: { home: partida.homeGoals, away: partida.awayGoals },
      });

    expect(resposta.status).toBe(201);
    expect(resposta.body.status).toBe('won');
    expect(resposta.body.exact).toBe(true);
    expect(resposta.body.pointsAwarded).toBe(50);

    expect((await User.findByPk(ana.id)).points).toBe(0);
    expect(await Prediction.count({ where: { userId: ana.id } })).toBe(0);
    const orcamento = await request(app).get(`${API}/predictions/budget`).set(auth(ana));
    expect(orcamento.body.used).toBe(0);

    const resumo = await request(app).get(`${API}/practice/me`).set(auth(ana));
    expect(resumo.body).toMatchObject({ total: 1, wins: 1, points: 50, hitRate: 100 });

    // A partida praticada sai da lista.
    const lista = await request(app).get(`${API}/practice/matches?limit=30`).set(auth(ana));
    expect(lista.body.matches.map((m) => m.id)).not.toContain(partida.id);
  });

  it('recusa partida repetida, partida não encerrada e placar incoerente', async () => {
    const partida = encerradas[1];
    const corpo = { matchId: partida.id, choice: 'draw' };
    expect(
      (await request(app).post(`${API}/practice/predictions`).set(auth(ana)).send(corpo)).status,
    ).toBe(201);
    expect(
      (await request(app).post(`${API}/practice/predictions`).set(auth(ana)).send(corpo)).status,
    ).toBe(409);

    const aberta = await request(app)
      .post(`${API}/practice/predictions`)
      .set(auth(ana))
      .send({ matchId: futuras[3].id, choice: 'home' });
    expect(aberta.status).toBe(422);

    const incoerente = await request(app)
      .post(`${API}/practice/predictions`)
      .set(auth(ana))
      .send({ matchId: encerradas[2].id, choice: 'home', predictedScore: { home: 0, away: 1 } });
    expect(incoerente.status).toBe(422);
  });
});

describe('sincronização (RF21) e integridade (RF73)', () => {
  beforeEach(async () => {
    await SyncItem.destroy({ where: {} });
  });

  const enviar = (sessao, corpo) => request(app).post(`${API}/sync`).set(auth(sessao)).send(corpo);

  it('o mais recente vence, o antigo volta como conflito com a versão do servidor', async () => {
    const primeiro = await enviar(ana, {
      items: [
        {
          namespace: 'viewed_matches',
          key: 'm1',
          value: { title: 'A x B' },
          updatedAt: '2026-11-29T10:00:00.000Z',
        },
      ],
    });
    expect(primeiro.status).toBe(200);
    expect(primeiro.body.applied).toHaveLength(1);

    const antigo = await enviar(ana, {
      items: [
        {
          namespace: 'viewed_matches',
          key: 'm1',
          value: { title: 'velho' },
          updatedAt: '2026-11-29T09:00:00.000Z',
        },
      ],
    });
    expect(antigo.body.applied).toHaveLength(0);
    expect(antigo.body.conflicts[0].value).toEqual({ title: 'A x B' });

    const novo = await enviar(ana, {
      items: [
        {
          namespace: 'viewed_matches',
          key: 'm1',
          value: { title: 'novo' },
          updatedAt: '2026-11-29T11:00:00.000Z',
        },
      ],
    });
    expect(novo.body.applied).toHaveLength(1);
  });

  it('devolve só o que mudou desde a última sincronização, e só do próprio usuário', async () => {
    const um = await enviar(ana, {
      items: [
        { namespace: 'viewed_matches', key: 'x', value: 1, updatedAt: new Date().toISOString() },
      ],
    });
    await enviar(bia, {
      items: [
        { namespace: 'viewed_matches', key: 'y', value: 2, updatedAt: new Date().toISOString() },
      ],
    });

    const tudo = await enviar(ana, {});
    expect(tudo.body.changes.map((c) => c.key)).toEqual(['x']);

    const desde = await enviar(ana, { since: um.body.serverTime });
    expect(desde.body.changes).toHaveLength(0);
  });

  it('exclusão se propaga como tombstone', async () => {
    const agora = Date.now();
    await enviar(ana, {
      items: [
        {
          namespace: 'notes',
          key: 'n',
          value: 'oi',
          updatedAt: new Date(agora - 1000).toISOString(),
        },
      ],
    });
    const apagado = await enviar(ana, {
      items: [
        { namespace: 'notes', key: 'n', deleted: true, updatedAt: new Date(agora).toISOString() },
      ],
    });
    expect(apagado.body.changes[0]).toMatchObject({ key: 'n', deleted: true, value: null });
  });

  it('relógio adiantado não vence para sempre', async () => {
    const futuro = new Date(Date.now() + 365 * 86400000).toISOString();
    await enviar(ana, {
      items: [{ namespace: 'notes', key: 'k', value: 'adiantado', updatedAt: futuro }],
    });
    const salvo = await SyncItem.findOne({ where: { itemKey: 'k' } });
    expect(salvo.clientUpdatedAt.getTime()).toBeLessThan(Date.now() + 6 * 60000);
  });

  it('checksum do servidor bate com o calculado sobre os mesmos itens', async () => {
    const items = [
      {
        namespace: 'viewed_matches',
        key: 'a',
        value: { t: 1 },
        updatedAt: '2026-11-29T10:00:00.000Z',
      },
      {
        namespace: 'viewed_matches',
        key: 'b',
        value: [1, 2],
        updatedAt: '2026-11-29T10:05:00.000Z',
      },
    ];
    await enviar(ana, { items });
    const resposta = await request(app)
      .get(`${API}/sync/checksum?namespace=viewed_matches`)
      .set(auth(ana));
    expect(resposta.status).toBe(200);
    expect(resposta.body.count).toBe(2);
    expect(resposta.body.checksum).toBe(checksumOf(items));
  });

  it('valida namespace e quantidade', async () => {
    const ruim = await enviar(ana, {
      items: [{ namespace: 'Com Espaço', key: 'a', value: 1, updatedAt: new Date().toISOString() }],
    });
    expect(ruim.status).toBe(422);
  });
});

describe('estádios e clima (RF15)', () => {
  it('sincronização sem coordenadas não apaga as que a geocodificação achou', async () => {
    const venue = await Venue.create({ externalId: 'fd-venue:teste', name: 'Estádio Teste' });
    await venue.update({ latitude: -23.5, longitude: -46.6, city: 'São Paulo' });

    const catalogo = {
      source: 'local',
      leagues: [],
      venues: [
        {
          externalId: 'fd-venue:teste',
          name: 'Estádio Teste',
          city: null,
          capacity: null,
          latitude: null,
          longitude: null,
          openedYear: null,
          address: 'Rua X 1, Centro São Paulo, SP 01000-000',
          countryCode: 'BR',
        },
      ],
      teams: [],
      players: [],
      referees: [],
      matches: [],
      injuries: [],
      statistics: [],
    };
    await ingestionService.syncAll({
      engine: { primary: null, getCatalog: async () => catalogo },
      geocode: false,
    });

    await venue.reload();
    expect(Number(venue.latitude)).toBe(-23.5);
    expect(venue.address).toContain('São Paulo');
  });

  it('geocodifica estádio sem coordenada a partir do endereço', async () => {
    await Venue.create({
      externalId: 'fd-venue:geo',
      name: 'Arena Geo',
      address: 'Avenida Nazaré, 962, Bairro Nazaré Belém, PA 66035-170',
      countryCode: 'BR',
    });
    const fetchJson = jest.fn(async (url) => {
      const name = new URL(url).searchParams.get('name');
      if (name !== 'Belém') return {};
      return {
        results: [
          {
            name: 'Belém',
            latitude: -1.45583,
            longitude: -48.50444,
            feature_code: 'PPLA',
            country_code: 'BR',
            population: 1499641,
          },
        ],
      };
    });

    const resultado = await geocodeMissingVenues({ fetchJson });
    expect(resultado.geocoded).toBeGreaterThanOrEqual(1);
    const venue = await Venue.findOne({ where: { externalId: 'fd-venue:geo' } });
    expect(Number(venue.latitude)).toBeCloseTo(-1.45583);
    expect(venue.city).toBe('Belém');
  });
});
