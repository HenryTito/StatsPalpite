'use strict';

const { z } = require('zod');

const { League } = require('../models');
const exportService = require('../services/exportService');
const moderationService = require('../services/moderationService');
const screenTimeService = require('../services/screenTimeService');
const AppError = require('../utils/AppError');

const schemas = {
  preferences: z
    .object({
      /** Nulo volta a acompanhar todas as ligas. */
      followedLeagueIds: z.array(z.string().uuid()).max(50).nullable(),
    })
    .strict(),
  screenTime: z.object({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dia no formato AAAA-MM-DD'),
    entries: z
      .array(
        z.object({
          // Nome de rota do app: letras, sem espaço. Nada de texto livre.
          screen: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,59}$/, 'Nome de tela inválido'),
          seconds: z.coerce.number().int().min(0).max(screenTimeService.MAX_SECONDS_PER_ENTRY),
          visits: z.coerce.number().int().min(0).max(1000),
        }),
      )
      .min(1)
      .max(60),
  }),
  flagParams: z.object({ id: z.string().uuid('Identificador de palpite inválido') }),
  flag: z.object({ reason: z.enum(moderationService.REASONS) }),
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

const updatePreferences = handle(async (req, res) => {
  const ids = req.body.followedLeagueIds;
  if (ids) {
    const unique = [...new Set(ids)];
    const found = await League.count({ where: { id: unique } });
    if (found !== unique.length) {
      throw AppError.unprocessable('Uma das ligas não existe', { code: 'UNKNOWN_LEAGUE' });
    }
    // Lista vazia vira "todas": acompanhar nenhuma liga esvaziaria o app.
    req.user.followedLeagueIds = unique.length ? unique : null;
  } else {
    req.user.followedLeagueIds = null;
  }
  await req.user.save();
  res.json({ user: req.user.toJSON() });
});

const exportPredictions = handle(async (req, res) => {
  const { csv } = await exportService.predictionsCsv(req.user.id);
  const day = new Date().toISOString().slice(0, 10);
  res
    .set('Content-Type', 'text/csv; charset=utf-8')
    .set('Content-Disposition', `attachment; filename="palpites-${day}.csv"`)
    .send(csv);
});

const recordScreenTime = handle(async (req, res) => {
  res.status(202).json(await screenTimeService.record(req.body));
});

const flagPrediction = handle(async (req, res) => {
  res.status(201).json(await moderationService.flag(req.user.id, req.params.id, req.body.reason));
});

module.exports = { schemas, updatePreferences, exportPredictions, recordScreenTime, flagPrediction };
