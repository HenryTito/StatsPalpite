'use strict';

const { z } = require('zod');

const { sequelize } = require('../models');
const { getIngestionEngine } = require('../providers');
const ingestionService = require('../services/ingestionService');
const rankingService = require('../services/rankingService');
const settlementService = require('../services/settlementService');

/**
 * Saúde do serviço. Expõe o estado das fontes e os contadores de fallback,
 * que são a evidência prática do RNF11.
 */
async function health(req, res) {
  const database = await sequelize
    .authenticate()
    .then(() => ({ healthy: true }))
    .catch((error) => ({ healthy: false, error: error.message }));

  const providers = await getIngestionEngine().health();
  const healthy = database.healthy && providers.primary.healthy;

  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ok' : 'degraded',
    uptimeSeconds: Math.round(process.uptime()),
    database,
    providers,
  });
}

/** Janela de sincronização, em dias. O teto evita varrer anos de histórico. */
const syncQuerySchema = z.object({
  days: z.coerce.number().int().positive().max(365).optional(),
});

/** Dispara a sincronização com a fonte externa. Restrita a administradores. */
async function sync(req, res, next) {
  try {
    const days = req.validatedQuery?.days ?? 30;
    const from = new Date();
    from.setUTCDate(from.getUTCDate() - days);
    const to = new Date();
    to.setUTCDate(to.getUTCDate() + 7);

    const summary = await ingestionService.syncAll({ from, to });
    // Resultado novo pode ter chegado: apura na sequência, sem esperar o job.
    const settlement = await settlementService.settlePending();
    res.json({ ...summary, settlement });
  } catch (error) {
    next(error);
  }
}

/** Grava o retrato diário do ranking, que alimenta o RF71. */
async function snapshotRanking(req, res, next) {
  try {
    res.json(await rankingService.captureDailySnapshot());
  } catch (error) {
    next(error);
  }
}

/** Roda o job de resultados na hora (RF09). Restrita a administradores. */
async function settle(req, res, next) {
  try {
    res.json(await settlementService.settlePending());
  } catch (error) {
    next(error);
  }
}

module.exports = { health, sync, snapshotRanking, settle, syncQuerySchema };
