'use strict';

const { z } = require('zod');

const statsService = require('../services/statsService');
const tipService = require('../services/tipService');
const { handle } = require('./predictionController');

const schemas = {
  performance: z.object({ days: z.coerce.number().int().min(1).max(30).optional() }),
  leagues: z
    .object({ a: z.string().uuid(), b: z.string().uuid() })
    .refine((query) => query.a !== query.b, {
      message: 'Selecione duas ligas diferentes',
      path: ['b'],
    }),
};

const performance = handle(async (req, res) => {
  res.json(await statsService.getPerformance(req.user.id, req.validatedQuery));
});

const accuracy = handle(async (req, res) => {
  res.json(await statsService.getAccuracy(req.user.id));
});

const forecast = handle(async (req, res) => {
  res.json(await statsService.getSegmentForecast(req.user.id));
});

const community = handle(async (req, res) => {
  res.json(await statsService.getCommunityStats());
});

const compareLeagues = handle(async (req, res) => {
  const { a, b } = req.validatedQuery;
  res.json(await statsService.compareLeagues(a, b));
});

const tip = handle(async (req, res) => {
  res.json(await tipService.getTipOfTheDay());
});

module.exports = { schemas, performance, accuracy, forecast, community, compareLeagues, tip };
