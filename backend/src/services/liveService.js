'use strict';

const { fn, col } = require('sequelize');

const { LivePick, Match } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Palpite ao vivo (RF51), nível Demonstrativo: durante a partida, cada pessoa
 * escolhe quem marca o próximo gol (mandante, visitante ou ninguém mais) e
 * pode mudar de ideia. A contagem é transmitida pelo canal WebSocket.
 *
 * Limitação declarada: o palpite ao vivo não vale ponto. Apurá-lo exigiria
 * saber o minuto exato de cada gol em tempo real, e a fonte gratuita não
 * publica lances.
 */

const PICKS = ['home', 'away', 'none'];

async function tally(matchId, viewerId = null) {
  const rows = await LivePick.findAll({
    attributes: ['pick', [fn('COUNT', col('id')), 'total']],
    where: { matchId },
    group: ['pick'],
    raw: true,
  });
  const counts = { home: 0, away: 0, none: 0 };
  rows.forEach((row) => {
    counts[row.pick] = Number(row.total);
  });
  const total = counts.home + counts.away + counts.none;
  const percent = (value) => (total ? Math.round((value / total) * 100) : 0);

  let myPick = null;
  if (viewerId) {
    const mine = await LivePick.findOne({
      where: { matchId, userId: viewerId },
      attributes: ['pick'],
    });
    myPick = mine?.pick ?? null;
  }

  return {
    matchId,
    total,
    counts,
    percentages: {
      home: percent(counts.home),
      away: percent(counts.away),
      none: percent(counts.none),
    },
    myPick,
  };
}

async function setPick(userId, matchId, pick) {
  if (!PICKS.includes(pick)) {
    throw AppError.unprocessable('Escolha inválida', { code: 'INVALID_LIVE_PICK' });
  }
  const match = await Match.findByPk(matchId, { attributes: ['id', 'status', 'minute'] });
  if (!match) throw AppError.notFound('Partida não encontrada');
  if (match.status !== 'live') {
    throw AppError.unprocessable('O palpite ao vivo só vale com a partida em andamento', {
      code: 'MATCH_NOT_LIVE',
    });
  }

  const existing = await LivePick.findOne({ where: { matchId, userId } });
  if (existing) await existing.update({ pick, minute: match.minute });
  else await LivePick.create({ matchId, userId, pick, minute: match.minute });

  return tally(matchId, userId);
}

module.exports = { PICKS, tally, setPick };
