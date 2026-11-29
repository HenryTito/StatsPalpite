'use strict';

const { Router } = require('express');

const audioController = require('../controllers/audioController');
const { authenticate } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/** Áudio do palpite — RF50 (Sprint 3, complementares). */
const router = Router();
const byId = validate({ params: audioController.schemas.byId });

// O multer vem antes da validação do corpo: o campo durationMs chega no multipart.
router.post(
  '/predictions/:id/audio',
  authenticate,
  byId,
  audioController.receiveAudio,
  validate({ body: audioController.schemas.upload }),
  audit('prediction.audio_upload', (req) => `prediction:${req.params.id}`),
  audioController.upload,
);
router.get('/predictions/:id/audio', authenticate, byId, audioController.stream);
router.delete('/predictions/:id/audio', authenticate, byId, audioController.remove);

module.exports = router;
