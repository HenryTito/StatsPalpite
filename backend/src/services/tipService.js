'use strict';

const brain = require('brain.js');
const { Op } = require('sequelize');

const logger = require('../config/logger');
const { createRandom } = require('./analysisService');
const { Match, League, Team } = require('../models');

/**
 * Dica do dia (RF42) com uma rede neural pequena em brain.js.
 *
 * Nível Demonstrativo, como a planilha declara: rede de uma camada oculta,
 * treinada num conjunto reduzido (as últimas partidas encerradas), sem
 * validação cruzada. A limitação vai no relatório e na própria resposta, no
 * campo `model`.
 *
 * As entradas são calculadas em memória, percorrendo as partidas em ordem
 * cronológica: cada jogo só enxerga o que aconteceu ANTES dele. Treinar com
 * a forma calculada depois do jogo vazaria o resultado para a entrada, e a
 * rede "acertaria" o passado sem aprender nada.
 */

const TRAINING_LIMIT = 400;
const FORM_WINDOW = 6;
const GOALS_WINDOW = 10;
/** Janela da rodada considerada para a dica, em horas, a partir do próximo jogo. */
const HORIZON_HOURS = 48;
/** Quão longe procurar o próximo jogo. Cobre a pausa de uma Data FIFA. */
const LOOKAHEAD_DAYS = 14;

const POINTS = { W: 3, D: 1, L: 0 };

/** Semente dos pesos iniciais da rede. */
const TRAINING_SEED = 42;

/**
 * Roda `fn` com Math.random trocado por um gerador com semente.
 *
 * O brain.js sorteia os pesos iniciais com Math.random, sem opção de semente.
 * Sem isto, cada reinício da API treinava uma rede diferente, e a mesma
 * partida aparecia com 58% de confiança numa hora e 96% na outra — o que
 * qualquer usuário lê como chute, não como modelo.
 */
