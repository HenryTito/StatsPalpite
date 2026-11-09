'use strict';

const analysis = require('../../src/services/analysisService');
const { scorePrediction, MULTIPLIERS } = require('../../src/services/settlementService');
const { pickEleven, roleOf } = require('../../src/services/lineupService');
const { intervalOf } = require('../../src/services/statsService');
const { pollAfterSeconds, summarizeEvents } = require('../../src/services/eventService');
const { features } = require('../../src/services/tipService');

describe('forma recente (RF59)', () => {
  it('vai de 0 a 100 e é neutra sem jogos', () => {
    expect(analysis.formIndex(['W', 'W', 'W', 'W', 'W', 'W'])).toBe(100);
    expect(analysis.formIndex(['L', 'L', 'L'])).toBe(0);
    expect(analysis.formIndex([])).toBe(50);
    expect(analysis.formIndex(['W', 'D', 'L'])).toBe(44);
  });
});

describe('tendência (RF45)', () => {
  it('sobe quando os resultados recentes melhoram', () => {
    // Do mais recente para o mais antigo: venceu os três últimos depois de perder dois.
    const result = analysis.trend(['W', 'W', 'W', 'L', 'L']);
    expect(result.direction).toBe('up');
    // As setas vêm em ordem cronológica, da mais antiga para a mais recente.
    expect(result.arrows).toEqual(['down', 'down', 'up', 'up', 'up']);
  });

  it('desce quando piora, e fica estável numa sequência constante', () => {
    expect(analysis.trend(['L', 'L', 'W', 'W', 'W']).direction).toBe('down');
    expect(analysis.trend(['D', 'D', 'D', 'D', 'D']).direction).toBe('stable');
  });

  it('considera só as últimas 5 partidas', () => {
    expect(analysis.trend(['W', 'W', 'W', 'W', 'W', 'L', 'L']).arrows).toHaveLength(5);
  });

  it('não inventa direção com um jogo só', () => {
    expect(analysis.trend(['W'])).toMatchObject({ direction: 'stable', arrows: ['up'] });
  });
});

describe('índice de surpresa (RF70)', () => {
  it('é o complemento da chance dada ao resultado real', () => {
    const probability = { home: 70, draw: 18, away: 12 };
    expect(analysis.surpriseIndex(probability, 'home')).toBe(30);
    expect(analysis.surpriseIndex(probability, 'away')).toBe(88);
  });

  it('rotula zebra, surpresa e esperado', () => {
    expect(analysis.surpriseLabel(88)).toBe('zebra');
    expect(analysis.surpriseLabel(55)).toBe('surpresa');
    expect(analysis.surpriseLabel(30)).toBe('esperado');
  });

  it('não existe sem resultado', () => {
    expect(analysis.surpriseIndex({ home: 50, draw: 25, away: 25 }, null)).toBeNull();
  });
});

describe('confiança do palpite (RF18)', () => {
  const base = {
    probability: { home: 60, draw: 25, away: 15 },
    formIndex: { home: 80, away: 30 },
    headToHead: { homeWins: 6, draws: 2, awayWins: 2, played: 10 },
    injuries: { home: 0, away: 3 },
    weather: { precipitationMm: 0, windKph: 10 },
  };

  it('tem cinco fatores com pesos fixos que somam 1', () => {
    const weights = Object.values(analysis.CONFIDENCE_WEIGHTS);
    expect(weights).toHaveLength(5);
    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1, 10);
  });

  it('confia mais no favorito em forma do que no azarão', () => {
    const home = analysis.confidence({ ...base, choice: 'home' });
    const away = analysis.confidence({ ...base, choice: 'away' });
    expect(home.score).toBeGreaterThan(away.score);
    expect(home.factors.map((factor) => factor.key)).toEqual([
      'probability',
      'form',
      'headToHead',
      'injuries',
      'weather',
    ]);
  });

  it('a soma das contribuições é a nota', () => {
    const result = analysis.confidence({ ...base, choice: 'home' });
    const sum = result.factors.reduce((total, factor) => total + factor.contribution, 0);
    expect(Math.abs(sum - result.score)).toBeLessThanOrEqual(1);
  });

  it('desfalques do próprio time derrubam a confiança', () => {
    const healthy = analysis.confidence({
      ...base,
      choice: 'home',
      injuries: { home: 0, away: 0 },
    });
    const injured = analysis.confidence({
      ...base,
      choice: 'home',
      injuries: { home: 4, away: 0 },
    });
    expect(injured.score).toBeLessThan(healthy.score);
  });

  it('tempo ruim pesa contra quem aposta em vencedor e a favor do empate', () => {
    const storm = { precipitationMm: 8, windKph: 45 };
    const sunny = { precipitationMm: 0, windKph: 5 };
    const homeStorm = analysis.confidence({ ...base, choice: 'home', weather: storm });
    const homeSunny = analysis.confidence({ ...base, choice: 'home', weather: sunny });
    const drawStorm = analysis.confidence({ ...base, choice: 'draw', weather: storm });
    const drawSunny = analysis.confidence({ ...base, choice: 'draw', weather: sunny });
    expect(homeStorm.score).toBeLessThan(homeSunny.score);
    expect(drawStorm.score).toBeGreaterThan(drawSunny.score);
  });
});

