'use strict';

const { fn, col, Op } = require('sequelize');

const { sequelize, Prediction, ContentFlag, User, Match, Team } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Moderação colaborativa (RF85).
 *
 * Quem vê um palpite com justificativa ofensiva ou spam sinaliza. Cada usuário
 * sinaliza um palpite uma vez (restrição única no banco). Ao chegar a
 * FLAG_THRESHOLD sinais, a justificativa some do feed na hora, sem esperar o
 * admin: o dano de deixar no ar é maior que o de esconder por engano. O admin
 * revisa a fila e decide:
 *   - aprovar: volta a aparecer, e novos sinais não escondem mais;
 *   - remover: a justificativa deixa de aparecer para todos, de vez.
 *
 * Só a justificativa é moderada, não o palpite: a escolha e a aposta continuam
 * valendo para o ranking.
 */
const FLAG_THRESHOLD = 3;
const REASONS = ['spam', 'offensive', 'other'];

/** Justificativa que o público pode ver. O dono sempre vê a própria. */
function publicJustification(prediction) {
  return ['hidden', 'removed'].includes(prediction.moderationStatus)
    ? null
    : prediction.justification;
}

async function flag(reporterId, predictionId, reason) {
  return sequelize.transaction(async (transaction) => {
    const prediction = await Prediction.findByPk(predictionId, {
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (!prediction || prediction.status === 'cancelled') {
      throw AppError.notFound('Palpite não encontrado');
    }
    if (prediction.userId === reporterId) {
      throw AppError.unprocessable('Você não pode sinalizar o próprio palpite', {
        code: 'OWN_PREDICTION',
      });
    }
    if (!prediction.justification) {
      throw AppError.unprocessable('Este palpite não tem texto para moderar', {
        code: 'NOTHING_TO_MODERATE',
      });
    }

    const [, created] = await ContentFlag.findOrCreate({
      where: { predictionId, reporterId },
      defaults: { predictionId, reporterId, reason },
      transaction,
    });
    if (!created) {
      throw AppError.conflict('Você já sinalizou este palpite', { code: 'ALREADY_FLAGGED' });
    }

    const flags = await ContentFlag.count({ where: { predictionId }, transaction });
    if (flags >= FLAG_THRESHOLD && prediction.moderationStatus === 'visible') {
      await prediction.update({ moderationStatus: 'hidden' }, { transaction });
    }

    return { predictionId, flags, moderationStatus: prediction.moderationStatus };
  });
}

/** Fila de revisão: palpites sinalizados que ainda não tiveram decisão. */
async function queue({ limit = 50 } = {}) {
  const counts = await ContentFlag.findAll({
    attributes: ['predictionId', [fn('COUNT', col('id')), 'flags']],
    group: ['predictionId'],
    raw: true,
  });
  const byPrediction = new Map(counts.map((row) => [row.predictionId, Number(row.flags)]));
  if (!byPrediction.size) return { threshold: FLAG_THRESHOLD, items: [] };

  const predictions = await Prediction.findAll({
    where: {
      id: { [Op.in]: [...byPrediction.keys()] },
      moderationStatus: { [Op.in]: ['visible', 'hidden'] },
    },
    include: [
      { model: User, as: 'user', attributes: ['id', 'username'] },
      {
        model: Match,
        as: 'match',
        attributes: ['id'],
        include: [
          { model: Team, as: 'homeTeam', attributes: ['name'] },
          { model: Team, as: 'awayTeam', attributes: ['name'] },
        ],
      },
      { model: ContentFlag, as: 'flags', attributes: ['reason'] },
    ],
  });

  const items = predictions
    .map((prediction) => {
      const reasons = Object.fromEntries(REASONS.map((reason) => [reason, 0]));
      prediction.flags.forEach((item) => {
        reasons[item.reason] += 1;
      });
      return {
        predictionId: prediction.id,
        author: prediction.user?.username ?? null,
        match: prediction.match
          ? `${prediction.match.homeTeam?.name} x ${prediction.match.awayTeam?.name}`
          : null,
        justification: prediction.justification,
        moderationStatus: prediction.moderationStatus,
        flags: byPrediction.get(prediction.id),
        reasons,
      };
    })
    // Mais sinalizados primeiro: são os que mais gente está vendo.
    .sort((a, b) => b.flags - a.flags)
    .slice(0, limit);

  return { threshold: FLAG_THRESHOLD, items };
}

async function decide(adminId, predictionId, decision) {
  const prediction = await Prediction.findByPk(predictionId);
  if (!prediction) throw AppError.notFound('Palpite não encontrado');
  const moderationStatus = decision === 'approve' ? 'approved' : 'removed';
  await prediction.update({ moderationStatus, moderatedAt: new Date(), moderatedBy: adminId });
  return { predictionId, moderationStatus };
}

module.exports = { flag, queue, decide, publicJustification, FLAG_THRESHOLD, REASONS };
