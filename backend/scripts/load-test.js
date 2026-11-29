#!/usr/bin/env node
'use strict';

/* eslint-disable no-console */

/**
 * Teste de carga sintético (RNF02), nível Demonstrativo.
 *
 * Dispara requisições contra uma API JÁ NO AR (nunca a de desenvolvimento na
 * 3333 por engano: a URL é obrigatória) e imprime uma tabela por cenário:
 * requisições/s, latência p50/p97.5/p99 e erros.
 *
 * Uso:
 *   node scripts/load-test.js --url http://127.0.0.1:3344 [--connections 100] [--duration 15]
 *
 * Login: usa henry@statspalpite.app / Palpite123 do seed para as rotas
 * autenticadas. Ver docs/sprint-3/carga.md para o procedimento completo.
 */

const autocannon = require('autocannon');

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const base = arg('url');
if (!base) {
  console.error('informe --url, por exemplo --url http://127.0.0.1:3344');
  process.exit(1);
}
const connections = Number(arg('connections', 100));
const duration = Number(arg('duration', 15));
const API = `${base.replace(/\/$/, '')}/api/v1`;

async function login() {
  const response = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'henry@statspalpite.app', password: 'Palpite123' }),
  });
  if (!response.ok) throw new Error(`login falhou: ${response.status}`);
  const body = await response.json();
  return body.accessToken;
}

function run(title, options) {
  return new Promise((resolve, reject) => {
    autocannon({ connections, duration, ...options }, (error, result) => {
      if (error) return reject(error);
      return resolve({
        cenario: title,
        'req/s (média)': Math.round(result.requests.average),
        'p50 ms': result.latency.p50,
        'p97.5 ms': result.latency.p97_5,
        'p99 ms': result.latency.p99,
        requisições: result.requests.total,
        erros: result.errors + result.timeouts,
        'não-2xx': result.non2xx,
      });
    });
  });
}

async function main() {
  const token = await login();
  const today = new Date().toISOString().slice(0, 10);
  const authHeaders = { authorization: `Bearer ${token}` };

  const scenarios = [
    ['GET /health', { url: `${API}/health` }],
    ['GET /ranking (público, cacheável)', { url: `${API}/ranking?limit=50` }],
    ['GET /matches do dia (público, cacheável)', { url: `${API}/matches?date=${today}` }],
    ['GET /feed (autenticado, sem cache)', { url: `${API}/feed`, headers: authHeaders }],
    ['GET /ranking/me (autenticado, sem cache)', { url: `${API}/ranking/me`, headers: authHeaders }],
  ];

  const rows = [];
  for (const [title, options] of scenarios) {
    process.stderr.write(`→ ${title} (${connections} conexões, ${duration}s)\n`);
    // eslint-disable-next-line no-await-in-loop
    rows.push(await run(title, options));
  }
  console.table(rows);
  console.log(JSON.stringify({ connections, duration, rows }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
