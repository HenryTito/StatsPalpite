'use strict';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const { Op } = require('sequelize');
const request = require('supertest');
const WebSocket = require('ws');

const { createApp } = require('../../src/app');
const {
  sequelize,
  Group,
  GroupMember,
  LivePick,
  Match,
  Prediction,
  PredictionAudio,
  User,
  WeeklyReportSubscription,
} = require('../../src/models');
const { MemoryTtlCache } = require('../../src/providers/cache/TtlCache');
const { RedisTtlCache } = require('../../src/providers/cache/RedisTtlCache');
const { resetSharedCache } = require('../../src/providers/cache/shared');
const LocalStorageProvider = require('../../src/providers/storage/LocalStorageProvider');
const { resetStorageProvider } = require('../../src/providers/storage');
const liveChannel = require('../../src/realtime/liveChannel');
const groupService = require('../../src/services/groupService');
const ingestionService = require('../../src/services/ingestionService');
const reportService = require('../../src/services/reportService');
const { resetDatabase } = require('../helpers/database');

const app = createApp();
const API = '/api/v1';

let ana;
let bia;
let caio;
let admin;
let futuras;
let storageDir;

async function registrar(nome) {
  const resposta = await request(app).post(`${API}/auth/register`).send({
    email: `${nome}@statspalpite.app`,
    username: nome,
    password: 'Palpite123',
    passwordConfirmation: 'Palpite123',
    birthDate: '1994-03-03',
  });
  return { ...resposta.body, id: resposta.body.user.id };
}

const auth = (sessao) => ({ Authorization: `Bearer ${sessao.accessToken}` });

/** Cabeçalho mínimo de um M4A: 4 bytes de tamanho + "ftyp" + marca. */
function m4a(bytes = 2048) {
  const buffer = Buffer.alloc(bytes, 0);
  buffer.writeUInt32BE(24, 0);
  buffer.write('ftypM4A ', 4, 'latin1');
  return buffer;
}

beforeAll(async () => {
  await resetDatabase();
  await ingestionService.syncAll();
  ana = await registrar('anatres');
  bia = await registrar('biatres');
  caio = await registrar('caiotres');
  admin = await registrar('dudatres');
  await User.update({ role: 'admin' }, { where: { id: admin.id } });

  futuras = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: new Date() } },
    order: [['kickoffAt', 'ASC']],
    limit: 6,
  });

  storageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-audio-'));
  resetStorageProvider(new LocalStorageProvider({ root: storageDir }));
});

afterAll(async () => {
  resetStorageProvider(null);
  await resetSharedCache(null);
  fs.rmSync(storageDir, { recursive: true, force: true });
  await sequelize.close();
});

