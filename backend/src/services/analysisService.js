'use strict';

/**
 * Algoritmos de análise da Sprint 2 — funções puras, sem banco.
 *
 *   RF59  indicador de forma recente (0 a 100)
 *   RF45  tendência com setas nas últimas 5 partidas
 *   RF70  índice de surpresa
 *   RF18  confiança do palpite com 5 fatores e pesos fixos
 *   RF28  simulação Monte Carlo com 1.000 iterações
 *   RF83  custo-benefício (probabilidade x pontos apostados)
 *
 * Ficam separadas dos serviços que buscam os dados para que cada regra seja
 * testada com números escolhidos, e não com o que o banco tiver no dia.
 */

const { formScore } = require('./probabilityService');

/** Partidas consideradas na tendência do RF45. */
const TREND_WINDOW = 5;

/** Inclinação (pontos por jogo, por jogo) a partir da qual a tendência deixa de ser estável. */
const TREND_THRESHOLD = 0.25;

/** Iterações da simulação, conforme o RF28. */
const SIMULATION_ITERATIONS = 1000;

/** Fator casa aplicado à média de gols do mandante na simulação. */
const SIMULATION_HOME_FACTOR = 1.1;

/** Média de gols por time quando não há histórico: o valor típico das grandes ligas. */
const FALLBACK_GOALS = 1.35;

/**
 * Pesos fixos da confiança (RF18). Somam 1, e o teste trava isso.
 *
 *   probabilidade   o que o próprio modelo do RF03 diz do resultado escolhido
 *   forma           RF59 do lado escolhido
 *   confronto       aproveitamento do lado escolhido no histórico direto
 *   desfalques      quem tem mais baixas joga pior
 *   clima           chuva forte e vento tornam o jogo menos previsível
 */
const CONFIDENCE_WEIGHTS = Object.freeze({
  probability: 0.35,
  form: 0.2,
  headToHead: 0.15,
  injuries: 0.15,
  weather: 0.15,
});

/** Pontos de um resultado na escala 3/1/0. */
const POINTS = { W: 3, D: 1, L: 0 };

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

/** RF59: forma dos últimos jogos, de 0 a 100. Sem jogos, neutro em 50. */
function formIndex(results = []) {
  return Math.round(formScore(results) * 100);
}

/**
 * RF45: setas das últimas partidas e a direção geral.
 *
 * `results` vem do mais recente para o mais antigo, como recentForm devolve.
 * A direção é a inclinação da reta dos pontos por jogo em ordem cronológica:
 * uma sequência D, D, W, W, W sobe, mesmo terminando igual a W, W, W, D, D.
 *
 * @returns {{direction: 'up'|'down'|'stable', slope: number, arrows: ('up'|'flat'|'down')[]}}
 */
function trend(results = []) {
  const window = results.slice(0, TREND_WINDOW);
  // As setas vão da mais antiga para a mais recente, como se lê uma linha do tempo.
  const chronological = [...window].reverse();
  const arrows = chronological.map((result) => {
    if (result === 'W') return 'up';
    if (result === 'L') return 'down';
    return 'flat';
  });

  if (chronological.length < 2) return { direction: 'stable', slope: 0, arrows };

  const ys = chronological.map((result) => POINTS[result] ?? 0);
  const n = ys.length;
  const meanX = (n - 1) / 2;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / n;
  let numerator = 0;
  let denominator = 0;
  ys.forEach((y, x) => {
    numerator += (x - meanX) * (y - meanY);
    denominator += (x - meanX) ** 2;
  });
  const slope = denominator ? numerator / denominator : 0;

  let direction = 'stable';
  if (slope >= TREND_THRESHOLD) direction = 'up';
  if (slope <= -TREND_THRESHOLD) direction = 'down';

  return { direction, slope: Math.round(slope * 100) / 100, arrows };
}

/**
 * RF70: quão improvável era o resultado que aconteceu, de 0 a 100.
 *
 * Deriva das probabilidades já calculadas, como pede a planilha: a surpresa é
 * o complemento da probabilidade dada ao resultado real. Favorito de 70% que
 * vence dá 30; azarão de 15% que vence dá 85.
 */
function surpriseIndex(probability, outcome) {
  if (!probability || !outcome) return null;
  const chance = probability[outcome];
  if (chance === undefined || chance === null) return null;
  return Math.round(100 - chance);
}

