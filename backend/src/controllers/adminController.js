'use strict';

const { z } = require('zod');

const adminResources = require('../services/adminResources');
const auditService = require('../services/auditService');
const moderationService = require('../services/moderationService');
const resultCorrectionService = require('../services/resultCorrectionService');
const screenTimeService = require('../services/screenTimeService');

const uuid = z.string().uuid('Identificador inválido');

const schemas = {
  resourceParams: z.object({ resource: z.string().min(1).max(40) }),
  recordParams: z.object({ resource: z.string().min(1).max(40), id: uuid }),
  list: z.object({
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().positive().optional(),
    pageSize: z.coerce.number().int().positive().max(100).optional(),
  }),
  matchParams: z.object({ id: uuid }),
  result: z.object({
    homeGoals: z.coerce.number().int().min(0).max(99),
    awayGoals: z.coerce.number().int().min(0).max(99),
    reason: z
      .string()
      .trim()
      .min(5, 'Explique a correção em pelo menos 5 caracteres')
      .max(300),
  }),
  audit: z.object({
    userId: uuid.optional(),
    username: z.string().trim().max(24).optional(),
    action: z.string().trim().max(60).optional(),
    from: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    to: z.string().datetime({ offset: true }).or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    limit: z.coerce.number().int().positive().max(200).optional(),
    offset: z.coerce.number().int().min(0).optional(),
  }),
  predictionParams: z.object({ predictionId: uuid }),
  decision: z.object({ decision: z.enum(['approve', 'remove']) }),
  screenTime: z.object({ days: z.coerce.number().int().min(1).max(90).optional() }),
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

const resources = handle(async (req, res) => {
  res.json({ resources: adminResources.listResources() });
});

const resourceSchema = handle(async (req, res) => {
  res.json(adminResources.getResource(req.params.resource).schema());
});

const list = handle(async (req, res) => {
  res.json(await adminResources.getResource(req.params.resource).list(req.validatedQuery));
});

const get = handle(async (req, res) => {
  res.json(await adminResources.getResource(req.params.resource).get(req.params.id));
});

const create = handle(async (req, res) => {
  res.status(201).json(await adminResources.getResource(req.params.resource).create(req.body));
});

const update = handle(async (req, res) => {
  res.json(await adminResources.getResource(req.params.resource).update(req.params.id, req.body));
});

const remove = handle(async (req, res) => {
  res.json(await adminResources.getResource(req.params.resource).remove(req.params.id));
});

const correctResult = handle(async (req, res) => {
  res.json(await resultCorrectionService.correctResult(req.params.id, req.body, req.user.id));
});

const corrections = handle(async (req, res) => {
  res.json({ corrections: await resultCorrectionService.listCorrections(req.params.id) });
});

const audit = handle(async (req, res) => {
  res.json(await auditService.search(req.validatedQuery));
});

const moderationQueue = handle(async (req, res) => {
  res.json(await moderationService.queue());
});

const moderationDecision = handle(async (req, res) => {
  res.json(
    await moderationService.decide(req.user.id, req.params.predictionId, req.body.decision),
  );
});

const screenTime = handle(async (req, res) => {
  res.json(await screenTimeService.report(req.validatedQuery));
});

module.exports = {
  schemas,
  resources,
  resourceSchema,
  list,
  get,
  create,
  update,
  remove,
  correctResult,
  corrections,
  audit,
  moderationQueue,
  moderationDecision,
  screenTime,
};
