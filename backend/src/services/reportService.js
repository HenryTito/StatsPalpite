'use strict';

const fs = require('fs');
const path = require('path');

const nodemailer = require('nodemailer');
const { Op } = require('sequelize');

const env = require('../config/env');
const settings = require('../config/complementares');
const logger = require('../config/logger');
const { Match, Prediction, Team, User, WeeklyReportSubscription } = require('../models');
const AppError = require('../utils/AppError');
const rankingService = require('./rankingService');

/**
 * Relatório semanal em PDF por e-mail (RF40), nível Mínimo.
 *
 * Toda segunda-feira (WEEKLY_REPORT_WEEKDAY/HOUR_UTC, padrão 08:00 de
 * Brasília) quem se inscreveu recebe um PDF com os últimos 7 dias: pontos,
 * acertos, aproveitamento, posição no ranking e os palpites apurados.
 *
 * Transporte do e-mail:
 *   - SMTP completo no .env (host, usuário e senha): envia de verdade.
 *   - Faltando qualquer um: grava o e-mail inteiro (.eml, com o PDF anexado)
 *     em MAIL_OUTBOX_DIR e registra no log. Assim dá para conferir o que
 *     sairia sem conta de e-mail e sem mandar nada para ninguém por engano.
 */

/**
 * O pdfkit 0.21 depende do fontkit 3, que é só ESM. O Node 24 carrega isso por
 * require(), mas o Jest intercepta o require e não sabe. createRequire do módulo
 * nativo usa o carregador do próprio Node, e o mesmo código roda na API e nos
 * testes gerando um PDF de verdade.
 */
const nativeRequire = process.getBuiltinModule('module').createRequire(__filename);
let PDFDocument = null;
function pdfkit() {
  if (!PDFDocument) PDFDocument = nativeRequire('pdfkit');
  return PDFDocument;
}

const DAY_MS = 86400000;
const CHOICE_LABEL = { home: 'Mandante', draw: 'Empate', away: 'Visitante' };

let transportOverride = null;

/** Testes injetam jsonTransport/streamTransport; nunca sai e-mail de verdade da suíte. */
function useTransport(transport) {
  transportOverride = transport;
}

function smtpConfigured() {
  return Boolean(env.mail.host && env.mail.user && env.mail.password);
}

function getTransport() {
  if (transportOverride) return { mode: 'override', transporter: transportOverride };
  if (smtpConfigured()) {
    return {
      mode: 'smtp',
      transporter: nodemailer.createTransport({
        host: env.mail.host,
        port: env.mail.port,
        secure: env.mail.port === 465,
        auth: { user: env.mail.user, pass: env.mail.password },
      }),
    };
  }
  return {
    mode: 'outbox',
    transporter: nodemailer.createTransport({ streamTransport: true, buffer: true }),
  };
}

function matchLabel(match) {
  if (!match) return '—';
  return `${match.homeTeam?.name ?? '?'} ${match.homeGoals ?? '-'} x ${match.awayGoals ?? '-'} ${match.awayTeam?.name ?? '?'}`;
}

/** Os números da semana. Puro de efeitos: serve ao PDF e à prévia em JSON. */
async function buildWeeklyReport(userId, { now = new Date() } = {}) {
  const user = await User.findByPk(userId, { attributes: ['id', 'username', 'email', 'points'] });
  if (!user) throw AppError.notFound('Usuário não encontrado');

  const until = new Date(now);
  const since = new Date(until.getTime() - 7 * DAY_MS);

  const settled = await Prediction.findAll({
    where: {
      userId,
      status: { [Op.in]: ['won', 'lost'] },
      settledAt: { [Op.gte]: since, [Op.lt]: until },
    },
    include: [
      {
        model: Match,
        as: 'match',
        include: [
          { model: Team, as: 'homeTeam', attributes: ['name'] },
          { model: Team, as: 'awayTeam', attributes: ['name'] },
        ],
      },
    ],
    order: [['settledAt', 'DESC']],
  });

  const hits = settled.filter((p) => p.status === 'won');
  const points = settled.reduce((sum, p) => sum + (p.pointsAwarded ?? 0), 0);
  const staked = settled.reduce((sum, p) => sum + p.stake, 0);
  const best = [...hits].sort((a, b) => (b.pointsAwarded ?? 0) - (a.pointsAwarded ?? 0))[0];
  const position = await rankingService.getUserPosition(userId);

  return {
    user: { id: user.id, username: user.username, email: user.email, totalPoints: user.points },
    period: { from: since.toISOString(), to: until.toISOString() },
    totals: {
      settled: settled.length,
      hits: hits.length,
      hitRate: settled.length ? Math.round((hits.length / settled.length) * 100) : null,
      points,
      staked,
    },
    ranking: { position: position.position ?? null },
    best: best ? { match: matchLabel(best.match), points: best.pointsAwarded } : null,
    predictions: settled.slice(0, 15).map((p) => ({
      match: matchLabel(p.match),
      choice: CHOICE_LABEL[p.choice] ?? p.choice,
      stake: p.stake,
      points: p.pointsAwarded ?? 0,
      won: p.status === 'won',
    })),
  };
}

