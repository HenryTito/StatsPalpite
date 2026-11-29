'use strict';

const { Router } = require('express');

const controller = require('../controllers/syncController');
const { authenticate } = require('../middlewares/authenticate');
const { validate } = require('../middlewares/validate');

/** Sprint 3 — sincronização (RF21) e integridade (RF73). */
const router = Router();

router.post('/sync', authenticate, validate({ body: controller.schemas.sync }), controller.sync);
router.get(
  '/sync/checksum',
  authenticate,
  validate({ query: controller.schemas.checksum }),
  controller.checksum,
);

module.exports = router;
