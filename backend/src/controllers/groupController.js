'use strict';

const { z } = require('zod');

const groupService = require('../services/groupService');
const { handle } = require('./predictionController');

const schemas = {
  create: z.object({
    name: z
      .string({ message: 'Informe o nome do grupo' })
      .trim()
      .min(3, 'O nome precisa de pelo menos 3 letras')
      .max(40, 'O nome pode ter até 40 letras'),
  }),
  join: z.object({
    code: z
      .string({ message: 'Informe o código de convite' })
      .trim()
      .min(8, 'O código tem 8 caracteres')
      .max(12, 'O código tem 8 caracteres'),
  }),
  byId: z.object({ id: z.string().uuid('Identificador de grupo inválido') }),
  member: z.object({
    id: z.string().uuid('Identificador de grupo inválido'),
    userId: z.string().uuid('Identificador de usuário inválido'),
  }),
};

const create = handle(async (req, res) => {
  res.status(201).json(await groupService.create(req.user.id, req.body));
});

const join = handle(async (req, res) => {
  res.status(201).json(await groupService.join(req.user.id, req.body.code));
});

const listMine = handle(async (req, res) => {
  res.json({ groups: await groupService.listMine(req.user.id) });
});

const detail = handle(async (req, res) => {
  res.json(await groupService.getGroup(req.user.id, req.params.id));
});

const leave = handle(async (req, res) => {
  res.json(await groupService.leave(req.user.id, req.params.id));
});

const regenerateCode = handle(async (req, res) => {
  res.json(await groupService.regenerateCode(req.user.id, req.params.id));
});

const removeMember = handle(async (req, res) => {
  res.json(await groupService.removeMember(req.user.id, req.params.id, req.params.userId));
});

module.exports = { schemas, create, join, listMine, detail, leave, regenerateCode, removeMember };
