'use strict';

const { Router } = require('express');

const reportController = require('../controllers/reportController');
const { authenticate, requireRole } = require('../middlewares/authenticate');
const { audit } = require('../middlewares/auditLog');
const { validate } = require('../middlewares/validate');

/** Relatório semanal em PDF por e-mail — RF40 (Sprint 3, complementares). */
const router = Router();

router.get('/reports/weekly/preference', authenticate, reportController.getPreference);
router.put(
  '/reports/weekly/preference',
  authenticate,
  validate({ body: reportController.schemas.preference }),
  audit('report.weekly_preference'),
  reportController.setPreference,
);
router.get('/reports/weekly/preview', authenticate, reportController.preview);
router.post(
  '/admin/reports/weekly/send',
  authenticate,
  requireRole('admin'),
  validate({ body: reportController.schemas.send }),
  audit('admin.weekly_report_send'),
  reportController.sendNow,
);

module.exports = router;
