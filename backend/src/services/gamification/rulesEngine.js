'use strict';

/**
 * Motor de regras genérico (B081): uma CONDIÇÃO sobre fatos gera uma
 * RECOMPENSA. Puro, sem banco: recebe os fatos já calculados e devolve as
 * regras atendidas. Quem persiste a recompensa é o serviço que chama.
 *
 * Condição é uma árvore JSON, para que uma regra nova seja dado, não código:
 *   { fact: 'wins', op: 'gte', value: 1 }
 *   { all: [cond, cond] }   { any: [cond, cond] }   { not: cond }
 *
 * Regra: { code, when: condição, reward: { type: 'badge' | 'points', points? } }
 */

const OPERATORS = {
  gte: (actual, expected) => actual >= expected,
  gt: (actual, expected) => actual > expected,
  lte: (actual, expected) => actual <= expected,
  lt: (actual, expected) => actual < expected,
  eq: (actual, expected) => actual === expected,
};

/** Recusa regra malformada na carga, não no meio de uma apuração. */
function validateCondition(condition, path = 'when') {
  if (!condition || typeof condition !== 'object') {
    throw new Error(`condição inválida em ${path}`);
  }
  if (condition.all || condition.any) {
    const list = condition.all ?? condition.any;
    if (!Array.isArray(list) || !list.length) throw new Error(`lista vazia em ${path}`);
    list.forEach((child, index) => validateCondition(child, `${path}[${index}]`));
    return;
  }
  if (condition.not) {
    validateCondition(condition.not, `${path}.not`);
    return;
  }
  if (typeof condition.fact !== 'string') throw new Error(`fato ausente em ${path}`);
  if (!OPERATORS[condition.op]) throw new Error(`operador desconhecido em ${path}: ${condition.op}`);
}

function validateRules(rules) {
  const codes = new Set();
  rules.forEach((rule) => {
    if (!rule.code) throw new Error('regra sem código');
    if (codes.has(rule.code)) throw new Error(`código repetido: ${rule.code}`);
    codes.add(rule.code);
    validateCondition(rule.when, `${rule.code}.when`);
    if (!['badge', 'points'].includes(rule.reward?.type)) {
      throw new Error(`recompensa inválida em ${rule.code}`);
    }
    if (rule.reward.type === 'points' && !(rule.reward.points > 0)) {
      throw new Error(`pontos inválidos em ${rule.code}`);
    }
  });
  return rules;
}

/** Fato ausente nunca satisfaz uma comparação: melhor negar que premiar por engano. */
function matches(condition, facts) {
  if (condition.all) return condition.all.every((child) => matches(child, facts));
  if (condition.any) return condition.any.some((child) => matches(child, facts));
  if (condition.not) return !matches(condition.not, facts);
  const actual = facts[condition.fact];
  if (actual === undefined || actual === null) return false;
  return OPERATORS[condition.op](actual, condition.value);
}

/**
 * Quanto falta, de 0 a 1, para a tela de conquistas mostrar a barra.
 * Só "maior ou igual" tem progresso parcial; o resto é tudo ou nada.
 */
function progress(condition, facts) {
  if (condition.all) return Math.min(...condition.all.map((child) => progress(child, facts)));
  if (condition.any) return Math.max(...condition.any.map((child) => progress(child, facts)));
  if (matches(condition, facts)) return 1;
  if (condition.not) return 0;
  if ((condition.op === 'gte' || condition.op === 'gt') && condition.value > 0) {
    const actual = Number(facts[condition.fact] ?? 0);
    return Math.max(0, Math.min(1, actual / condition.value));
  }
  return 0;
}

/** Regras cuja condição os fatos atendem. */
function evaluate(rules, facts) {
  return rules.filter((rule) => matches(rule.when, facts));
}

module.exports = { evaluate, matches, progress, validateRules, OPERATORS };
