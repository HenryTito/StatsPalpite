'use strict';

const { Op } = require('sequelize');

const {
  Match,
  League,
  Team,
  Venue,
  Referee,
  MatchStatistic,
  Injury,
  Player,
} = require('../models');
const AppError = require('../utils/AppError');
const analysisService = require('./analysisService');
const { predictionBreakdown } = require('./communityService');
const probabilityService = require('./probabilityService');
const { getWeatherProvider } = require('../providers');

/** Quantos jogos entram no cálculo de forma recente. */
const FORM_WINDOW = 6;

/** Partida sem sincronizar há mais que isto dispara o aviso do RF68. */
const STALE_AFTER_HOURS = 48;

const MATCH_INCLUDES = [
  { model: League, as: 'league' },
  { model: Team, as: 'homeTeam', include: [{ model: Venue, as: 'venue' }] },
  { model: Team, as: 'awayTeam' },
  { model: Venue, as: 'venue' },
  { model: Referee, as: 'referee' },
];

/** Intervalo [00:00, 24:00) do dia informado, em UTC. */
function dayRange(date = new Date()) {
  const start = new Date(date);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

/**
 * Intervalo do dia no fuso de quem pergunta.
 *
 * `tzOffset` segue a convenção de Date#getTimezoneOffset: minutos que faltam
 * para chegar ao UTC (Brasília é 180). Sem ele, o dia era sempre o UTC, e às
 * 21h em Brasília a Home passava a mostrar os jogos de amanhã.
 *
 * @param {string|null} isoDate  AAAA-MM-DD já no calendário local, ou null para hoje
 * @param {number} tzOffset
 */
function localDayRange(isoDate = null, tzOffset = 0, now = new Date()) {
  // "Hoje" no fuso local: desloca o instante atual e lê a data em UTC.
  const day = isoDate ?? new Date(now.getTime() - tzOffset * 60000).toISOString().slice(0, 10);
  const start = new Date(`${day}T00:00:00Z`);
  start.setUTCMinutes(start.getUTCMinutes() + tzOffset);
  const end = new Date(start.getTime() + 86400000);
  return { start, end, day };
}

/** Últimos resultados de um time, do mais recente para o mais antigo. */
async function recentForm(teamId, { before = new Date(), limit = FORM_WINDOW } = {}) {
  const matches = await Match.findAll({
    where: {
      status: 'finished',
      kickoffAt: { [Op.lt]: before },
      [Op.or]: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
    },
    order: [['kickoffAt', 'DESC']],
    limit,
  });

  return matches.map((match) => {
    const isHome = match.homeTeamId === teamId;
    const scored = isHome ? match.homeGoals : match.awayGoals;
    const conceded = isHome ? match.awayGoals : match.homeGoals;
    if (scored > conceded) return 'W';
    if (scored < conceded) return 'L';
    return 'D';
  });
}

/** Gols marcados e sofridos nos últimos jogos, base da simulação do RF28. */
async function goalStats(teamId, { before = new Date(), limit = 10 } = {}) {
  const matches = await Match.findAll({
    attributes: ['homeTeamId', 'homeGoals', 'awayGoals'],
    where: {
      status: 'finished',
      kickoffAt: { [Op.lt]: before },
      [Op.or]: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
    },
    order: [['kickoffAt', 'DESC']],
    limit,
  });

  return matches.reduce(
    (stats, match) => {
      const isHome = match.homeTeamId === teamId;
      return {
        played: stats.played + 1,
        scored: stats.scored + (isHome ? match.homeGoals : match.awayGoals),
        conceded: stats.conceded + (isHome ? match.awayGoals : match.homeGoals),
      };
    },
    { played: 0, scored: 0, conceded: 0 },
  );
}

/**
 * Retrospecto do confronto direto, nos dois sentidos de mando (RF06).
 *
 * O `limit` recorta apenas a LISTA devolvida, nunca a contagem: truncar o
 * retrospecto faria a tela anunciar "10 confrontos" para um par que se
 * enfrentou 20 vezes, e o número exibido estaria errado.
 */
async function headToHead(homeTeamId, awayTeamId, { before = new Date(), limit = null } = {}) {
  const matches = await Match.findAll({
    where: {
      status: 'finished',
      kickoffAt: { [Op.lt]: before },
      [Op.or]: [
        { homeTeamId, awayTeamId },
        { homeTeamId: awayTeamId, awayTeamId: homeTeamId },
      ],
    },
    include: MATCH_INCLUDES,
    order: [['kickoffAt', 'DESC']],
  });

  const tally = { homeWins: 0, draws: 0, awayWins: 0, played: matches.length };
  let homeGoalsFor = 0;
  let homeGoalsAgainst = 0;

  matches.forEach((match) => {
    // Normaliza para a perspectiva do time tratado como mandante na consulta.
    const perspectiveIsHome = match.homeTeamId === homeTeamId;
    const forGoals = perspectiveIsHome ? match.homeGoals : match.awayGoals;
    const againstGoals = perspectiveIsHome ? match.awayGoals : match.homeGoals;

    homeGoalsFor += forGoals ?? 0;
    homeGoalsAgainst += againstGoals ?? 0;

    if (forGoals > againstGoals) tally.homeWins += 1;
    else if (forGoals < againstGoals) tally.awayWins += 1;
    else tally.draws += 1;
  });

  return {
    tally,
    goals: { for: homeGoalsFor, against: homeGoalsAgainst },
    // A contagem acima considera todos os confrontos; a lista é a recortada.
    matches: limit ? matches.slice(0, limit) : matches,
  };
}

/** Resumo de uma partida, com a probabilidade preliminar do RF03. */
async function summarize(match) {
  const [homeForm, awayForm, h2h] = await Promise.all([
    recentForm(match.homeTeamId, { before: match.kickoffAt }),
    recentForm(match.awayTeamId, { before: match.kickoffAt }),
    headToHead(match.homeTeamId, match.awayTeamId, { before: match.kickoffAt }),
  ]);

  const probability = probabilityService.calculate({
    homeForm,
    awayForm,
    headToHead: h2h.tally,
  });

  // RF70: só faz sentido depois do apito final, contra a probabilidade pré-jogo.
  const surprise =
    match.status === 'finished'
      ? analysisService.surpriseIndex(probability, match.outcome?.() ?? null)
      : null;

  const syncedAt = match.syncedAt ? new Date(match.syncedAt) : null;
  const staleHours = syncedAt ? (Date.now() - syncedAt.getTime()) / 3600000 : null;

  return {
    id: match.id,
    externalId: match.externalId,
    league: match.league
      ? { id: match.league.id, name: match.league.name, country: match.league.country }
      : null,
    homeTeam: match.homeTeam
      ? {
          id: match.homeTeam.id,
          name: match.homeTeam.name,
          shortName: match.homeTeam.shortName,
          crestUrl: match.homeTeam.logoUrl ?? null,
        }
      : null,
    awayTeam: match.awayTeam
      ? {
          id: match.awayTeam.id,
          name: match.awayTeam.name,
          shortName: match.awayTeam.shortName,
          crestUrl: match.awayTeam.logoUrl ?? null,
        }
      : null,
    venue: match.venue
      ? { id: match.venue.id, name: match.venue.name, city: match.venue.city }
      : null,
    kickoffAt: match.kickoffAt,
    status: match.status,
    minute: match.minute,
    score: { home: match.homeGoals, away: match.awayGoals },
    round: match.round,
    probability,
    form: { home: homeForm, away: awayForm },
    /** RF59: forma dos últimos 6 jogos, de 0 a 100. */
    formIndex: {
      home: analysisService.formIndex(homeForm),
      away: analysisService.formIndex(awayForm),
    },
    /** RF45: setas das últimas 5 partidas e a direção geral. */
    trend: { home: analysisService.trend(homeForm), away: analysisService.trend(awayForm) },
    surprise:
      surprise === null
        ? null
        : { index: surprise, label: analysisService.surpriseLabel(surprise) },
    syncedAt: match.syncedAt,
    /** RF68: avisa que os dados podem estar velhos antes de o usuário palpitar. */
    // Partida encerrada não muda mais: placar de setembro não fica "velho".
    stale:
      !['finished', 'cancelled'].includes(match.status) &&
      staleHours !== null &&
      staleHours > STALE_AFTER_HOURS,
  };
}

/**
 * Lista de partidas, com os filtros do RF16 (liga, data, time, situação).
 *
 * A janela de tempo depende do que foi pedido:
 *
 *   data informada          → aquele dia
 *   outro filtro, sem data  → sem recorte de dia
 *   nenhum filtro           → hoje (a Home do RF03)
 *
 * Manter o recorte do dia quando o usuário filtra por time devolveria vazio
 * quase sempre: um time joga uma ou duas vezes por semana, e quem busca
 * "Corinthians" quer os jogos do Corinthians, não "os de hoje, se houver".
 */
async function listMatches({
  date,
  from,
  to,
  leagueId,
  leagueIds,
  teamId,
  status,
  statuses,
  ids,
  order = 'kickoff_asc',
  tzOffset = 0,
  limit = 50,
  offset = 0,
} = {}) {
  const hasOtherFilter = Boolean(
    leagueId || teamId || status || statuses?.length || ids?.length || from || to,
  );
  const where = {};
  let day = null;

  if (from || to) {
    // RF16: intervalo de dias locais, inclusivo nas duas pontas.
    where.kickoffAt = {};
    if (from) where.kickoffAt[Op.gte] = localDayRange(from, tzOffset).start;
    if (to) where.kickoffAt[Op.lt] = localDayRange(to, tzOffset).end;
  } else if (date || !hasOtherFilter) {
    const range = localDayRange(date ?? null, tzOffset);
    where.kickoffAt = { [Op.gte]: range.start, [Op.lt]: range.end };
    day = range.day;
  }

  if (leagueId) where.leagueId = leagueId;
  else if (leagueIds?.length) where.leagueId = { [Op.in]: leagueIds };
  if (status) where.status = status;
  else if (statuses?.length) where.status = { [Op.in]: statuses };
  if (ids?.length) where.id = { [Op.in]: ids };
  if (teamId) where[Op.or] = [{ homeTeamId: teamId }, { awayTeamId: teamId }];

  const { rows, count } = await Match.findAndCountAll({
    where,
    include: MATCH_INCLUDES,
    order: [['kickoffAt', order === 'kickoff_desc' ? 'DESC' : 'ASC']],
    limit: Math.min(Number(limit) || 50, 100),
    offset: Number(offset) || 0,
    distinct: true,
  });

  const matches = await Promise.all(rows.map(summarize));
  return {
    total: count,
    // Sem recorte de dia, não há uma data que descreva a lista.
    date: day,
    matches,
  };
}

/** Detalhe da partida (RF04), com estatísticas, desfalques, árbitro e clima. */
async function getMatchDetail(matchId) {
  const match = await Match.findByPk(matchId, {
    include: [...MATCH_INCLUDES, { model: MatchStatistic, as: 'statistics' }],
  });

  if (!match) throw AppError.notFound('Partida não encontrada');

  const summary = await summarize(match);
  const community = (await predictionBreakdown([match.id])).get(match.id) ?? null;

  const injuries = await Injury.findAll({
    where: { teamId: { [Op.in]: [match.homeTeamId, match.awayTeamId] } },
    include: [{ model: Player, as: 'player' }],
  });

  // RF15: o clima depende das coordenadas do estádio; sem elas, devolve null.
  let weather = null;
  if (match.venue?.latitude !== null && match.venue?.latitude !== undefined) {
    weather = await getWeatherProvider()
      .fetchForecast({
        latitude: Number(match.venue.latitude),
        longitude: Number(match.venue.longitude),
        at: match.kickoffAt,
      })
      .catch(() => null);
  }

  return {
    ...summary,
    statistics: match.statistics ? match.statistics.toJSON() : null,
    referee: match.referee
      ? {
          id: match.referee.id,
          name: match.referee.name,
          matchesOfficiated: match.referee.matchesOfficiated,
          averages: {
            fouls: match.referee.avgFouls,
            yellowCards: match.referee.avgYellowCards,
            redCards: match.referee.avgRedCards,
            penalties: match.referee.avgPenalties,
          },
        }
      : null,
    injuries: injuries.map((injury) => ({
      id: injury.id,
      teamId: injury.teamId,
      player: injury.player ? { id: injury.player.id, name: injury.player.name } : null,
      reason: injury.reason,
      status: injury.status,
      reportedAt: injury.reportedAt,
    })),
    weather,
    /** RF24: como a comunidade palpitou nesta partida. */
    community,
  };
}

/** Comparação entre dois times (RF06, RF37, RF37). */
async function compareTeams(homeTeamId, awayTeamId, { limit = 10 } = {}) {
  const [home, away] = await Promise.all([Team.findByPk(homeTeamId), Team.findByPk(awayTeamId)]);
  if (!home) throw AppError.notFound('Time mandante não encontrado');
  if (!away) throw AppError.notFound('Time visitante não encontrado');

  const h2h = await headToHead(homeTeamId, awayTeamId, { limit });
  const [homeForm, awayForm] = await Promise.all([recentForm(homeTeamId), recentForm(awayTeamId)]);

  return {
    homeTeam: { id: home.id, name: home.name, shortName: home.shortName },
    awayTeam: { id: away.id, name: away.name, shortName: away.shortName },
    record: h2h.tally,
    goals: h2h.goals,
    form: {
      home: { results: homeForm, score: Math.round(probabilityService.formScore(homeForm) * 100) },
      away: { results: awayForm, score: Math.round(probabilityService.formScore(awayForm) * 100) },
    },
    probability: probabilityService.calculate({ homeForm, awayForm, headToHead: h2h.tally }),
    history: h2h.matches.map((match) => ({
      id: match.id,
      kickoffAt: match.kickoffAt,
      homeTeam: match.homeTeam?.name,
      awayTeam: match.awayTeam?.name,
      score: { home: match.homeGoals, away: match.awayGoals },
      league: match.league?.name,
    })),
  };
}

module.exports = {
  listMatches,
  getMatchDetail,
  compareTeams,
  recentForm,
  goalStats,
  headToHead,
  summarize,
  dayRange,
  localDayRange,
  MATCH_INCLUDES,
  FORM_WINDOW,
  STALE_AFTER_HOURS,
};
