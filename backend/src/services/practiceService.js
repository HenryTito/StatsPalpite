'use strict';

const { Op, literal } = require('sequelize');

const AppError = require('../utils/AppError');
const { Match, PracticePrediction } = require('../models');
const matchService = require('./matchService');
const { scorePrediction } = require('./settlementService');

/**
 * Modo prática (RF79): palpite em partida antiga, com o resultado na hora.
 *
 * Isolado da pontuação real por construção: grava em practice_predictions,
 * nunca em predictions, então não mexe em users.points, no ranking, no
 * orçamento diário (RF47) nem no histórico de posições. A aposta é fixa,
 * para o placar da prática ser comparável entre usuários.
 */
const PRACTICE_STAKE = 10;
const DEFAULT_LIMIT = 10;

/**
 * Partidas encerradas que o usuário ainda não praticou, sem o placar: dar o
 * resultado junto com a pergunta acabaria com o exercício. A ordem muda por
 * usuário e por dia, para a lista não ser sempre a mesma.
 */
async function listMatches(userId, { limit = DEFAULT_LIMIT, now = new Date() } = {}) {
  const seed = `${userId}:${now.toISOString().slice(0, 10)}`;
  const matches = await Match.findAll({
    where: {
      status: 'finished',
      homeGoals: { [Op.ne]: null },
      awayGoals: { [Op.ne]: null },
      id: {
        [Op.notIn]: literal(
          `(SELECT match_id FROM practice_predictions WHERE user_id = ${Match.sequelize.escape(userId)})`,
        ),
      },
    },
    include: matchService.MATCH_INCLUDES,
    order: [literal(`md5("Match"."id"::text || ${Match.sequelize.escape(seed)})`)],
    limit: Math.min(Number(limit) || DEFAULT_LIMIT, 30),
  });

  return matches.map((match) => ({
    id: match.id,
    league: match.league?.name ?? null,
    homeTeam: match.homeTeam?.name ?? null,
    awayTeam: match.awayTeam?.name ?? null,
    homeCrest: match.homeTeam?.logoUrl ?? null,
    awayCrest: match.awayTeam?.logoUrl ?? null,
    kickoffAt: match.kickoffAt,
  }));
}

function assertScoreMatchesChoice(choice, predictedScore) {
  if (!predictedScore) return;
  const { home, away } = predictedScore;
  const coherent =
    (choice === 'home' && home > away) ||
    (choice === 'away' && home < away) ||
    (choice === 'draw' && home === away);
  if (!coherent) {
    throw AppError.unprocessable('O placar não confere com o vencedor escolhido', {
      code: 'SCORE_CONTRADICTS_CHOICE',
    });
  }
}

/** Palpite de prática: apurado na hora, com a mesma regra do palpite real (RF09). */
async function create({ userId, matchId, choice, predictedScore = null }) {
  assertScoreMatchesChoice(choice, predictedScore);

  const match = await Match.findByPk(matchId, { include: matchService.MATCH_INCLUDES });
  if (!match) throw AppError.notFound('Partida não encontrada');
  if (match.status !== 'finished' || match.homeGoals === null || match.awayGoals === null) {
    throw AppError.unprocessable('O modo prática só aceita partidas já encerradas', {
      code: 'PRACTICE_MATCH_NOT_FINISHED',
    });
  }

  const draft = {
    choice,
    stake: PRACTICE_STAKE,
    predictedHomeGoals: predictedScore?.home ?? null,
    predictedAwayGoals: predictedScore?.away ?? null,
  };
  const result = scorePrediction(draft, match);

  const [practice, created] = await PracticePrediction.findOrCreate({
    where: { userId, matchId },
    defaults: {
      userId,
      matchId,
      choice,
      predictedHomeGoals: draft.predictedHomeGoals,
      predictedAwayGoals: draft.predictedAwayGoals,
      status: result.status,
      pointsAwarded: result.pointsAwarded,
    },
  });
  if (!created) {
    throw AppError.conflict('Você já praticou esta partida', { code: 'PRACTICE_DUPLICATE' });
  }

  return {
    id: practice.id,
    status: result.status,
    exact: result.exact,
    pointsAwarded: result.pointsAwarded,
    stake: PRACTICE_STAKE,
    choice,
    predictedScore,
    finalScore: { home: match.homeGoals, away: match.awayGoals },
    match: {
      id: match.id,
      homeTeam: match.homeTeam?.name ?? null,
      awayTeam: match.awayTeam?.name ?? null,
    },
  };
}

/** Placar da prática, separado do placar real. */
async function summary(userId) {
  const entries = await PracticePrediction.findAll({
    where: { userId },
    include: [{ model: Match, as: 'match', include: matchService.MATCH_INCLUDES }],
    order: [['createdAt', 'DESC']],
  });
  const wins = entries.filter((entry) => entry.status === 'won').length;

  return {
    total: entries.length,
    wins,
    points: entries.reduce((sum, entry) => sum + entry.pointsAwarded, 0),
    hitRate: entries.length ? Math.round((wins / entries.length) * 100) : null,
    stake: PRACTICE_STAKE,
    recent: entries.slice(0, 10).map((entry) => ({
      id: entry.id,
      status: entry.status,
      pointsAwarded: entry.pointsAwarded,
      choice: entry.choice,
      match: {
        id: entry.match?.id ?? null,
        homeTeam: entry.match?.homeTeam?.name ?? null,
        awayTeam: entry.match?.awayTeam?.name ?? null,
        finalScore: { home: entry.match?.homeGoals ?? null, away: entry.match?.awayGoals ?? null },
      },
      createdAt: entry.createdAt,
    })),
  };
}

module.exports = { listMatches, create, summary, PRACTICE_STAKE };
