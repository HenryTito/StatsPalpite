'use strict';

const { Router } = require('express');

const liveController = require('../controllers/liveController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const { validate } = require('../middlewares/validate');

/**
 * Palpite ao vivo — RF51 (Sprint 3, complementares). O caminho principal é o
 * WebSocket em /api/v1/live; estas rotas são o fallback de quem está no polling.
 */
const router = Router();
const byId = validate({ params: liveController.schemas.byId });

router.get('/matches/:id/live-picks', authenticate, byId, liveController.tally);
router.post(
  '/matches/:id/live-picks',
  authenticate,
  byId,
  validate({ body: liveController.schemas.pick }),
  liveController.pick,
);
router.get('/admin/runtime', authenticate, requireRole('admin'), liveController.runtime);

module.exports = router;
