'use strict';

const { z } = require('zod');

const eventService = require('../services/eventService');
const insightService = require('../services/insightService');
const lineupService = require('../services/lineupService');
const matchService = require('../services/matchService');
const socialService = require('../services/socialService');
const statsService = require('../services/statsService');
const { isoDate, offset } = require('../utils/validators');

const MATCH_STATUSES = ['scheduled', 'live', 'finished', 'postponed', 'cancelled'];

/** Lista separada por vírgula na query (`a,b,c`), validada item a item. */
const csvList = (item, max) =>
  z
    .string()
    .transform((value) => value.split(',').map((part) => part.trim()).filter(Boolean))
    .pipe(z.array(item).min(1).max(max));

const schemas = {
  list: z.object({
    date: isoDate.optional(),
    // RF16, filtro avançado: intervalo de dias, várias situações e ligas,
    // partidas específicas (favoritas) e ordenação.
    from: isoDate.optional(),
    to: isoDate.optional(),
    statuses: csvList(z.enum(MATCH_STATUSES), MATCH_STATUSES.length).optional(),
    leagueIds: csvList(z.string().uuid(), 50).optional(),
    ids: csvList(z.string().uuid(), 100).optional(),
    order: z.enum(['kickoff_asc', 'kickoff_desc']).optional(),
    leagueId: z.string().uuid().optional(),
    teamId: z.string().uuid().optional(),
    status: z.enum(['scheduled', 'live', 'finished', 'postponed', 'cancelled']).optional(),
    /** Fuso do aparelho, como Date#getTimezoneOffset (Brasília = 180). */
    tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
    offset: offset.optional(),
  }),

  detail: z.object({ id: z.string().uuid('Identificador de partida inválido') }),

  analysis: z.object({ stake: z.coerce.number().int().min(1).max(10).optional() }),

  lineups: z.object({
    formation: z.enum(['4-3-3', '4-4-2', '3-5-2', '4-2-3-1', '3-4-3', '5-3-2', '4-5-1']).optional(),
  }),

  compare: z
    .object({
      homeTeamId: z.string().uuid(),
      awayTeamId: z.string().uuid(),
      limit: z.coerce.number().int().positive().max(50).optional(),
    })
    // Comparar um time consigo mesmo devolveria um retrospecto vazio e barras
    // em 50/50, o que parece dado real e não é.
    .refine((query) => query.homeTeamId !== query.awayTeamId, {
      message: 'Selecione dois times diferentes',
      path: ['awayTeamId'],
    }),
};

async function list(req, res, next) {
  try {
    res.json(await matchService.listMatches(req.validatedQuery));
  } catch (error) {
    next(error);
  }
}

async function detail(req, res, next) {
  try {
    res.json(await matchService.getMatchDetail(req.params.id));
  } catch (error) {
    next(error);
  }
}

async function compare(req, res, next) {
  try {
    const { homeTeamId, awayTeamId, limit } = req.validatedQuery;
    res.json(await matchService.compareTeams(homeTeamId, awayTeamId, { limit }));
  } catch (error) {
    next(error);
  }
}

async function analysis(req, res, next) {
  try {
    res.json(await insightService.getMatchAnalysis(req.params.id, req.validatedQuery));
  } catch (error) {
    next(error);
  }
}

async function timeline(req, res, next) {
  try {
    res.json(await eventService.getTimeline(req.params.id));
  } catch (error) {
    next(error);
  }
}

async function lineups(req, res, next) {
  try {
    res.json(await lineupService.getLineups(req.params.id, req.validatedQuery));
  } catch (error) {
    next(error);
  }
}

/** RF60 para os dois times da partida. */
async function goalIntervals(req, res, next) {
  try {
    const detail = await matchService.getMatchDetail(req.params.id);
    const [home, away] = await Promise.all([
      statsService.goalsByInterval(detail.homeTeam.id),
      statsService.goalsByInterval(detail.awayTeam.id),
    ]);
    res.json({ matchId: detail.id, home, away });
  } catch (error) {
    next(error);
  }
}

/** RF72: palpites de quem o usuário segue nesta partida. */
async function followingPredictions(req, res, next) {
  try {
    res.json(await socialService.getFollowingPredictionsForMatch(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

module.exports = {
  schemas,
  list,
  detail,
  compare,
  analysis,
  timeline,
  lineups,
  goalIntervals,
  followingPredictions,
};
