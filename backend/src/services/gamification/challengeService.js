'use strict';

const { Op } = require('sequelize');

const { DailyChallenge, Match, Prediction, UserReward } = require('../../models');
const matchService = require('../matchService');
const { evaluate } = require('./rulesEngine');
const { PREDICTION_RULES, DAILY_CHALLENGE_BONUS } = require('./rules');

/**
 * Desafio diário (RF61): uma partida por dia em que palpitar é o desafio, e
 * acertar rende pontos extras além do que o palpite já paga.
 *
 * O dia é o dia UTC, o mesmo recorte do orçamento (RF47), para que "hoje"
 * signifique a mesma coisa no desafio e no orçamento.
 */

const dayKey = (date) => date.toISOString().slice(0, 10);

/** Inteiro estável a partir do texto do dia: o mesmo dia sorteia a mesma partida. */
function seedOf(text) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash;
}

/**
 * Escolhe a partida do desafio entre as do dia que ainda não começaram. Se
 * todas já começaram (primeira consulta à noite), o dia fica sem desafio:
 * um desafio que não aceita mais palpite seria uma tela inútil.
 */
async function pickMatch(day, now) {
  const start = new Date(`${day}T00:00:00.000Z`);
  const end = new Date(start.getTime() + 86400000);
  const candidates = await Match.findAll({
    attributes: ['id'],
    where: {
      status: 'scheduled',
      kickoffAt: { [Op.gte]: start, [Op.lt]: end, [Op.gt]: now },
    },
    order: [
      ['kickoffAt', 'ASC'],
      ['id', 'ASC'],
    ],
  });
  if (!candidates.length) return null;
  return candidates[seedOf(day) % candidates.length];
}

/** Desafio do dia, criado na primeira consulta. A chave única do dia evita dois. */
async function getOrCreate({ now = new Date() } = {}) {
  const day = dayKey(now);
  const existing = await DailyChallenge.findOne({ where: { day } });
  if (existing) return existing;

  const match = await pickMatch(day, now);
  if (!match) return null;

  const [challenge] = await DailyChallenge.findOrCreate({
    where: { day },
    defaults: { day, matchId: match.id, bonusPoints: DAILY_CHALLENGE_BONUS },
  });
  return challenge;
}

/** O desafio de hoje na ótica do usuário: a partida, o bônus e o que ele já fez. */
async function getToday({ userId = null, now = new Date() } = {}) {
  const challenge = await getOrCreate({ now });
  if (!challenge) return { challenge: null };

  const match = await Match.findByPk(challenge.matchId, { include: matchService.MATCH_INCLUDES });
  const summary = await matchService.summarize(match);

  let prediction = null;
  let reward = null;
  if (userId) {
    prediction = await Prediction.findOne({
      attributes: ['id', 'choice', 'stake', 'status', 'pointsAwarded'],
      where: { userId, matchId: match.id, status: { [Op.ne]: 'cancelled' } },
    });
    reward = await UserReward.findOne({
      where: { userId, ruleCode: 'daily_challenge', periodKey: challenge.day },
    });
  }

  return {
    challenge: {
      day: challenge.day,
      bonusPoints: challenge.bonusPoints,
      match: summary,
      open: match.status === 'scheduled' && new Date(match.kickoffAt) > now,
      myPrediction: prediction
        ? {
            id: prediction.id,
            choice: prediction.choice,
            stake: prediction.stake,
            status: prediction.status,
            pointsAwarded: prediction.pointsAwarded,
          }
        : null,
      bonusAwarded: reward ? reward.points : null,
    },
  };
}

/**
 * Bônus do desafio na apuração. Chamado de dentro da transação do
 * settlementService, só com os palpites que acabaram de ser apurados.
 *
 * Idempotente por construção: a recompensa é única por (usuário, regra, dia),
 * então só quem ganhou a linha agora recebe os pontos. Uma apuração repetida
 * não paga duas vezes.
 *
 * @param {object} match
 * @param {{userId: string, status: string}[]} settled
 * @returns {Promise<Map<string, number>>} pontos extras por usuário
 */
async function bonusFor(match, settled, { transaction } = {}) {
  const extra = new Map();
  const challenge = await DailyChallenge.findOne({ where: { matchId: match.id }, transaction });
  if (!challenge) return extra;

  for (const prediction of settled) {
    const facts = { isChallengeMatch: true, won: prediction.status === 'won' };
    for (const rule of evaluate(PREDICTION_RULES, facts)) {
      // O valor gravado no desafio vale sobre o padrão da regra: mudar o bônus
      // amanhã não altera o que foi prometido no desafio de hoje.
      const points = challenge.bonusPoints ?? rule.reward.points;
      const [, created] = await UserReward.findOrCreate({
        where: { userId: prediction.userId, ruleCode: rule.code, periodKey: challenge.day },
        defaults: {
          userId: prediction.userId,
          ruleCode: rule.code,
          periodKey: challenge.day,
          points,
          matchId: match.id,
        },
        transaction,
      });
      if (created) {
        extra.set(prediction.userId, (extra.get(prediction.userId) ?? 0) + points);
      }
    }
  }
  return extra;
}

module.exports = { getOrCreate, getToday, bonusFor, pickMatch, dayKey };
