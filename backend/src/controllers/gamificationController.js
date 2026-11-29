'use strict';

const { z } = require('zod');

const achievementService = require('../services/gamification/achievementService');
const challengeService = require('../services/gamification/challengeService');
const practiceService = require('../services/practiceService');

const schemas = {
  practiceList: z.object({ limit: z.coerce.number().int().min(1).max(30).optional() }),
  practiceCreate: z.object({
    matchId: z.string().uuid('Identificador de partida inválido'),
    choice: z.enum(['home', 'draw', 'away'], { message: 'Escolha inválida' }),
    predictedScore: z
      .object({
        home: z.coerce.number().int().min(0).max(20),
        away: z.coerce.number().int().min(0).max(20),
      })
      .nullish(),
  }),
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

/** RF19: catálogo de conquistas com o que o usuário já ganhou. */
const myAchievements = handle(async (req, res) => {
  res.json(await achievementService.listForUser(req.user.id));
});

/** RF61: desafio do dia. */
const todayChallenge = handle(async (req, res) => {
  res.json(await challengeService.getToday({ userId: req.user?.id ?? null }));
});

/** RF79: partidas antigas para praticar, sem o placar. */
const practiceMatches = handle(async (req, res) => {
  res.json({ matches: await practiceService.listMatches(req.user.id, req.validatedQuery) });
});

const practiceCreate = handle(async (req, res) => {
  res.status(201).json(await practiceService.create({ userId: req.user.id, ...req.body }));
});

const practiceSummary = handle(async (req, res) => {
  res.json(await practiceService.summary(req.user.id));
});

module.exports = {
  schemas,
  myAchievements,
  todayChallenge,
  practiceMatches,
  practiceCreate,
  practiceSummary,
};
