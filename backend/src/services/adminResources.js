'use strict';

const { League, Team, Match, Venue, Referee, Player, Prediction } = require('../models');
const AppError = require('../utils/AppError');
const { createCrud } = require('./crudService');
const settlementService = require('./settlementService');

/**
 * Recursos administráveis pelo painel (RF14), todos montados pelo CRUD
 * genérico. Cada entrada só diz o que o admin pode escrever e as regras que o
 * model sozinho não expressa.
 */
const resources = {
  leagues: createCrud({
    model: League,
    label: 'Ligas',
    fields: ['name', 'country', { name: 'season', min: 1900, max: 2100 }, 'logoUrl'],
    searchFields: ['name', 'country'],
    order: [['name', 'ASC']],
  }),

  teams: createCrud({
    model: Team,
    label: 'Times',
    fields: ['name', 'shortName', 'country', 'logoUrl', 'leagueId', 'coachName'],
    searchFields: ['name', 'shortName'],
    order: [['name', 'ASC']],
    references: { leagueId: 'leagues' },
  }),

  matches: createCrud({
    model: Match,
    label: 'Partidas',
    fields: [
      'leagueId',
      'homeTeamId',
      'awayTeamId',
      'kickoffAt',
      // "Encerrada" e "ao vivo" não entram pelo CRUD: o resultado passa pela
      // correção de resultado, que reapura os palpites; o ao vivo vem da fonte.
      { name: 'status', values: ['scheduled', 'postponed', 'cancelled'] },
      'round',
      'venueId',
      'refereeId',
    ],
    order: [['kickoffAt', 'DESC']],
    include: [
      { model: Team, as: 'homeTeam', attributes: ['name'] },
      { model: Team, as: 'awayTeam', attributes: ['name'] },
    ],
    references: {
      leagueId: 'leagues',
      homeTeamId: 'teams',
      awayTeamId: 'teams',
      venueId: 'venues',
      refereeId: 'referees',
    },
    titleOf: (match) =>
      match.homeTeam && match.awayTeam
        ? `${match.homeTeam.name} x ${match.awayTeam.name}`
        : match.id,
    validate: (data, before) => {
      if (data.homeTeamId && data.homeTeamId === data.awayTeamId) {
        throw AppError.unprocessable('Mandante e visitante precisam ser times diferentes', {
          code: 'SAME_TEAMS',
        });
      }
      if (before && ['finished', 'live'].includes(before.status) && data.status !== before.status) {
        throw AppError.unprocessable(
          'Partida encerrada ou ao vivo não muda de situação pelo cadastro; use a correção de resultado',
          { code: 'MATCH_LOCKED' },
        );
      }
    },
    // Cancelar pelo painel cancela os palpites pendentes, como faria a fonte.
    afterWrite: async (match) => {
      if (match.status === 'cancelled') await settlementService.settleMatch(match.id);
    },
    beforeDelete: async (match) => {
      const predictions = await Prediction.count({ where: { matchId: match.id } });
      if (predictions > 0) {
        throw AppError.conflict(
          `Esta partida tem ${predictions} palpites; cancele-a em vez de apagar`,
          { code: 'MATCH_HAS_PREDICTIONS' },
        );
      }
    },
  }),

  venues: createCrud({
    model: Venue,
    label: 'Estádios',
    fields: [
      'name',
      'city',
      { name: 'capacity', min: 0, max: 250000 },
      { name: 'latitude', min: -90, max: 90 },
      { name: 'longitude', min: -180, max: 180 },
      { name: 'openedYear', min: 1850, max: 2100 },
    ],
    searchFields: ['name', 'city'],
    order: [['name', 'ASC']],
  }),

  referees: createCrud({
    model: Referee,
    label: 'Árbitros',
    fields: ['name', 'country'],
    searchFields: ['name'],
    order: [['name', 'ASC']],
  }),

  players: createCrud({
    model: Player,
    label: 'Jogadores',
    fields: ['name', 'position', 'teamId'],
    searchFields: ['name'],
    order: [['name', 'ASC']],
    references: { teamId: 'teams' },
  }),
};

function getResource(name) {
  const resource = resources[name];
  if (!resource) throw AppError.notFound('Recurso administrativo desconhecido', { code: 'UNKNOWN_RESOURCE' });
  return resource;
}

function listResources() {
  return Object.entries(resources).map(([name, resource]) => ({ name, label: resource.label }));
}

module.exports = { resources, getResource, listResources };
