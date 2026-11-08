'use strict';

const { Op } = require('sequelize');

const { Match, MatchEvent, League, User } = require('../models');
const AppError = require('../utils/AppError');
const { aggregate, rate } = require('./aggregationEngine');

/**
 * Estatísticas da Sprint 2, todas montadas sobre o motor de agregação (B040).
 *
 *   RF12  desempenho do usuário nos últimos 7 dias
 *   RF39  taxa de acerto por liga e por tipo de palpite
 *   RF60  gols por intervalo de tempo
 *   RF63  comparação de métricas entre duas ligas
 *   RF66  estatísticas globais da comunidade
 *   RF74  previsão de desempenho por segmento do histórico
 */

const PERFORMANCE_DAYS = 7;

/** Faixas de 15 minutos do RF60. Os acréscimos entram na última faixa de cada tempo. */
const INTERVALS = [
  { key: '0-15', from: 0, to: 15 },
  { key: '16-30', from: 16, to: 30 },
  { key: '31-45', from: 31, to: 45 },
  { key: '46-60', from: 46, to: 60 },
  { key: '61-75', from: 61, to: 75 },
  { key: '76-90', from: 76, to: 130 },
];

/** Peso da média geral do usuário na suavização do RF74, em "palpites fictícios". */
const SMOOTHING = 5;

/** Datas UTC dos últimos `days` dias, do mais antigo a hoje. */
function lastDays(days, now = new Date()) {
  const list = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(now);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - offset);
    list.push(date.toISOString().slice(0, 10));
  }
  return list;
}

/**
 * RF12: pontos e acertos por dia, nos últimos 7 dias.
 *
 * Dia sem palpite apurado aparece com zero — ali o zero é verdade: o usuário
 * não pontuou naquele dia. (Diferente do ranking do RF71, em que uma posição
 * zero seria mentira e o dia fica de fora.)
 */
async function getPerformance(userId, { days = PERFORMANCE_DAYS } = {}) {
  const dates = lastDays(days);
  const rows = await aggregate({
    dataset: 'predictions',
    metrics: ['settled', 'won', 'points'],
    groupBy: 'day',
    filters: { userId, settledOnly: true, settledFrom: new Date(`${dates[0]}T00:00:00Z`) },
  });
  const byDay = new Map(rows.map((row) => [row.key, row]));

  const series = dates.map((date) => {
    const row = byDay.get(date);
    return {
      date,
      settled: row?.settled ?? 0,
      won: row?.won ?? 0,
      points: row?.points ?? 0,
      hitRate: row ? rate(row.won, row.settled) : null,
    };
  });

  const settled = series.reduce((sum, day) => sum + day.settled, 0);
  const won = series.reduce((sum, day) => sum + day.won, 0);

  return {
    days,
    series,
    totals: {
      settled,
      won,
      points: series.reduce((sum, day) => sum + day.points, 0),
      hitRate: rate(won, settled),
    },
  };
}

/** RF39: taxa de acerto por liga e por tipo de palpite. */
async function getAccuracy(userId) {
  const [byLeague, byChoice, overall] = await Promise.all([
    aggregate({
      dataset: 'predictions',
      metrics: ['settled', 'won', 'points'],
      groupBy: 'league',
      filters: { userId, settledOnly: true },
      orderBy: { by: 'settled' },
    }),
    aggregate({
      dataset: 'predictions',
      metrics: ['settled', 'won', 'points'],
      groupBy: 'choice',
      filters: { userId, settledOnly: true },
    }),
    aggregate({
      dataset: 'predictions',
      metrics: ['settled', 'won', 'exact', 'points'],
      filters: { userId, settledOnly: true },
    }),
  ]);

  const shape = (row) => ({
    key: row.key,
    label: row.label ?? row.key,
    settled: row.settled,
    won: row.won,
    points: row.points,
    hitRate: rate(row.won, row.settled),
  });

  // As três escolhas sempre aparecem, mesmo sem palpite, para a tela ter as três barras.
  const choices = new Map(byChoice.map((row) => [row.key, row]));
  const total = overall[0];

  return {
    overall: {
      settled: total?.settled ?? 0,
      won: total?.won ?? 0,
      exact: total?.exact ?? 0,
      points: total?.points ?? 0,
      hitRate: rate(total?.won ?? 0, total?.settled ?? 0),
    },
    byLeague: byLeague.map(shape),
    byChoice: ['home', 'draw', 'away'].map((choice) =>
      shape(choices.get(choice) ?? { key: choice, settled: 0, won: 0, points: 0 }),
    ),
  };
}