describe('simulação Monte Carlo (RF28)', () => {
  it('roda 1.000 iterações e as chances fecham em 100', () => {
    const result = analysis.simulate({ home: 1.6, away: 1.1 }, { seed: 42 });
    expect(result.iterations).toBe(1000);
    const total = result.outcomes.home + result.outcomes.draw + result.outcomes.away;
    expect(total).toBeCloseTo(100, 0);
  });

  it('é determinística pela semente', () => {
    const a = analysis.simulate({ home: 1.4, away: 1.2 }, { seed: 7 });
    const b = analysis.simulate({ home: 1.4, away: 1.2 }, { seed: 7 });
    expect(a.outcomes).toEqual(b.outcomes);
    expect(a.topScores).toEqual(b.topScores);
  });

  it('o time com mais gols esperados vence mais vezes', () => {
    const result = analysis.simulate({ home: 2.4, away: 0.6 }, { seed: 3 });
    expect(result.outcomes.home).toBeGreaterThan(result.outcomes.away * 2);
  });

  it('a média simulada fica perto da soma das médias de Poisson', () => {
    const result = analysis.simulate({ home: 1.5, away: 1.0 }, { seed: 11 });
    expect(result.averageGoals).toBeGreaterThan(2.2);
    expect(result.averageGoals).toBeLessThan(2.8);
  });

  it('usa médias neutras quando não há histórico', () => {
    const lambdas = analysis.expectedGoals({ home: { played: 0 }, away: { played: 0 } });
    expect(lambdas.home).toBeGreaterThan(lambdas.away);
  });
});

describe('custo-benefício (RF83)', () => {
  it('retorno esperado é probabilidade x multiplicador x aposta', () => {
    const result = analysis.costBenefit({ home: 60, draw: 25, away: 15 }, 10, MULTIPLIERS);
    const home = result.options.find((option) => option.choice === 'home');
    expect(home.expectedPoints).toBe(12);
    expect(home.returnPerPoint).toBe(1.2);
    expect(home.rating).toBe('favoravel');
    expect(result.recommendation).toBe('home');
  });

  it('avalia o placar exato com o multiplicador de 5x', () => {
    const result = analysis.costBenefit({ home: 40, draw: 30, away: 30 }, 4, MULTIPLIERS, {
      home: 1,
      away: 0,
      probability: 12,
    });
    expect(result.exact.payout).toBe(20);
    expect(result.exact.expectedPoints).toBe(2.4);
    expect(result.exact.rating).toBe('desfavoravel');
  });
});

