'use strict';

const { z } = require('zod');

const digestService = require('../services/digestService');
const { isoDate } = require('../utils/validators');

const schemas = {
  daily: z.object({
    date: isoDate.optional(),
    tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
  }),
  bulletin: z.object({ days: z.coerce.number().int().positive().max(30).optional() }),
};

async function daily(req, res, next) {
  try {
    const { date, tzOffset } = req.validatedQuery;
    res.json(
      await digestService.getDailyDigest({
        userId: req.user?.id ?? null,
        day: date ?? null,
        tzOffset: tzOffset ?? 0,
      }),
    );
  } catch (error) {
    next(error);
  }
}

async function bulletin(req, res, next) {
  try {
    res.json(await digestService.getPreviousRoundBulletin(req.validatedQuery));
  } catch (error) {
    next(error);
  }
}

module.exports = { schemas, daily, bulletin };
