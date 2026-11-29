'use strict';

/**
 * Regras de alerta do Motor 6 (B067). Funções puras: recebem a partida, o
 * estado dela na passada anterior e quem se interessa por ela, e devolvem os
 * alertas que deveriam sair. Quem decide se cada alerta chega (preferência,
 * não perturbe, duplicidade) é o notificationService; quem busca os dados é o
 * notificationEngine.
 *
 * Cada alerta tem uma `dedupeKey`. O banco recusa a mesma chave duas vezes
 * para a mesma pessoa, então rodar o motor de novo nunca repete um aviso.
 */

const TYPES = Object.freeze([
  'kickoff',
  'reminder',
  'score',
  'schedule',
  'probability',
  'team_match',
  'test',
]);

/** Tipos que a pessoa pode ligar e desligar na tela de preferências. */
const CONFIGURABLE_TYPES = Object.freeze(TYPES.filter((type) => type !== 'test'));

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/** RF20: aviso de "começa em 1 hora". */
const REMINDER_WINDOW_MS = HOUR;
/** RF07: depois disso o "começou" já não é notícia. */
const KICKOFF_GRACE_MS = 15 * MINUTE;
/** RF69: um time observado avisa do jogo com até um dia de antecedência. */
const TEAM_MATCH_WINDOW_MS = 24 * HOUR;
/** RF57: "variação acima de 10%" — em pontos percentuais, estritamente maior. */
const PROBABILITY_THRESHOLD = 10;
/** RF82: durações do não perturbe. */
const DND_DURATIONS = Object.freeze({ '1h': HOUR, '1d': 24 * HOUR, '1w': 7 * 24 * HOUR });

const label = (match) => `${match.homeTeam} x ${match.awayTeam}`;
const iso = (date) => new Date(date).toISOString();

function formatKickoff(date, timeZone = 'America/Sao_Paulo') {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(date));
}

const union = (...sets) => {
  const result = new Set();
  sets.forEach((set) => set?.forEach((value) => result.add(value)));
  return result;
};

/** Quem palpitou e ainda espera a apuração. */
const pendingPredictors = (audience) =>
  new Set(
    [...(audience.predictions?.entries() ?? [])]
      .filter(([, prediction]) => prediction.status === 'pending')
      .map(([userId]) => userId),
  );

function alertsFor(users, alert) {
  return [...users].map((userId) => ({ userId, ...alert }));
}

/** RF07: a partida favorita começou. */
function kickoffRule({ match, previous, now, audience }) {
  const kickoff = new Date(match.kickoffAt).getTime();
  const turnedLive = previous?.status === 'scheduled' && match.status === 'live';
  const inGrace =
    ['scheduled', 'live'].includes(match.status) &&
    kickoff <= now.getTime() &&
    now.getTime() - kickoff <= KICKOFF_GRACE_MS;
  if (!turnedLive && !inGrace) return [];

  return alertsFor(audience.favorites ?? [], {
    type: 'kickoff',
    matchId: match.id,
    dedupeKey: `kickoff:${match.id}`,
    title: 'Começou!',
    body: `${label(match)} está rolando agora.`,
  });
}

/** RF20: começa em 1 hora. Um novo horário gera um novo lembrete. */
function reminderRule({ match, now, audience }) {
  if (match.status !== 'scheduled') return [];
  const remaining = new Date(match.kickoffAt).getTime() - now.getTime();
  if (remaining <= 0 || remaining > REMINDER_WINDOW_MS) return [];

  const minutes = Math.max(1, Math.round(remaining / MINUTE));
  return alertsFor(union(audience.favorites, pendingPredictors(audience)), {
    type: 'reminder',
    matchId: match.id,
    dedupeKey: `reminder:${match.id}:${iso(match.kickoffAt)}`,
    title: label(match),
    body: `Começa em ${minutes} min.`,
  });
}

