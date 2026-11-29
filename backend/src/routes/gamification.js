'use strict';

const { Router } = require('express');

const controller = require('../controllers/gamificationController');
const { authenticate, optionalAuthenticate } = require('../middlewares/authenticate');
const { validate } = require('../middlewares/validate');

/** Sprint 3 — gamificação: conquistas (RF19), desafio diário (RF61) e prática (RF79). */
const router = Router();

router.get('/achievements/me', authenticate, controller.myAchievements);
router.get('/challenges/today', optionalAuthenticate, controller.todayChallenge);
router.get(
  '/practice/matches',
  authenticate,
  validate({ query: controller.schemas.practiceList }),
  controller.practiceMatches,
);
router.post(
  '/practice/predictions',
  authenticate,
  validate({ body: controller.schemas.practiceCreate }),
  controller.practiceCreate,
);
router.get('/practice/me', authenticate, controller.practiceSummary);

module.exports = router;
