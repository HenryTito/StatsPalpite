'use strict';

const { Op, fn, col } = require('sequelize');

const { Prediction } = require('../models');
const { toPercentages } = require('../utils/percentage');

/**
 * Distribuição dos palpites da comunidade (RF24).
 *
 * Fica num módulo próprio porque é usada pelo resumo diário e pelo detalhe da
 * partida, e o detalhe não pode depender do resumo (que já depende dele).
 */

/** Distribuição dos palpites da comunidade para uma partida (RF24). */
async function predictionBreakdown(matchIds) {
  if (!matchIds.length) return new Map();

  const rows = await Prediction.findAll({
    attributes: ['matchId', 'choice', [fn('COUNT', col('id')), 'total']],
    where: { matchId: { [Op.in]: matchIds }, status: { [Op.ne]: 'cancelled' } },
    group: ['matchId', 'choice'],
    raw: true,
  });

  const byMatch = new Map();
  rows.forEach((row) => {
    const entry = byMatch.get(row.matchId) ?? { home: 0, draw: 0, away: 0, total: 0 };
    const count = Number(row.total);
    entry[row.choice] = count;
    entry.total += count;
    byMatch.set(row.matchId, entry);
  });

  // Converte contagem em percentual fechando exatamente em 100.
  byMatch.forEach((entry) => {
    if (!entry.total) return;
    entry.percentages = toPercentages({ home: entry.home, draw: entry.draw, away: entry.away });
  });

  return byMatch;
}

module.exports = { predictionBreakdown };
