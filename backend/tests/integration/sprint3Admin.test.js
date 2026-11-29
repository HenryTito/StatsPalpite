'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const https = require('https');
const os = require('os');
const path = require('path');

const { Op } = require('sequelize');
const request = require('supertest');

const { createApp } = require('../../src/app');
const {
  sequelize,
  AuditLog,
  ContentFlag,
  League,
  Match,
  Prediction,
  RankingChange,
  ResultCorrection,
  User,
} = require('../../src/models');
const ingestionService = require('../../src/services/ingestionService');
const settlementService = require('../../src/services/settlementService');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let ana;
let bia;
let caio;
let davi;
let admin;
let futuras;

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

/** A auditoria grava depois da resposta; espera o registro aparecer. */
async function esperarAuditoria(action) {
  for (let tentativa = 0; tentativa < 40; tentativa += 1) {
    const row = await AuditLog.findOne({ where: { action } });
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return null;
}

/** Leva a partida para o passado, como se o jogo já tivesse acontecido. */
async function moverParaOPassado(match) {
  await Match.update(
    { kickoffAt: new Date(Date.now() - 3 * 3600000) },
    { where: { id: match.id } },
  );
}

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();

  ana = await registrar('anatres');
  bia = await registrar('biatres');
  caio = await registrar('caiotres');
  davi = await registrar('davitres');
  admin = await registrar('elatres');
  await User.update({ role: 'admin' }, { where: { id: admin.id } });

  futuras = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: new Date() } },
    order: [['kickoffAt', 'ASC']],
    limit: 12,
  });
});

afterAll(async () => {
  await sequelize.close();
});

