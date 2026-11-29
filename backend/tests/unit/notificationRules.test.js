'use strict';

const rules = require('../../src/services/notificationRules');

const NOW = new Date('2026-12-01T18:00:00Z');
const minutes = (n) => new Date(NOW.getTime() + n * 60000);

const match = (overrides = {}) => ({
  id: 'm1',
  kickoffAt: minutes(45),
  status: 'scheduled',
  homeGoals: null,
  awayGoals: null,
  homeTeam: 'Flamengo',
  awayTeam: 'Palmeiras',
  ...overrides,
});

const audience = ({ favorites = [], predictions = {}, watchers = [] } = {}) => ({
  favorites: new Set(favorites),
  predictions: new Map(Object.entries(predictions)),
  watchers: new Set(watchers),
});

const pending = (createdAt = minutes(-600)) => ({ status: 'pending', createdAt });

describe('início da partida favorita (RF07)', () => {
  it('avisa quem favoritou quando a partida vira ao vivo', () => {
    const alerts = rules.kickoffRule({
      match: match({ status: 'live', kickoffAt: minutes(-2) }),
      previous: { status: 'scheduled' },
      now: NOW,
      audience: audience({ favorites: ['ana'], predictions: { bia: pending() } }),
    });
    expect(alerts.map((a) => a.userId)).toEqual(['ana']);
    expect(alerts[0].dedupeKey).toBe('kickoff:m1');
  });

  it('não avisa partida que começou há mais de 15 minutos', () => {
    const alerts = rules.kickoffRule({
      match: match({ status: 'live', kickoffAt: minutes(-30) }),
      previous: { status: 'live' },
      now: NOW,
      audience: audience({ favorites: ['ana'] }),
    });
    expect(alerts).toEqual([]);
  });
});

describe('lembrete de 1 hora (RF20)', () => {
  it('avisa favoritos e quem tem palpite pendente, sem repetir a pessoa', () => {
    const alerts = rules.reminderRule({
      match: match({ kickoffAt: minutes(45) }),
      now: NOW,
      audience: audience({ favorites: ['ana'], predictions: { ana: pending(), bia: pending() } }),
    });
    expect(alerts.map((a) => a.userId).sort()).toEqual(['ana', 'bia']);
    expect(alerts[0].body).toBe('Começa em 45 min.');
  });

  it('fica quieto fora da janela de 1 hora', () => {
    const args = { now: NOW, audience: audience({ favorites: ['ana'] }) };
    expect(rules.reminderRule({ ...args, match: match({ kickoffAt: minutes(61) }) })).toEqual([]);
    expect(rules.reminderRule({ ...args, match: match({ kickoffAt: minutes(-1) }) })).toEqual([]);
  });

  it('um novo horário gera uma nova chave, e portanto um novo lembrete', () => {
    const a = rules.reminderRule({
      match: match({ kickoffAt: minutes(30) }),
      now: NOW,
      audience: audience({ favorites: ['ana'] }),
    });
    const b = rules.reminderRule({
      match: match({ kickoffAt: minutes(50) }),
      now: NOW,
      audience: audience({ favorites: ['ana'] }),
    });
    expect(a[0].dedupeKey).not.toBe(b[0].dedupeKey);
  });
});

describe('mudança de placar (RF20)', () => {
  it('avisa quando o placar muda e usa o placar na chave', () => {
    const alerts = rules.scoreRule({
      match: match({ status: 'live', homeGoals: 1, awayGoals: 0 }),
      previous: { homeGoals: 0, awayGoals: 0 },
      audience: audience({ favorites: ['ana'] }),
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].dedupeKey).toBe('score:m1:1-0');
    expect(alerts[0].body).toBe('Flamengo 1 x 0 Palmeiras');
  });

  it('não avisa sem estado anterior nem com placar igual', () => {
    const args = { audience: audience({ favorites: ['ana'] }) };
    const live = match({ status: 'live', homeGoals: 1, awayGoals: 0 });
    expect(rules.scoreRule({ ...args, match: live, previous: null })).toEqual([]);
    expect(
      rules.scoreRule({ ...args, match: live, previous: { homeGoals: 1, awayGoals: 0 } }),
    ).toEqual([]);
  });

  it('chama de fim de jogo quando o placar chega com a partida encerrada', () => {
    const [alert] = rules.scoreRule({
      match: match({ status: 'finished', homeGoals: 2, awayGoals: 2 }),
      previous: { homeGoals: null, awayGoals: null },
      audience: audience({ favorites: ['ana'] }),
    });
    expect(alert.title).toBe('Fim de jogo');
  });
});