describe('pontuação do palpite (RF09)', () => {
  const final = { homeGoals: 2, awayGoals: 1 };

  it('paga 2x por acertar o vencedor', () => {
    expect(scorePrediction({ choice: 'home', stake: 4 }, final)).toMatchObject({
      status: 'won',
      pointsAwarded: 8,
      exact: false,
    });
  });

  it('paga 5x pelo placar exato, sem somar os 2x', () => {
    const prediction = { choice: 'home', stake: 4, predictedHomeGoals: 2, predictedAwayGoals: 1 };
    expect(scorePrediction(prediction, final)).toMatchObject({ pointsAwarded: 20, exact: true });
  });

  it('acertar o vencedor com o placar errado paga 2x', () => {
    const prediction = { choice: 'home', stake: 4, predictedHomeGoals: 3, predictedAwayGoals: 0 };
    expect(scorePrediction(prediction, final)).toMatchObject({ pointsAwarded: 8, exact: false });
  });

  it('errar não pontua', () => {
    expect(scorePrediction({ choice: 'draw', stake: 10 }, final)).toMatchObject({
      status: 'lost',
      pointsAwarded: 0,
    });
  });

  it('empate em 0 x 0 é empate', () => {
    expect(
      scorePrediction({ choice: 'draw', stake: 1 }, { homeGoals: 0, awayGoals: 0 }).status,
    ).toBe('won');
  });
});

describe('escalação provável', () => {
  it('entende os vocabulários das duas fontes', () => {
    expect(roleOf('Goleiro')).toBe('GOL');
    expect(roleOf('Goalkeeper')).toBe('GOL');
    expect(roleOf('Centre-Back')).toBe('ZAG');
    expect(roleOf('Left-Back')).toBe('LAT');
    expect(roleOf('Defensive Midfield')).toBe('MEI');
    expect(roleOf('Left Winger')).toBe('ATA');
    expect(roleOf('Offence')).toBe('ATA');
    expect(roleOf('Defence')).toBe('DEF');
    expect(roleOf(null)).toBeNull();
  });

  const squad = (positions) =>
    positions.map((position, index) => ({ id: `p${index}`, name: `Jogador ${index}`, position }));

  it('monta um 4-3-3 com laterais nas pontas da defesa', () => {
    const { players, incomplete } = pickEleven(
      squad([
        'Goleiro',
        'Zagueiro',
        'Zagueiro',
        'Lateral',
        'Lateral',
        'Volante',
        'Meia',
        'Meia',
        'Atacante',
        'Atacante',
        'Atacante',
      ]),
    );
    expect(incomplete).toBe(false);
    expect(players.map((player) => player.role)).toEqual([
      'GOL',
      'LAT',
      'ZAG',
      'ZAG',
      'LAT',
      'MEI',
      'MEI',
      'MEI',
      'ATA',
      'ATA',
      'ATA',
    ]);
  });

  it('preenche a defesa com "Defence" genérico, como manda o Football-Data', () => {
    const { players, incomplete } = pickEleven(
      squad([
        'Goalkeeper',
        'Defence',
        'Defence',
        'Defence',
        'Defence',
        'Midfield',
        'Midfield',
        'Midfield',
        'Offence',
        'Offence',
        'Offence',
      ]),
    );
    expect(incomplete).toBe(false);
    expect(players.filter((player) => player.role === 'ZAG')).toHaveLength(2);
    expect(players.filter((player) => player.role === 'LAT')).toHaveLength(2);
  });

  it('não repete jogador e avisa quando falta gente', () => {
    const { players, incomplete } = pickEleven(squad(['Goleiro', 'Zagueiro', 'Meia']));
    expect(incomplete).toBe(true);
    expect(new Set(players.map((player) => player.id)).size).toBe(players.length);
  });
});

describe('gols por intervalo (RF60)', () => {
  it('distribui os minutos em faixas de 15, acréscimo na última', () => {
    expect(intervalOf(1)).toBe('0-15');
    expect(intervalOf(15)).toBe('0-15');
    expect(intervalOf(45)).toBe('31-45');
    expect(intervalOf(46)).toBe('46-60');
    expect(intervalOf(90)).toBe('76-90');
    expect(intervalOf(94)).toBe('76-90');
  });
});