const formatDay = (iso) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** Desenha o PDF e devolve o Buffer. */
function renderPdf(report) {
  return new Promise((resolve, reject) => {
    const Document = pdfkit();
    const doc = new Document({ size: 'A4', margin: 48, info: { Title: 'Relatório semanal' } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const orange = '#E35A00';
    doc.rect(0, 0, doc.page.width, 90).fill(orange);
    doc.fillColor('#FFFFFF').fontSize(22).text('StatsPalpite', 48, 28);
    doc
      .fontSize(11)
      .text(
        `Relatório semanal · ${formatDay(report.period.from)} a ${formatDay(report.period.to)}`,
        48,
        58,
      );

    doc.moveDown(3).fillColor('#111111').fontSize(16).text(`Olá, ${report.user.username}`, 48, 120);
    doc.moveDown(0.5).fontSize(11).fillColor('#444444');
    if (!report.totals.settled) {
      doc.text('Nenhum palpite seu foi apurado nesta semana. A próxima rodada está aberta no app.');
    } else {
      doc.text(
        `Nesta semana você teve ${report.totals.settled} palpite(s) apurado(s) e acertou ${report.totals.hits}.`,
      );
    }

    // Quadro de números
    const tiles = [
      ['Pontos na semana', String(report.totals.points)],
      ['Aproveitamento', report.totals.hitRate === null ? '—' : `${report.totals.hitRate}%`],
      ['Posição no ranking', report.ranking.position ? `${report.ranking.position}º` : '—'],
      ['Pontos no total', String(report.user.totalPoints)],
    ];
    const top = 200;
    const width = (doc.page.width - 96 - 30) / 4;
    tiles.forEach(([label, value], index) => {
      const x = 48 + index * (width + 10);
      doc.roundedRect(x, top, width, 64, 8).lineWidth(1).stroke('#DDDDDD');
      doc
        .fillColor('#777777')
        .fontSize(9)
        .text(label, x + 10, top + 10, { width: width - 20 });
      doc
        .fillColor(orange)
        .fontSize(20)
        .text(value, x + 10, top + 28, { width: width - 20 });
    });

    let y = top + 90;
    if (report.best) {
      doc.fillColor('#111111').fontSize(12).text('Melhor palpite', 48, y);
      doc
        .fillColor('#444444')
        .fontSize(10)
        .text(`${report.best.match} · +${report.best.points} pts`, 48, y + 16);
      y += 44;
    }

    if (report.predictions.length) {
      doc.fillColor('#111111').fontSize(12).text('Palpites apurados', 48, y);
      y += 20;
      doc.fontSize(9).fillColor('#777777');
      doc.text('Partida', 48, y);
      doc.text('Escolha', 330, y);
      doc.text('Aposta', 410, y);
      doc.text('Pontos', 470, y);
      y += 14;
      report.predictions.forEach((p) => {
        doc
          .fillColor('#222222')
          .fontSize(9)
          .text(p.match, 48, y, { width: 270, ellipsis: true, lineBreak: false });
        doc.text(p.choice, 330, y);
        doc.text(String(p.stake), 410, y);
        doc.fillColor(p.won ? '#00A859' : '#C62828').text(p.won ? `+${p.points}` : '0', 470, y);
        y += 16;
      });
    }

    doc
      .fillColor('#999999')
      .fontSize(8)
      .text(
        'Você recebe este e-mail porque ativou o relatório semanal no app. Desative em Perfil.',
        48,
        doc.page.height - 70,
        { width: doc.page.width - 96 },
      );
    doc.end();
  });
}

async function writeOutbox(info, report) {
  await fs.promises.mkdir(settings.report.outboxDir, { recursive: true });
  const file = path.join(
    settings.report.outboxDir,
    `relatorio-${report.user.username}-${Date.now()}.eml`,
  );
  await fs.promises.writeFile(file, info.message);
  return file;
}

/** Monta e manda (ou grava) o relatório de uma pessoa. */
async function sendWeeklyReport(userId, { now = new Date() } = {}) {
  const report = await buildWeeklyReport(userId, { now });
  const pdf = await renderPdf(report);
  const { mode, transporter } = getTransport();

  const info = await transporter.sendMail({
    from: env.mail.from,
    to: report.user.email,
    subject: `Seu relatório semanal — ${report.totals.points} pts na semana`,
    text: [
      `Olá, ${report.user.username}.`,
      '',
      `Semana de ${formatDay(report.period.from)} a ${formatDay(report.period.to)}:`,
      `- ${report.totals.settled} palpites apurados, ${report.totals.hits} acertos`,
      `- ${report.totals.points} pontos na semana`,
      `- ${report.ranking.position ?? '—'}º no ranking geral`,
      '',
      'O relatório completo está no PDF em anexo.',
    ].join('\n'),
    attachments: [
      { filename: 'relatorio-semanal.pdf', content: pdf, contentType: 'application/pdf' },
    ],
  });

  let outboxFile = null;
  if (mode === 'outbox') {
    outboxFile = await writeOutbox(info, report);
    logger.info('relatório semanal gravado na caixa de saída (SMTP incompleto)', {
      to: report.user.email,
      file: outboxFile,
    });
  }

  await WeeklyReportSubscription.update({ lastSentAt: now }, { where: { userId } });
  return { mode, to: report.user.email, bytes: pdf.length, outboxFile, messageId: info.messageId };
}

/** Início da janela de envio desta semana (o dia/hora configurados mais recentes). */
function currentWindowStart(now) {
  const start = new Date(now);
  start.setUTCHours(settings.report.hourUtc, 0, 0, 0);
  const diff = (start.getUTCDay() - settings.report.weekday + 7) % 7;
  start.setUTCDate(start.getUTCDate() - diff);
  if (start > now) start.setUTCDate(start.getUTCDate() - 7);
  return start;
}

/**
 * Job: envia para quem está inscrito e ainda não recebeu desde a janela desta
 * semana. Rodar de hora em hora é seguro: quem já recebeu não recebe de novo,
 * e uma API que estava fora na segunda manda assim que volta.
 */
async function runDue({ now = new Date() } = {}) {
  const windowStart = currentWindowStart(now);
  const due = await WeeklyReportSubscription.findAll({
    where: {
      enabled: true,
      [Op.or]: [{ lastSentAt: null }, { lastSentAt: { [Op.lt]: windowStart } }],
    },
  });

  const results = [];
  for (const subscription of due) {
    try {
      // eslint-disable-next-line no-await-in-loop
      results.push(await sendWeeklyReport(subscription.userId, { now }));
    } catch (error) {
      logger.error('relatório semanal falhou', {
        userId: subscription.userId,
        error: error.message,
      });
    }
  }
  return { windowStart: windowStart.toISOString(), sent: results.length, results };
}

/** Admin: manda agora para todos os inscritos, ignorando a janela da semana. */
async function sendToAllSubscribers({ now = new Date() } = {}) {
  const subscriptions = await WeeklyReportSubscription.findAll({ where: { enabled: true } });
  const results = [];
  for (const subscription of subscriptions) {
    try {
      // eslint-disable-next-line no-await-in-loop
      results.push(await sendWeeklyReport(subscription.userId, { now }));
    } catch (error) {
      logger.error('relatório semanal falhou', {
        userId: subscription.userId,
        error: error.message,
      });
    }
  }
  return { sent: results.length, results };
}

async function getPreference(userId) {
  const subscription = await WeeklyReportSubscription.findByPk(userId);
  return {
    enabled: subscription?.enabled ?? false,
    lastSentAt: subscription?.lastSentAt ?? null,
    delivery: smtpConfigured() ? 'smtp' : 'outbox',
  };
}

async function setPreference(userId, enabled) {
  const existing = await WeeklyReportSubscription.findByPk(userId);
  if (existing) await existing.update({ enabled });
  // Quem acaba de se inscrever conta como já atendido nesta semana: recebe na próxima segunda,
  // em vez de um e-mail surpresa no mesmo minuto.
  else await WeeklyReportSubscription.create({ userId, enabled, lastSentAt: new Date() });
  return getPreference(userId);
}

module.exports = {
  buildWeeklyReport,
  renderPdf,
  sendWeeklyReport,
  runDue,
  sendToAllSubscribers,
  currentWindowStart,
  getPreference,
  setPreference,
  useTransport,
  smtpConfigured,
};
