'use strict';

const { QueryTypes } = require('sequelize');

const { sequelize, UserReward } = require('../../models');
const { evaluate, progress } = require('./rulesEngine');
const { ACHIEVEMENTS } = require('./rules');

/** Maior sequência de acertos seguidos, na ordem em que os palpites foram apurados. */
function bestStreak(statuses) {
  let best = 0;
  let current = 0;
  statuses.forEach((status) => {
    current = status === 'won' ? current + 1 : 0;
    best = Math.max(best, current);
  });
  return best;
}

/**
 * Fatos do usuário que as regras de conquista leem. Uma consulta agregada e
 * uma lista de status, sem varrer tabelas inteiras.
 */
async function computeFacts(userId, { transaction } = {}) {
  const [row] = await sequelize.query(
    `
      SELECT
        u.points,
        (SELECT COUNT(*) FROM predictions p
          WHERE p.user_id = u.id AND p.status <> 'cancelled')::int AS predictions,
        (SELECT COUNT(*) FROM predictions p
          WHERE p.user_id = u.id AND p.status IN ('won', 'lost'))::int AS settled,
        (SELECT COUNT(*) FROM predictions p
          WHERE p.user_id = u.id AND p.status = 'won')::int AS wins,
        (SELECT COUNT(*) FROM predictions p JOIN matches m ON m.id = p.match_id
          WHERE p.user_id = u.id AND p.status = 'won'
            AND p.predicted_home_goals = m.home_goals
            AND p.predicted_away_goals = m.away_goals)::int AS "exactHits",
        (SELECT COUNT(*) FROM user_rewards r
          WHERE r.user_id = u.id AND r.rule_code = 'daily_challenge')::int AS "challengesWon",
        (SELECT COUNT(*) FROM follows f WHERE f.followee_id = u.id)::int AS followers,
        (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id)::int AS following,
        (SELECT COUNT(*) FROM practice_predictions pp
          WHERE pp.user_id = u.id)::int AS "practicePredictions",
        (SELECT position FROM (
          SELECT id, ROW_NUMBER() OVER (ORDER BY points DESC, created_at ASC) AS position
          FROM users WHERE deleted_at IS NULL
        ) ranked WHERE ranked.id = u.id)::int AS position
      FROM users u
      WHERE u.id = :userId
    `,
    { replacements: { userId }, type: QueryTypes.SELECT, transaction },
  );
  if (!row) return null;

  const statuses = await sequelize.query(
    `
      SELECT status FROM predictions
      WHERE user_id = :userId AND status IN ('won', 'lost')
      ORDER BY settled_at ASC, created_at ASC
    `,
    { replacements: { userId }, type: QueryTypes.SELECT, transaction },
  );

  return { ...row, bestStreak: bestStreak(statuses.map((entry) => entry.status)) };
}

/**
 * Concede as conquistas que os fatos atuais atendem e ainda não foram dadas.
 *
 * Conquista não se perde: cair do top 3 depois não apaga o selo. A chave
 * única do banco garante que duas avaliações simultâneas não dupliquem.
 *
 * @returns {Promise<string[]>} códigos desbloqueados agora
 */
async function syncAchievements(userId, { transaction } = {}) {
  const facts = await computeFacts(userId, { transaction });
  if (!facts) return [];

  const owned = new Set(
    (
      await UserReward.findAll({
        attributes: ['ruleCode'],
        where: { userId, periodKey: 'once' },
        transaction,
      })
    ).map((reward) => reward.ruleCode),
  );

  const unlocked = evaluate(ACHIEVEMENTS, facts).filter((rule) => !owned.has(rule.code));
  if (unlocked.length) {
    await UserReward.bulkCreate(
      unlocked.map((rule) => ({ userId, ruleCode: rule.code, periodKey: 'once', points: 0 })),
      { ignoreDuplicates: true, transaction },
    );
  }
  return unlocked.map((rule) => rule.code);
}

async function syncMany(userIds, options) {
  for (const userId of new Set(userIds)) {
    await syncAchievements(userId, options);
  }
}

/** A tela de conquistas: o catálogo inteiro, com o que já foi ganho e o progresso. */
async function listForUser(userId) {
  const newlyUnlocked = await syncAchievements(userId);
  const facts = await computeFacts(userId);
  const rewards = await UserReward.findAll({ where: { userId, periodKey: 'once' } });
  const unlockedAt = new Map(rewards.map((reward) => [reward.ruleCode, reward.createdAt]));

  const achievements = ACHIEVEMENTS.map((rule) => ({
    code: rule.code,
    unlocked: unlockedAt.has(rule.code),
    unlockedAt: unlockedAt.get(rule.code) ?? null,
    progress: unlockedAt.has(rule.code) ? 1 : Math.round(progress(rule.when, facts) * 100) / 100,
  }));

  return {
    achievements,
    unlockedCount: achievements.filter((achievement) => achievement.unlocked).length,
    total: achievements.length,
    newlyUnlocked,
    facts,
  };
}

module.exports = { computeFacts, syncAchievements, syncMany, listForUser, bestStreak };
