'use strict';

const { Op } = require('sequelize');
const request = require('supertest');

const { createApp } = require('../../src/app');
const {
  sequelize,
  Match,
  Team,
  User,
  DeviceToken,
  FavoriteMatch,
  Notification,
  NotificationPreference,
  MatchWatchState,
  Prediction,
  WatchedTeam,
} = require('../../src/models');
const ingestionService = require('../../src/services/ingestionService');
const notificationEngine = require('../../src/services/notificationEngine');
const { setPushProvider } = require('../../src/providers/push');
const LogPushProvider = require('../../src/providers/push/LogPushProvider');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let ana;
let bia;
let admin;
let futuras;
let push;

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
const em = (minutos) => new Date(Date.now() + minutos * 60000);
const TOKEN_ANA = 'fcm-token-da-ana-0000000001';

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();
  ana = await registrar('ananotif');
  bia = await registrar('bianotif');
  admin = await registrar('carlanotif');
  await User.update({ role: 'admin' }, { where: { id: admin.id } });
  futuras = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: em(24 * 60 * 2) } },
    order: [['kickoffAt', 'ASC']],
    limit: 6,
  });
});

afterAll(async () => {
  setPushProvider(null);
  await sequelize.close();
});

beforeEach(async () => {
  push = new LogPushProvider();
  setPushProvider(push);
  await Notification.destroy({ where: {} });
  await MatchWatchState.destroy({ where: {} });
  await FavoriteMatch.destroy({ where: {} });
  await WatchedTeam.destroy({ where: {} });
  await NotificationPreference.destroy({ where: {} });
  await DeviceToken.destroy({ where: {} });
  await Prediction.destroy({ where: {} });
});

describe('aparelhos (B067)', () => {
  it('registra, reatribui ao trocar de conta e remove', async () => {
    const primeiro = await request(app)
      .post(`${API}/devices`)
      .set(auth(ana))
      .send({ token: TOKEN_ANA, provider: 'fcm' });
    expect(primeiro.status).toBe(201);

    // Mesmo celular, outra pessoa entrou: o push passa a ser só dela.
    await request(app).post(`${API}/devices`).set(auth(bia)).send({ token: TOKEN_ANA });
    const dono = await DeviceToken.findOne({ where: { token: TOKEN_ANA } });
    expect(dono.userId).toBe(bia.id);
    expect(await DeviceToken.count()).toBe(1);

    const removido = await request(app)
      .delete(`${API}/devices`)
      .set(auth(bia))
      .send({ token: TOKEN_ANA });
    expect(removido.body.removed).toBe(true);
  });

  it('exige sessão', async () => {
    const resposta = await request(app).post(`${API}/devices`).send({ token: TOKEN_ANA });
    expect(resposta.status).toBe(401);
  });
});

describe('favoritos sincronizados (RF38)', () => {
  it('favorita, lista e sincroniza remoções por `since`', async () => {
    const [a, b] = futuras;
    await request(app).post(`${API}/favorites/matches/${a.id}`).set(auth(ana)).expect(200);
    await request(app).post(`${API}/favorites/matches/${b.id}`).set(auth(ana)).expect(200);

    // Aparelho 2 baixa tudo.
    const inicial = await request(app).get(`${API}/favorites/matches`).set(auth(ana));
    expect(inicial.body.favorites.map((f) => f.matchId).sort()).toEqual([a.id, b.id].sort());
    const { syncedAt } = inicial.body;

    // Aparelho 1 remove uma; aparelho 2 pede só o que mudou.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await request(app).delete(`${API}/favorites/matches/${a.id}`).set(auth(ana)).expect(200);
    const delta = await request(app)
      .get(`${API}/favorites/matches`)
      .query({ since: syncedAt })
      .set(auth(ana));
    expect(delta.body.favorites).toHaveLength(1);
    expect(delta.body.favorites[0]).toMatchObject({ matchId: a.id, removed: true });

    // Favoritar de novo reativa a mesma linha.
    await request(app).post(`${API}/favorites/matches/${a.id}`).set(auth(ana));
    const estado = await request(app).get(`${API}/favorites/matches/${a.id}`).set(auth(ana));
    expect(estado.body.favorite).toBe(true);
    expect(await FavoriteMatch.count({ where: { userId: ana.id } })).toBe(2);
  });

  it('favoritos de uma pessoa não aparecem para outra', async () => {
    await request(app).post(`${API}/favorites/matches/${futuras[0].id}`).set(auth(ana));
    const daBia = await request(app).get(`${API}/favorites/matches`).set(auth(bia));
    expect(daBia.body.favorites).toEqual([]);
  });

  it('partida inexistente é 404', async () => {
    const resposta = await request(app)
      .post(`${API}/favorites/matches/00000000-0000-4000-8000-000000000000`)
      .set(auth(ana));
    expect(resposta.status).toBe(404);
  });
});