function withSeededRandom(seed, fn) {
  const original = Math.random;
  Math.random = createRandom(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/** Modelo treinado, guardado por dia: treinar a cada requisição seria desperdício. */
let cached = null;

function teamHistory() {
  const history = new Map();
  return {
    get(teamId) {
      if (!history.has(teamId)) history.set(teamId, []);
      return history.get(teamId);
    },
  };
}

/** Oito números entre 0 e 1 que descrevem o confronto antes do apito. */
function features(homeHistory, awayHistory) {
  const form = (games) => {
    const recent = games.slice(-FORM_WINDOW);
    if (!recent.length) return 0.5;
    return recent.reduce((sum, game) => sum + POINTS[game.result], 0) / (recent.length * 3);
  };
  const avg = (games, key) => {
    const recent = games.slice(-GOALS_WINDOW);
    if (!recent.length) return 0.45;
    // Divide por 3: quase nenhum time tem média acima de 3 gols, e a rede quer 0..1.
    return Math.min(1, recent.reduce((sum, game) => sum + game[key], 0) / recent.length / 3);
  };
  const homeGames = (games) => games.filter((game) => game.home);
  const awayGames = (games) => games.filter((game) => !game.home);

  return [
    form(homeHistory),
    form(awayHistory),
    avg(homeHistory, 'scored'),
    avg(homeHistory, 'conceded'),
    avg(awayHistory, 'scored'),
    avg(awayHistory, 'conceded'),
    form(homeGames(homeHistory)),
    form(awayGames(awayHistory)),
  ];
}

function record(history, match) {
  const result = (scored, conceded) => {
    if (scored > conceded) return 'W';
    if (scored < conceded) return 'L';
    return 'D';
  };
  history.get(match.homeTeamId).push({
    home: true,
    scored: match.homeGoals,
    conceded: match.awayGoals,
    result: result(match.homeGoals, match.awayGoals),
  });
  history.get(match.awayTeamId).push({
    home: false,
    scored: match.awayGoals,
    conceded: match.homeGoals,
    result: result(match.awayGoals, match.homeGoals),
  });
}

/** Treina a rede e devolve também o histórico pronto para gerar entradas futuras. */
async function train() {
  const finished = await Match.findAll({
    attributes: ['id', 'homeTeamId', 'awayTeamId', 'homeGoals', 'awayGoals', 'kickoffAt'],
    where: { status: 'finished', homeGoals: { [Op.ne]: null }, awayGoals: { [Op.ne]: null } },
    order: [['kickoffAt', 'ASC']],
  });

  const history = teamHistory();
  const samples = [];
  finished.forEach((match) => {
    const input = features(history.get(match.homeTeamId), history.get(match.awayTeamId));
    let output = [0, 1, 0];
    if (match.homeGoals > match.awayGoals) output = [1, 0, 0];
    if (match.homeGoals < match.awayGoals) output = [0, 0, 1];
    samples.push({ input, output });
    record(history, match);
  });

  // Conjunto reduzido: as partidas mais recentes.
  const data = samples.slice(-TRAINING_LIMIT);
  const network = new brain.NeuralNetwork({ hiddenLayers: [6], activation: 'sigmoid' });
  const stats = data.length
    ? withSeededRandom(TRAINING_SEED, () =>
        network.train(data, { iterations: 1500, errorThresh: 0.01, learningRate: 0.3 }),
      )
    : { error: null, iterations: 0 };

  return {
    network: data.length ? network : null,
    history,
    trainedOn: data.length,
    error: stats.error,
    iterations: stats.iterations,
    trainedAt: new Date(),
  };
}

async function getModel() {
  const today = new Date().toISOString().slice(0, 10);
  if (cached && cached.day === today) return cached.model;
  const model = await train();
  cached = { day: today, model };
  logger.info('rede da dica do dia treinada', {
    samples: model.trainedOn,
    error: model.error,
    iterations: model.iterations,
  });
  return model;
}

/** Descarta o modelo em memória; usado depois de uma sincronização e nos testes. */
function resetModel() {
  cached = null;
}

/**
 * A dica: entre as partidas da próxima rodada que ainda aceitam palpite, a
 * que a rede aponta com mais convicção.
 *
 * "Próxima rodada" são as 48 horas a partir do próximo jogo, e não a partir de
 * agora: numa Data FIFA o calendário para por uma semana, e uma janela fixa
 * de 48 horas deixaria a dica vazia exatamente quando o usuário mais procura
 * o que palpitar.
 */
async function getTipOfTheDay({ now = new Date() } = {}) {
  const model = await getModel();
  const next = await Match.findOne({
    attributes: ['kickoffAt'],
    where: {
      status: 'scheduled',
      kickoffAt: { [Op.gt]: now, [Op.lte]: new Date(now.getTime() + LOOKAHEAD_DAYS * 86400000) },
    },
    order: [['kickoffAt', 'ASC']],
  });
  const from = next ? new Date(next.kickoffAt) : now;
  const until = new Date(from.getTime() + HORIZON_HOURS * 3600000);
  const upcoming = await Match.findAll({
    where: { status: 'scheduled', kickoffAt: { [Op.gt]: now, [Op.lte]: until } },
    include: [
      { model: League, as: 'league' },
      { model: Team, as: 'homeTeam' },
      { model: Team, as: 'awayTeam' },
    ],
    order: [['kickoffAt', 'ASC']],
  });

  const modelInfo = {
    kind: 'brain.js NeuralNetwork, 8 entradas, 1 camada oculta de 6',
    trainedOn: model.trainedOn,
    trainingError: model.error === null ? null : Math.round(model.error * 10000) / 10000,
    trainedAt: model.trainedAt,
    limitations: 'Conjunto reduzido e sem validação cruzada (nível Demonstrativo).',
  };

  if (!model.network || !upcoming.length) return { tip: null, model: modelInfo };

  const ranked = upcoming.map((match) => {
    const output = model.network.run(
      features(model.history.get(match.homeTeamId), model.history.get(match.awayTeamId)),
    );
    const raw = { home: output[0], draw: output[1], away: output[2] };
    const total = raw.home + raw.draw + raw.away || 1;
    const probabilities = {
      home: Math.round((raw.home / total) * 100),
      draw: Math.round((raw.draw / total) * 100),
      away: Math.round((raw.away / total) * 100),
    };
    const choice = Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0][0];
    return { match, probabilities, choice, confidence: probabilities[choice] };
  });

  ranked.sort((a, b) => b.confidence - a.confidence);
  const best = ranked[0];

  return {
    tip: {
      match: {
        id: best.match.id,
        league: best.match.league?.name ?? null,
        homeTeam: best.match.homeTeam?.name ?? null,
        awayTeam: best.match.awayTeam?.name ?? null,
        homeCrest: best.match.homeTeam?.logoUrl ?? null,
        awayCrest: best.match.awayTeam?.logoUrl ?? null,
        kickoffAt: best.match.kickoffAt,
      },
      choice: best.choice,
      confidence: best.confidence,
      probabilities: best.probabilities,
      candidates: ranked.length,
    },
    model: modelInfo,
  };
}

module.exports = { getTipOfTheDay, resetModel, features, train };
