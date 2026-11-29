'use strict';

const env = require('../config/env');
const complementares = require('../config/complementares');
const logger = require('../config/logger');
const ingestionService = require('../services/ingestionService');
const notificationEngine = require('../services/notificationEngine');
const rankingService = require('../services/rankingService');
const reportService = require('../services/reportService');
const settlementService = require('../services/settlementService');
const tipService = require('../services/tipService');

/**
 * Jobs periódicos da API (RF09, RF10, RF71).
 *
 *   apuração        a cada SETTLE_INTERVAL_MINUTES — apura partidas encerradas
 *   sincronização   a cada SYNC_INTERVAL_MINUTES — traz resultados novos da fonte
 *
 * Um timer simples, e não uma fila: a API roda numa instância só, e a
 * apuração é idempotente, então uma execução que se sobreponha a outra não
 * credita nada duas vezes. Com mais de uma instância, isto vira um worker
 * separado.
 */

let timers = [];
/** Evita que uma sincronização lenta (fonte com limite de taxa) empilhe outra. */
let syncing = false;

async function settleAndSnapshot() {
  try {
    const result = await settlementService.settlePending();
    // O ranking do dia acompanha cada apuração: é o "atualizado por partida" do RF10.
    if (result.settled) await rankingService.captureDailySnapshot();
  } catch (error) {
    logger.error('job de apuração falhou', { error: error.message });
  }
}

async function syncRecent() {
  if (syncing) return;
  syncing = true;
  try {
    const from = new Date();
    from.setUTCDate(from.getUTCDate() - 3);
    const to = new Date();
    to.setUTCDate(to.getUTCDate() + 7);
    await ingestionService.syncAll({ from, to });
    // Dado novo, rede nova: a dica do dia passa a enxergar os resultados de hoje.
    tipService.resetModel();
    await settleAndSnapshot();
  } catch (error) {
    logger.error('sincronização periódica falhou', { error: error.message });
  } finally {
    syncing = false;
  }
}

/** Motor de notificações (B067): uma passada por intervalo, sem sobreposição. */
let notifying = false;
async function notify() {
  if (notifying) return;
  notifying = true;
  try {
    await notificationEngine.run();
  } catch (error) {
    logger.error('motor de notificações falhou', { error: error.message });
  } finally {
    notifying = false;
  }
}

/** RF40: relatório semanal. Roda de hora em hora; só envia na janela da semana. */
async function weeklyReports() {
  try {
    const result = await reportService.runDue();
    if (result.sent) logger.info('relatórios semanais enviados', { sent: result.sent });
  } catch (error) {
    logger.error('job do relatório semanal falhou', { error: error.message });
  }
}

function start() {
  stop();
  const { settleIntervalMinutes, syncIntervalMinutes, notifyIntervalMinutes } = env.jobs;

  if (settleIntervalMinutes > 0) {
    timers.push(setInterval(settleAndSnapshot, settleIntervalMinutes * 60000));
    // Uma rodada logo no arranque, para não esperar o primeiro intervalo.
    setTimeout(settleAndSnapshot, 5000).unref();
  }
  if (syncIntervalMinutes > 0) {
    timers.push(setInterval(syncRecent, syncIntervalMinutes * 60000));
  }

  if (notifyIntervalMinutes > 0) {
    timers.push(setInterval(notify, notifyIntervalMinutes * 60000));
  }

  const reportMinutes = complementares.report.checkIntervalMinutes;
  if (reportMinutes > 0) {
    timers.push(setInterval(weeklyReports, reportMinutes * 60000));
  }

  timers.forEach((timer) => timer.unref());
  logger.info('jobs agendados', {
    settleIntervalMinutes,
    syncIntervalMinutes,
    notifyIntervalMinutes,
    weeklyReportCheckMinutes: reportMinutes,
  });
}

function stop() {
  timers.forEach((timer) => clearInterval(timer));
  timers = [];
}

module.exports = { start, stop, settleAndSnapshot, syncRecent, notify, weeklyReports };