describe('grupos privados (RF23)', () => {
  beforeEach(async () => {
    await GroupMember.destroy({ where: {} });
    await Group.destroy({ where: {} });
    await Prediction.destroy({ where: {} });
  });

  it('o código de convite tem 8 letras sem caracteres ambíguos', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(groupService.generateInviteCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    }
  });

  it('cria, entra pelo código e só o dono vê o convite', async () => {
    const criado = await request(app)
      .post(`${API}/groups`)
      .set(auth(ana))
      .send({ name: 'Firma' });
    expect(criado.status).toBe(201);
    expect(criado.body.role).toBe('owner');
    expect(criado.body.inviteCode).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);

    // Código digitado com minúsculas e hífen também vale.
    const codigo = criado.body.inviteCode.toLowerCase().replace(/^(.{4})/, '$1-');
    const entrou = await request(app)
      .post(`${API}/groups/join`)
      .set(auth(bia))
      .send({ code: codigo });
    expect(entrou.status).toBe(201);
    expect(entrou.body.memberCount).toBe(2);
    expect(entrou.body.inviteCode).toBeNull();

    const deNovo = await request(app)
      .post(`${API}/groups/join`)
      .set(auth(bia))
      .send({ code: criado.body.inviteCode });
    expect(deNovo.status).toBe(409);
    expect(deNovo.body.error.code).toBe('ALREADY_MEMBER');

    const meus = await request(app).get(`${API}/groups`).set(auth(bia));
    expect(meus.body.groups).toHaveLength(1);
  });

  it('código inexistente é recusado', async () => {
    const resposta = await request(app)
      .post(`${API}/groups/join`)
      .set(auth(bia))
      .send({ code: 'ZZZZZZZZ' });
    expect(resposta.status).toBe(404);
    expect(resposta.body.error.code).toBe('INVALID_INVITE');
  });

  it('quem não é membro não enxerga o grupo, nem sabe que ele existe', async () => {
    const grupo = await groupService.create(ana.id, { name: 'Secreto' });
    const resposta = await request(app).get(`${API}/groups/${grupo.id}`).set(auth(caio));
    expect(resposta.status).toBe(404);
  });

  it('ranking isolado: só conta o que foi apurado depois de entrar', async () => {
    const grupo = await groupService.create(ana.id, { name: 'Rodada' });
    const membro = await groupService.join(bia.id, (await Group.findByPk(grupo.id)).inviteCode);
    expect(membro.role).toBe('member');

    const entradaBia = (await GroupMember.findOne({ where: { userId: bia.id } })).createdAt;
    const antes = new Date(entradaBia.getTime() - 86400000);
    const depois = new Date(entradaBia.getTime() + 60000);

    // Bia acertou um palpite grande ANTES de entrar e um pequeno depois.
    await Prediction.bulkCreate([
      {
        userId: bia.id,
        matchId: futuras[0].id,
        choice: 'home',
        stake: 10,
        status: 'won',
        pointsAwarded: 20,
        settledAt: antes,
      },
      {
        userId: bia.id,
        matchId: futuras[1].id,
        choice: 'home',
        stake: 2,
        status: 'won',
        pointsAwarded: 4,
        settledAt: depois,
      },
      {
        userId: ana.id,
        matchId: futuras[1].id,
        choice: 'away',
        stake: 3,
        status: 'lost',
        pointsAwarded: 0,
        settledAt: depois,
      },
    ]);

    const resposta = await request(app).get(`${API}/groups/${grupo.id}`).set(auth(ana));
    expect(resposta.status).toBe(200);
    const [primeiro, segundo] = resposta.body.ranking;
    expect(primeiro.user.username).toBe('biatres');
    expect(primeiro.points).toBe(4);
    expect(primeiro.hits).toBe(1);
    expect(segundo).toMatchObject({ position: 2, points: 0, settled: 1, hits: 0 });
  });

  it('dono que sai passa o grupo ao membro mais antigo; o último a sair apaga o grupo', async () => {
    const grupo = await groupService.create(ana.id, { name: 'Herança' });
    const { inviteCode } = await Group.findByPk(grupo.id);
    await groupService.join(bia.id, inviteCode);
    await groupService.join(caio.id, inviteCode);

    const saiu = await request(app).post(`${API}/groups/${grupo.id}/leave`).set(auth(ana));
    expect(saiu.body).toMatchObject({ left: true, deleted: false, newOwnerId: bia.id });
    expect((await Group.findByPk(grupo.id)).ownerId).toBe(bia.id);

    await groupService.leave(caio.id, grupo.id);
    const ultimo = await groupService.leave(bia.id, grupo.id);
    expect(ultimo.deleted).toBe(true);
    expect(await Group.findByPk(grupo.id)).toBeNull();
  });

  it('só o dono troca o código e remove membros', async () => {
    const grupo = await groupService.create(ana.id, { name: 'Controle' });
    const { inviteCode } = await Group.findByPk(grupo.id);
    await groupService.join(bia.id, inviteCode);

    const negado = await request(app)
      .post(`${API}/groups/${grupo.id}/invite-code`)
      .set(auth(bia));
    expect(negado.status).toBe(403);

    const novo = await request(app).post(`${API}/groups/${grupo.id}/invite-code`).set(auth(ana));
    expect(novo.status).toBe(200);
    expect(novo.body.inviteCode).not.toBe(inviteCode);

    const velho = await request(app)
      .post(`${API}/groups/join`)
      .set(auth(caio))
      .send({ code: inviteCode });
    expect(velho.status).toBe(404);

    const removido = await request(app)
      .delete(`${API}/groups/${grupo.id}/members/${bia.id}`)
      .set(auth(ana));
    expect(removido.status).toBe(200);
    expect(await GroupMember.count({ where: { groupId: grupo.id } })).toBe(1);
  });

  it('o banco recusa nome curto e código fora do formato', async () => {
    await expect(
      Group.create({ name: 'ab', ownerId: ana.id, inviteCode: 'ABCDEFGH' }),
    ).rejects.toThrow();
    await expect(
      Group.create({ name: 'Válido', ownerId: ana.id, inviteCode: 'abc0O1Il' }),
    ).rejects.toThrow();
  });
});

