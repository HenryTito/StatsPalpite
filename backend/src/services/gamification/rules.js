'use strict';

const { validateRules } = require('./rulesEngine');

/** Pontos extras do desafio diário (RF61), além do que o palpite já paga. */
const DAILY_CHALLENGE_BONUS = 10;

/**
 * Conquistas (RF19). Cada uma é só uma condição sobre os fatos do usuário;
 * título e descrição vivem no i18n do app, pelo código.
 */
const ACHIEVEMENTS = validateRules([
  {
    code: 'first_prediction',
    when: { fact: 'predictions', op: 'gte', value: 1 },
    reward: { type: 'badge' },
  },
  {
    code: 'ten_predictions',
    when: { fact: 'predictions', op: 'gte', value: 10 },
    reward: { type: 'badge' },
  },
  { code: 'first_win', when: { fact: 'wins', op: 'gte', value: 1 }, reward: { type: 'badge' } },
  {
    code: 'exact_score',
    when: { fact: 'exactHits', op: 'gte', value: 1 },
    reward: { type: 'badge' },
  },
  {
    code: 'streak_3',
    when: { fact: 'bestStreak', op: 'gte', value: 3 },
    reward: { type: 'badge' },
  },
  {
    code: 'centurion',
    when: { fact: 'points', op: 'gte', value: 100 },
    reward: { type: 'badge' },
  },
  {
    code: 'top_3',
    // Sem palpite apurado, todo mundo empata no topo com 0 pontos.
    when: {
      all: [
        { fact: 'settled', op: 'gte', value: 1 },
        { fact: 'position', op: 'lte', value: 3 },
      ],
    },
    reward: { type: 'badge' },
  },
  {
    code: 'challenger',
    when: { fact: 'challengesWon', op: 'gte', value: 1 },
    reward: { type: 'badge' },
  },
  {
    code: 'social',
    when: {
      all: [
        { fact: 'followers', op: 'gte', value: 3 },
        { fact: 'following', op: 'gte', value: 3 },
      ],
    },
    reward: { type: 'badge' },
  },
  {
    code: 'practice_10',
    when: { fact: 'practicePredictions', op: 'gte', value: 10 },
    reward: { type: 'badge' },
  },
]);

/**
 * Recompensa do desafio diário, avaliada por palpite na apuração. Mesma
 * máquina das conquistas, com outra regra: é isso que torna o motor genérico.
 */
const PREDICTION_RULES = validateRules([
  {
    code: 'daily_challenge',
    when: {
      all: [
        { fact: 'isChallengeMatch', op: 'eq', value: true },
        { fact: 'won', op: 'eq', value: true },
      ],
    },
    reward: { type: 'points', points: DAILY_CHALLENGE_BONUS },
  },
]);

module.exports = { ACHIEVEMENTS, PREDICTION_RULES, DAILY_CHALLENGE_BONUS };