describe('CRUD genérico do admin (B087, RF14)', () => {
  it('exige papel de administrador', async () => {
    const semToken = await request(app).get(`${API}/admin/resources`);
    expect(semToken.status).toBe(401);
    const comum = await request(app).get(`${API}/admin/resources`).set(auth(ana));
    expect(comum.status).toBe(403);
    expect(comum.body.error.code).toBe('FORBIDDEN_ROLE');
  });

  it('lista os recursos e descreve os campos a partir do model', async () => {
    const lista = await request(app).get(`${API}/admin/resources`).set(auth(admin));
    expect(lista.status).toBe(200);
    expect(lista.body.resources.map((r) => r.name)).toEqual(
      expect.arrayContaining(['leagues', 'teams', 'matches', 'venues', 'referees', 'players']),
    );

    const schema = await request(app)
      .get(`${API}/admin/resources/matches/schema`)
      .set(auth(admin));
    const status = schema.body.fields.find((field) => field.name === 'status');
    expect(status).toMatchObject({ type: 'enum', values: ['scheduled', 'postponed', 'cancelled'] });
    const home = schema.body.fields.find((field) => field.name === 'homeTeamId');
    expect(home).toMatchObject({ type: 'uuid', required: true, reference: 'teams' });
    const nome = (await request(app).get(`${API}/admin/resources/teams/schema`).set(auth(admin)))
      .body.fields.find((field) => field.name === 'name');
    expect(nome).toMatchObject({ type: 'string', required: true, maxLength: 120 });
  });

  it('recurso desconhecido é 404', async () => {
    const resposta = await request(app).get(`${API}/admin/resources/users`).set(auth(admin));
    expect(resposta.status).toBe(404);
  });

  it('cria, busca, edita e apaga uma liga', async () => {
    const criada = await request(app)
      .post(`${API}/admin/resources/leagues`)
      .set(auth(admin))
      .send({ name: 'Copa do Bairro', country: 'Brasil', season: 2026 });
    expect(criada.status).toBe(201);
    expect(criada.body._title).toBe('Copa do Bairro');

    const busca = await request(app)
      .get(`${API}/admin/resources/leagues`)
      .query({ q: 'bairro' })
      .set(auth(admin));
    expect(busca.body.items.map((item) => item.id)).toContain(criada.body.id);

    const editada = await request(app)
      .patch(`${API}/admin/resources/leagues/${criada.body.id}`)
      .set(auth(admin))
      .send({ season: 2027 });
    expect(editada.status).toBe(200);
    expect(editada.body.season).toBe(2027);

    const apagada = await request(app)
      .delete(`${API}/admin/resources/leagues/${criada.body.id}`)
      .set(auth(admin));
    expect(apagada.status).toBe(200);
    expect(await League.findByPk(criada.body.id)).toBeNull();
  });

  it('valida pelo model: obrigatório, tamanho, tipo e campo não editável', async () => {
    const semNome = await request(app)
      .post(`${API}/admin/resources/leagues`)
      .set(auth(admin))
      .send({ country: 'Brasil', season: 2026 });
    expect(semNome.status).toBe(422);
    expect(semNome.body.error.details.map((d) => d.field)).toContain('name');

    const longo = await request(app)
      .post(`${API}/admin/resources/teams`)
      .set(auth(admin))
      .send({ name: 'x'.repeat(121) });
    expect(longo.status).toBe(422);

    const naoEditavel = await request(app)
      .patch(`${API}/admin/resources/teams/${futuras[0].homeTeamId}`)
      .set(auth(admin))
      .send({ externalId: 'hack' });
    expect(naoEditavel.status).toBe(422);
  });

  it('não apaga time em uso e não aceita partida de um time contra ele mesmo', async () => {
    const emUso = await request(app)
      .delete(`${API}/admin/resources/teams/${futuras[0].homeTeamId}`)
      .set(auth(admin));
    expect(emUso.status).toBe(409);
    expect(emUso.body.error.code).toBe('RESOURCE_IN_USE');

    const mesmoTime = await request(app)
      .patch(`${API}/admin/resources/matches/${futuras[0].id}`)
      .set(auth(admin))
      .send({ awayTeamId: futuras[0].homeTeamId });
    expect(mesmoTime.status).toBe(422);
    expect(mesmoTime.body.error.code).toBe('SAME_TEAMS');
  });

  it('"encerrada" não entra pelo cadastro: só pela correção de resultado', async () => {
    const resposta = await request(app)
      .patch(`${API}/admin/resources/matches/${futuras[0].id}`)
      .set(auth(admin))
      .send({ status: 'finished' });
    expect(resposta.status).toBe(422);
  });

  it('cancelar a partida pelo painel cancela os palpites pendentes', async () => {
    const partida = futuras[10];
    const palpite = await palpitar(bia, { matchId: partida.id, choice: 'home', stake: 2 });
    expect(palpite.status).toBe(201);

    const apagar = await request(app)
      .delete(`${API}/admin/resources/matches/${partida.id}`)
      .set(auth(admin));
    expect(apagar.status).toBe(409);
    expect(apagar.body.error.code).toBe('MATCH_HAS_PREDICTIONS');

    const cancelar = await request(app)
      .patch(`${API}/admin/resources/matches/${partida.id}`)
      .set(auth(admin))
      .send({ status: 'cancelled' });
    expect(cancelar.status).toBe(200);
    expect((await Prediction.findByPk(palpite.body.id)).status).toBe('cancelled');
  });

  it('toda escrita do painel entra na auditoria', async () => {
    const registro = await esperarAuditoria('admin.resource.update');
    expect(registro).not.toBeNull();
    expect(registro.userId).toBe(admin.id);
    expect(registro.resource).toMatch(/^(leagues|teams|matches):/);
  });
});

