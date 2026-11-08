'use strict';

const { sequelize, Match, MatchEvent } = require('../models');
const { getIngestionEngine } = require('../providers');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');
const { replaceEvents } = require('./ingestionService');

/**
 * Linha do tempo da partida (RF22) e resumo visual ao final (RF81).
 */

const SCORING = new Set(['goal', 'own_goal', 'penalty_goal']);

/**
 * Intervalo sugerido até a próxima consulta, em segundos (RF22).
 *
 * O polling é adaptativo: aperta quando há lance para ver e para quando não
 * há mais nada a mudar. Quem decide é o servidor, que sabe a situação da
 * partida; o app só obedece.
 *
 *   ao vivo, reta final (75'+)  → 15 s
 *   ao vivo                     → 30 s
 *   começa em até 15 min        → 60 s
 *   começa em até 2 h           → 5 min
 *   encerrada, ou longe         → não consultar de novo
 */
function pollAfterSeconds(match, now = new Date()) {
  if (match.status === 'live') return (match.minute ?? 0) >= 75 ? 15 : 30;
  if (match.status !== 'scheduled') return null;
  const minutesToKickoff = (new Date(match.kickoffAt).getTime() - now.getTime()) / 60000;
  if (minutesToKickoff <= 15) return 60;
  if (minutesToKickoff <= 120) return 300;
  return null;
}

/** Busca eventos frescos na fonte para uma partida ao vivo. Falha não derruba a leitura. */
async function refreshLiveEvents(match) {
  if (match.status !== 'live' || !match.externalId) return;
  try {
    const dtos = await getIngestionEngine().getEvents([match.externalId]);
    if (!dtos.length) return;
    await sequelize.transaction((transaction) =>
      replaceEvents(dtos, { matches: new Map([[match.externalId, match.id]]) }, transaction),
    );
  } catch (error) {
    logger.warn('não foi possível atualizar os eventos ao vivo', {
      matchId: match.id,
      error: error.message,
    });
  }
}

/** Resumo do RF81: o que importa de um jogo em poucos números. */
function summarizeEvents(events, match) {
  const side = () => ({ goals: [], yellowCards: 0, redCards: 0, substitutions: 0 });
  const summary = { home: side(), away: side() };

  events.forEach((event) => {
    const entry = summary[event.side];
    if (SCORING.has(event.type)) {
      entry.goals.push({
        minute: event.minute,
        extraMinute: event.extraMinute,
        player: event.playerName,
        type: event.type,
      });
    }
    if (event.type === 'yellow_card') entry.yellowCards += 1;
    if (event.type === 'red_card') entry.redCards += 1;
    if (event.type === 'substitution') entry.substitutions += 1;
  });

  const goals = events.filter((event) => SCORING.has(event.type));
  const scoreTotal = (match.homeGoals ?? 0) + (match.awayGoals ?? 0);

  return {
    ...summary,
    firstGoal: goals[0] ? { side: goals[0].side, minute: goals[0].minute } : null,
    // O gol da vitória: o que deixou o vencedor à frente para não ser mais alcançado.
    winningGoal: (() => {
      const outcome = match.outcome?.();
      if (!outcome || outcome === 'draw') return null;
      const loserGoals = outcome === 'home' ? match.awayGoals : match.homeGoals;
      const winnerGoals = goals.filter((goal) => goal.side === outcome);
      const decisive = winnerGoals[loserGoals];
      return decisive
        ? { side: decisive.side, minute: decisive.minute, player: decisive.playerName }
        : null;
    })(),
    // Eventos que não explicam o placar inteiro não sustentam um resumo de gols.
    // Sem evento nenhum não há resumo, nem num 0 x 0: a fonte pode só não publicar.
    complete: events.length > 0 && goals.length === scoreTotal,
  };
}

async function getTimeline(matchId) {
  const match = await Match.findByPk(matchId);
  if (!match) throw AppError.notFound('Partida não encontrada');

  await refreshLiveEvents(match);
  // Recarrega: a atualização ao vivo pode ter mudado placar e minuto.
  await match.reload();

  const events = await MatchEvent.findAll({
    where: { matchId },
    order: [
      ['minute', 'ASC'],
      [sequelize.literal('COALESCE(extra_minute, 0)'), 'ASC'],
      ['createdAt', 'ASC'],
    ],
  });

  let home = 0;
  let away = 0;
  const items = events.map((event) => {
    if (SCORING.has(event.type)) {
      if (event.side === 'home') home += 1;
      else away += 1;
    }
    return {
      id: event.id,
      minute: event.minute,
      extraMinute: event.extraMinute,
      type: event.type,
      side: event.side,
      player: event.playerName,
      relatedPlayer: event.relatedPlayerName,
      // Placar depois do lance: a linha do tempo conta a história do jogo.
      score: SCORING.has(event.type) ? { home, away } : null,
    };
  });

  return {
    matchId,
    status: match.status,
    minute: match.minute,
    score: { home: match.homeGoals, away: match.awayGoals },
    events: items,
    summary: summarizeEvents(events, match),
    pollAfterSeconds: pollAfterSeconds(match),
  };
}

module.exports = { getTimeline, pollAfterSeconds, summarizeEvents };
