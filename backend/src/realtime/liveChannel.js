'use strict';

const { WebSocketServer } = require('ws');

const settings = require('../config/complementares');
const logger = require('../config/logger');
const { User } = require('../models');
const eventService = require('../services/eventService');
const liveService = require('../services/liveService');
const tokenService = require('../services/tokenService');

/**
 * Canal ao vivo (RF51), nível Demonstrativo: UM único WebSocket por aparelho,
 * em /api/v1/live, por onde passam todos os eventos. Cada mensagem leva o
 * matchId; o app se inscreve nas partidas que está olhando.
 *
 * Cliente → servidor
 *   { type: 'subscribe',   matchId }
 *   { type: 'unsubscribe', matchId }
 *   { type: 'pick',        matchId, pick: 'home'|'away'|'none' }
 *   { type: 'ping' }
 *
 * Servidor → cliente
 *   welcome · snapshot (estado inicial) · match (placar/minuto/status)
 *   events (lances novos) · picks (contagem do palpite ao vivo) · error · pong
 *
 * Autenticação no handshake, antes do upgrade: sem token válido o servidor
 * responde 401 e o socket nem chega a abrir. O token vai no cabeçalho
 * Authorization ou, para clientes que não mandam cabeçalho no WebSocket, em
 * ?token=.
 *
 * Simplificações declaradas: sem reconexão sofisticada (o app volta para o
 * polling quando o canal cai), um processo só (com mais instâncias, o broadcast
 * passaria pelo pub/sub do Redis) e o placar é lido da mesma fonte que o
 * polling usa, a cada LIVE_POLL_SECONDS, só para partidas com alguém assistindo.
 */

const PATH = '/api/v1/live';
const HEARTBEAT_MS = 30000;
const MAX_SUBSCRIPTIONS = 5;

let wss = null;
let pollTimer = null;
let heartbeatTimer = null;
/** matchId → Set<WebSocket> */
const rooms = new Map();
/** matchId → assinatura do último estado enviado */
const lastState = new Map();
/** matchId → { at, promise } da última leitura da linha do tempo. */
const timelineMemo = new Map();
/** Quanto tempo uma leitura serve a quem acaba de entrar na sala. */
const SNAPSHOT_REUSE_MS = 3000;

/**
 * Lê a linha do tempo compartilhando a leitura: 2.000 pessoas abrindo a mesma
 * partida no apito inicial fariam 2.000 consultas iguais ao banco; assim fazem
 * uma. A promessa fica guardada enquanto corre, então chegadas simultâneas
 * esperam a mesma consulta.
 */
function loadTimeline(matchId) {
  const memo = timelineMemo.get(matchId);
  if (memo && Date.now() - memo.at < SNAPSHOT_REUSE_MS) return memo.promise;
  const promise = eventService.getTimeline(matchId);
  timelineMemo.set(matchId, { at: Date.now(), promise });
  promise.catch(() => timelineMemo.delete(matchId));
  return promise;
}

function send(socket, message) {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}

function broadcast(matchId, message) {
  const room = rooms.get(matchId);
  if (!room) return 0;
  room.forEach((socket) => send(socket, message));
  return room.size;
}

function tokenFrom(request) {
  const header = request.headers.authorization;
  if (header && header.startsWith('Bearer ')) return header.slice(7).trim();
  try {
    return new URL(request.url, 'http://localhost').searchParams.get('token');
  } catch {
    return null;
  }
}

async function authenticate(request) {
  const token = tokenFrom(request);
  if (!token) return null;
  try {
    const payload = tokenService.verifyAccessToken(token);
    return await User.findByPk(payload.sub, { attributes: ['id', 'username'] });
  } catch {
    return null;
  }
}

function reject(socket, status, text) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  socket.destroy();
}

function signature(timeline) {
  const last = timeline.events[timeline.events.length - 1];
  return [
    timeline.status,
    timeline.minute,
    timeline.score.home,
    timeline.score.away,
    timeline.events.length,
    last?.id ?? '',
  ].join('|');
}

function leaveRoom(socket, matchId) {
  const room = rooms.get(matchId);
  if (!room) return;
  room.delete(socket);
  socket.subscriptions.delete(matchId);
  if (!room.size) {
    rooms.delete(matchId);
    lastState.delete(matchId);
    timelineMemo.delete(matchId);
  }
}

async function subscribe(socket, matchId) {
  if (typeof matchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(matchId)) {
    send(socket, { type: 'error', code: 'INVALID_MATCH', message: 'Partida inválida' });
    return;
  }
  if (!socket.subscriptions.has(matchId) && socket.subscriptions.size >= MAX_SUBSCRIPTIONS) {
    send(socket, {
      type: 'error',
      code: 'TOO_MANY_SUBSCRIPTIONS',
      message: `Até ${MAX_SUBSCRIPTIONS} partidas ao mesmo tempo`,
    });
    return;
  }
  let timeline;
  try {
    timeline = await loadTimeline(matchId);
  } catch (error) {
    send(socket, { type: 'error', code: 'MATCH_NOT_FOUND', message: error.message });
    return;
  }
  if (!rooms.has(matchId)) rooms.set(matchId, new Set());
  rooms.get(matchId).add(socket);
  socket.subscriptions.add(matchId);
  if (!lastState.has(matchId)) {
    lastState.set(matchId, {
      signature: signature(timeline),
      eventIds: new Set(timeline.events.map((event) => event.id)),
    });
  }

  send(socket, {
    type: 'snapshot',
    matchId,
    timeline,
    picks: await liveService.tally(matchId, socket.user.id),
  });
}

