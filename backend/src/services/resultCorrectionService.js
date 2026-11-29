'use strict';

const { sequelize, Match, Prediction, User, RankingChange, ResultCorrection } = require('../models');
const AppError = require('../utils/AppError');
const settlementService = require('./settlementService');

/**
 * Correção de resultado pelo administrador (RF14).
 *
 * Corrigir o placar de uma partida já apurada não pode deixar pontos
 * fantasmas: cada palpite apurado é reavaliado contra o novo placar e o
 * usuário recebe só a DIFERENÇA (positiva ou negativa). Repetir a mesma
 * correção não muda nada, porque a diferença passa a ser zero — e a chamada
 * nem grava um registro novo quando o placar já é o informado.
 *
 * Palpites ainda pendentes (partida que o admin encerra pela primeira vez)
 * seguem pela apuração normal, que já é idempotente e registra o ranking.
 */
async function correctResult(matchId, { homeGoals, awayGoals, reason }, adminId, now = new Date()) {
  const outcome = await sequelize.transaction(async (transaction) => {
    const match = await Match.findByPk(matchId, { lock: transaction.LOCK.UPDATE, transaction });
    if (!match) throw AppError.notFound('Partida não encontrada');

    if (match.status === 'cancelled') {
      throw AppError.unprocessable('Partida cancelada não recebe resultado', {
        code: 'MATCH_CANCELLED',
      });
    }
    if (new Date(match.kickoffAt) > now) {
      throw AppError.unprocessable('A partida ainda não começou', { code: 'MATCH_NOT_STARTED' });
    }

    const unchanged =
      match.status === 'finished' && match.homeGoals === homeGoals && match.awayGoals === awayGoals;
    if (unchanged) return { changed: false, match, rescored: 0, pointsMoved: 0, correction: null };

    const previous = {
      previousHomeGoals: match.homeGoals,
      previousAwayGoals: match.awayGoals,
      previousStatus: match.status,
    };

    await match.update({ status: 'finished', homeGoals, awayGoals, minute: null }, { transaction });

    // Reavalia o que já tinha sido apurado com o placar antigo.
    const settled = await Prediction.findAll({
      where: { matchId, status: ['won', 'lost'] },
      lock: transaction.LOCK.UPDATE,
      transaction,
    });

    const before = await settlementService.positions(transaction);
    const deltas = new Map();
    let pointsMoved = 0;

    for (const prediction of settled) {
      const result = settlementService.scorePrediction(prediction, { homeGoals, awayGoals });
      const delta = result.pointsAwarded - (prediction.pointsAwarded ?? 0);
      await prediction.update(
        { status: result.status, pointsAwarded: result.pointsAwarded },
        { transaction },
      );
      if (delta !== 0) {
        deltas.set(prediction.userId, (deltas.get(prediction.userId) ?? 0) + delta);
        pointsMoved += Math.abs(delta);
      }
    }

    for (const [userId, delta] of deltas) {
      await User.increment({ points: delta }, { where: { id: userId }, transaction });
    }

    // Mesma regra de registro do RF84: quem mudou de posição ou de pontos.
    if (deltas.size) {
      const after = await settlementService.positions(transaction);
      const changes = [];
      after.forEach((current, userId) => {
        const old = before.get(userId);
        if (!old) return;
        if (old.position === current.position && old.points === current.points) return;
        changes.push({
          userId,
          matchId,
          previousPosition: old.position,
          newPosition: current.position,
          pointsBefore: old.points,
          pointsAfter: current.points,
        });
      });
      if (changes.length) await RankingChange.bulkCreate(changes, { transaction });
    }

    const correction = await ResultCorrection.create(
      {
        matchId,
        correctedBy: adminId,
        ...previous,
        homeGoals,
        awayGoals,
        reason,
        predictionsRescored: settled.length,
      },
      { transaction },
    );

    return { changed: true, match, rescored: settled.length, pointsMoved, correction };
  });

  // Fora da transação acima: a apuração abre a própria e só toca pendentes.
  const settlement = outcome.changed
    ? await settlementService.settleMatch(matchId)
    : { settled: 0 };

  return {
    changed: outcome.changed,
    matchId,
    score: { home: homeGoals, away: awayGoals },
    rescored: outcome.rescored,
    newlySettled: settlement.settled ?? 0,
    pointsMoved: outcome.pointsMoved,
    correctionId: outcome.correction?.id ?? null,
  };
}

async function listCorrections(matchId) {
  const rows = await ResultCorrection.findAll({
    where: { matchId },
    include: [{ model: User, as: 'admin', attributes: ['id', 'username'] }],
    order: [['createdAt', 'DESC']],
  });
  return rows.map((row) => ({
    id: row.id,
    at: row.createdAt,
    admin: row.admin?.username ?? null,
    previous: { home: row.previousHomeGoals, away: row.previousAwayGoals, status: row.previousStatus },
    score: { home: row.homeGoals, away: row.awayGoals },
    reason: row.reason,
    predictionsRescored: row.predictionsRescored,
  }));
}

module.exports = { correctResult, listCorrections };
