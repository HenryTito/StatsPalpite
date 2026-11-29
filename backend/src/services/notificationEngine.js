'use strict';

const { Op } = require('sequelize');

const logger = require('../config/logger');
const {
  FavoriteMatch,
  Match,
  MatchWatchState,
  NotificationPreference,
  Prediction,
  Team,
  WatchedTeam,
} = require('../models');
const matchService = require('./matchService');
const notificationService = require('./notificationService');
const probabilityService = require('./probabilityService');
const rules = require('./notificationRules');

/** Partidas que o motor olha: de 6 horas atrás (placar final) a 8 dias à frente. */
const LOOKBEHIND_MS = 6 * 60 * 60 * 1000;
const LOOKAHEAD_MS = 8 * 24 * 60 * 60 * 1000;

const push = (map, key, value) => {
  if (!map.has(key)) map.set(key, value());
  return map.get(key);
};

/**
 * Quem se interessa por quais partidas: favoritos (RF38), palpites (RF20,
 * RF29, RF57) e times observados (RF69). Só essas partidas entram na passada;
 * as demais não têm a quem avisar.
 */
async function collectAudiences(window) {
  const inWindow = { kickoffAt: { [Op.between]: [window.from, window.to] } };
  const [favorites, predictions, watched] = await Promise.all([
    FavoriteMatch.findAll({
      where: { removedAt: null },
      include: [{ model: Match, as: 'match', attributes: ['id'], where: inWindow }],
      attributes: ['userId', 'matchId'],
    }),
    Prediction.findAll({
      where: { status: 'pending' },
      include: [{ model: Match, as: 'match', attributes: ['id'], where: inWindow }],
      attributes: ['userId', 'matchId', 'status', 'createdAt'],
    }),
    WatchedTeam.findAll({ attributes: ['userId', 'teamId'] }),
  ]);

  const audiences = new Map();
  const audienceOf = (matchId) =>
    push(audiences, matchId, () => ({
      favorites: new Set(),
      predictions: new Map(),
      watchers: new Set(),
    }));

  favorites.forEach((row) => audienceOf(row.matchId).favorites.add(row.userId));
  predictions.forEach((row) =>
    audienceOf(row.matchId).predictions.set(row.userId, {
      status: row.status,
      createdAt: row.createdAt,
    }),
  );

  if (watched.length) {
    const watchersByTeam = new Map();
    watched.forEach((row) => push(watchersByTeam, row.teamId, () => new Set()).add(row.userId));
    const teamIds = [...watchersByTeam.keys()];
    const teamMatches = await Match.findAll({
      attributes: ['id', 'homeTeamId', 'awayTeamId'],
      where: {
        ...inWindow,
        [Op.or]: [{ homeTeamId: { [Op.in]: teamIds } }, { awayTeamId: { [Op.in]: teamIds } }],
      },
    });
    teamMatches.forEach((match) => {
      const audience = audienceOf(match.id);
      [match.homeTeamId, match.awayTeamId].forEach((teamId) =>
        watchersByTeam.get(teamId)?.forEach((userId) => audience.watchers.add(userId)),
      );
    });
  }

  return audiences;
}

/** Probabilidade atual, pela mesma conta do detalhe da partida. */
async function currentProbability(match) {
  const [homeForm, awayForm, h2h] = await Promise.all([
    matchService.recentForm(match.homeTeamId),
    matchService.recentForm(match.awayTeamId),
    matchService.headToHead(match.homeTeamId, match.awayTeamId),
  ]);
  const { home, draw, away } = probabilityService.calculate({
    homeForm,
    awayForm,
    headToHead: h2h.tally,
  });
  return { home, draw, away };
}

/**
 * Uma passada do motor (B067): para cada partida com público, compara o
 * estado de agora com o da passada anterior, roda as regras e entrega os
 * alertas. Idempotente: a trava de duplicidade fica no banco.
 *
 * @returns {Promise<{matches: number, alerts: number, delivered: number}>}
 */
async function run({ now = new Date() } = {}) {
  const window = {
    from: new Date(now.getTime() - LOOKBEHIND_MS),
    to: new Date(now.getTime() + LOOKAHEAD_MS),
  };
  const audiences = await collectAudiences(window);
  if (!audiences.size) return { matches: 0, alerts: 0, delivered: 0 };

  const matchIds = [...audiences.keys()];
  const [matches, states] = await Promise.all([
    Match.findAll({
      where: { id: { [Op.in]: matchIds } },
      include: [
        { model: Team, as: 'homeTeam', attributes: ['name'] },
        { model: Team, as: 'awayTeam', attributes: ['name'] },
      ],
    }),
    MatchWatchState.findAll({ where: { matchId: { [Op.in]: matchIds } } }),
  ]);
  const stateOf = new Map(states.map((state) => [state.matchId, state]));

  // Preferências carregadas uma vez por passada, não uma por alerta.
  const userIds = new Set();
  audiences.forEach((audience) => {
    audience.favorites.forEach((id) => userIds.add(id));
    audience.predictions.forEach((_, id) => userIds.add(id));
    audience.watchers.forEach((id) => userIds.add(id));
  });
  const preferenceRows = await NotificationPreference.findAll({
    where: { userId: { [Op.in]: [...userIds] } },
  });
  const preferences = new Map(preferenceRows.map((row) => [row.userId, row.get({ plain: true })]));

  let alertCount = 0;
  let delivered = 0;

  for (const match of matches) {
    const audience = audiences.get(match.id);
    const previous = stateOf.get(match.id) ?? null;
    const wantsProbability =
      match.status === 'scheduled' && (audience.favorites.size || audience.predictions.size);
    const probability = wantsProbability ? await currentProbability(match) : null;

    const context = {
      match: {
        id: match.id,
        kickoffAt: match.kickoffAt,
        status: match.status,
        homeGoals: match.homeGoals,
        awayGoals: match.awayGoals,
        homeTeam: match.homeTeam?.name ?? 'Mandante',
        awayTeam: match.awayTeam?.name ?? 'Visitante',
      },
      previous: previous ? previous.get({ plain: true }) : null,
      probability,
      audience,
      now,
    };

    const alerts = rules.evaluate(context);
    alertCount += alerts.length;
    for (const alert of alerts) {
      const notification = await notificationService.deliver(alert, {
        preferences: preferences.get(alert.userId) ?? {},
        now,
      });
      if (notification) delivered += 1;
    }

    // A linha de base do RF57 só anda quando o aviso sai (ou na primeira
    // vez): assim uma deriva lenta, de 3 em 3 pontos, também acaba avisando.
    const probabilityAlerted = alerts.some((alert) => alert.type === 'probability');
    const baseline =
      probability && (!previous || previous.probHome === null || probabilityAlerted)
        ? { probHome: probability.home, probDraw: probability.draw, probAway: probability.away }
        : {};
    const snapshot = {
      kickoffAt: match.kickoffAt,
      status: match.status,
      homeGoals: match.homeGoals,
      awayGoals: match.awayGoals,
      ...baseline,
    };
    if (previous) await previous.update(snapshot);
    else await MatchWatchState.create({ matchId: match.id, ...snapshot });
  }

  if (delivered) logger.info('motor de notificações', { matches: matches.length, delivered });
  return { matches: matches.length, alerts: alertCount, delivered };
}

module.exports = { run, collectAudiences, LOOKBEHIND_MS, LOOKAHEAD_MS };
