'use strict';

/**
 * Esquema da Sprint 3, frente de offline, gamificação e clima.
 *
 * - venues ganha endereço e país para a geocodificação do RF15 (clima real).
 * - user_rewards é o livro-razão do motor de regras (B081): conquistas (RF19)
 *   e bônus do desafio diário (RF61). A chave única (usuário, regra, período)
 *   torna toda recompensa idempotente: avaliar duas vezes não paga duas vezes.
 * - daily_challenges guarda a partida do desafio de cada dia (RF61).
 * - practice_predictions isola o modo prática (RF79) da pontuação real.
 * - sync_items guarda os itens sincronizados entre dispositivos (RF21), com o
 *   horário do cliente para a resolução por timestamp.
 */

const uuid = (Sequelize) => ({
  type: Sequelize.UUID,
  primaryKey: true,
  defaultValue: Sequelize.literal('gen_random_uuid()'),
});

const userRef = (Sequelize) => ({
  type: Sequelize.UUID,
  allowNull: false,
  references: { model: 'users', key: 'id' },
  onDelete: 'CASCADE',
});

module.exports = {
  async up(queryInterface, Sequelize) {
    // RF15: o Football-Data só dá o estádio como texto e o endereço da sede.
    await queryInterface.addColumn('venues', 'address', {
      type: Sequelize.STRING(240),
      allowNull: true,
    });
    await queryInterface.addColumn('venues', 'country_code', {
      type: Sequelize.STRING(2),
      allowNull: true,
    });
    await queryInterface.addColumn('venues', 'geocoded_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.createTable('user_rewards', {
      id: uuid(Sequelize),
      user_id: userRef(Sequelize),
      rule_code: { type: Sequelize.STRING(60), allowNull: false },
      // 'once' para conquistas; o dia (AAAA-MM-DD) para o desafio diário.
      period_key: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'once' },
      points: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      match_id: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'matches', key: 'id' },
        onDelete: 'SET NULL',
      },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addConstraint('user_rewards', {
      fields: ['user_id', 'rule_code', 'period_key'],
      type: 'unique',
      name: 'user_rewards_once_per_period',
    });
    await queryInterface.sequelize.query(
      'ALTER TABLE user_rewards ADD CONSTRAINT user_rewards_points_non_negative CHECK (points >= 0)',
    );

    await queryInterface.createTable('daily_challenges', {
      id: uuid(Sequelize),
      day: { type: Sequelize.DATEONLY, allowNull: false, unique: true },
      match_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'matches', key: 'id' },
        onDelete: 'CASCADE',
      },
      bonus_points: { type: Sequelize.INTEGER, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false },
      updated_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.sequelize.query(
      'ALTER TABLE daily_challenges ADD CONSTRAINT daily_challenges_bonus_positive CHECK (bonus_points > 0)',
    );
    await queryInterface.addIndex('daily_challenges', ['match_id']);

    await queryInterface.createTable('practice_predictions', {
      id: uuid(Sequelize),
      user_id: userRef(Sequelize),
      match_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'matches', key: 'id' },
        onDelete: 'CASCADE',
      },
      choice: { type: Sequelize.STRING(5), allowNull: false },
      predicted_home_goals: { type: Sequelize.INTEGER, allowNull: true },
      predicted_away_goals: { type: Sequelize.INTEGER, allowNull: true },
      status: { type: Sequelize.STRING(5), allowNull: false },
      points_awarded: { type: Sequelize.INTEGER, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addConstraint('practice_predictions', {
      fields: ['user_id', 'match_id'],
      type: 'unique',
      name: 'practice_predictions_one_per_match',
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE practice_predictions
        ADD CONSTRAINT practice_predictions_choice CHECK (choice IN ('home', 'draw', 'away')),
        ADD CONSTRAINT practice_predictions_status CHECK (status IN ('won', 'lost')),
        ADD CONSTRAINT practice_predictions_score_pair CHECK (
          (predicted_home_goals IS NULL) = (predicted_away_goals IS NULL)
        )
    `);

    await queryInterface.createTable('sync_items', {
      id: uuid(Sequelize),
      user_id: userRef(Sequelize),
      namespace: { type: Sequelize.STRING(40), allowNull: false },
      item_key: { type: Sequelize.STRING(120), allowNull: false },
      value: { type: Sequelize.JSONB, allowNull: true },
      deleted: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      // Quando o dispositivo mudou o item: decide o conflito (RF21).
      client_updated_at: { type: Sequelize.DATE, allowNull: false },
      // Quando o servidor gravou: decide o que cada dispositivo ainda não viu.
      server_updated_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addConstraint('sync_items', {
      fields: ['user_id', 'namespace', 'item_key'],
      type: 'unique',
      name: 'sync_items_one_per_key',
    });
    await queryInterface.addIndex('sync_items', ['user_id', 'server_updated_at']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('sync_items');
    await queryInterface.dropTable('practice_predictions');
    await queryInterface.dropTable('daily_challenges');
    await queryInterface.dropTable('user_rewards');
    await queryInterface.removeColumn('venues', 'geocoded_at');
    await queryInterface.removeColumn('venues', 'country_code');
    await queryInterface.removeColumn('venues', 'address');
  },
};
