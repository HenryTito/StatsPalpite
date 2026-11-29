'use strict';

const { z } = require('zod');

const syncService = require('../services/syncService');

const item = z.object({
  namespace: z.string().min(2).max(40),
  key: z.string().min(1).max(120),
  value: z.unknown().optional(),
  deleted: z.boolean().optional(),
  updatedAt: z.string().datetime({ offset: true, message: 'Horário em ISO 8601' }),
});

const schemas = {
  sync: z.object({
    since: z.string().datetime({ offset: true }).nullish(),
    items: z.array(item).max(syncService.MAX_ITEMS).default([]),
  }),
  checksum: z.object({ namespace: z.string().min(2).max(40) }),
};

const handle = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

/** RF21: envia as mudanças do aparelho e recebe as do servidor. */
const sync = handle(async (req, res) => {
  res.json(await syncService.sync({ userId: req.user.id, ...req.body }));
});

/** RF73: checksum do namespace para o app conferir a integridade. */
const checksum = handle(async (req, res) => {
  res.json(await syncService.checksum({ userId: req.user.id, ...req.validatedQuery }));
});

module.exports = { schemas, sync, checksum };
