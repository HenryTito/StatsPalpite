'use strict';

const { Op } = require('sequelize');
const request = require('supertest');

const { createApp } = require('../../src/app');
const { sequelize, Match, Prediction } = require('../../src/models');
const ingestionService = require('../../src/services/ingestionService');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let session;
let outraSessao;
let partidaFutura;
let partidaEncerrada;

/** Cria uma conta e devolve a sessão. */
async function registrar(sufixo) {
  const resposta = await request(app)
    .post(`${API}/auth/register`)
    .send({
      email: `palpite${sufixo}@statspalpite.app`,
      username: `palpite${sufixo}`,
      password: 'Palpite123',
      passwordConfirmation: 'Palpite123',
      birthDate: '1995-05-05',
    });
  return resposta.body;
}

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();

  session = await registrar('um');
  outraSessao = await registrar('dois');

  partidaFutura = await Match.findOne({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: new Date() } },
  });
  partidaEncerrada = await Match.findOne({ where: { status: 'finished' } });
});

afterAll(async () => {
  await sequelize.close();
});

beforeEach(async () => {
  await Prediction.destroy({ where: {} });
});

/** Envia um palpite autenticado. */
function palpitar(corpo, token = session.accessToken) {
  return request(app)
    .post(`${API}/predictions`)
    .set('Authorization', `Bearer ${token}`)
    .send(corpo);
}

describe('POST /predictions (RF08)', () => {
  it('registra o palpite e devolve a partida escolhida', async () => {
    const resposta = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });

    expect(resposta.status).toBe(201);
    expect(resposta.body.choice).toBe('home');
    expect(resposta.body.stake).toBe(5);
    expect(resposta.body.status).toBe('pending');
    // O palpite precisa vir amarrado à partida certa, não a uma fixa.
    expect(resposta.body.match.id).toBe(partidaFutura.id);
    expect(resposta.body.match.homeTeam).toEqual(expect.any(String));
  });

  it('guarda a justificativa quando enviada', async () => {
    const resposta = await palpitar({
      matchId: partidaFutura.id,
      choice: 'draw',
      stake: 3,
      justification: 'Os dois vêm de desgaste na semana.',
    });

    expect(resposta.status).toBe(201);
    expect(resposta.body.justification).toBe('Os dois vêm de desgaste na semana.');
  });

  it('exige autenticação', async () => {
    const resposta = await request(app)
      .post(`${API}/predictions`)
      .send({ matchId: partidaFutura.id, choice: 'home', stake: 5 });

    expect(resposta.status).toBe(401);
  });

  it('recusa um segundo palpite na mesma partida', async () => {
    await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });
    const repetido = await palpitar({ matchId: partidaFutura.id, choice: 'away', stake: 2 });

    expect(repetido.status).toBe(409);
    expect(repetido.body.error.code).toBe('ALREADY_PREDICTED');
  });

  it('permite que outro usuário palpite na mesma partida', async () => {
    await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });
    const outro = await palpitar(
      { matchId: partidaFutura.id, choice: 'away', stake: 4 },
      outraSessao.accessToken,
    );

    expect(outro.status).toBe(201);
  });

  it.each([0, -3, 11, 999])('recusa aposta de %i pontos', async (stake) => {
    const resposta = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake });
    expect(resposta.status).toBe(422);
  });

  it.each([1, 5, 10])('aceita aposta de %i pontos', async (stake) => {
    const resposta = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake });
    expect(resposta.status).toBe(201);
  });

  it('recusa palpite em partida encerrada', async () => {
    const resposta = await palpitar({ matchId: partidaEncerrada.id, choice: 'home', stake: 5 });

    expect(resposta.status).toBe(422);
    expect(resposta.body.error.code).toBe('MATCH_CLOSED');
  });

  it('recusa palpite em partida ao vivo com o código de partida iniciada', async () => {
    const partida = await Match.findOne({
      where: { status: 'scheduled', id: { [Op.ne]: partidaFutura.id } },
    });
    await partida.update({ status: 'live' });

    try {
      const resposta = await palpitar({ matchId: partida.id, choice: 'home', stake: 5 });

      expect(resposta.status).toBe(422);
      expect(resposta.body.error.code).toBe('MATCH_STARTED');
    } finally {
      await partida.update({ status: 'scheduled' });
    }
  });

  it('recusa partida inexistente', async () => {
    const resposta = await palpitar({
      matchId: '00000000-0000-4000-8000-000000000000',
      choice: 'home',
      stake: 5,
    });
    expect(resposta.status).toBe(404);
  });

  it('recusa escolha fora das três opções', async () => {
    const resposta = await palpitar({ matchId: partidaFutura.id, choice: 'talvez', stake: 5 });
    expect(resposta.status).toBe(422);
  });

  it('recusa justificativa longa demais', async () => {
    const resposta = await palpitar({
      matchId: partidaFutura.id,
      choice: 'home',
      stake: 5,
      justification: 'a'.repeat(501),
    });
    expect(resposta.status).toBe(422);
  });

  it('resiste a dois envios simultâneos do mesmo usuário', async () => {
    const [um, dois] = await Promise.all([
      palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 }),
      palpitar({ matchId: partidaFutura.id, choice: 'away', stake: 5 }),
    ]);

    const criados = [um, dois].filter((r) => r.status === 201);
    expect(criados).toHaveLength(1);
    expect(await Prediction.count()).toBe(1);
  });
});

