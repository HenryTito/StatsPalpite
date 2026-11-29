'use strict';

const { Router } = require('express');
const rateLimit = require('express-rate-limit');

const personalizationController = require('../controllers/personalizationController');
const env = require('../config/env');
const { authenticate } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/** Preferências (RF58), exportação (RF17), telemetria anônima (RF64) e sinalização (RF85). */
const router = Router();
const { schemas } = personalizationController;

// A telemetria não tem autenticação (é anônima); o limite por IP impede que
// alguém infle o relatório em laço.
const telemetryLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
});

router.patch(
  '/users/me/preferences',
  authenticate,
  validate({ body: schemas.preferences }),
  audit('user.update_preferences', () => 'preferences'),
  personalizationController.updatePreferences,
);

router.get(
  '/predictions/me/export.csv',
  authenticate,
  audit('prediction.export_csv', () => 'predictions:csv'),
  personalizationController.exportPredictions,
);

router.post(
  '/telemetry/screen-time',
  telemetryLimiter,
  validate({ body: schemas.screenTime }),
  personalizationController.recordScreenTime,
);

router.post(
  '/predictions/:id/flags',
  authenticate,
  validate({ params: schemas.flagParams, body: schemas.flag }),
  audit('prediction.flag', (req) => `prediction:${req.params.id}`),
  personalizationController.flagPrediction,
);

module.exports = router;
