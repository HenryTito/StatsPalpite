'use strict';

const { z } = require('zod');

const notificationEngine = require('../services/notificationEngine');
const notificationService = require('../services/notificationService');
const { CONFIGURABLE_TYPES } = require('../services/notificationRules');
const { handle } = require('./predictionController');

const typeFlags = z
  .object(Object.fromEntries(CONFIGURABLE_TYPES.map((type) => [type, z.boolean().optional()])))
  .strict();

const schemas = {
  device: z.object({
    token: z.string().trim().min(10, 'Token inválido').max(4096),
    provider: z.enum(['fcm', 'expo']).optional(),
    platform: z.enum(['android', 'ios', 'web']).optional(),
  }),
  deviceToken: z.object({ token: z.string().trim().min(10).max(4096) }),
  list: z.object({
    limit: z.coerce.number().int().positive().max(100).optional(),
    before: z.coerce.date().optional(),
    unread: z
      .enum(['true', 'false', '1', '0'])
      .transform((value) => value === 'true' || value === '1')
      .optional(),
  }),
  byId: z.object({ id: z.string().uuid('Identificador inválido') }),
  matchId: z.object({ matchId: z.string().uuid('Identificador de partida inválido') }),
  teamId: z.object({ teamId: z.string().uuid('Identificador de time inválido') }),
  preferences: z
    .object({ types: typeFlags.optional(), sounds: typeFlags.optional() })
    .refine((value) => value.types || value.sounds, 'Envie types ou sounds'),
  dnd: z.object({ duration: z.enum(['1h', '1d', '1w', 'off']) }),
  favorites: z.object({ since: z.coerce.date().optional() }),
};

const registerDevice = handle(async (req, res) => {
  res.status(201).json(await notificationService.registerDevice(req.user.id, req.body));
});

const unregisterDevice = handle(async (req, res) => {
  res.json(await notificationService.unregisterDevice(req.user.id, req.body.token));
});

const list = handle(async (req, res) => {
  res.json(await notificationService.listNotifications(req.user.id, req.validatedQuery));
});

const markRead = handle(async (req, res) => {
  res.json(await notificationService.markRead(req.user.id, req.params.id));
});

const markAllRead = handle(async (req, res) => {
  res.json(await notificationService.markAllRead(req.user.id));
});

const getPreferences = handle(async (req, res) => {
  res.json(await notificationService.getPreferences(req.user.id));
});

const updatePreferences = handle(async (req, res) => {
  res.json(await notificationService.updatePreferences(req.user.id, req.body));
});

const setDoNotDisturb = handle(async (req, res) => {
  res.json(await notificationService.setDoNotDisturb(req.user.id, req.body.duration));
});

const sendTest = handle(async (req, res) => {
  res.status(201).json(await notificationService.sendTest(req.user.id));
});

const listFavorites = handle(async (req, res) => {
  res.json(await notificationService.listFavorites(req.user.id, req.validatedQuery));
});

const addFavorite = handle(async (req, res) => {
  res.json(await notificationService.addFavorite(req.user.id, req.params.matchId));
});

const removeFavorite = handle(async (req, res) => {
  res.json(await notificationService.removeFavorite(req.user.id, req.params.matchId));
});

const favoriteStatus = handle(async (req, res) => {
  res.json({
    matchId: req.params.matchId,
    favorite: await notificationService.isFavorite(req.user.id, req.params.matchId),
  });
});

const listWatchedTeams = handle(async (req, res) => {
  res.json(await notificationService.listWatchedTeams(req.user.id));
});

const watchTeam = handle(async (req, res) => {
  res.json(await notificationService.watchTeam(req.user.id, req.params.teamId));
});

const unwatchTeam = handle(async (req, res) => {
  res.json(await notificationService.unwatchTeam(req.user.id, req.params.teamId));
});

const runEngine = handle(async (req, res) => {
  res.json(await notificationEngine.run());
});

module.exports = {
  schemas,
  registerDevice,
  unregisterDevice,
  list,
  markRead,
  markAllRead,
  getPreferences,
  updatePreferences,
  setDoNotDisturb,
  sendTest,
  listFavorites,
  addFavorite,
  removeFavorite,
  favoriteStatus,
  listWatchedTeams,
  watchTeam,
  unwatchTeam,
  runEngine,
};
