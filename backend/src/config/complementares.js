'use strict';

const path = require('path');

// env.js carrega o .env; importá-lo primeiro garante as variáveis prontas.
const env = require('./env');

/**
 * Configuração dos itens complementares da Sprint 3 (RF23, RF40, RF50, RF51,
 * RNF02). Fica num arquivo próprio para não disputar o env.js com as outras
 * frentes da sprint.
 */
function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed))
    throw new Error(`Variável de ambiente ${name} deve ser um número inteiro`);
  return parsed;
}

const BACKEND_ROOT = path.resolve(__dirname, '..', '..');

module.exports = {
  firebaseServiceAccount:
    process.env.FIREBASE_SERVICE_ACCOUNT || 'secrets/firebase-service-account.json',

  storage: {
    /** local (padrão) ou firebase. O Firebase Storage exige o plano Blaze. */
    driver: process.env.STORAGE_DRIVER || 'local',
    dir: path.resolve(
      BACKEND_ROOT,
      process.env.STORAGE_DIR || (env.isTest ? 'storage-test' : 'storage'),
    ),
    firebaseBucket: process.env.FIREBASE_STORAGE_BUCKET || '',
  },

  audio: {
    /** RF50: até 30 s. */
    maxDurationMs: 30000,
    /** 30 s de AAC a 128 kbps dão ~480 KB; 1 MB dá folga sem abrir a porta. */
    maxBytes: int('AUDIO_MAX_BYTES', 1024 * 1024),
  },

  report: {
    /** Dia (0 = domingo) e hora UTC do envio. Segunda 11:00 UTC = 08:00 em Brasília. */
    weekday: int('WEEKLY_REPORT_WEEKDAY', 1),
    hourUtc: int('WEEKLY_REPORT_HOUR_UTC', 11),
    /** Sem SMTP completo, o e-mail vira arquivo .eml aqui, para conferência. */
    outboxDir: path.resolve(BACKEND_ROOT, process.env.MAIL_OUTBOX_DIR || 'storage/outbox'),
    checkIntervalMinutes: env.isTest ? 0 : int('WEEKLY_REPORT_CHECK_MINUTES', 60),
  },

  /** RESPONSE_CACHE=off desliga o cache de resposta (usado no teste de carga comparativo). */
  responseCache: process.env.RESPONSE_CACHE !== 'off',

  redis: {
    /** Vazio desliga o Redis; o cache fica em memória. */
    url: env.isTest ? process.env.REDIS_URL_TEST || '' : process.env.REDIS_URL || '',
  },

  live: {
    /** De quanto em quanto tempo o canal olha as partidas com gente assistindo. */
    pollSeconds: int('LIVE_POLL_SECONDS', 15),
  },
};
