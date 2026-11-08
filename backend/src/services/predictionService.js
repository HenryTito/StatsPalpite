'use strict';

const { Op } = require('sequelize');

const { Prediction, Match, Team, League } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Registro e consulta de palpites (RF08).
 *
 * As invariantes também estão no banco — índice único, faixa da aposta e um
 * gatilho de janela de tempo. A validação aqui existe para devolver uma
 * mensagem que o usuário entenda; o banco é a rede de proteção para quem
 * escrever por fora da API.
 */

/** Faixa da aposta simbólica, conforme o RF08. */
const MIN_STAKE = 1;
const MAX_STAKE = 10;

const MATCH_INCLUDES = [
  { model: League, as: 'league' },
  { model: Team, as: 'homeTeam' },
  { model: Team, as: 'awayTeam' },
];

/** Formato devolvido ao app, estável independentemente do model. */
function present(prediction) {
  const match = prediction.match;

  return {
    id: prediction.id,
    choice: prediction.choice,
    stake: prediction.stake,
    justification: prediction.justification,
    status: prediction.status,
    pointsAwarded: prediction.pointsAwarded,
    settledAt: prediction.settledAt,
    createdAt: prediction.createdAt,
    match: match
      ? {
          id: match.id,
          league: match.league?.name ?? null,
          homeTeam: match.homeTeam?.name ?? null,
          awayTeam: match.awayTeam?.name ?? null,
          kickoffAt: match.kickoffAt,
          status: match.status,
          score: { home: match.homeGoals, away: match.awayGoals },
        }
      : null,
  };
}

/** Registra o palpite, recusando o que as regras não permitem. */
async function create({ userId, matchId, choice, stake, justification = null }) {
  if (stake < MIN_STAKE || stake > MAX_STAKE) {
    throw AppError.unprocessable(
      `A aposta precisa ficar entre ${MIN_STAKE} e ${MAX_STAKE} pontos`,
      { code: 'STAKE_OUT_OF_RANGE' },
    );
  }

  const match = await Match.findByPk(matchId, { include: MATCH_INCLUDES });
  if (!match) throw AppError.notFound('Partida não encontrada');

  // Ao vivo já começou; encerrada/cancelada está fechada. O app mostra textos diferentes.
  if (match.status === 'live') {
    throw AppError.unprocessable('A partida já começou', {
      code: 'MATCH_STARTED',
      details: { status: match.status },
    });
  }

  if (!['scheduled', 'postponed'].includes(match.status)) {
    throw AppError.unprocessable('Esta partida não aceita mais palpites', {
      code: 'MATCH_CLOSED',
      details: { status: match.status },
    });
  }

  if (new Date(match.kickoffAt) <= new Date()) {
    throw AppError.unprocessable('A partida já começou', { code: 'MATCH_STARTED' });
  }

  const existing = await Prediction.findOne({ where: { userId, matchId } });
  if (existing && existing.status !== 'cancelled') {
    throw AppError.conflict('Você já palpitou nesta partida', {
      code: 'ALREADY_PREDICTED',
      details: { predictionId: existing.id },
    });
  }

  const fields = { choice, stake, justification: justification?.trim() || null };
  let prediction;

  if (existing) {
    // Palpite cancelado: o índice único impede uma segunda linha, então o
    // mesmo registro volta a valer com os novos dados. A condição no UPDATE
    // evita que dois envios simultâneos reativem o mesmo palpite duas vezes.
    const [updated] = await Prediction.update(
      { ...fields, status: 'pending', createdAt: new Date() },
      { where: { id: existing.id, status: 'cancelled' } },
    );
    if (!updated) {
      throw AppError.conflict('Você já palpitou nesta partida', {
        code: 'ALREADY_PREDICTED',
        details: { predictionId: existing.id },
      });
    }
    prediction = await Prediction.findByPk(existing.id);
  } else {
    prediction = await Prediction.create({ userId, matchId, ...fields });
  }

  prediction.match = match;
  return present(prediction);
}

/** Palpites do usuário, do mais recente para o mais antigo (RF11). */
async function listForUser(userId, { status = null } = {}) {
  const where = { userId };

  if (status === 'pending') where.status = 'pending';
  if (status === 'settled') where.status = { [Op.in]: ['won', 'lost'] };

  const predictions = await Prediction.findAll({
    where,
    include: [{ model: Match, as: 'match', include: MATCH_INCLUDES }],
    order: [['createdAt', 'DESC']],
    limit: 100,
  });

  return predictions.map(present);
}

/**
 * Cancela um palpite antes do início da partida (RF41).
 *
 * O registro não é apagado: vira 'cancelled', o que preserva o histórico.
 * Enquanto a partida não começa, o usuário pode palpitar de novo: o mesmo
 * registro é reativado (ver create).
 */
async function cancel({ userId, predictionId }) {
  const prediction = await Prediction.findOne({
    where: { id: predictionId, userId },
    include: [{ model: Match, as: 'match', include: MATCH_INCLUDES }],
  });

  if (!prediction) throw AppError.notFound('Palpite não encontrado');

  if (prediction.status !== 'pending') {
    throw AppError.unprocessable('Este palpite já foi apurado ou cancelado', {
      code: 'NOT_CANCELLABLE',
      details: { status: prediction.status },
    });
  }

  if (new Date(prediction.match.kickoffAt) <= new Date()) {
    throw AppError.unprocessable('A partida já começou; não é possível cancelar', {
      code: 'MATCH_STARTED',
    });
  }

  await prediction.update({ status: 'cancelled' });
  return present(prediction);
}

module.exports = { create, listForUser, cancel, present, MIN_STAKE, MAX_STAKE };
