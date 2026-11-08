'use strict';

const { z } = require('zod');

const predictionService = require('../services/predictionService');
const socialService = require('../services/socialService');

/** Placar palpitado, opcional; pago a 5x quando exato (RF09). */
const predictedScore = z
  .object({
    home: z.coerce.number().int().min(0).max(20),
    away: z.coerce.number().int().min(0).max(20),
  })
  .optional();

const item = z.object({
  matchId: z.string().uuid('Identificador de partida inválido'),
  choice: z.enum(['home', 'draw', 'away'], { message: 'Escolha inválida' }),
  stake: z.coerce
    .number()
    .int('A aposta precisa ser um número inteiro')
    .min(predictionService.MIN_STAKE)
    .max(predictionService.MAX_STAKE),
  predictedScore,
  justification: z.string().max(500, 'A justificativa aceita até 500 caracteres').optional(),
});

const schemas = {
  create: item,

  batch: z.object({
    items: z
      .array(item)
      .min(1, 'Envie pelo menos um palpite')
      .max(
        predictionService.MAX_BATCH,
        `Um palpite múltiplo aceita até ${predictionService.MAX_BATCH} partidas`,
      ),
  }),

  list: z.object({ status: z.enum(['pending', 'settled']).optional() }),

  byId: z.object({ id: z.string().uuid('Identificador de palpite inválido') }),

  reaction: z.object({ emoji: z.string().min(1).max(8) }),
};

/** Embrulha um handler assíncrono no tratamento de erro padrão. */
const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

const create = handle(async (req, res) => {
  res.status(201).json(await predictionService.create({ userId: req.user.id, ...req.body }));
});

const createBatch = handle(async (req, res) => {
  const predictions = await predictionService.createMany({
    userId: req.user.id,
    items: req.body.items,
  });
  res.status(201).json({ total: predictions.length, predictions });
});

const list = handle(async (req, res) => {
  const predictions = await predictionService.listForUser(req.user.id, req.validatedQuery);
  res.json({ total: predictions.length, predictions });
});

const cancel = handle(async (req, res) => {
  res.json(await predictionService.cancel({ userId: req.user.id, predictionId: req.params.id }));
});

const budget = handle(async (req, res) => {
  res.json(await predictionService.getBudget(req.user.id));
});

const replay = handle(async (req, res) => {
  res.json(await predictionService.getReplay({ predictionId: req.params.id }));
});

const like = handle(async (req, res) => {
  res.json(await socialService.like(req.user.id, req.params.id));
});

const unlike = handle(async (req, res) => {
  res.json(await socialService.unlike(req.user.id, req.params.id));
});

const react = handle(async (req, res) => {
  res.json(await socialService.toggleReaction(req.user.id, req.params.id, req.body.emoji));
});

const highlight = handle(async (req, res) => {
  res.json(await socialService.getRoundHighlight(req.user?.id ?? null));
});

module.exports = {
  schemas,
  handle,
  create,
  createBatch,
  list,
  cancel,
  budget,
  replay,
  like,
  unlike,
  react,
  highlight,
};
