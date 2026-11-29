'use strict';

const {
  evaluate,
  matches,
  progress,
  validateRules,
} = require('../../src/services/gamification/rulesEngine');
const { ACHIEVEMENTS, PREDICTION_RULES } = require('../../src/services/gamification/rules');
const { bestStreak } = require('../../src/services/gamification/achievementService');
const { resolve, checksumOf, canonicalJson } = require('../../src/services/syncService');

describe('motor de regras (B081)', () => {
  const rules = validateRules([
    { code: 'a', when: { fact: 'wins', op: 'gte', value: 3 }, reward: { type: 'badge' } },
    {
      code: 'b',
      when: {
        all: [
          { fact: 'wins', op: 'gte', value: 1 },
          { fact: 'pos', op: 'lte', value: 3 },
        ],
      },
      reward: { type: 'badge' },
    },
    {
      code: 'c',
      when: {
        any: [{ fact: 'x', op: 'eq', value: true }, { not: { fact: 'wins', op: 'gt', value: 0 } }],
      },
      reward: { type: 'points', points: 5 },
    },
  ]);

  it('avalia comparação, all, any e not', () => {
    expect(evaluate(rules, { wins: 3, pos: 2 }).map((r) => r.code)).toEqual(['a', 'b']);
    expect(evaluate(rules, { wins: 0, pos: 9 }).map((r) => r.code)).toEqual(['c']);
    expect(evaluate(rules, { wins: 1, pos: 9, x: true }).map((r) => r.code)).toEqual(['c']);
  });

  it('fato ausente nunca premia', () => {
    expect(matches({ fact: 'pos', op: 'lte', value: 3 }, {})).toBe(false);
  });

  it('calcula progresso parcial só para "maior ou igual"', () => {
    expect(progress(rules[0].when, { wins: 1 })).toBeCloseTo(1 / 3);
    expect(progress(rules[0].when, { wins: 7 })).toBe(1);
    expect(progress(rules[1].when, { wins: 1, pos: 8 })).toBe(0);
  });

  it('recusa regra malformada na carga', () => {
    expect(() =>
      validateRules([{ code: 'x', when: { fact: 'a', op: 'between' }, reward: { type: 'badge' } }]),
    ).toThrow('operador desconhecido');
    expect(() =>
      validateRules([{ code: 'x', when: { fact: 'a', op: 'eq' }, reward: { type: 'points' } }]),
    ).toThrow('pontos inválidos');
    expect(() =>
      validateRules([
        { code: 'x', when: { fact: 'a', op: 'eq' }, reward: { type: 'badge' } },
        { code: 'x', when: { fact: 'a', op: 'eq' }, reward: { type: 'badge' } },
      ]),
    ).toThrow('repetido');
  });

  it('o catálogo real carrega e o top 3 exige palpite apurado', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(10);
    const top3 = ACHIEVEMENTS.find((rule) => rule.code === 'top_3');
    expect(matches(top3.when, { settled: 0, position: 1 })).toBe(false);
    expect(matches(top3.when, { settled: 1, position: 3 })).toBe(true);
  });

  it('desafio diário só paga quem acertou a partida do desafio', () => {
    expect(evaluate(PREDICTION_RULES, { isChallengeMatch: true, won: true })).toHaveLength(1);
    expect(evaluate(PREDICTION_RULES, { isChallengeMatch: true, won: false })).toHaveLength(0);
    expect(evaluate(PREDICTION_RULES, { isChallengeMatch: false, won: true })).toHaveLength(0);
  });

  it('maior sequência de acertos', () => {
    expect(bestStreak(['won', 'won', 'lost', 'won', 'won', 'won', 'lost'])).toBe(3);
    expect(bestStreak([])).toBe(0);
  });
});

describe('resolução de conflito por timestamp (RF21)', () => {
  const at = (iso) => ({ updatedAt: iso });

  it('aceita item novo e mudança mais recente', () => {
    expect(resolve(null, at('2026-11-29T10:00:00Z'))).toBe('accept');
    expect(resolve(at('2026-11-29T10:00:00Z'), at('2026-11-29T10:00:01Z'))).toBe('accept');
  });

  it('recusa mudança mais antiga e empate fica com o servidor', () => {
    expect(resolve(at('2026-11-29T10:00:00Z'), at('2026-11-29T09:59:59Z'))).toBe('reject');
    expect(resolve(at('2026-11-29T10:00:00Z'), at('2026-11-29T10:00:00Z'))).toBe('reject');
  });
});

describe('checksum de integridade (RF73)', () => {
  const items = [
    { key: 'b', value: { z: 1, a: [2, { y: 'x' }] }, updatedAt: '2026-11-29T10:00:00.000Z' },
    { key: 'a', value: 'texto', updatedAt: '2026-11-29T09:00:00.000Z' },
    { key: 'c', value: null, deleted: true, updatedAt: '2026-11-29T11:00:00.000Z' },
  ];

  it('JSON canônico ordena as chaves', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it('independe da ordem dos itens e ignora excluídos', () => {
    const reversed = [...items].reverse();
    expect(checksumOf(reversed)).toBe(checksumOf(items));
    expect(checksumOf(items)).toBe(checksumOf(items.slice(0, 2)));
  });

  it('é o mesmo valor que o app calcula (vetor fixo compartilhado)', () => {
    // O mesmo vetor está em src/modules/offline/__tests__/sync.test.ts.
    expect(checksumOf(items)).toBe(
      '2f2fd1a8a452889a0196e8fbc40acf4556550fab2da821cf6e0af70098cc15ee',
    );
  });

  it('muda quando um valor muda', () => {
    const changed = [{ ...items[0], value: { z: 2 } }, items[1]];
    expect(checksumOf(changed)).not.toBe(checksumOf(items));
  });
});