describe('times observados (RF69)', () => {
  it('observa e deixa de observar', async () => {
    const team = await Team.findOne();
    await request(app).post(`${API}/watchlist/teams/${team.id}`).set(auth(ana)).expect(200);
    await request(app).post(`${API}/watchlist/teams/${team.id}`).set(auth(ana)).expect(200);
    const lista = await request(app).get(`${API}/watchlist/teams`).set(auth(ana));
    expect(lista.body.teams.map((t) => t.id)).toEqual([team.id]);
    await request(app).delete(`${API}/watchlist/teams/${team.id}`).set(auth(ana)).expect(200);
    expect(await WatchedTeam.count()).toBe(0);
  });
});

describe('preferências e não perturbe (RF20, RF78, RF82)', () => {
  it('liga e desliga tipos e sons', async () => {
    const resposta = await request(app)
      .patch(`${API}/notifications/preferences`)
      .set(auth(ana))
      .send({ types: { score: false }, sounds: { kickoff: false } });
    expect(resposta.status).toBe(200);
    expect(resposta.body.types.score).toBe(false);
    expect(resposta.body.types.reminder).toBe(true);
    expect(resposta.body.sounds.kickoff).toBe(false);
  });

  it('recusa tipo desconhecido', async () => {
    const resposta = await request(app)
      .patch(`${API}/notifications/preferences`)
      .set(auth(ana))
      .send({ types: { qualquer: true } });
    expect(resposta.status).toBe(422);
  });

  it('não perturbe por 1 hora e desligado', async () => {
    const ligado = await request(app)
      .post(`${API}/notifications/dnd`)
      .set(auth(ana))
      .send({ duration: '1h' });
    expect(ligado.body.dndActive).toBe(true);
    const minutos = (new Date(ligado.body.dndUntil).getTime() - Date.now()) / 60000;
    expect(minutos).toBeGreaterThan(58);
    expect(minutos).toBeLessThanOrEqual(60);

    const desligado = await request(app)
      .post(`${API}/notifications/dnd`)
      .set(auth(ana))
      .send({ duration: 'off' });
    expect(desligado.body.dndActive).toBe(false);
  });
});

