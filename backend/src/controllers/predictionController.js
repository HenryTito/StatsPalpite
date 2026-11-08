'use strict';

const { z } = require('zod');

const predictionService = require('../services/predictionService');

const schemas = {
  create: z.object({
    matchId: z.string().uuid('Identificador de partida inválido'),
    choice: z.enum(['home', 'draw', 'away'], { message: 'Escolha inválida' }),
    stake: z.coerce
      .number()
      .int('A aposta precisa ser um número inteiro')
      .min(predictionService.MIN_STAKE)
      .max(predictionService.MAX_STAKE),
    justification: z.string().max(500, 'A justificativa aceita até 500 caracteres').optional(),
  }),

  list: z.object({ status: z.enum(['pending', 'settled']).optional() }),

  byId: z.object({ id: z.string().uuid('Identificador de palpite inválido') }),
};

async function create(req, res, next) {
  try {
    const prediction = await predictionService.create({ userId: req.user.id, ...req.body });
    res.status(201).json(prediction);
  } catch (error) {
    next(error);
  }
}

async function list(req, res, next) {
  try {
    const predictions = await predictionService.listForUser(req.user.id, req.validatedQuery);
    res.json({ total: predictions.length, predictions });
  } catch (error) {
    next(error);
  }
}

async function cancel(req, res, next) {
  try {
    res.json(await predictionService.cancel({ userId: req.user.id, predictionId: req.params.id }));
  } catch (error) {
    next(error);
  }
}

module.exports = { schemas, create, list, cancel };