/** Rótulo do índice de surpresa, para a tela não precisar repetir os limites. */
function surpriseLabel(index) {
  if (index === null || index === undefined) return null;
  if (index >= 70) return 'zebra';
  if (index >= 50) return 'surpresa';
  return 'esperado';
}

/**
 * Estabilidade climática de 0 a 1: 1 é tempo bom, valores baixos são chuva
 * forte ou vento. Sem previsão, neutro.
 */
function weatherStability(weather) {
  if (!weather) return 0.7;
  let stability = 1;
  const rain = weather.precipitationMm ?? 0;
  const wind = weather.windKph ?? 0;
  if (rain >= 5) stability -= 0.45;
  else if (rain >= 1) stability -= 0.2;
  if (wind >= 40) stability -= 0.3;
  else if (wind >= 25) stability -= 0.15;
  return clamp(stability, 0.2, 1);
}

/**
 * RF18: confiança do palpite, de 0 a 100, com os cinco fatores expostos.
 *
 * @param {object} input
 * @param {'home'|'draw'|'away'} input.choice
 * @param {{home: number, draw: number, away: number}} input.probability  percentuais
 * @param {{home: number, away: number}} input.formIndex  0..100
 * @param {{homeWins: number, draws: number, awayWins: number, played: number}} input.headToHead
 * @param {{home: number, away: number}} input.injuries  baixas por time
 * @param {object|null} input.weather
 */
function confidence({ choice, probability, formIndex: forms, headToHead, injuries, weather }) {
  const played = headToHead?.played ?? 0;
  const h2hShare = (side) => {
    if (!played) return 0.5;
    if (side === 'draw') return (headToHead.draws ?? 0) / played;
    return (side === 'home' ? headToHead.homeWins : headToHead.awayWins) / played;
  };

  const ownInjuries = choice === 'away' ? (injuries?.away ?? 0) : (injuries?.home ?? 0);
  const rivalInjuries = choice === 'away' ? (injuries?.home ?? 0) : (injuries?.away ?? 0);
  const stability = weatherStability(weather);

  const values = {
    probability: clamp((probability?.[choice] ?? 33) / 100),
    form:
      choice === 'draw'
        ? clamp(1 - Math.abs((forms?.home ?? 50) - (forms?.away ?? 50)) / 100)
        : clamp((forms?.[choice] ?? 50) / 100),
    headToHead: clamp(h2hShare(choice)),
    injuries:
      choice === 'draw'
        ? clamp(0.5 - Math.abs((injuries?.home ?? 0) - (injuries?.away ?? 0)) * 0.08)
        : clamp(0.5 + (rivalInjuries - ownInjuries) * 0.1),
    // Tempo ruim derruba gols e favorece o empate: para quem aposta nele, a
    // instabilidade conta a favor.
    weather: choice === 'draw' ? clamp(1.2 - stability) : stability,
  };

  const factors = Object.entries(CONFIDENCE_WEIGHTS).map(([key, weight]) => ({
    key,
    weight,
    value: Math.round(values[key] * 100),
    contribution: Math.round(values[key] * weight * 1000) / 10,
  }));

  const score = Math.round(
    Object.entries(CONFIDENCE_WEIGHTS).reduce(
      (sum, [key, weight]) => sum + values[key] * weight,
      0,
    ) * 100,
  );

  return { choice, score, factors };
}