/** RF63: as mesmas métricas lado a lado para duas ligas. */
async function compareLeagues(leagueA, leagueB) {
  const leagues = await League.findAll({ where: { id: { [Op.in]: [leagueA, leagueB] } } });
  if (leagues.length !== 2) throw AppError.notFound('Liga não encontrada');

  const rows = await aggregate({
    dataset: 'matches',
    metrics: [
      'matches',
      'goals',
      'homeWins',
      'draws',
      'awayWins',
      'over25',
      'bothScore',
      'cleanSheets',
    ],
    groupBy: 'league',
    filters: { leagueIds: [leagueA, leagueB] },
  });
  const byLeague = new Map(rows.map((row) => [row.key, row]));

  const describe = (league) => {
    const row = byLeague.get(league.id) ?? { matches: 0 };
    const per = (value) => (row.matches ? Math.round((value / row.matches) * 100) / 100 : null);
    return {
      id: league.id,
      name: league.name,
      country: league.country,
      matches: row.matches,
      metrics: {
        goalsPerMatch: per(row.goals ?? 0),
        homeWinRate: rate(row.homeWins ?? 0, row.matches),
        drawRate: rate(row.draws ?? 0, row.matches),
        awayWinRate: rate(row.awayWins ?? 0, row.matches),
        over25Rate: rate(row.over25 ?? 0, row.matches),
        bothScoreRate: rate(row.bothScore ?? 0, row.matches),
        cleanSheetRate: rate(row.cleanSheets ?? 0, row.matches),
      },
    };
  };

  const byId = new Map(leagues.map((league) => [league.id, league]));
  return { leagues: [describe(byId.get(leagueA)), describe(byId.get(leagueB))] };
}

/** RF66: números da comunidade inteira. */
async function getCommunityStats() {
  const [overall, byChoice, byLeague, users] = await Promise.all([
    aggregate({
      dataset: 'predictions',
      metrics: ['predictions', 'settled', 'won', 'exact', 'points', 'avgStake', 'users'],
    }),
    aggregate({
      dataset: 'predictions',
      metrics: ['predictions', 'settled', 'won'],
      groupBy: 'choice',
    }),
    aggregate({
      dataset: 'predictions',
      metrics: ['predictions', 'settled', 'won'],
      groupBy: 'league',
      orderBy: { by: 'predictions' },
      limit: 5,
    }),
    User.count(),
  ]);

  const total = overall[0] ?? {};
  const choices = new Map(byChoice.map((row) => [row.key, row]));

  return {
    users,
    activeUsers: total.users ?? 0,
    predictions: total.predictions ?? 0,
    settled: total.settled ?? 0,
    hitRate: rate(total.won ?? 0, total.settled ?? 0),
    exactScores: total.exact ?? 0,
    pointsAwarded: total.points ?? 0,
    averageStake: total.avgStake ? Math.round(total.avgStake * 10) / 10 : null,
    choices: ['home', 'draw', 'away'].map((choice) => {
      const row = choices.get(choice) ?? { predictions: 0, settled: 0, won: 0 };
      return {
        choice,
        share: rate(row.predictions, total.predictions ?? 0),
        hitRate: rate(row.won, row.settled),
      };
    }),
    topLeagues: byLeague.map((row) => ({
      id: row.key,
      name: row.label,
      predictions: row.predictions,
      hitRate: rate(row.won, row.settled),
    })),
  };
}

/**
 * RF74: o quanto o usuário costuma acertar em cada segmento, e o que esperar
 * do próximo palpite ali.
 *
 * Taxa crua engana com amostra pequena: 1 acerto em 1 palpite não é 100%.
 * A previsão puxa cada segmento para a média geral do usuário, com peso de
 * SMOOTHING palpites — quanto mais palpites no segmento, menos a média pesa.
 */
