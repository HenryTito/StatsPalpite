'use strict';

const { Prediction, Match, League, Team } = require('../models');

/**
 * Exportação do histórico de palpites em CSV (RF17).
 *
 * Separador ponto e vírgula e BOM UTF-8: é o que o Excel em português abre
 * direto, com acentos e sem juntar tudo numa coluna. Cada campo de texto é
 * escapado pela regra do RFC 4180, e campos que começam com =, +, - ou @
 * ganham um apóstrofo para não virarem fórmula na planilha (injeção de CSV).
 */
const SEPARATOR = ';';
const HEADER = [
  'data_partida',
  'liga',
  'mandante',
  'visitante',
  'placar_final',
  'escolha',
  'placar_palpitado',
  'aposta',
  'situacao',
  'pontos',
  'justificativa',
  'criado_em',
];

const CHOICES = { home: 'mandante', draw: 'empate', away: 'visitante' };
const STATUSES = { pending: 'pendente', won: 'acertou', lost: 'errou', cancelled: 'cancelado' };

function escapeField(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[";\n\r]/.test(text)) {
    text = `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function toCsv(rows) {
  const lines = [HEADER, ...rows].map((row) => row.map(escapeField).join(SEPARATOR));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

async function predictionsCsv(userId) {
  const predictions = await Prediction.findAll({
    where: { userId },
    include: [
      {
        model: Match,
        as: 'match',
        include: [
          { model: League, as: 'league', attributes: ['name'] },
          { model: Team, as: 'homeTeam', attributes: ['name'] },
          { model: Team, as: 'awayTeam', attributes: ['name'] },
        ],
      },
    ],
    order: [['createdAt', 'DESC']],
  });

  const rows = predictions.map((prediction) => {
    const match = prediction.match;
    const finalScore =
      match && match.homeGoals !== null && match.awayGoals !== null
        ? `${match.homeGoals}x${match.awayGoals}`
        : '';
    const predicted =
      prediction.predictedHomeGoals !== null && prediction.predictedHomeGoals !== undefined
        ? `${prediction.predictedHomeGoals}x${prediction.predictedAwayGoals}`
        : '';
    return [
      match ? new Date(match.kickoffAt).toISOString() : '',
      match?.league?.name ?? '',
      match?.homeTeam?.name ?? '',
      match?.awayTeam?.name ?? '',
      finalScore,
      CHOICES[prediction.choice],
      predicted,
      prediction.stake,
      STATUSES[prediction.status],
      prediction.pointsAwarded ?? '',
      prediction.justification ?? '',
      new Date(prediction.createdAt).toISOString(),
    ];
  });

  return { csv: toCsv(rows), count: rows.length };
}

module.exports = { predictionsCsv, toCsv, escapeField, HEADER };