describe('palpite ameaçado por mudança de horário (RF29)', () => {
  const previous = { kickoffAt: minutes(300), status: 'scheduled' };

  it('avisa só quem tem palpite pendente', () => {
    const alerts = rules.scheduleRule({
      match: match({ kickoffAt: minutes(400) }),
      previous,
      audience: audience({
        favorites: ['carla'],
        predictions: { ana: pending(), bia: { status: 'won', createdAt: minutes(-600) } },
      }),
    });
    expect(alerts.map((a) => a.userId)).toEqual(['ana']);
    expect(alerts[0].data.risk).toBe('moved');
  });

  it('marca como invalidado o palpite feito depois do novo horário', () => {
    const [alert] = rules.scheduleRule({
      match: match({ kickoffAt: minutes(-120) }),
      previous,
      audience: audience({ predictions: { ana: pending(minutes(-60)) } }),
    });
    expect(alert.data.risk).toBe('invalid');
    expect(alert.body).toMatch(/invalidado/);
  });

  it('avisa adiamento e cancelamento', () => {
    const adiada = rules.scheduleRule({
      match: match({ kickoffAt: minutes(300), status: 'postponed' }),
      previous,
      audience: audience({ predictions: { ana: pending() } }),
    });
    expect(adiada[0].data.risk).toBe('postponed');
    const cancelada = rules.scheduleRule({
      match: match({ kickoffAt: minutes(300), status: 'cancelled' }),
      previous,
      audience: audience({ predictions: { ana: pending() } }),
    });
    expect(cancelada[0].data.risk).toBe('cancelled');
  });

  it('ignora diferença de segundos no horário', () => {
    const alerts = rules.scheduleRule({
      match: match({ kickoffAt: new Date(minutes(300).getTime() + 20000) }),
      previous,
      audience: audience({ predictions: { ana: pending() } }),
    });
    expect(alerts).toEqual([]);
  });
});

describe('variação de probabilidade (RF57)', () => {
  const previous = { probHome: 50, probDraw: 25, probAway: 25 };

  it('dispara acima de 10 pontos', () => {
    const alerts = rules.probabilityRule({
      match: match(),
      previous,
      probability: { home: 61, draw: 22, away: 17 },
      audience: audience({ predictions: { ana: pending() } }),
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].data.shift).toBe(11);
  });

  it('exatamente 10 pontos não dispara: o requisito diz "acima de"', () => {
    const alerts = rules.probabilityRule({
      match: match(),
      previous,
      probability: { home: 60, draw: 20, away: 20 },
      audience: audience({ predictions: { ana: pending() } }),
    });
    expect(alerts).toEqual([]);
  });

  it('sem linha de base não há variação', () => {
    expect(
      rules.probabilityShift({ home: null, draw: null, away: null }, { home: 90, draw: 5, away: 5 }),
    ).toBe(0);
  });
});

describe('time observado (RF69)', () => {
  it('avisa quem observa um dos times nas 24 horas antes do jogo', () => {
    const alerts = rules.teamMatchRule({
      match: match({ kickoffAt: minutes(20 * 60) }),
      now: NOW,
      audience: audience({ watchers: ['ana'] }),
    });
    expect(alerts.map((a) => a.userId)).toEqual(['ana']);
    expect(
      rules.teamMatchRule({
        match: match({ kickoffAt: minutes(25 * 60) }),
        now: NOW,
        audience: audience({ watchers: ['ana'] }),
      }),
    ).toEqual([]);
  });
});

describe('preferências, não perturbe e canais (RF20, RF78, RF82)', () => {
  it('tudo ligado por padrão', () => {
    const resolved = rules.resolvePreferences({});
    expect(Object.values(resolved.types).every(Boolean)).toBe(true);
    expect(Object.values(resolved.sounds).every(Boolean)).toBe(true);
  });

  it('tipo desligado não entra nem na caixa', () => {
    expect(rules.deliveryDecision({ types: { score: false } }, 'score', NOW)).toBe('skip');
    expect(rules.deliveryDecision({ types: { score: false } }, 'reminder', NOW)).toBe('deliver');
  });

  it('não perturbe guarda o alerta sem push até expirar', () => {
    const prefs = { dndUntil: minutes(30) };
    expect(rules.deliveryDecision(prefs, 'score', NOW)).toBe('suppressed');
    expect(rules.deliveryDecision(prefs, 'score', minutes(31))).toBe('deliver');
  });

  it('calcula o fim das três durações e desliga com off', () => {
    expect(rules.dndUntilFor('1h', NOW).getTime() - NOW.getTime()).toBe(3600000);
    expect(rules.dndUntilFor('1d', NOW).getTime() - NOW.getTime()).toBe(86400000);
    expect(rules.dndUntilFor('1w', NOW).getTime() - NOW.getTime()).toBe(7 * 86400000);
    expect(rules.dndUntilFor('off', NOW)).toBeNull();
    expect(() => rules.dndUntilFor('2h', NOW)).toThrow();
  });

  it('cada tipo tem seu canal de som, e o som desligado vai para o silencioso', () => {
    expect(rules.channelFor('score', {})).toBe('gol');
    expect(rules.channelFor('kickoff', {})).toBe('apito');
    expect(rules.channelFor('score', { sounds: { score: false } })).toBe('silencioso');
  });
});

describe('evaluate', () => {
  it('junta as regras e nunca repete a mesma chave para a mesma pessoa', () => {
    const alerts = rules.evaluate({
      match: match({ kickoffAt: minutes(30) }),
      previous: { kickoffAt: minutes(30), status: 'scheduled', probHome: 50, probDraw: 25, probAway: 25 },
      probability: { home: 70, draw: 15, away: 15 },
      now: NOW,
      audience: audience({ favorites: ['ana'], predictions: { ana: pending() }, watchers: ['ana'] }),
    });
    const types = alerts.map((a) => a.type).sort();
    expect(types).toEqual(['probability', 'reminder', 'team_match']);
  });
});
