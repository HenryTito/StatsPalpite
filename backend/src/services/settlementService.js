'use strict';

const { Op, QueryTypes } = require('sequelize');

const logger = require('../config/logger');
const { sequelize, Match, Prediction, User, RankingChange } = require('../models');
const achievementService = require('./gamification/achievementService');
const challengeService = require('./gamification/challengeService');

/**
 * Apuração de palpites (RF09) e registro das mudanças de ranking (RF84).
 *
 * Regra de pontuação:
 *   placar exato         → 5x a aposta
 *   vencedor correto     → 2x a aposta
 *   errou                → 0
 *
 * O placar exato não soma com o vencedor: quem acerta o placar recebe 5x, não
 * 7x. O documento fala em "2x vencedor, 5x placar exato" como faixas, e somar
 * faria o palpite com placar valer sempre mais do que o próprio multiplicador
 * anunciado na tela.
 */
const MULTIPLIERS = Object.freeze({ winner: 2, exact: 5 });

/** Pontos de um palpite contra o placar final. Pura, para ser testada sem banco. */
function scorePrediction(prediction, { homeGoals, awayGoals }) {
  let outcome = 'draw';
  if (homeGoals > awayGoals) outcome = 'home';
  if (homeGoals < awayGoals) outcome = 'away';

  const hasScore =
    prediction.predictedHomeGoals !== null &&
    prediction.predictedHomeGoals !== undefined &&
    prediction.predictedAwayGoals !== null &&
    prediction.predictedAwayGoals !== undefined;

  if (
    hasScore &&
    prediction.predictedHomeGoals === homeGoals &&
    prediction.predictedAwayGoals === awayGoals
  ) {
    return { status: 'won', pointsAwarded: prediction.stake * MULTIPLIERS.exact, exact: true };
  }

  if (prediction.choice === outcome) {
    return { status: 'won', pointsAwarded: prediction.stake * MULTIPLIERS.winner, exact: false };
  }

  return { status: 'lost', pointsAwarded: 0, exact: false };
}

/**
 * Posição de todos os usuários, com o mesmo desempate do ranking global
 * (pontos, depois antiguidade da conta).
 */
async function positions(transaction) {
  const rows = await sequelize.query(
    `
      SELECT id, points,
             ROW_NUMBER() OVER (ORDER BY points DESC, created_at ASC) AS position
      FROM users
      WHERE deleted_at IS NULL
    `,
    { type: QueryTypes.SELECT, transaction },
  );
  return new Map(
    rows.map((row) => [row.id, { position: Number(row.position), points: row.points }]),
  );
}

/**
 * Apura todos os palpites pendentes de uma partida encerrada.
 *
 * Idempotente: só toca palpites ainda 'pending', e trava as linhas durante a
 * transação, então dois jobs simultâneos não creditam o mesmo palpite duas
 * vezes.
 *
 * @returns {Promise<{matchId: string, settled: number, won: number, lost: number, exact: number}>}
 */
async function settleMatch(matchId) {
  return sequelize.transaction(async (transaction) => {
    const match = await Match.findByPk(matchId, { transaction });
    const empty = { matchId, settled: 0, won: 0, lost: 0, exact: 0, cancelled: 0, bonus: 0 };
    if (!match) return empty;

    // Partida cancelada: os palpites perdem o objeto e são cancelados, sem pontos.
    if (match.status === 'cancelled') {
      const [cancelled] = await Prediction.update(
        { status: 'cancelled' },
        { where: { matchId, status: 'pending' }, transaction },
      );
      return { ...empty, cancelled };
    }

    if (match.status !== 'finished' || match.homeGoals === null || match.awayGoals === null) {
      return empty;
    }

    const pending = await Prediction.findAll({
      where: { matchId, status: 'pending' },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!pending.length) return empty;

    const before = await positions(transaction);
    const settledAt = new Date();
    const credit = new Map();
    const tally = { ...empty, settled: pending.length };

    for (const prediction of pending) {
      const result = scorePrediction(prediction, match);
      await prediction.update(
        { status: result.status, pointsAwarded: result.pointsAwarded, settledAt },
        { transaction },
      );
      if (result.status === 'won') tally.won += 1;
      else tally.lost += 1;
      if (result.exact) tally.exact += 1;
      if (result.pointsAwarded > 0) {
        credit.set(prediction.userId, (credit.get(prediction.userId) ?? 0) + result.pointsAwarded);
      }
    }

    // RF61: pontos extras do desafio diário. Entram antes do cálculo das
    // posições para que a mudança de ranking já inclua o bônus.
    const bonus = await challengeService.bonusFor(match, pending, { transaction });
    for (const [userId, points] of bonus) {
      credit.set(userId, (credit.get(userId) ?? 0) + points);
      tally.bonus += 1;
    }

    for (const [userId, points] of credit) {
      await User.increment({ points }, { where: { id: userId }, transaction });
    }

    // RF84: registra a mudança de quem andou no ranking — inclusive quem foi
    // ultrapassado sem ter palpitado nesta partida.
    const after = await positions(transaction);
    const changes = [];
    after.forEach((now, userId) => {
      const previous = before.get(userId);
      if (!previous) return;
      if (previous.position === now.position && previous.points === now.points) return;
      changes.push({
        userId,
        matchId,
        previousPosition: previous.position,
        newPosition: now.position,
        pointsBefore: previous.points,
        pointsAfter: now.points,
      });
    });
    if (changes.length) await RankingChange.bulkCreate(changes, { transaction });

    // RF19: conquistas de quem palpitou e de quem mudou de posição.
    await achievementService.syncMany(
      [...pending.map((prediction) => prediction.userId), ...changes.map((c) => c.userId)],
      { transaction },
    );

    return tally;
  });
}

/**
 * Job de resultados: apura toda partida encerrada (ou cancelada) que ainda
 * tenha palpite pendente.
 */
async function settlePending() {
  const matches = await Match.findAll({
    attributes: ['id'],
    where: {
      status: { [Op.in]: ['finished', 'cancelled'] },
      id: {
        [Op.in]: sequelize.literal(`(SELECT match_id FROM predictions WHERE status = 'pending')`),
      },
    },
  });

  const results = [];
  for (const match of matches) {
    results.push(await settleMatch(match.id));
  }

  const totals = results.reduce(
    (sum, result) => ({
      matches: sum.matches + 1,
      settled: sum.settled + result.settled,
      won: sum.won + result.won,
      lost: sum.lost + result.lost,
      exact: sum.exact + result.exact,
      cancelled: sum.cancelled + result.cancelled,
    }),
    { matches: 0, settled: 0, won: 0, lost: 0, exact: 0, cancelled: 0 },
  );

  if (totals.matches) logger.info('apuração concluída', totals);
  return totals;
}

module.exports = { settleMatch, settlePending, scorePrediction, positions, MULTIPLIERS };
