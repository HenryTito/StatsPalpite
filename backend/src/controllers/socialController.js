'use strict';

const { z } = require('zod');

const socialService = require('../services/socialService');
const { searchTerm } = require('../utils/validators');
const { handle } = require('./predictionController');

const schemas = {
  byId: z.object({ id: z.string().uuid('Identificador de usuário inválido') }),
  search: z.object({ q: searchTerm }),
  feed: z.object({
    limit: z.coerce.number().int().positive().max(100).optional(),
    before: z.coerce.date().optional(),
  }),
};

const follow = handle(async (req, res) => {
  res.json(await socialService.follow(req.user.id, req.params.id));
});

const unfollow = handle(async (req, res) => {
  res.json(await socialService.unfollow(req.user.id, req.params.id));
});

const profile = handle(async (req, res) => {
  res.json(await socialService.getProfile(req.user.id, req.params.id));
});

const search = handle(async (req, res) => {
  res.json({ users: await socialService.searchUsers(req.user.id, req.validatedQuery.q) });
});

const feed = handle(async (req, res) => {
  res.json(await socialService.getFeed(req.user.id, req.validatedQuery));
});

module.exports = { schemas, follow, unfollow, profile, search, feed };