describe('correção de resultado (RF14)', () => {
  let partida;
  let palpiteAna;
  let palpiteBia;

  beforeAll(async () => {
    await RankingChange.destroy({ where: {} });
    partida = futuras[1];
    palpiteAna = (
      await palpitar(ana, {
        matchId: partida.id,
        choice: 'home',
        stake: 4,
        predictedScore: { home: 2, away: 1 },
      })
    ).body;
    palpiteBia = (await palpitar(bia, { matchId: partida.id, choice: 'away', stake: 5 })).body;

    // A fonte publica 0 x 1 e a apuração paga a Bia.
    await moverParaOPassado(partida);
    await Match.update(
      { status: 'finished', homeGoals: 0, awayGoals: 1 },
      { where: { id: partida.id } },
    );
    await settlementService.settleMatch(partida.id);
  });

  it('reapura os palpites e move só a diferença de pontos', async () => {
    const antes = await User.findAll({ where: { id: [ana.id, bia.id] } });
    const pontos = Object.fromEntries(antes.map((user) => [user.id, user.points]));

    const resposta = await request(app)
      .post(`${API}/admin/matches/${partida.id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 2, awayGoals: 1, reason: 'Gol anulado pelo VAR foi validado depois' });
    expect(resposta.status).toBe(200);
    expect(resposta.body).toMatchObject({ changed: true, rescored: 2, newlySettled: 0 });

    // Ana acertou o placar exato (5 x 4 = 20); Bia perde os 10 que tinha ganhado.
    expect((await Prediction.findByPk(palpiteAna.id)).toJSON()).toMatchObject({
      status: 'won',
      pointsAwarded: 20,
    });
    expect((await Prediction.findByPk(palpiteBia.id)).toJSON()).toMatchObject({
      status: 'lost',
      pointsAwarded: 0,
    });
    const depois = await User.findAll({ where: { id: [ana.id, bia.id] } });
    const novos = Object.fromEntries(depois.map((user) => [user.id, user.points]));
    expect(novos[ana.id] - pontos[ana.id]).toBe(20);
    expect(novos[bia.id] - pontos[bia.id]).toBe(-10);

    // RF84: a mudança de posição também fica registrada.
    expect(await RankingChange.count({ where: { matchId: partida.id, userId: ana.id } })).toBe(2);

    const registro = await ResultCorrection.findOne({ where: { matchId: partida.id } });
    expect(registro.toJSON()).toMatchObject({
      previousHomeGoals: 0,
      previousAwayGoals: 1,
      homeGoals: 2,
      awayGoals: 1,
      correctedBy: admin.id,
    });
  });

  it('repetir a mesma correção não credita nada de novo', async () => {
    const antes = (await User.findByPk(ana.id)).points;
    const resposta = await request(app)
      .post(`${API}/admin/matches/${partida.id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 2, awayGoals: 1, reason: 'Clique duplo no painel' });
    expect(resposta.status).toBe(200);
    expect(resposta.body.changed).toBe(false);
    expect((await User.findByPk(ana.id)).points).toBe(antes);
    expect(await ResultCorrection.count({ where: { matchId: partida.id } })).toBe(1);
  });

  it('voltar ao placar original devolve exatamente o estado anterior', async () => {
    const resposta = await request(app)
      .post(`${API}/admin/matches/${partida.id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 0, awayGoals: 1, reason: 'A primeira súmula estava certa' });
    expect(resposta.body.changed).toBe(true);
    expect((await Prediction.findByPk(palpiteAna.id)).pointsAwarded).toBe(0);
    expect((await Prediction.findByPk(palpiteBia.id)).pointsAwarded).toBe(10);

    const historico = await request(app)
      .get(`${API}/admin/matches/${partida.id}/corrections`)
      .set(auth(admin));
    expect(historico.body.corrections).toHaveLength(2);
    expect(historico.body.corrections[0].admin).toBe('elatres');
  });

  it('encerrar pela primeira vez apura os pendentes pela via normal', async () => {
    const outra = futuras[2];
    const palpite = (await palpitar(caio, { matchId: outra.id, choice: 'draw', stake: 3 })).body;
    await moverParaOPassado(outra);

    const resposta = await request(app)
      .post(`${API}/admin/matches/${outra.id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 1, awayGoals: 1, reason: 'Fonte fora do ar; súmula oficial' });
    expect(resposta.body).toMatchObject({ changed: true, rescored: 0, newlySettled: 1 });
    expect((await Prediction.findByPk(palpite.id)).toJSON()).toMatchObject({
      status: 'won',
      pointsAwarded: 6,
    });
  });

  it('recusa partida que ainda não começou e motivo vazio', async () => {
    const futura = await request(app)
      .post(`${API}/admin/matches/${futuras[3].id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 1, awayGoals: 0, reason: 'Tentativa adiantada' });
    expect(futura.status).toBe(422);
    expect(futura.body.error.code).toBe('MATCH_NOT_STARTED');

    const semMotivo = await request(app)
      .post(`${API}/admin/matches/${partida.id}/result`)
      .set(auth(admin))
      .send({ homeGoals: 1, awayGoals: 0, reason: '' });
    expect(semMotivo.status).toBe(422);
  });
});

describe('log de auditoria (RF25)', () => {
  it('admin filtra por ação e por usuário', async () => {
    await esperarAuditoria('admin.match.correct_result');
    const porAcao = await request(app)
      .get(`${API}/admin/audit`)
      .query({ action: 'admin.match' })
      .set(auth(admin));
    expect(porAcao.status).toBe(200);
    expect(porAcao.body.items.length).toBeGreaterThan(0);
    expect(porAcao.body.items.every((item) => item.action.startsWith('admin.match'))).toBe(true);
    expect(porAcao.body.items[0].user.username).toBe('elatres');

    await esperarAuditoria('prediction.create');
    const porUsuario = await request(app)
      .get(`${API}/admin/audit`)
      .query({ username: 'caiotres' })
      .set(auth(admin));
    expect(porUsuario.body.items.map((item) => item.action)).toContain('prediction.create');
  });

  it('usuário comum não consulta a auditoria', async () => {
    const resposta = await request(app).get(`${API}/admin/audit`).set(auth(ana));
    expect(resposta.status).toBe(403);
  });
});

describe('moderação colaborativa (RF85)', () => {
  let palpite;

  beforeAll(async () => {
    palpite = (
      await palpitar(ana, {
        matchId: futuras[4].id,
        choice: 'home',
        stake: 1,
        justification: 'texto que vai ser sinalizado',
      })
    ).body;
    for (const quem of [bia, caio, davi]) {
      await request(app).post(`${API}/users/${ana.id}/follow`).set(auth(quem));
    }
  });

  const sinalizar = (quem, reason = 'offensive') =>
    request(app).post(`${API}/predictions/${palpite.id}/flags`).set(auth(quem)).send({ reason });

  it('não sinaliza o próprio palpite nem palpite sem texto', async () => {
    expect((await sinalizar(ana)).status).toBe(422);
    const semTexto = (await palpitar(ana, { matchId: futuras[5].id, choice: 'away', stake: 1 }))
      .body;
    const resposta = await request(app)
      .post(`${API}/predictions/${semTexto.id}/flags`)
      .set(auth(bia))
      .send({ reason: 'spam' });
    expect(resposta.body.error.code).toBe('NOTHING_TO_MODERATE');
  });

  it('cada pessoa sinaliza uma vez; no terceiro sinal o texto some do feed', async () => {
    expect((await sinalizar(bia)).status).toBe(201);
    const repetido = await sinalizar(bia);
    expect(repetido.status).toBe(409);
    expect(repetido.body.error.code).toBe('ALREADY_FLAGGED');

    await sinalizar(caio, 'spam');
    const antesDoTerceiro = await request(app).get(`${API}/feed`).set(auth(davi));
    const visivel = antesDoTerceiro.body.items.find((item) => item.id === palpite.id);
    expect(visivel.justification).toBe('texto que vai ser sinalizado');

    const terceiro = await sinalizar(davi);
    expect(terceiro.body).toMatchObject({ flags: 3, moderationStatus: 'hidden' });

    const feed = await request(app).get(`${API}/feed`).set(auth(davi));
    const item = feed.body.items.find((entry) => entry.id === palpite.id);
    expect(item.justification).toBeNull();
    expect(item.moderated).toBe(true);
    // O palpite em si continua: escolha e aposta valem para o ranking.
    expect(item.choice).toBe('home');

    // A dona continua vendo o próprio texto, sabendo que foi ocultado.
    const meus = await request(app).get(`${API}/predictions/me`).set(auth(ana));
    const meu = meus.body.predictions.find((entry) => entry.id === palpite.id);
    expect(meu.justification).toBe('texto que vai ser sinalizado');
    expect(meu.moderationStatus).toBe('hidden');
  });

  it('a fila mostra os motivos; aprovar devolve o texto e novos sinais não escondem', async () => {
    const fila = await request(app).get(`${API}/admin/moderation`).set(auth(admin));
    const entrada = fila.body.items.find((item) => item.predictionId === palpite.id);
    expect(entrada).toMatchObject({
      author: 'anatres',
      flags: 3,
      reasons: { offensive: 2, spam: 1, other: 0 },
    });

    const aprovar = await request(app)
      .post(`${API}/admin/moderation/${palpite.id}`)
      .set(auth(admin))
      .send({ decision: 'approve' });
    expect(aprovar.body.moderationStatus).toBe('approved');

    await ContentFlag.destroy({ where: { predictionId: palpite.id, reporterId: bia.id } });
    await sinalizar(bia);
    expect((await Prediction.findByPk(palpite.id)).moderationStatus).toBe('approved');

    const filaDepois = await request(app).get(`${API}/admin/moderation`).set(auth(admin));
    expect(filaDepois.body.items.find((item) => item.predictionId === palpite.id)).toBeUndefined();
  });

  it('remover tira o texto para todos, de vez', async () => {
    await request(app)
      .post(`${API}/admin/moderation/${palpite.id}`)
      .set(auth(admin))
      .send({ decision: 'remove' });
    const feed = await request(app).get(`${API}/feed`).set(auth(bia));
    expect(feed.body.items.find((entry) => entry.id === palpite.id).justification).toBeNull();
  });

  it('sinalizar palpite de jogo já começado funciona (o gatilho só protege a aposta)', async () => {
    const jogo = futuras[6];
    const outro = (
      await palpitar(caio, { matchId: jogo.id, choice: 'home', stake: 1, justification: 'vai' })
    ).body;
    await moverParaOPassado(jogo);
    const resposta = await request(app)
      .post(`${API}/predictions/${outro.id}/flags`)
      .set(auth(bia))
      .send({ reason: 'spam' });
    expect(resposta.status).toBe(201);
    // Mudar a aposta depois do apito continua proibido no banco.
    await expect(
      Prediction.update({ stake: 9 }, { where: { id: outro.id } }),
    ).rejects.toThrow(/já começou/);
  });
});

describe('tempo por tela, anônimo (RF64)', () => {
  it('aceita sem token, soma por dia e tela e não guarda usuário', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const envio = (entries) =>
      request(app).post(`${API}/telemetry/screen-time`).send({ day, entries });

    expect(
      (
        await envio([
          { screen: 'Home', seconds: 120, visits: 3 },
          { screen: 'DetalhePartida', seconds: 60, visits: 1 },
        ])
      ).status,
    ).toBe(202);
    await envio([{ screen: 'Home', seconds: 30, visits: 1 }]);

    const invalido = await envio([{ screen: 'Home; DROP TABLE', seconds: 1, visits: 1 }]);
    expect(invalido.status).toBe(422);
    const exagerado = await envio([{ screen: 'Home', seconds: 999999, visits: 1 }]);
    expect(exagerado.status).toBe(422);

    const relatorio = await request(app)
      .get(`${API}/admin/reports/screen-time`)
      .query({ days: 1 })
      .set(auth(admin));
    const home = relatorio.body.screens.find((row) => row.screen === 'Home');
    expect(home).toMatchObject({ seconds: 150, visits: 4, averageSeconds: 38 });
    expect(relatorio.body.screens[0].screen).toBe('Home');

    const [colunas] = await sequelize.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'screen_time_reports'",
    );
    expect(colunas.map((c) => c.column_name)).not.toContain('user_id');
  });
});

describe('ligas acompanhadas (RF58)', () => {
  it('salva, recusa liga inexistente e volta a "todas" com lista vazia', async () => {
    const liga = await League.findOne();
    const salvar = await request(app)
      .patch(`${API}/users/me/preferences`)
      .set(auth(ana))
      .send({ followedLeagueIds: [liga.id] });
    expect(salvar.status).toBe(200);
    expect(salvar.body.user.followedLeagueIds).toEqual([liga.id]);

    const me = await request(app).get(`${API}/auth/me`).set(auth(ana));
    expect(me.body.user.followedLeagueIds).toEqual([liga.id]);

    const inexistente = await request(app)
      .patch(`${API}/users/me/preferences`)
      .set(auth(ana))
      .send({ followedLeagueIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(inexistente.body.error.code).toBe('UNKNOWN_LEAGUE');

    const vazia = await request(app)
      .patch(`${API}/users/me/preferences`)
      .set(auth(ana))
      .send({ followedLeagueIds: [] });
    expect(vazia.body.user.followedLeagueIds).toBeNull();
  });
});

describe('exportação em CSV (RF17)', () => {
  it('devolve CSV com BOM, cabeçalho e texto protegido contra fórmula', async () => {
    await palpitar(davi, {
      matchId: futuras[7].id,
      choice: 'draw',
      stake: 2,
      justification: '=HYPERLINK("x"); empate certo',
    });
    const resposta = await request(app).get(`${API}/predictions/me/export.csv`).set(auth(davi));
    expect(resposta.status).toBe(200);
    expect(resposta.headers['content-type']).toMatch(/text\/csv/);
    expect(resposta.headers['content-disposition']).toMatch(/palpites-\d{4}-\d{2}-\d{2}\.csv/);
    expect(resposta.text.charCodeAt(0)).toBe(0xfeff);
    const linhas = resposta.text.slice(1).trim().split('\r\n');
    expect(linhas[0].split(';')).toContain('justificativa');
    expect(linhas).toHaveLength(2);
    expect(linhas[1]).toContain('"\'=HYPERLINK(""x""); empate certo"');
    expect(linhas[1]).toContain(';empate;');
  });
});

describe('filtro avançado de partidas (RF16)', () => {
  it('combina várias situações, ligas, partidas específicas e ordem', async () => {
    const ligas = [futuras[0].leagueId];
    const resposta = await request(app)
      .get(`${API}/matches`)
      .query({ statuses: 'scheduled,postponed', leagueIds: ligas.join(','), order: 'kickoff_desc' });
    expect(resposta.status).toBe(200);
    const itens = resposta.body.matches;
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.every((m) => ['scheduled', 'postponed'].includes(m.status))).toBe(true);
    const horarios = itens.map((m) => new Date(m.kickoffAt).getTime());
    expect([...horarios].sort((a, b) => b - a)).toEqual(horarios);

    const ids = [futuras[8].id, futuras[9].id];
    const favoritas = await request(app).get(`${API}/matches`).query({ ids: ids.join(',') });
    expect(favoritas.body.matches.map((m) => m.id).sort()).toEqual([...ids].sort());
  });

  it('intervalo de dias e validação dos itens da lista', async () => {
    const dia = new Date(futuras[0].kickoffAt).toISOString().slice(0, 10);
    const intervalo = await request(app).get(`${API}/matches`).query({ from: dia, to: dia });
    expect(intervalo.body.matches.map((m) => m.id)).toContain(futuras[0].id);

    const ruim = await request(app).get(`${API}/matches`).query({ statuses: 'scheduled,bagunca' });
    expect(ruim.status).toBe(422);
  });
});

describe('HTTPS e cabeçalhos de segurança (RNF07)', () => {
  it('sem HTTPS não manda HSTS; com FORCE_HTTPS redireciona e poupa o /health', async () => {
    const comum = await request(app).get(`${API}/health`);
    expect(comum.headers['strict-transport-security']).toBeUndefined();
    expect(comum.headers['x-content-type-options']).toBe('nosniff');

    const forcado = createApp({ forceHttps: true });
    const redirecionada = await request(forcado).post(`${API}/auth/login`).send({});
    expect(redirecionada.status).toBe(308);
    expect(redirecionada.headers.location).toMatch(/^https:\/\//);
    expect((await request(forcado).get(`${API}/health`)).status).toBe(200);
  });

  it('servida em HTTPS, a resposta traz HSTS', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-cert-'));
    const key = path.join(dir, 'key.pem');
    const cert = path.join(dir, 'cert.pem');
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-keyout', key, '-out', cert, '-subj', '/CN=localhost',
    ], { stdio: 'ignore' });

    const server = https
      .createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, createApp())
      .listen(0);
    try {
      const { port } = server.address();
      const headers = await new Promise((resolve, reject) => {
        https
          .get(
            { host: '127.0.0.1', port, path: `${API}/health`, rejectUnauthorized: false },
            (res) => {
              res.resume();
              resolve(res.headers);
            },
          )
          .on('error', reject);
      });
      expect(headers['strict-transport-security']).toMatch(/max-age=31536000/);
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