/** PRNG mulberry32, com semente: a mesma partida simula sempre igual. */
function createRandom(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Semente estável a partir de um texto (o id da partida). */
function seedFrom(text = '') {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Sorteio de Poisson pelo método de Knuth; adequado para médias pequenas como gols. */
function poisson(lambda, random) {
  const limit = Math.exp(-lambda);
  let k = 0;
  let product = random();
  while (product > limit) {
    k += 1;
    product *= random();
  }
  return k;
}

/**
 * Médias de gols esperados de cada lado, a partir do histórico.
 *
 * Ataque de um contra defesa do outro: a média de gols marcados pelo mandante
 * e sofridos pelo visitante, com o fator casa por cima.
 */
function expectedGoals({ home, away }) {
  const avg = (stats, key) => (stats && stats.played ? stats[key] / stats.played : FALLBACK_GOALS);
  const homeLambda = ((avg(home, 'scored') + avg(away, 'conceded')) / 2) * SIMULATION_HOME_FACTOR;
  const awayLambda = (avg(away, 'scored') + avg(home, 'conceded')) / 2;
  // Um time sem gol nenhum no histórico não tem média zero de verdade.
  return { home: Math.max(0.2, homeLambda), away: Math.max(0.2, awayLambda) };
}

/**
 * RF28: simulação Monte Carlo do placar.
 *
 * @param {{home: number, away: number}} lambdas gols esperados
 * @param {{iterations?: number, seed?: number}} options
 */
function simulate(lambdas, { iterations = SIMULATION_ITERATIONS, seed = 1 } = {}) {
  const random = createRandom(seed);
  const outcomes = { home: 0, draw: 0, away: 0 };
  const scores = new Map();
  let totalGoals = 0;
  let over25 = 0;
  let bothScore = 0;

  for (let index = 0; index < iterations; index += 1) {
    const homeGoals = poisson(lambdas.home, random);
    const awayGoals = poisson(lambdas.away, random);
    if (homeGoals > awayGoals) outcomes.home += 1;
    else if (homeGoals < awayGoals) outcomes.away += 1;
    else outcomes.draw += 1;

    const key = `${homeGoals}-${awayGoals}`;
    scores.set(key, (scores.get(key) ?? 0) + 1);
    totalGoals += homeGoals + awayGoals;
    if (homeGoals + awayGoals > 2) over25 += 1;
    if (homeGoals > 0 && awayGoals > 0) bothScore += 1;
  }

  const pct = (count) => Math.round((count / iterations) * 1000) / 10;

  return {
    iterations,
    expectedGoals: {
      home: Math.round(lambdas.home * 100) / 100,
      away: Math.round(lambdas.away * 100) / 100,
    },
    outcomes: { home: pct(outcomes.home), draw: pct(outcomes.draw), away: pct(outcomes.away) },
    averageGoals: Math.round((totalGoals / iterations) * 100) / 100,
    over25: pct(over25),
    bothTeamsScore: pct(bothScore),
    topScores: [...scores.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([score, count]) => {
        const [home, away] = score.split('-').map(Number);
        return { home, away, probability: pct(count) };
      }),
    /** Probabilidade de um placar específico, para o custo-benefício do placar exato. */
    scoreProbability: (home, away) => pct(scores.get(`${home}-${away}`) ?? 0),
  };
}

/**
 * RF83: quanto cada ponto apostado deve render, por resultado.
 *
 * O palpite perdido não desconta do saldo — ele consome orçamento do dia (RF47).
 * Então o custo é o orçamento, e o benefício é o retorno esperado:
 * probabilidade x multiplicador x aposta. Retorno por ponto acima de 1
 * significa que a aposta devolve, em média, mais do que consumiu.
 *
 * @param {{home: number, draw: number, away: number}} probability percentuais
 * @param {number} stake
 * @param {{winner: number, exact: number}} multipliers
 * @param {{home: number, away: number, probability: number}|null} bestScore
 */
function costBenefit(probability, stake, multipliers, bestScore = null) {
  const rate = (expected) => {
    const perPoint = expected / stake;
    if (perPoint >= 1.2) return 'favoravel';
    if (perPoint >= 0.8) return 'neutro';
    return 'desfavoravel';
  };

  const options = ['home', 'draw', 'away'].map((choice) => {
    const chance = (probability[choice] ?? 0) / 100;
    const expectedPoints = Math.round(chance * multipliers.winner * stake * 10) / 10;
    return {
      choice,
      probability: probability[choice] ?? 0,
      payout: multipliers.winner * stake,
      expectedPoints,
      returnPerPoint: Math.round((expectedPoints / stake) * 100) / 100,
      rating: rate(expectedPoints),
    };
  });

  const exact = bestScore
    ? (() => {
        const expectedPoints =
          Math.round((bestScore.probability / 100) * multipliers.exact * stake * 10) / 10;
        return {
          score: { home: bestScore.home, away: bestScore.away },
          probability: bestScore.probability,
          payout: multipliers.exact * stake,
          expectedPoints,
          returnPerPoint: Math.round((expectedPoints / stake) * 100) / 100,
          rating: rate(expectedPoints),
        };
      })()
    : null;

  const best = [...options].sort((a, b) => b.expectedPoints - a.expectedPoints)[0];
  return { stake, options, exact, recommendation: best.choice };
}

module.exports = {
  formIndex,
  trend,
  surpriseIndex,
  surpriseLabel,
  weatherStability,
  confidence,
  createRandom,
  seedFrom,
  poisson,
  expectedGoals,
  simulate,
  costBenefit,
  CONFIDENCE_WEIGHTS,
  TREND_WINDOW,
  SIMULATION_ITERATIONS,
};