async function handleMessage(socket, raw) {
  let message;
  try {
    message = JSON.parse(raw.toString());
  } catch {
    send(socket, { type: 'error', code: 'BAD_MESSAGE', message: 'Mensagem não é JSON' });
    return;
  }

  switch (message.type) {
    case 'ping':
      send(socket, { type: 'pong', at: new Date().toISOString() });
      break;
    case 'subscribe':
      await subscribe(socket, message.matchId);
      break;
    case 'unsubscribe':
      leaveRoom(socket, message.matchId);
      break;
    case 'pick': {
      if (!socket.subscriptions.has(message.matchId)) {
        send(socket, {
          type: 'error',
          code: 'NOT_SUBSCRIBED',
          message: 'Inscreva-se na partida antes',
        });
        break;
      }
      try {
        const mine = await liveService.setPick(socket.user.id, message.matchId, message.pick);
        // Quem palpitou recebe a própria escolha; os demais, só a contagem.
        send(socket, { type: 'picks', matchId: message.matchId, picks: mine });
        const shared = { ...mine, myPick: undefined };
        rooms.get(message.matchId)?.forEach((other) => {
          if (other !== socket)
            send(other, { type: 'picks', matchId: message.matchId, picks: shared });
        });
      } catch (error) {
        send(socket, { type: 'error', code: error.code || 'PICK_FAILED', message: error.message });
      }
      break;
    }
    default:
      send(socket, {
        type: 'error',
        code: 'UNKNOWN_TYPE',
        message: 'Tipo de mensagem desconhecido',
      });
  }
}

/** Uma volta do poller: só partidas com alguém inscrito. */
async function pollRooms() {
  for (const matchId of [...rooms.keys()]) {
    try {
      timelineMemo.delete(matchId);
      // eslint-disable-next-line no-await-in-loop
      const timeline = await loadTimeline(matchId);
      const state = lastState.get(matchId) || { signature: '', eventIds: new Set() };
      const current = signature(timeline);
      if (current === state.signature) continue;

      const fresh = timeline.events.filter((event) => !state.eventIds.has(event.id));
      broadcast(matchId, {
        type: 'match',
        matchId,
        status: timeline.status,
        minute: timeline.minute,
        score: timeline.score,
        summary: timeline.summary,
      });
      if (fresh.length) broadcast(matchId, { type: 'events', matchId, events: fresh });
      lastState.set(matchId, {
        signature: current,
        eventIds: new Set(timeline.events.map((event) => event.id)),
      });
    } catch (error) {
      logger.warn('canal ao vivo: falha ao atualizar partida', { matchId, error: error.message });
    }
  }
}

function attach(server, { pollSeconds = settings.live.pollSeconds } = {}) {
  wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });

  server.on('upgrade', async (request, socket, head) => {
    let pathname;
    try {
      pathname = new URL(request.url, 'http://localhost').pathname;
    } catch {
      pathname = '';
    }
    if (pathname !== PATH) return reject(socket, 404, 'Not Found');
    const user = await authenticate(request);
    if (!user) return reject(socket, 401, 'Unauthorized');

    return wss.handleUpgrade(request, socket, head, (ws) => {
      ws.user = user;
      ws.subscriptions = new Set();
      ws.isAlive = true;
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (socket) => {
    socket.on('pong', () => {
      socket.isAlive = true;
    });
    socket.on('message', (raw) => {
      handleMessage(socket, raw).catch((error) =>
        logger.warn('canal ao vivo: mensagem falhou', { error: error.message }),
      );
    });
    socket.on('close', () => {
      [...socket.subscriptions].forEach((matchId) => leaveRoom(socket, matchId));
    });
    send(socket, { type: 'welcome', userId: socket.user.id, pollSeconds });
  });

  // Conexão morta (celular que perdeu sinal sem fechar) sai depois de um ping sem resposta.
  heartbeatTimer = setInterval(() => {
    wss.clients.forEach((socket) => {
      if (!socket.isAlive) {
        socket.terminate();
        return;
      }
      socket.isAlive = false;
      socket.ping();
    });
  }, HEARTBEAT_MS);
  heartbeatTimer.unref();

  if (pollSeconds > 0) {
    pollTimer = setInterval(() => {
      pollRooms().catch(() => {});
    }, pollSeconds * 1000);
    pollTimer.unref();
  }

  logger.info('canal ao vivo pronto', { path: PATH, pollSeconds });
  return wss;
}

function close() {
  clearInterval(pollTimer);
  clearInterval(heartbeatTimer);
  pollTimer = null;
  heartbeatTimer = null;
  rooms.clear();
  lastState.clear();
  timelineMemo.clear();
  if (wss) {
    wss.clients.forEach((socket) => socket.terminate());
    wss.close();
    wss = null;
  }
}

function stats() {
  return {
    connections: wss ? wss.clients.size : 0,
    rooms: [...rooms.entries()].map(([matchId, room]) => ({ matchId, viewers: room.size })),
  };
}

module.exports = { PATH, attach, close, broadcast, pollRooms, stats };
