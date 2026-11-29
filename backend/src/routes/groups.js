'use strict';

const { Router } = require('express');

const groupController = require('../controllers/groupController');
const { authenticate } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/** Grupos privados — RF23 (Sprint 3, complementares). */
const router = Router();
const byId = validate({ params: groupController.schemas.byId });

router.get('/groups', authenticate, groupController.listMine);
router.post(
  '/groups',
  authenticate,
  validate({ body: groupController.schemas.create }),
  audit('group.create'),
  groupController.create,
);
router.post(
  '/groups/join',
  authenticate,
  validate({ body: groupController.schemas.join }),
  audit('group.join'),
  groupController.join,
);
router.get('/groups/:id', authenticate, byId, groupController.detail);
router.post('/groups/:id/leave', authenticate, byId, audit('group.leave'), groupController.leave);
router.post(
  '/groups/:id/invite-code',
  authenticate,
  byId,
  audit('group.regenerate_code'),
  groupController.regenerateCode,
);
router.delete(
  '/groups/:id/members/:userId',
  authenticate,
  validate({ params: groupController.schemas.member }),
  audit('group.remove_member'),
  groupController.removeMember,
);

module.exports = router;
