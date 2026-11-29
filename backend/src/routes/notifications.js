'use strict';

const { Router } = require('express');

const controller = require('../controllers/notificationController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/**
 * Rotas do Motor 6 — notificações e alertas (B067 a B075). Todas exigem
 * sessão: notificação, favorito e time observado são sempre de alguém.
 */
const router = Router();
const { schemas } = controller;

// Aparelhos (B067)
router.post('/devices', authenticate, validate({ body: schemas.device }), controller.registerDevice);
router.delete(
  '/devices',
  authenticate,
  validate({ body: schemas.deviceToken }),
  controller.unregisterDevice,
);

// Caixa de notificações (B067)
router.get('/notifications', authenticate, validate({ query: schemas.list }), controller.list);
router.post('/notifications/read-all', authenticate, controller.markAllRead);
router.post('/notifications/test', authenticate, controller.sendTest);
router.post(
  '/notifications/:id/read',
  authenticate,
  validate({ params: schemas.byId }),
  controller.markRead,
);

// Preferências, sons e não perturbe (RF20, RF78, RF82)
router.get('/notifications/preferences', authenticate, controller.getPreferences);
router.patch(
  '/notifications/preferences',
  authenticate,
  validate({ body: schemas.preferences }),
  controller.updatePreferences,
);
router.post(
  '/notifications/dnd',
  authenticate,
  validate({ body: schemas.dnd }),
  controller.setDoNotDisturb,
);

// Favoritos sincronizados (RF38)
router.get(
  '/favorites/matches',
  authenticate,
  validate({ query: schemas.favorites }),
  controller.listFavorites,
);
router.get(
  '/favorites/matches/:matchId',
  authenticate,
  validate({ params: schemas.matchId }),
  controller.favoriteStatus,
);
router.post(
  '/favorites/matches/:matchId',
  authenticate,
  validate({ params: schemas.matchId }),
  controller.addFavorite,
);
router.delete(
  '/favorites/matches/:matchId',
  authenticate,
  validate({ params: schemas.matchId }),
  controller.removeFavorite,
);

// Times observados (RF69)
router.get('/watchlist/teams', authenticate, controller.listWatchedTeams);
router.post(
  '/watchlist/teams/:teamId',
  authenticate,
  validate({ params: schemas.teamId }),
  controller.watchTeam,
);
router.delete(
  '/watchlist/teams/:teamId',
  authenticate,
  validate({ params: schemas.teamId }),
  controller.unwatchTeam,
);

// Operação: roda o motor agora, sem esperar o próximo minuto.
router.post(
  '/admin/notifications/run',
  authenticate,
  requireRole('admin'),
  audit('admin.notifications_run'),
  controller.runEngine,
);

module.exports = router;