describe('motor de notificações (B067)', () => {
  /** Leva a partida para daqui a `minutos`, como faria a ingestão. */
  const remarcar = (match, minutos, extra = {}) =>
    Match.update({ kickoffAt: em(minutos), ...extra }, { where: { id: match.id } });

  it('lembrete de 1 hora chega por push uma vez só', async () => {
    const partida = futuras[0];
    await request(app).post(`${API}/devices`).set(auth(ana)).send({ token: TOKEN_ANA });
    await request(app).post(`${API}/favorites/matches/${partida.id}`).set(auth(ana));
    await remarcar(partida, 40);

    const primeira = await notificationEngine.run();
    expect(primeira.delivered).toBe(1);
    expect(push.sent).toHaveLength(1);
    expect(push.sent[0]).toMatchObject({ tokens: [TOKEN_ANA], channelId: 'lembrete' });
    expect(push.sent[0].data.matchId).toBe(partida.id);

    const segunda = await notificationEngine.run();
    expect(segunda.delivered).toBe(0);
    expect(push.sent).toHaveLength(1);
    expect(await Notification.count({ where: { userId: ana.id } })).toBe(1);
  });

  it('não perturbe guarda na caixa sem push; tipo desligado nem guarda', async () => {
    const partida = futuras[1];
    await request(app).post(`${API}/devices`).set(auth(ana)).send({ token: TOKEN_ANA });
    await request(app).post(`${API}/favorites/matches/${partida.id}`).set(auth(ana));
    await request(app).post(`${API}/favorites/matches/${partida.id}`).set(auth(bia));
    await request(app).post(`${API}/notifications/dnd`).set(auth(ana)).send({ duration: '1d' });
    await request(app)
      .patch(`${API}/notifications/preferences`)
      .set(auth(bia))
      .send({ types: { reminder: false } });
    await remarcar(partida, 30);

    await notificationEngine.run();
    expect(push.sent).toEqual([]);
    const daAna = await Notification.findAll({ where: { userId: ana.id } });
    expect(daAna.map((n) => n.delivery)).toEqual(['suppressed']);
    expect(await Notification.count({ where: { userId: bia.id } })).toBe(0);
  });

  it('mudança de placar avisa quem palpitou, com o som de gol', async () => {
    const partida = futuras[2];
    await remarcar(partida, 600);
    const palpite = await request(app)
      .post(`${API}/predictions`)
      .set(auth(bia))
      .send({ matchId: partida.id, choice: 'home', stake: 3 });
    expect(palpite.status).toBe(201);
    await request(app).post(`${API}/devices`).set(auth(bia)).send({ token: 'fcm-token-bia-0001' });

    await notificationEngine.run(); // primeira passada só grava o estado
    await Match.update(
      { status: 'live', kickoffAt: em(-20), homeGoals: 1, awayGoals: 0, minute: 20 },
      { where: { id: partida.id } },
    );
    await notificationEngine.run();

    const placar = await Notification.findOne({ where: { userId: bia.id, type: 'score' } });
    expect(placar.body).toMatch(/1 x 0/);
    expect(push.sent.find((m) => m.data.type === 'score').channelId).toBe('gol');
  });

  it('mudança de horário avisa o palpite pendente (RF29)', async () => {
    const partida = futuras[3];
    await remarcar(partida, 600);
    await request(app)
      .post(`${API}/predictions`)
      .set(auth(ana))
      .send({ matchId: partida.id, choice: 'draw', stake: 2 });

    await notificationEngine.run();
    await remarcar(partida, 900);
    await notificationEngine.run();

    const aviso = await Notification.findOne({ where: { userId: ana.id, type: 'schedule' } });
    expect(aviso).not.toBeNull();
    expect(aviso.data.risk).toBe('moved');
  });

  it('time observado avisa do jogo nas próximas 24 horas (RF69)', async () => {
    const partida = futuras[4];
    await remarcar(partida, 20 * 60);
    await request(app).post(`${API}/watchlist/teams/${partida.homeTeamId}`).set(auth(bia));
    await notificationEngine.run();
    // Outros testes trouxeram partidas para perto; conta só a deste jogo.
    expect(
      await Notification.count({
        where: { userId: bia.id, type: 'team_match', matchId: partida.id },
      }),
    ).toBe(1);
  });

  it('apaga o token que o FCM recusou', async () => {
    const partida = futuras[5];
    await request(app).post(`${API}/devices`).set(auth(ana)).send({ token: TOKEN_ANA });
    await request(app).post(`${API}/favorites/matches/${partida.id}`).set(auth(ana));
    await remarcar(partida, 30);
    setPushProvider({
      name: 'recusa',
      send: async ({ tokens }) => ({ delivered: 0, invalidTokens: tokens }),
    });

    await notificationEngine.run();
    expect(await DeviceToken.count({ where: { token: TOKEN_ANA } })).toBe(0);
    const aviso = await Notification.findOne({ where: { userId: ana.id } });
    expect(aviso.delivery).toBe('failed');
  });

  it('só admin roda o motor pela API', async () => {
    await request(app).post(`${API}/admin/notifications/run`).set(auth(ana)).expect(403);
    const resposta = await request(app).post(`${API}/admin/notifications/run`).set(auth(admin));
    expect(resposta.status).toBe(200);
    expect(resposta.body).toHaveProperty('delivered');
  });
});

describe('caixa de notificações', () => {
  it('lista, conta não lidas e marca como lidas', async () => {
    await request(app).post(`${API}/notifications/test`).set(auth(ana)).expect(201);
    await request(app).post(`${API}/notifications/test`).set(auth(ana)).expect(201);

    const lista = await request(app).get(`${API}/notifications`).set(auth(ana));
    expect(lista.body.notifications).toHaveLength(2);
    expect(lista.body.unreadCount).toBe(2);

    const [primeira] = lista.body.notifications;
    const lida = await request(app)
      .post(`${API}/notifications/${primeira.id}/read`)
      .set(auth(ana));
    expect(lida.body.read).toBe(true);

    const naoLidas = await request(app)
      .get(`${API}/notifications`)
      .query({ unread: 'true' })
      .set(auth(ana));
    expect(naoLidas.body.notifications).toHaveLength(1);

    await request(app).post(`${API}/notifications/read-all`).set(auth(ana));
    const depois = await request(app).get(`${API}/notifications`).set(auth(ana));
    expect(depois.body.unreadCount).toBe(0);
  });

  it('ninguém lê a notificação de outra pessoa', async () => {
    const criada = await request(app).post(`${API}/notifications/test`).set(auth(ana));
    const resposta = await request(app)
      .post(`${API}/notifications/${criada.body.id}/read`)
      .set(auth(bia));
    expect(resposta.status).toBe(404);
  });
});
