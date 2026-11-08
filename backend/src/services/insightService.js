'use strict';

const { Op } = require('sequelize');

const { Match, Injury } = require('../models');
const { getWeatherProvider } = require('../providers');
const AppError = require('../utils/AppError');
const analysisService = require('./analysisService');
const matchService = require('./matchService');
const { MULTIPLIERS } = require('./settlementService');

/**
 * Análise de uma partida antes do palpite: confiança (RF18), simulação Monte
 * Carlo (RF28) e custo-benefício (RF83).
 *
 * Junta os dados e delega a conta ao analysisService, que é puro. Um endpoint
 * só, porque a tela de palpite mostra os três juntos e cada um depende dos
 * mesmos dados de base.
 */

const DEFAULT_STAKE = 5;

/** Previsão do tempo para o estádio, ou null quando não há coordenadas. */
async function forecastFor(match) {
  const venue = match.venue;
  if (!venue || venue.latitude === null || venue.latitude === undefined) return null;
  return getWeatherProvider()
    .fetchForecast({
      latitude: Number(venue.latitude),
      longitude: Number(venue.longitude),
      at: match.kickoffAt,
    })
    .catch(() => null);
}

async function getMatchAnalysis(matchId, { stake = DEFAULT_STAKE } = {}) {
  const match = await Match.findByPk(matchId, { include: matchService.MATCH_INCLUDES });
  if (!match) throw AppError.notFound('Partida não encontrada');

  const before = match.kickoffAt;
  const [summary, homeGoals, awayGoals, h2h, injuries, weather] = await Promise.all([
    matchService.summarize(match),
    matchService.goalStats(match.homeTeamId, { before }),
    matchService.goalStats(match.awayTeamId, { before }),
    matchService.headToHead(match.homeTeamId, match.awayTeamId, { before }),
    Injury.findAll({
      attributes: ['teamId', 'status'],
      // Dúvida não é baixa certa; só quem está fora conta no fator do RF18.
      where: {
        teamId: { [Op.in]: [match.homeTeamId, match.awayTeamId] },
        status: { [Op.in]: ['out', 'suspended'] },
      },
    }),
    forecastFor(match),
  ]);

  const injuryCount = {
    home: injuries.filter((injury) => injury.teamId === match.homeTeamId).length,
    away: injuries.filter((injury) => injury.teamId === match.awayTeamId).length,
  };

  const lambdas = analysisService.expectedGoals({ home: homeGoals, away: awayGoals });
  const { scoreProbability, ...simulation } = analysisService.simulate(lambdas, {
    seed: analysisService.seedFrom(match.id),
  });

  const confidence = ['home', 'draw', 'away'].map((choice) =>
    analysisService.confidence({
      choice,
      probability: summary.probability,
      formIndex: summary.formIndex,
      headToHead: h2h.tally,
      injuries: injuryCount,
      weather,
    }),
  );

  const bestScore = simulation.topScores[0] ?? null;

  return {
    matchId: match.id,
    probability: summary.probability,
    confidence,
    simulation,
    costBenefit: analysisService.costBenefit(summary.probability, stake, MULTIPLIERS, bestScore),
    inputs: {
      goals: { home: homeGoals, away: awayGoals },
      headToHead: h2h.tally,
      injuries: injuryCount,
      weather,
    },
    /** Probabilidade de um placar pedido, para o app consultar sem refazer a simulação. */
    scoreGrid: [0, 1, 2, 3, 4].flatMap((home) =>
      [0, 1, 2, 3, 4].map((away) => ({ home, away, probability: scoreProbability(home, away) })),
    ),
  };
}

module.exports = { getMatchAnalysis, DEFAULT_STAKE };
