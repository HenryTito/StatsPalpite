'use strict';

const { z } = require('zod');

const reportService = require('../services/reportService');
const { handle } = require('./predictionController');

const schemas = {
  preference: z.object({ enabled: z.boolean({ message: 'Informe enabled: true ou false' }) }),
  send: z.object({ userId: z.string().uuid('Identificador de usuário inválido').optional() }),
};

const getPreference = handle(async (req, res) => {
  res.json(await reportService.getPreference(req.user.id));
});

const setPreference = handle(async (req, res) => {
  res.json(await reportService.setPreference(req.user.id, req.body.enabled));
});

/** O próprio PDF da semana, para baixar e compartilhar no app. */
const preview = handle(async (req, res) => {
  const report = await reportService.buildWeeklyReport(req.user.id);
  const pdf = await reportService.renderPdf(report);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="relatorio-semanal.pdf"',
    'Content-Length': String(pdf.length),
  });
  res.send(pdf);
});

/** Admin: dispara agora, para uma pessoa ou para todos os inscritos. */
const sendNow = handle(async (req, res) => {
  if (req.body.userId) {
    res.json({ sent: 1, results: [await reportService.sendWeeklyReport(req.body.userId)] });
    return;
  }
  res.json(await reportService.sendToAllSubscribers());
});

module.exports = { schemas, getPreference, setPreference, preview, sendNow };