describe('GET /predictions/me (RF11)', () => {
  it('lista os palpites do usuário com a partida de cada um', async () => {
    await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 7 });

    const resposta = await request(app)
      .get(`${API}/predictions/me`)
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(resposta.status).toBe(200);
    expect(resposta.body.total).toBe(1);
    expect(resposta.body.predictions[0].match.id).toBe(partidaFutura.id);
  });

  it('não mostra palpites de outro usuário', async () => {
    await palpitar(
      { matchId: partidaFutura.id, choice: 'home', stake: 5 },
      outraSessao.accessToken,
    );

    const resposta = await request(app)
      .get(`${API}/predictions/me`)
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(resposta.body.total).toBe(0);
  });

  it('filtra por pendentes', async () => {
    await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });

    const resposta = await request(app)
      .get(`${API}/predictions/me`)
      .query({ status: 'pending' })
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(resposta.body.total).toBe(1);
    resposta.body.predictions.forEach((p) => expect(p.status).toBe('pending'));
  });

  it('exige autenticação', async () => {
    expect((await request(app).get(`${API}/predictions/me`)).status).toBe(401);
  });
});

describe('POST /predictions/:id/cancel (RF41)', () => {
  it('cancela antes do início da partida', async () => {
    const criado = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });

    const resposta = await request(app)
      .post(`${API}/predictions/${criado.body.id}/cancel`)
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(resposta.status).toBe(200);
    expect(resposta.body.status).toBe('cancelled');
  });

  it('recusa cancelar duas vezes', async () => {
    const criado = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });
    const rota = `${API}/predictions/${criado.body.id}/cancel`;

    await request(app).post(rota).set('Authorization', `Bearer ${session.accessToken}`);
    const repetido = await request(app)
      .post(rota)
      .set('Authorization', `Bearer ${session.accessToken}`);

    expect(repetido.status).toBe(422);
    expect(repetido.body.error.code).toBe('NOT_CANCELLABLE');
  });

  it('não deixa cancelar o palpite de outra pessoa', async () => {
    const criado = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });

    const resposta = await request(app)
      .post(`${API}/predictions/${criado.body.id}/cancel`)
      .set('Authorization', `Bearer ${outraSessao.accessToken}`);

    expect(resposta.status).toBe(404);
  });

  it('depois de cancelar, permite palpitar de novo na mesma partida', async () => {
    const criado = await palpitar({ matchId: partidaFutura.id, choice: 'home', stake: 5 });
    await request(app)
      .post(`${API}/predictions/${criado.body.id}/cancel`)
      .set('Authorization', `Bearer ${session.accessToken}`);

    const novo = await palpitar({ matchId: partidaFutura.id, choice: 'away', stake: 3 });
    expect(novo.status).toBe(201);
    expect(novo.body.id).toBe(criado.body.id);
    expect(novo.body.status).toBe('pending');
    expect(novo.body.choice).toBe('away');
    expect(novo.body.stake).toBe(3);

    const duplicado = await palpitar({ matchId: partidaFutura.id, choice: 'draw', stake: 2 });
    expect(duplicado.status).toBe(409);
  });
});
