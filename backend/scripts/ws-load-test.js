#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * Carga no canal ao vivo (RF51/RNF02): abre N WebSockets autenticados, inscreve
 * todos na mesma partida e mede quanto tempo cada um leva para receber o estado
 * inicial (snapshot) e quanto tempo um palpite ao vivo leva para chegar a todos.
 *
 * Uso: node scripts/ws-load-test.js --url http://127.0.0.1:3344 --match <uuid> [--sockets 500]
 */

const WebSocket = require('ws');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const base = arg('url');
const matchId = arg('match');
const total = Number(arg('sockets', 500));
if (!base || !matchId) {
  console.error('uso: --url http://127.0.0.1:3344 --match <uuid> [--sockets 500]');
  process.exit(1);
}

const percentile = (values, p) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

async function main() {
  const login = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'henry@statspalpite.app', password: 'Palpite123' }),
  }).then((response) => response.json());
  const url = `${base.replace(/^http/, 'ws')}/api/v1/live`;

  const sockets = [];
  const snapshotMs = [];
  const started = Date.now();
  await Promise.all(
    Array.from({ length: total }, () => {
      return new Promise((resolve, reject) => {
        const opened = Date.now();
        const socket = new WebSocket(url, { headers: { authorization: `Bearer ${login.accessToken}` } });
        socket.on('open', () => socket.send(JSON.stringify({ type: 'subscribe', matchId })));
        socket.on('message', (raw) => {
          const message = JSON.parse(raw.toString());
          if (message.type === 'snapshot') {
            snapshotMs.push(Date.now() - opened);
            sockets.push(socket);
            resolve();
          }
        });
        socket.on('error', reject);
      });
    }),
  );
  const connectSeconds = (Date.now() - started) / 1000;

  // Um palpite ao vivo por um socket; mede até o último socket receber a contagem.
  const fanout = await new Promise((resolve) => {
    let received = 0;
    const sent = Date.now();
    sockets.forEach((socket) =>
      socket.on('message', (raw) => {
        if (JSON.parse(raw.toString()).type !== 'picks') return;
        received += 1;
        if (received === sockets.length) resolve(Date.now() - sent);
      }),
    );
    sockets[0].send(JSON.stringify({ type: 'pick', matchId, pick: 'home' }));
  });

  console.table([
    {
      sockets: total,
      'conexão + snapshot (s, todos)': connectSeconds,
      'snapshot p50 ms': percentile(snapshotMs, 50),
      'snapshot p99 ms': percentile(snapshotMs, 99),
      'palpite → todos (ms)': fanout,
    },
  ]);
  sockets.forEach((socket) => socket.close());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
