'use strict';

/**
 * Sprint 3, complementares: grupos privados (RF23), áudio do palpite (RF50),
 * palpite ao vivo (RF51), relatório semanal (RF40) e índices do RNF02.
 *
 * Como nas sprints anteriores, o que é invariante fica no banco: código de
 * convite único, uma pessoa por grupo, um áudio por palpite, duração máxima
 * de 30 s e uma escolha ao vivo por pessoa e partida.
 */

const uuid = (Sequelize) => ({
  type: Sequelize.UUID,
  primaryKey: true,
  defaultValue: Sequelize.literal('gen_random_uuid()'),
});

const timestamps = (Sequelize) => ({
  created_at: { type: Sequelize.DATE, allowNull: false },
  updated_at: { type: Sequelize.DATE, allowNull: false },
});

const ref = (Sequelize, model) => ({
  type: Sequelize.UUID,
  allowNull: false,
  references: { model, key: 'id' },
  onDelete: 'CASCADE',
});

module.exports = {
  async up(queryInterface, Sequelize) {
    // RF23: grupo privado. Entra-se só pelo código de convite.
    await queryInterface.createTable('groups', {
      id: uuid(Sequelize),
      name: { type: Sequelize.STRING(40), allowNull: false },
      owner_id: ref(Sequelize, 'users'),
      invite_code: { type: Sequelize.STRING(8), allowNull: false, unique: true },
      ...timestamps(Sequelize),
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE groups
        ADD CONSTRAINT groups_name_length CHECK (char_length(btrim(name)) BETWEEN 3 AND 40),
        ADD CONSTRAINT groups_invite_code_format CHECK (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$');
    `);

    await queryInterface.createTable('group_members', {
      id: uuid(Sequelize),
      group_id: ref(Sequelize, 'groups'),
      user_id: ref(Sequelize, 'users'),
      role: {
        type: Sequelize.ENUM('owner', 'member'),
        allowNull: false,
        defaultValue: 'member',
      },
      ...timestamps(Sequelize),
    });
    await queryInterface.addConstraint('group_members', {
      fields: ['group_id', 'user_id'],
      type: 'unique',
      name: 'group_members_unique',
    });
    await queryInterface.addIndex('group_members', ['user_id'], { name: 'group_members_user_idx' });

    // RF50: um áudio por palpite, de até 30 s.
    await queryInterface.createTable('prediction_audios', {
      id: uuid(Sequelize),
      prediction_id: { ...ref(Sequelize, 'predictions'), unique: true },
      user_id: ref(Sequelize, 'users'),
      storage_key: { type: Sequelize.STRING(200), allowNull: false },
      mime_type: { type: Sequelize.STRING(40), allowNull: false },
      size_bytes: { type: Sequelize.INTEGER, allowNull: false },
      duration_ms: { type: Sequelize.INTEGER, allowNull: false },
      ...timestamps(Sequelize),
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE prediction_audios
        ADD CONSTRAINT prediction_audios_duration CHECK (duration_ms BETWEEN 1 AND 30000),
        ADD CONSTRAINT prediction_audios_size CHECK (size_bytes > 0);
    `);

    // RF51: escolha ao vivo ("quem marca o próximo gol"), uma por pessoa e partida.
    await queryInterface.createTable('live_picks', {
      id: uuid(Sequelize),
      match_id: ref(Sequelize, 'matches'),
      user_id: ref(Sequelize, 'users'),
      pick: { type: Sequelize.ENUM('home', 'away', 'none'), allowNull: false },
      minute: { type: Sequelize.INTEGER, allowNull: true },
      ...timestamps(Sequelize),
    });
    await queryInterface.addConstraint('live_picks', {
      fields: ['match_id', 'user_id'],
      type: 'unique',
      name: 'live_picks_unique',
    });

    // RF40: quem quer o relatório semanal e quando recebeu o último.
    await queryInterface.createTable('weekly_report_subscriptions', {
      user_id: { ...ref(Sequelize, 'users'), primaryKey: true },
      enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
      last_sent_at: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize),
    });

    // RNF02: o ranking ordena por pontos e desempata pela antiguidade da conta.
    // O índice de pontos sozinho (Sprint 1) não cobre o desempate.
    await queryInterface.sequelize.query(`
      CREATE INDEX users_ranking_order_idx
        ON users (points DESC, created_at ASC)
        WHERE deleted_at IS NULL;
    `);
    // Feed e espectador filtram por partida e excluem cancelados.
    await queryInterface.sequelize.query(`
      CREATE INDEX predictions_match_created_idx
        ON predictions (match_id, created_at DESC)
        WHERE status <> 'cancelled';
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query('DROP INDEX IF EXISTS predictions_match_created_idx');
    await queryInterface.sequelize.query('DROP INDEX IF EXISTS users_ranking_order_idx');
    await queryInterface.dropTable('weekly_report_subscriptions');
    await queryInterface.dropTable('live_picks');
    await queryInterface.dropTable('prediction_audios');
    await queryInterface.dropTable('group_members');
    await queryInterface.dropTable('groups');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_live_picks_pick"');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_group_members_role"');
  },
};