async function getSegmentForecast(userId) {
  const segments = ['league', 'choice', 'stakeBand'];
  const [overallRows, ...grouped] = await Promise.all([
    aggregate({
      dataset: 'predictions',
      metrics: ['settled', 'won', 'points', 'staked'],
      filters: { userId, settledOnly: true },
    }),
    ...segments.map((groupBy) =>
      aggregate({
        dataset: 'predictions',
        metrics: ['settled', 'won', 'points', 'staked'],
        groupBy,
        filters: { userId, settledOnly: true },
      }),
    ),
  ]);

  const overall = overallRows[0] ?? { settled: 0, won: 0, points: 0, staked: 0 };
  // Sem histórico, o ponto de partida é a chance de acertar um entre três resultados.
  const prior = overall.settled ? overall.won / overall.settled : 1 / 3;

  const forecast = (row) => {
    const expected = (row.won + prior * SMOOTHING) / (row.settled + SMOOTHING);
    return {
      key: row.key,
      label: row.label ?? row.key,
      settled: row.settled,
      hitRate: rate(row.won, row.settled),
      expectedHitRate: Math.round(expected * 1000) / 10,
      // Pontos que cada ponto apostado devolveu ali; acima de 1, o segmento rende.
      returnPerPoint: row.staked ? Math.round((row.points / row.staked) * 100) / 100 : null,
    };
  };

  const result = { overall: forecast({ key: 'overall', ...overall }) };
  segments.forEach((segment, index) => {
    result[segment] = grouped[index]
      .map(forecast)
      .sort((a, b) => b.expectedHitRate - a.expectedHitRate);
  });

  const all = segments.flatMap((segment) =>
    result[segment].filter((row) => row.settled >= 3).map((row) => ({ segment, ...row })),
  );
  all.sort((a, b) => b.expectedHitRate - a.expectedHitRate);
  result.strongest = all[0] ?? null;
  result.weakest = all.length > 1 ? all[all.length - 1] : null;

  return result;
}

/** Em que faixa de 15 minutos cai um minuto de jogo. */
function intervalOf(minute) {
  return (
    INTERVALS.find((interval) => minute >= interval.from && minute <= interval.to)?.key ?? null
  );
}

/**
 * RF60: gols marcados e sofridos por faixa de 15 minutos, nos últimos jogos
 * de um time.
 *
 * Depende dos eventos da partida. Fonte que não entrega minuto de gol (o plano
 * gratuito do Football-Data, por exemplo) produz `matchesWithEvents: 0`, e a
 * tela diz isso em vez de mostrar barras zeradas.
 */
async function goalsByInterval(teamId, { limit = 10 } = {}) {
  const matches = await Match.findAll({
    attributes: ['id', 'homeTeamId', 'awayTeamId', 'homeGoals', 'awayGoals', 'kickoffAt'],
    where: {
      status: 'finished',
      [Op.or]: [{ homeTeamId: teamId }, { awayTeamId: teamId }],
    },
    include: [{ model: MatchEvent, as: 'events', required: false }],
    order: [['kickoffAt', 'DESC']],
    limit,
  });

  const buckets = INTERVALS.map((interval) => ({ interval: interval.key, scored: 0, conceded: 0 }));
  const byKey = new Map(buckets.map((bucket) => [bucket.interval, bucket]));
  let matchesWithEvents = 0;

  matches.forEach((match) => {
    const goals = (match.events ?? []).filter((event) =>
      ['goal', 'own_goal', 'penalty_goal'].includes(event.type),
    );
    const scoreTotal = (match.homeGoals ?? 0) + (match.awayGoals ?? 0);
    // Só conta o jogo cujos eventos explicam o placar inteiro; parcial distorceria a faixa.
    // Um 0 x 0 sem evento nenhum não prova nada: 0 gols batem com 0 eventos
    // mesmo quando a fonte simplesmente não publica eventos.
    if (!(match.events ?? []).length || goals.length !== scoreTotal) return;
    matchesWithEvents += 1;

    const side = match.homeTeamId === teamId ? 'home' : 'away';
    goals.forEach((goal) => {
      const bucket = byKey.get(intervalOf(goal.minute));
      if (!bucket) return;
      if (goal.side === side) bucket.scored += 1;
      else bucket.conceded += 1;
    });
  });

  return { teamId, matches: matches.length, matchesWithEvents, intervals: buckets };
}

module.exports = {
  getPerformance,
  getAccuracy,
  compareLeagues,
  getCommunityStats,
  getSegmentForecast,
  goalsByInterval,
  intervalOf,
  lastDays,
  INTERVALS,
  PERFORMANCE_DAYS,
};