describe('áudio do palpite (RF50)', () => {
  let palpite;

  beforeEach(async () => {
    await PredictionAudio.destroy({ where: {} });
    await Prediction.destroy({ where: {} });
    const criado = await request(app)
      .post(`${API}/predictions`)
      .set(auth(ana))
      .send({ matchId: futuras[2].id, choice: 'home', stake: 2 });
    palpite = criado.body;
  });

  function enviar(sessao, { buffer = m4a(), type = 'audio/mp4', durationMs = 12000 } = {}) {
    return request(app)
      .post(`${API}/predictions/${palpite.id}/audio`)
      .set(auth(sessao))
      .field('durationMs', String(durationMs))
      .attach('audio', buffer, { filename: 'voz.m4a', contentType: type });
  }

  it('guarda o tipo pela assinatura quando o cliente declara outro (MP4 como audio/mpeg)', async () => {
    // Caso real do Android: o expo-file-system declara audio/mpeg pela extensão,
    // mas o arquivo é AAC num contêiner MP4. Servir como audio/mpeg quebra o player.
    const resposta = await enviar(ana, { type: 'audio/mpeg' });
    expect(resposta.status).toBe(201);
    expect(resposta.body.mimeType).toBe('audio/mp4');

    const tocado = await request(app).get(`${API}/predictions/${palpite.id}/audio`).set(auth(bia));
    expect(tocado.headers['content-type']).toBe('audio/mp4');
  });

  it('grava, devolve e toca o áudio de quem palpitou', async () => {
    const resposta = await enviar(ana);
    expect(resposta.status).toBe(201);
    expect(resposta.body).toMatchObject({ durationMs: 12000, mimeType: 'audio/mp4' });

    const tocado = await request(app)
      .get(`${API}/predictions/${palpite.id}/audio`)
      .set(auth(bia))
      .buffer(true)
      .parse((res, done) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(tocado.status).toBe(200);
    expect(tocado.headers['content-type']).toBe('audio/mp4');
    expect(tocado.body.length).toBe(2048);
  });

  it('regravar troca o arquivo e apaga o antigo do disco', async () => {
    await enviar(ana);
    const primeiro = (await PredictionAudio.findOne()).storageKey;
    await enviar(ana, { durationMs: 5000 });
    const segundo = await PredictionAudio.findOne();
    expect(segundo.durationMs).toBe(5000);
    expect(segundo.storageKey).not.toBe(primeiro);
    expect(fs.existsSync(path.join(storageDir, primeiro))).toBe(false);
    expect(fs.existsSync(path.join(storageDir, segundo.storageKey))).toBe(true);
  });

  it('recusa áudio de mais de 30 s, tipo errado, conteúdo falso e arquivo grande', async () => {
    const longo = await enviar(ana, { durationMs: 30001 });
    expect(longo.body.error.code).toBe('AUDIO_TOO_LONG');

    const tipo = await enviar(ana, { type: 'image/png' });
    expect(tipo.body.error.code).toBe('AUDIO_FORMAT');

    const falso = await enviar(ana, { buffer: Buffer.from('#!/bin/sh\nrm -rf /\n'.repeat(20)) });
    expect(falso.body.error.code).toBe('AUDIO_FORMAT');

    const grande = await enviar(ana, { buffer: m4a(1024 * 1024 + 10) });
    expect(grande.status).toBe(413);
    expect(grande.body.error.code).toBe('AUDIO_TOO_LARGE');

    expect(await PredictionAudio.count()).toBe(0);
  });

  it('só quem fez o palpite grava ou apaga', async () => {
    const alheio = await enviar(bia);
    expect(alheio.status).toBe(403);

    await enviar(ana);
    const apagarAlheio = await request(app)
      .delete(`${API}/predictions/${palpite.id}/audio`)
      .set(auth(bia));
    expect(apagarAlheio.status).toBe(403);

    const apagar = await request(app)
      .delete(`${API}/predictions/${palpite.id}/audio`)
      .set(auth(ana));
    expect(apagar.status).toBe(200);
    const restantes = fs.readdirSync(path.join(storageDir, 'audios'));
    expect(restantes.filter((nome) => nome.startsWith(palpite.id))).toHaveLength(0);
  });

  it('o feed de quem segue mostra que o palpite tem áudio', async () => {
    await request(app).post(`${API}/users/${ana.id}/follow`).set(auth(bia));
    await enviar(ana, { durationMs: 8000 });

    const feed = await request(app).get(`${API}/feed`).set(auth(bia));
    const item = feed.body.items.find((entry) => entry.id === palpite.id);
    expect(item.audio).toMatchObject({ durationMs: 8000, url: `/predictions/${palpite.id}/audio` });

    const galera = await request(app)
      .get(`${API}/matches/${futuras[2].id}/following-predictions`)
      .set(auth(bia));
    expect(galera.body.items[0].audio.durationMs).toBe(8000);
  });

  it('o armazenamento local recusa chave que tenta sair do diretório', async () => {
    const storage = new LocalStorageProvider({ root: storageDir });
    await expect(storage.put('../fora.txt', Buffer.from('x'))).rejects.toThrow('chave inválida');
    await expect(storage.read('audios/../../etc/passwd')).rejects.toThrow('chave inválida');
  });
});

describe('palpite ao vivo por WebSocket (RF51)', () => {
  let server;
  let port;
  let aoVivo;

  beforeAll(async () => {
    aoVivo = futuras[3];
    await Match.update(
      { status: 'live', minute: 55, homeGoals: 1, awayGoals: 0 },
      { where: { id: aoVivo.id } },
    );
    server = http.createServer(app);
    liveChannel.attach(server, { pollSeconds: 0 });
    await new Promise((resolve) => {
      server.listen(0, resolve);
    });
    port = server.address().port;
  });

  afterAll(async () => {
    liveChannel.close();
    await new Promise((resolve) => {
      server.close(resolve);
    });
    await Match.update(
      { status: 'scheduled', minute: null, homeGoals: null, awayGoals: null },
      { where: { id: aoVivo.id } },
    );
  });

  beforeEach(async () => {
    await LivePick.destroy({ where: {} });
  });

  /** Abre o canal e devolve o socket com uma fila de mensagens recebidas. */
  function conectar(sessao) {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}${liveChannel.PATH}`, {
        headers: sessao ? auth(sessao) : {},
      });
      socket.inbox = [];
      socket.waiters = [];
      socket.on('message', (raw) => {
        const message = JSON.parse(raw.toString());
        const index = socket.waiters.findIndex((waiter) => waiter.type === message.type);
        if (index >= 0) socket.waiters.splice(index, 1)[0].resolve(message);
        else socket.inbox.push(message);
      });
      socket.next = (type) => {
        const index = socket.inbox.findIndex((message) => message.type === type);
        if (index >= 0) return Promise.resolve(socket.inbox.splice(index, 1)[0]);
        return new Promise((done) => socket.waiters.push({ type, resolve: done }));
      };
      socket.on('open', () => resolve(socket));
      socket.on('unexpected-response', (req, res) => reject(new Error(String(res.statusCode))));
      socket.on('error', reject);
    });
  }

  it('recusa o handshake sem token válido, antes do upgrade', async () => {
    await expect(conectar(null)).rejects.toThrow('401');
    await expect(conectar({ accessToken: 'falso' })).rejects.toThrow('401');
  });

  it('inscreve na partida, recebe o estado e transmite o palpite ao vivo para todos', async () => {
    const socketAna = await conectar(ana);
    const socketBia = await conectar(bia);
    expect((await socketAna.next('welcome')).userId).toBe(ana.id);

    socketAna.send(JSON.stringify({ type: 'subscribe', matchId: aoVivo.id }));
    socketBia.send(JSON.stringify({ type: 'subscribe', matchId: aoVivo.id }));
    const snapshot = await socketAna.next('snapshot');
    expect(snapshot.timeline).toMatchObject({ status: 'live', minute: 55 });
    expect(snapshot.picks.total).toBe(0);
    await socketBia.next('snapshot');

    socketAna.send(JSON.stringify({ type: 'pick', matchId: aoVivo.id, pick: 'away' }));
    const minha = await socketAna.next('picks');
    expect(minha.picks).toMatchObject({ total: 1, myPick: 'away' });
    const daBia = await socketBia.next('picks');
    expect(daBia.picks.counts.away).toBe(1);
    expect(daBia.picks.myPick).toBeUndefined();

    // Mudar de ideia troca a escolha, não soma outra.
    socketAna.send(JSON.stringify({ type: 'pick', matchId: aoVivo.id, pick: 'home' }));
    expect((await socketAna.next('picks')).picks.counts).toEqual({ home: 1, away: 0, none: 0 });
    expect(await LivePick.count()).toBe(1);

    socketAna.close();
    socketBia.close();
  });

  it('o placar novo chega sozinho pelo canal', async () => {
    const socket = await conectar(ana);
    socket.send(JSON.stringify({ type: 'subscribe', matchId: aoVivo.id }));
    await socket.next('snapshot');

    await Match.update({ minute: 70, homeGoals: 1, awayGoals: 1 }, { where: { id: aoVivo.id } });
    await liveChannel.pollRooms();
    const atualizacao = await socket.next('match');
    expect(atualizacao).toMatchObject({ minute: 70, score: { home: 1, away: 1 } });
    socket.close();
  });

  it('palpite ao vivo só com a partida em andamento, também pela rota REST', async () => {
    const encerrada = await request(app)
      .post(`${API}/matches/${futuras[4].id}/live-picks`)
      .set(auth(ana))
      .send({ pick: 'home' });
    expect(encerrada.status).toBe(422);
    expect(encerrada.body.error.code).toBe('MATCH_NOT_LIVE');

    const valeu = await request(app)
      .post(`${API}/matches/${aoVivo.id}/live-picks`)
      .set(auth(ana))
      .send({ pick: 'none' });
    expect(valeu.body).toMatchObject({ total: 1, myPick: 'none', percentages: { none: 100 } });
  });

  it('mensagem inválida devolve erro sem derrubar a conexão', async () => {
    const socket = await conectar(ana);
    socket.send('isto não é json');
    expect((await socket.next('error')).code).toBe('BAD_MESSAGE');
    socket.send(JSON.stringify({ type: 'pick', matchId: aoVivo.id, pick: 'home' }));
    expect((await socket.next('error')).code).toBe('NOT_SUBSCRIBED');
    socket.send(JSON.stringify({ type: 'ping' }));
    expect((await socket.next('pong')).type).toBe('pong');
    socket.close();
  });
});

describe('relatório semanal em PDF (RF40)', () => {
  let enviados;

  beforeEach(async () => {
    await WeeklyReportSubscription.destroy({ where: {} });
    await Prediction.destroy({ where: {} });
    enviados = [];
    // jsonTransport: o nodemailer monta a mensagem e devolve, sem rede.
    const nodemailer = require('nodemailer');
    const transport = nodemailer.createTransport({ jsonTransport: true });
    const original = transport.sendMail.bind(transport);
    transport.sendMail = async (message) => {
      enviados.push(message);
      return original(message);
    };
    reportService.useTransport(transport);
  });

  afterAll(() => reportService.useTransport(null));

  it('gera um PDF de verdade com os números da semana', async () => {
    await Prediction.create({
      userId: ana.id,
      matchId: futuras[0].id,
      choice: 'home',
      stake: 4,
      status: 'won',
      pointsAwarded: 8,
      settledAt: new Date(Date.now() - 86400000),
    });
    const relatorio = await reportService.buildWeeklyReport(ana.id);
    expect(relatorio.totals).toMatchObject({ settled: 1, hits: 1, points: 8, hitRate: 100 });

    const pdf = await reportService.renderPdf(relatorio);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });

  it('preferência: quem se inscreve agora só recebe na próxima janela', async () => {
    const ativada = await request(app)
      .put(`${API}/reports/weekly/preference`)
      .set(auth(ana))
      .send({ enabled: true });
    expect(ativada.body.enabled).toBe(true);

    const agora = await reportService.runDue({ now: new Date() });
    expect(agora.sent).toBe(0);

    // Uma semana depois, dentro da janela, recebe uma vez só.
    const semanaQueVem = new Date(Date.now() + 8 * 86400000);
    const janela = reportService.currentWindowStart(semanaQueVem);
    const dentro = new Date(janela.getTime() + 3600000);
    expect((await reportService.runDue({ now: dentro })).sent).toBe(1);
    expect((await reportService.runDue({ now: dentro })).sent).toBe(0);

    expect(enviados[0].to).toBe('anatres@statspalpite.app');
    expect(enviados[0].attachments[0]).toMatchObject({
      filename: 'relatorio-semanal.pdf',
      contentType: 'application/pdf',
    });
  });

  it('quem desativa não recebe', async () => {
    await reportService.setPreference(bia.id, true);
    await reportService.setPreference(bia.id, false);
    const longe = new Date(Date.now() + 30 * 86400000);
    expect((await reportService.runDue({ now: longe })).sent).toBe(0);
  });

  it('a janela da semana é a segunda 11:00 UTC mais recente', () => {
    const quarta = new Date('2026-12-02T15:00:00Z');
    expect(reportService.currentWindowStart(quarta).toISOString()).toBe('2026-11-30T11:00:00.000Z');
    const segundaCedo = new Date('2026-11-30T09:00:00Z');
    expect(reportService.currentWindowStart(segundaCedo).toISOString()).toBe(
      '2026-11-23T11:00:00.000Z',
    );
  });

  it('admin dispara agora; quem não é admin, não', async () => {
    await reportService.setPreference(caio.id, true);
    const negado = await request(app)
      .post(`${API}/admin/reports/weekly/send`)
      .set(auth(caio))
      .send({});
    expect(negado.status).toBe(403);

    const disparado = await request(app)
      .post(`${API}/admin/reports/weekly/send`)
      .set(auth(admin))
      .send({});
    expect(disparado.status).toBe(200);
    expect(disparado.body.sent).toBe(1);
  });

  it('a prévia em PDF baixa pelo app', async () => {
    const resposta = await request(app)
      .get(`${API}/reports/weekly/preview`)
      .set(auth(ana))
      .buffer(true)
      .parse((res, done) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
    expect(resposta.headers['content-type']).toBe('application/pdf');
    expect(resposta.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('sem SMTP completo, o e-mail vira arquivo .eml na caixa de saída', async () => {
    reportService.useTransport(null);
    expect(reportService.smtpConfigured()).toBe(false);
    await reportService.setPreference(ana.id, true);
    const resultado = await reportService.sendWeeklyReport(ana.id);
    expect(resultado.mode).toBe('outbox');
    const conteudo = fs.readFileSync(resultado.outboxFile, 'utf8');
    expect(conteudo).toContain('relatorio-semanal.pdf');
    fs.rmSync(resultado.outboxFile);
  });
});

describe('cache com Redis e queda para memória (RNF02)', () => {
  it('sem URL do Redis, opera em memória', async () => {
    const cache = new RedisTtlCache({ url: '' });
    expect(cache.mode).toBe('memory');
    await cache.set('a', { x: 1 }, 60);
    expect(await cache.get('a')).toEqual({ x: 1 });
  });

  it('com o Redis fora do ar, a API continua respondendo pelo cache em memória', async () => {
    const cache = new RedisTtlCache({ url: 'redis://127.0.0.1:1' });
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
    expect(cache.mode).toBe('memory');
    await cache.set('b', 2, 60);
    expect(await cache.get('b')).toBe(2);
    await cache.quit();
  });

  it('Redis que falha no meio do comando cai para a memória sem erro', async () => {
    const quebrado = {
      status: 'ready',
      get: async () => {
        throw new Error('conexão perdida');
      },
      set: async () => {
        throw new Error('conexão perdida');
      },
      del: async () => 0,
      quit: async () => 'OK',
    };
    const cache = new RedisTtlCache({ client: quebrado });
    expect(cache.mode).toBe('redis');
    await cache.set('c', 'valor', 60);
    expect(await cache.get('c')).toBe('valor');
  });

  it('com Redis respondendo, serializa em JSON com TTL', async () => {
    const guardado = new Map();
    const falso = {
      status: 'ready',
      get: async (key) => guardado.get(key) ?? null,
      set: async (key, value, mode, ttl) => {
        guardado.set(key, value);
        expect(mode).toBe('EX');
        expect(ttl).toBe(30);
        return 'OK';
      },
      del: async (key) => (guardado.delete(key) ? 1 : 0),
      quit: async () => 'OK',
    };
    const cache = new RedisTtlCache({ client: falso, prefix: 't:' });
    await cache.set('ranking', [{ pos: 1 }], 30);
    expect(guardado.get('t:ranking')).toBe('[{"pos":1}]');
    expect(await cache.get('ranking')).toEqual([{ pos: 1 }]);
  });

  it('rotas públicas respondem do cache na segunda chamada', async () => {
    await resetSharedCache(new MemoryTtlCacheAdapter());
    const primeira = await request(app).get(`${API}/ranking?limit=5`);
    expect(primeira.headers['x-cache']).toBe('MISS');
    const segunda = await request(app).get(`${API}/ranking?limit=5`);
    expect(segunda.headers['x-cache']).toBe('HIT');
    expect(segunda.body).toEqual(primeira.body);

    // Query diferente é outra chave.
    const outra = await request(app).get(`${API}/ranking?limit=6`);
    expect(outra.headers['x-cache']).toBe('MISS');
  });
});

/** O cache compartilhado só exige get/set/quit e `mode`. */
class MemoryTtlCacheAdapter extends MemoryTtlCache {
  get mode() {
    return 'memory';
  }

  async quit() {
    return undefined;
  }
}