describe('polling adaptativo (RF22)', () => {
  const now = new Date('2026-11-08T18:00:00Z');

  it('aperta na reta final de um jogo ao vivo', () => {
    expect(pollAfterSeconds({ status: 'live', minute: 30 }, now)).toBe(30);
    expect(pollAfterSeconds({ status: 'live', minute: 82 }, now)).toBe(15);
  });

  it('desacelera longe do jogo e para quando acabou', () => {
    expect(pollAfterSeconds({ status: 'scheduled', kickoffAt: '2026-11-08T18:10:00Z' }, now)).toBe(
      60,
    );
    expect(pollAfterSeconds({ status: 'scheduled', kickoffAt: '2026-11-08T19:30:00Z' }, now)).toBe(
      300,
    );
    expect(
      pollAfterSeconds({ status: 'scheduled', kickoffAt: '2026-11-10T19:30:00Z' }, now),
    ).toBeNull();
    expect(pollAfterSeconds({ status: 'finished' }, now)).toBeNull();
  });
});

describe('resumo de eventos (RF81)', () => {
  const match = { homeGoals: 2, awayGoals: 1, outcome: () => 'home' };
  const events = [
    { minute: 10, type: 'goal', side: 'home', playerName: 'A' },
    { minute: 30, type: 'yellow_card', side: 'away', playerName: 'B' },
    { minute: 50, type: 'goal', side: 'away', playerName: 'C' },
    { minute: 80, type: 'penalty_goal', side: 'home', playerName: 'D' },
  ];

  it('conta gols e cartões por lado e acha o gol da vitória', () => {
    const summary = summarizeEvents(events, match);
    expect(summary.home.goals).toHaveLength(2);
    expect(summary.away.yellowCards).toBe(1);
    expect(summary.firstGoal).toEqual({ side: 'home', minute: 10 });
    // 2 x 1: o gol que pôs o vencedor fora de alcance é o segundo do mandante.
    expect(summary.winningGoal).toMatchObject({ minute: 80, player: 'D' });
    expect(summary.complete).toBe(true);
  });

  it('marca como incompleto o que não explica o placar', () => {
    expect(summarizeEvents(events.slice(0, 1), match).complete).toBe(false);
  });
});

describe('entradas da rede da dica do dia (RF42)', () => {
  it('produz oito números entre 0 e 1, neutros sem histórico', () => {
    const input = features([], []);
    expect(input).toHaveLength(8);
    input.forEach((value) => {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThanOrEqual(1);
    });
  });

  it('reflete a forma de cada lado', () => {
    const winning = Array.from({ length: 6 }, () => ({
      home: true,
      scored: 3,
      conceded: 0,
      result: 'W',
    }));
    const losing = Array.from({ length: 6 }, () => ({
      home: false,
      scored: 0,
      conceded: 2,
      result: 'L',
    }));
    const [homeForm, awayForm] = features(winning, losing);
    expect(homeForm).toBe(1);
    expect(awayForm).toBe(0);
  });
});

describe('jogo sem eventos publicados', () => {
  it('um 0 x 0 sem evento nenhum não vira resumo completo', () => {
    const summary = summarizeEvents([], { homeGoals: 0, awayGoals: 0, outcome: () => 'draw' });
    expect(summary.complete).toBe(false);
  });
});

describe('dia no fuso do aparelho', () => {
  const { localDayRange } = require('../../src/services/matchService');

  it('às 22h em Brasília, "hoje" ainda é o dia local, não o UTC', () => {
    // 01:00 UTC do dia 9 = 22:00 do dia 8 em Brasília.
    const now = new Date('2026-11-09T01:00:00Z');
    const { start, end, day } = localDayRange(null, 180, now);
    expect(day).toBe('2026-11-08');
    expect(start.toISOString()).toBe('2026-11-08T03:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-09T03:00:00.000Z');
  });

  it('sem fuso, continua o dia UTC', () => {
    const { day, start } = localDayRange(null, 0, new Date('2026-11-09T01:00:00Z'));
    expect(day).toBe('2026-11-09');
    expect(start.toISOString()).toBe('2026-11-09T00:00:00.000Z');
  });

  it('data pedida é lida no calendário local', () => {
    const { start } = localDayRange('2026-11-14', 180);
    expect(start.toISOString()).toBe('2026-11-14T03:00:00.000Z');
  });
});
