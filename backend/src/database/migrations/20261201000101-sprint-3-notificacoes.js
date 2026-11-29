'use strict';

/**
 * Esquema da Sprint 3, Motor 6 — notificações e alertas (RF07, RF20, RF29,
 * RF38, RF57, RF69, RF78, RF82).
 *
 * O que é invariante vai para o banco: um alerta nunca sai duas vezes para a
 * mesma pessoa (índice único em user_id + dedupe_key), um favorito existe uma
 * vez por par usuário/partida, e um token de aparelho pertence a um usuário só.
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

const ref = (Sequelize, model, allowNull = false) => ({
  type: Sequelize.UUID,
  allowNull,
  references: { model, key: 'id' },
  onDelete: 'CASCADE',
});

/** Tipos de alerta. A mesma lista vive em services/notificationRules.js. */
const TYPES = [
  'kickoff',
  'reminder',
  'score',
  'schedule',
  'probability',
  'team_match',
  'test',
];

module.exports = {
  async up(queryInterface, Sequelize) {
    // B067: aparelhos que recebem push. O token muda quando o app é
    // reinstalado; o mesmo token passa de um usuário para outro no logout.
    await queryInterface.createTable('device_tokens', {
      id: uuid(Sequelize),
      user_id: ref(Sequelize, 'users'),
      token: { type: Sequelize.STRING(4096), allowNull: false, unique: true },
      provider: { type: Sequelize.ENUM('fcm', 'expo'), allowNull: false, defaultValue: 'fcm' },
      platform: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'android' },
      last_seen_at: { type: Sequelize.DATE, allowNull: false },
      ...timestamps(Sequelize),
    });
    await queryInterface.addIndex('device_tokens', ['user_id']);

    // RF38: favoritos guardados no servidor, para valerem em todo aparelho.
    // A remoção é lógica (removed_at): outro aparelho pergunta "o que mudou
    // desde X" e precisa saber também do que saiu.
    await queryInterface.createTable('favorite_matches', {
      id: uuid(Sequelize),
      user_id: ref(Sequelize, 'users'),
      match_id: ref(Sequelize, 'matches'),
      removed_at: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize),
    });
    await queryInterface.addIndex('favorite_matches', ['user_id', 'match_id'], {
      unique: true,
      name: 'favorite_matches_user_match_unique',
    });
    await queryInterface.addIndex('favorite_matches', ['user_id', 'updated_at']);

    // RF69: times observados.
    await queryInterface.createTable('watched_teams', {
      id: uuid(Sequelize),
      user_id: ref(Sequelize, 'users'),
      team_id: ref(Sequelize, 'teams'),
      ...timestamps(Sequelize),
    });
    await queryInterface.addIndex('watched_teams', ['user_id', 'team_id'], {
      unique: true,
      name: 'watched_teams_user_team_unique',
    });

    // RF20, RF78, RF82: o que cada um quer receber, com som ou não, e até
    // quando não quer ser incomodado. Uma linha por usuário, criada sob demanda.
    await queryInterface.createTable('notification_preferences', {
      user_id: { ...ref(Sequelize, 'users'), primaryKey: true },
      types: { type: Sequelize.JSONB, allowNull: false, defaultValue: {} },
      sounds: { type: Sequelize.JSONB, allowNull: false, defaultValue: {} },
      dnd_until: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize),
    });

    // B067: caixa de notificações e trava de duplicidade.
    await queryInterface.createTable('notifications', {
      id: uuid(Sequelize),
      user_id: ref(Sequelize, 'users'),
      match_id: ref(Sequelize, 'matches', true),
      type: { type: Sequelize.ENUM(...TYPES), allowNull: false },
      title: { type: Sequelize.STRING(140), allowNull: false },
      body: { type: Sequelize.STRING(500), allowNull: false },
      data: { type: Sequelize.JSONB, allowNull: false, defaultValue: {} },
      dedupe_key: { type: Sequelize.STRING(200), allowNull: false },
      // sent: saiu para ao menos um aparelho; suppressed: não perturbe ativo;
      // no_device: ninguém para receber, fica só na caixa.
      delivery: {
        type: Sequelize.ENUM('sent', 'suppressed', 'no_device', 'failed'),
        allowNull: false,
      },
      read_at: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize),
    });
    await queryInterface.addIndex('notifications', ['user_id', 'dedupe_key'], {
      unique: true,
      name: 'notifications_user_dedupe_unique',
    });
    await queryInterface.addIndex('notifications', ['user_id', 'created_at']);
    await queryInterface.addIndex('notifications', ['user_id'], {
      name: 'notifications_unread',
      where: { read_at: null },
    });

    // Estado da partida na última passada do motor. Comparar o estado de agora
    // com este é o que detecta mudança de placar (RF20), de horário (RF29) e
    // de probabilidade (RF57) sem mexer na ingestão.
    await queryInterface.createTable('match_watch_states', {
      match_id: { ...ref(Sequelize, 'matches'), primaryKey: true },
      kickoff_at: { type: Sequelize.DATE, allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false },
      home_goals: { type: Sequelize.INTEGER, allowNull: true },
      away_goals: { type: Sequelize.INTEGER, allowNull: true },
      // Linha de base do RF57: só muda quando o alerta de variação sai.
      prob_home: { type: Sequelize.INTEGER, allowNull: true },
      prob_draw: { type: Sequelize.INTEGER, allowNull: true },
      prob_away: { type: Sequelize.INTEGER, allowNull: true },
      ...timestamps(Sequelize),
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('match_watch_states');
    await queryInterface.dropTable('notifications');
    await queryInterface.dropTable('notification_preferences');
    await queryInterface.dropTable('watched_teams');
    await queryInterface.dropTable('favorite_matches');
    await queryInterface.dropTable('device_tokens');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_notifications_type"; DROP TYPE IF EXISTS "enum_notifications_delivery"; DROP TYPE IF EXISTS "enum_device_tokens_provider";',
    );
  },
};
