'use strict';

const { Router } = require('express');

const adminController = require('../controllers/adminController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/**
 * Painel de administração (Motor 8): CRUD genérico, correção de resultado,
 * auditoria, moderação e relatório de tempo por tela. Tudo exige papel admin,
 * e toda escrita passa pela auditoria (RF25).
 */
const router = Router();
const admin = [authenticate, requireRole('admin')];
const { schemas } = adminController;

const resourceAction = (verb) => (req) => `${req.params.resource}:${req.params.id ?? 'novo'}:${verb}`;

router.get('/admin/resources', ...admin, adminController.resources);
router.get(
  '/admin/resources/:resource/schema',
  ...admin,
  validate({ params: schemas.resourceParams }),
  adminController.resourceSchema,
);
router.get(
  '/admin/resources/:resource',
  ...admin,
  validate({ params: schemas.resourceParams, query: schemas.list }),
  adminController.list,
);
router.get(
  '/admin/resources/:resource/:id',
  ...admin,
  validate({ params: schemas.recordParams }),
  adminController.get,
);
router.post(
  '/admin/resources/:resource',
  ...admin,
  validate({ params: schemas.resourceParams }),
  audit('admin.resource.create', resourceAction('create')),
  adminController.create,
);
router.patch(
  '/admin/resources/:resource/:id',
  ...admin,
  validate({ params: schemas.recordParams }),
  audit('admin.resource.update', resourceAction('update')),
  adminController.update,
);
router.delete(
  '/admin/resources/:resource/:id',
  ...admin,
  validate({ params: schemas.recordParams }),
  audit('admin.resource.delete', resourceAction('delete')),
  adminController.remove,
);

// RF14: correção de resultado, com reapuração dos palpites.
router.post(
  '/admin/matches/:id/result',
  ...admin,
  validate({ params: schemas.matchParams, body: schemas.result }),
  audit('admin.match.correct_result', (req) => `match:${req.params.id}`),
  adminController.correctResult,
);
router.get(
  '/admin/matches/:id/corrections',
  ...admin,
  validate({ params: schemas.matchParams }),
  adminController.corrections,
);

// RF25: consulta do log de auditoria.
router.get('/admin/audit', ...admin, validate({ query: schemas.audit }), adminController.audit);

// RF85: fila de moderação.
router.get('/admin/moderation', ...admin, adminController.moderationQueue);
router.post(
  '/admin/moderation/:predictionId',
  ...admin,
  validate({ params: schemas.predictionParams, body: schemas.decision }),
  audit('admin.moderation.decide', (req) => `prediction:${req.params.predictionId}`),
  adminController.moderationDecision,
);

// RF64: relatório anônimo de tempo por tela.
router.get(
  '/admin/reports/screen-time',
  ...admin,
  validate({ query: schemas.screenTime }),
  adminController.screenTime,
);

module.exports = router;
