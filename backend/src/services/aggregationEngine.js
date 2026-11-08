'use strict';

const { QueryTypes } = require('sequelize');

const { sequelize } = require('../models');

/**
 * Motor de agregação parametrizável (B040).
 *
 * Os requisitos de estatística da Sprint 2 — desempenho em 7 dias (RF12),
 * acerto por liga e por tipo (RF39), comparação de ligas (RF63), números da
 * comunidade (RF66), previsão por segmento (RF74) — são todos a mesma conta:
 * filtrar, agrupar por uma dimensão e somar algumas métricas. Em vez de uma
 * consulta escrita à mão para cada um, eles descrevem o que querem e o motor
 * monta o SQL.
 *
 * Segurança: dimensões e métricas são escolhidas de listas fechadas, nunca
 * interpoladas do pedido. Valores de filtro vão sempre como replacements.
 * Pedir uma dimensão fora da lista é erro de programação, não do usuário.
 */

const DATASETS = {
  /** Palpites com a partida e a liga. */
  predictions: {
    from: `
      predictions p
      JOIN matches m ON m.id = p.match_id
      JOIN leagues l ON l.id = m.league_id
    `,
    baseWhere: [`p.status <> 'cancelled'`],
    dimensions: {
      league: { select: 'l.id', label: 'l.name' },
      choice: { select: 'p.choice::text' },
      day: { select: `to_char(p.settled_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')` },
      createdDay: { select: `to_char(p.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD')` },
      stakeBand: {
        select: `CASE WHEN p.stake <= 3 THEN '1-3' WHEN p.stake <= 6 THEN '4-6' ELSE '7-10' END`,
      },
      user: { select: 'p.user_id' },
    },
    metrics: {
      predictions: 'COUNT(*)',
      settled: `COUNT(*) FILTER (WHERE p.status IN ('won', 'lost'))`,
      won: `COUNT(*) FILTER (WHERE p.status = 'won')`,
      exact: `COUNT(*) FILTER (WHERE p.status = 'won'
                AND p.predicted_home_goals = m.home_goals
                AND p.predicted_away_goals = m.away_goals)`,
      points: 'COALESCE(SUM(p.points_awarded), 0)',
      staked: 'COALESCE(SUM(p.stake), 0)',
      avgStake: 'COALESCE(AVG(p.stake), 0)',
      users: 'COUNT(DISTINCT p.user_id)',
    },
    filters: {
      userId: 'p.user_id = :userId',
      userIds: 'p.user_id IN (:userIds)',
      leagueId: 'm.league_id = :leagueId',
      settledOnly: `p.status IN ('won', 'lost')`,
      settledFrom: 'p.settled_at >= :settledFrom',
      settledTo: 'p.settled_at < :settledTo',
      createdFrom: 'p.created_at >= :createdFrom',
    },
  },

  /** Partidas encerradas, com placar. */
  matches: {
    from: `
      matches m
      JOIN leagues l ON l.id = m.league_id
    `,
    baseWhere: [`m.status = 'finished'`, 'm.home_goals IS NOT NULL', 'm.away_goals IS NOT NULL'],
    dimensions: {
      league: { select: 'l.id', label: 'l.name' },
    },
    metrics: {
      matches: 'COUNT(*)',
      goals: 'COALESCE(SUM(m.home_goals + m.away_goals), 0)',
      homeWins: 'COUNT(*) FILTER (WHERE m.home_goals > m.away_goals)',
      draws: 'COUNT(*) FILTER (WHERE m.home_goals = m.away_goals)',
      awayWins: 'COUNT(*) FILTER (WHERE m.home_goals < m.away_goals)',
      over25: 'COUNT(*) FILTER (WHERE m.home_goals + m.away_goals > 2)',
      bothScore: 'COUNT(*) FILTER (WHERE m.home_goals > 0 AND m.away_goals > 0)',
      cleanSheets: 'COUNT(*) FILTER (WHERE m.home_goals = 0 OR m.away_goals = 0)',
    },
    filters: {
      leagueIds: 'm.league_id IN (:leagueIds)',
      from: 'm.kickoff_at >= :from',
    },
  },
};

/**
 * @param {object} query
 * @param {keyof DATASETS} query.dataset
 * @param {string[]} query.metrics
 * @param {string|null} [query.groupBy]
 * @param {Record<string, unknown>} [query.filters]  só as chaves com valor entram
 * @param {{by: string, direction?: 'ASC'|'DESC'}} [query.orderBy]
 * @param {number} [query.limit]
 * @returns {Promise<object[]>} uma linha por grupo, métricas já numéricas
 */
async function aggregate({
  dataset,
  metrics,
  groupBy = null,
  filters = {},
  orderBy = null,
  limit = null,
}) {
  const definition = DATASETS[dataset];
  if (!definition) throw new Error(`Conjunto de dados desconhecido: ${dataset}`);

  const metricSql = metrics.map((metric) => {
    const expression = definition.metrics[metric];
    if (!expression) throw new Error(`Métrica desconhecida em ${dataset}: ${metric}`);
    return `${expression} AS "${metric}"`;
  });

  let dimension = null;
  if (groupBy) {
    dimension = definition.dimensions[groupBy];
    if (!dimension) throw new Error(`Dimensão desconhecida em ${dataset}: ${groupBy}`);
  }

  const where = [...definition.baseWhere];
  const replacements = {};
  Object.entries(filters).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    const clause = definition.filters[key];
    if (!clause) throw new Error(`Filtro desconhecido em ${dataset}: ${key}`);
    // Lista vazia em IN (...) é SQL inválido e, semanticamente, não casa nada.
    if (Array.isArray(value) && !value.length) where.push('FALSE');
    else where.push(clause);
    if (value !== true) replacements[key] = value;
  });

  const select = [];
  if (dimension) {
    select.push(`${dimension.select} AS "key"`);
    if (dimension.label) select.push(`MIN(${dimension.label}) AS "label"`);
  }
  select.push(...metricSql);

  let sql = `SELECT ${select.join(', ')} FROM ${definition.from} WHERE ${where.join(' AND ')}`;
  if (dimension) sql += ` GROUP BY ${dimension.select}`;

  if (orderBy) {
    const allowed = orderBy.by === 'key' ? Boolean(dimension) : metrics.includes(orderBy.by);
    if (!allowed) throw new Error(`Ordenação desconhecida: ${orderBy.by}`);
    sql += ` ORDER BY "${orderBy.by}" ${orderBy.direction === 'ASC' ? 'ASC' : 'DESC'}`;
  }
  if (limit) sql += ` LIMIT ${Math.min(Number(limit) || 10, 100)}`;

  const rows = await sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

  // COUNT e SUM chegam como texto do driver pg; a tela quer números.
  return rows.map((row) => {
    const parsed = { ...row };
    metrics.forEach((metric) => {
      parsed[metric] = Number(row[metric]);
    });
    return parsed;
  });
}

/** Percentual com uma casa, sem dividir por zero. */
function rate(part, total) {
  if (!total) return null;
  return Math.round((part / total) * 1000) / 10;
}

module.exports = { aggregate, rate, DATASETS };
