'use strict';

const { Op, fn, col, literal } = require('sequelize');

const { sequelize, ScreenTimeReport } = require('../models');

/**
 * Relatório anônimo de tempo por tela (RF64).
 *
 * O app soma o tempo em memória e manda só agregados (tela, segundos,
 * visitas), sem token e sem identificador. O servidor acumula por dia e
 * tela. Um envio maior que um dia inteiro numa tela é descartado na
 * validação: é relógio errado ou abuso, não uso real.
 */
const MAX_SECONDS_PER_ENTRY = 6 * 3600;

async function record({ day, entries }) {
  const merged = new Map();
  for (const entry of entries) {
    const current = merged.get(entry.screen) ?? { seconds: 0, visits: 0 };
    current.seconds += Math.min(entry.seconds, MAX_SECONDS_PER_ENTRY);
    current.visits += entry.visits;
    merged.set(entry.screen, current);
  }

  // Upsert com soma: dois aparelhos enviando ao mesmo tempo não se sobrescrevem.
  for (const [screen, totals] of merged) {
    await sequelize.query(
      `INSERT INTO screen_time_reports (id, day, screen, seconds, visits, created_at, updated_at)
       VALUES (gen_random_uuid(), :day, :screen, :seconds, :visits, NOW(), NOW())
       ON CONFLICT (day, screen) DO UPDATE
         SET seconds = screen_time_reports.seconds + EXCLUDED.seconds,
             visits = screen_time_reports.visits + EXCLUDED.visits,
             updated_at = NOW()`,
      { replacements: { day, screen, seconds: totals.seconds, visits: totals.visits } },
    );
  }
  return { accepted: merged.size };
}

async function report({ days = 7, now = new Date() } = {}) {
  const since = new Date(now);
  since.setUTCDate(since.getUTCDate() - (days - 1));
  const from = since.toISOString().slice(0, 10);

  const rows = await ScreenTimeReport.findAll({
    attributes: [
      'screen',
      [fn('SUM', col('seconds')), 'seconds'],
      [fn('SUM', col('visits')), 'visits'],
    ],
    where: { day: { [Op.gte]: from } },
    group: ['screen'],
    order: [[literal('SUM(seconds)'), 'DESC']],
    raw: true,
  });

  const totalSeconds = rows.reduce((sum, row) => sum + Number(row.seconds), 0);
  return {
    from,
    to: now.toISOString().slice(0, 10),
    totalSeconds,
    screens: rows.map((row) => {
      const seconds = Number(row.seconds);
      const visits = Number(row.visits);
      return {
        screen: row.screen,
        seconds,
        visits,
        averageSeconds: visits ? Math.round(seconds / visits) : 0,
        share: totalSeconds ? Math.round((seconds / totalSeconds) * 1000) / 10 : 0,
      };
    }),
  };
}

module.exports = { record, report, MAX_SECONDS_PER_ENTRY };