/** RF20: o placar mudou desde a última passada. */
function scoreRule({ match, previous, audience }) {
  if (!previous) return [];
  if (match.homeGoals === null || match.homeGoals === undefined) return [];
  if (match.awayGoals === null || match.awayGoals === undefined) return [];
  const before = [previous.homeGoals ?? 0, previous.awayGoals ?? 0];
  if (before[0] === match.homeGoals && before[1] === match.awayGoals) return [];
  // Partida que nem tinha placar e aparece já encerrada não é "gol agora":
  // é o resultado chegando de uma vez. Ainda assim avisa, como placar final.
  const finished = match.status === 'finished';

  return alertsFor(union(audience.favorites, pendingPredictors(audience)), {
    type: 'score',
    matchId: match.id,
    dedupeKey: `score:${match.id}:${match.homeGoals}-${match.awayGoals}`,
    title: finished ? 'Fim de jogo' : 'Placar alterado',
    body: `${match.homeTeam} ${match.homeGoals} x ${match.awayGoals} ${match.awayTeam}`,
    data: { homeGoals: match.homeGoals, awayGoals: match.awayGoals },
  });
}

/**
 * RF29: mudança de horário ou adiamento com palpite pendente.
 *
 * O palpite só vale se foi feito antes do apito. Se a partida foi antecipada
 * para antes do momento em que a pessoa palpitou, o palpite cai: é o
 * "prestes a ser invalidado". Adiamento e cancelamento também avisam, porque
 * a apuração cancela os palpites de partida cancelada.
 */
function scheduleRule({ match, previous, audience }) {
  if (!previous) return [];
  const moved =
    Math.abs(new Date(previous.kickoffAt).getTime() - new Date(match.kickoffAt).getTime()) >=
    MINUTE;
  const statusChanged =
    previous.status !== match.status && ['postponed', 'cancelled'].includes(match.status);
  if (!moved && !statusChanged) return [];

  const newKickoff = new Date(match.kickoffAt).getTime();
  const alerts = [];
  for (const userId of pendingPredictors(audience)) {
    const prediction = audience.predictions.get(userId);
    let body;
    let risk;
    if (match.status === 'cancelled') {
      risk = 'cancelled';
      body = `${label(match)} foi cancelada. Seu palpite será cancelado e a aposta não conta.`;
    } else if (match.status === 'postponed') {
      risk = 'postponed';
      body = `${label(match)} foi adiada. Se não for remarcada, seu palpite será cancelado.`;
    } else if (new Date(prediction.createdAt).getTime() >= newKickoff) {
      risk = 'invalid';
      body = `${label(match)} foi antecipada para ${formatKickoff(match.kickoffAt)}, antes do seu palpite. Ele será invalidado.`;
    } else {
      risk = 'moved';
      body = `${label(match)} mudou para ${formatKickoff(match.kickoffAt)}. Seu palpite continua valendo; dá para cancelar até o novo horário.`;
    }
    alerts.push({
      userId,
      type: 'schedule',
      matchId: match.id,
      dedupeKey: `schedule:${match.id}:${iso(match.kickoffAt)}:${match.status}`,
      title: 'Mudança na partida',
      body,
      data: { risk, kickoffAt: iso(match.kickoffAt), previousKickoffAt: iso(previous.kickoffAt) },
    });
  }
  return alerts;
}

/** Maior variação, em pontos percentuais, entre duas distribuições. */
function probabilityShift(baseline, current) {
  if (!baseline || !current) return 0;
  if ([baseline.home, baseline.draw, baseline.away].some((value) => value === null)) return 0;
  return Math.max(
    Math.abs(current.home - baseline.home),
    Math.abs(current.draw - baseline.draw),
    Math.abs(current.away - baseline.away),
  );
}

/** RF57: a probabilidade mexeu mais de 10 pontos desde o último aviso. */
function probabilityRule({ match, previous, probability, audience }) {
  if (match.status !== 'scheduled' || !previous || !probability) return [];
  const baseline = { home: previous.probHome, draw: previous.probDraw, away: previous.probAway };
  const shift = probabilityShift(baseline, probability);
  if (shift <= PROBABILITY_THRESHOLD) return [];

  return alertsFor(union(audience.favorites, pendingPredictors(audience)), {
    type: 'probability',
    matchId: match.id,
    dedupeKey: `probability:${match.id}:${probability.home}-${probability.draw}-${probability.away}`,
    title: 'Probabilidade mudou',
    body: `${label(match)}: ${match.homeTeam} ${baseline.home}% → ${probability.home}%, empate ${baseline.draw}% → ${probability.draw}%, ${match.awayTeam} ${baseline.away}% → ${probability.away}%.`,
    data: { baseline, probability, shift },
  });
}

/** RF69: um time observado joga nas próximas 24 horas. */
function teamMatchRule({ match, now, audience }) {
  if (match.status !== 'scheduled') return [];
  const remaining = new Date(match.kickoffAt).getTime() - now.getTime();
  if (remaining <= 0 || remaining > TEAM_MATCH_WINDOW_MS) return [];

  return alertsFor(audience.watchers ?? [], {
    type: 'team_match',
    matchId: match.id,
    dedupeKey: `team_match:${match.id}`,
    title: 'Jogo de time observado',
    body: `${label(match)} — ${formatKickoff(match.kickoffAt)}.`,
  });
}

const RULES = Object.freeze([
  kickoffRule,
  reminderRule,
  scoreRule,
  scheduleRule,
  probabilityRule,
  teamMatchRule,
]);

/**
 * Roda todas as regras sobre uma partida. Uma pessoa pode receber mais de um
 * tipo na mesma passada (ex.: placar e mudança de probabilidade), mas nunca
 * duas vezes a mesma chave.
 */
function evaluate(context) {
  const seen = new Set();
  return RULES.flatMap((rule) => rule(context)).filter((alert) => {
    const key = `${alert.userId}|${alert.dedupeKey}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Preferências com todos os tipos e sons ligados por padrão. */
function resolvePreferences(stored = {}) {
  const types = {};
  const sounds = {};
  CONFIGURABLE_TYPES.forEach((type) => {
    types[type] = stored.types?.[type] !== false;
    sounds[type] = stored.sounds?.[type] !== false;
  });
  return { types, sounds, dndUntil: stored.dndUntil ?? null };
}

/**
 * O que fazer com um alerta para esta pessoa agora:
 *   skip        tipo desligado — nem entra na caixa
 *   suppressed  não perturbe ativo — entra na caixa, sem push
 *   deliver     manda push
 */
function deliveryDecision(preferences, type, now = new Date()) {
  const resolved = resolvePreferences(preferences);
  if (type !== 'test' && resolved.types[type] === false) return 'skip';
  if (resolved.dndUntil && new Date(resolved.dndUntil).getTime() > now.getTime()) {
    return 'suppressed';
  }
  return 'deliver';
}

/** Fim do não perturbe para uma duração do RF82; null desliga. */
function dndUntilFor(duration, now = new Date()) {
  if (duration === null || duration === undefined || duration === 'off') return null;
  const ms = DND_DURATIONS[duration];
  if (!ms) throw new Error(`Duração de não perturbe inválida: ${duration}`);
  return new Date(now.getTime() + ms);
}

/**
 * Canal Android de cada tipo (RF78). Cada canal tem som e vibração próprios;
 * com o som desligado nas preferências, o alerta vai para o canal silencioso.
 */
const CHANNELS = Object.freeze({
  kickoff: 'apito',
  reminder: 'lembrete',
  score: 'gol',
  schedule: 'alerta',
  probability: 'alerta',
  team_match: 'lembrete',
  test: 'lembrete',
});

function channelFor(type, preferences) {
  const resolved = resolvePreferences(preferences);
  if (type !== 'test' && resolved.sounds[type] === false) return 'silencioso';
  return CHANNELS[type] ?? 'lembrete';
}

module.exports = {
  TYPES,
  CONFIGURABLE_TYPES,
  CHANNELS,
  DND_DURATIONS,
  PROBABILITY_THRESHOLD,
  REMINDER_WINDOW_MS,
  KICKOFF_GRACE_MS,
  TEAM_MATCH_WINDOW_MS,
  evaluate,
  kickoffRule,
  reminderRule,
  scoreRule,
  scheduleRule,
  probabilityRule,
  teamMatchRule,
  probabilityShift,
  resolvePreferences,
  deliveryDecision,
  dndUntilFor,
  channelFor,
  formatKickoff,
};
