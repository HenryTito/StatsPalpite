'use strict';

/**
 * Esquema da Sprint 2: apuração, social, replay, linha do tempo e escalação.
 *
 * Mesma filosofia da Sprint 1 — o que é invariante vai para o banco, não só
 * para a API. Cada restrição abaixo diz qual regra protege.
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

const userRef = (Sequelize) => ({
  type: Sequelize.UUID,
  allowNull: false,
  references: { model: 'users', key: 'id' },
  onDelete: 'CASCADE',
});

/** Reações aceitas (RF65). A lista também vive no serviço, para a mensagem de erro. */
const REACTIONS = ['🔥', '👏', '😂', '😮', '😢'];

module.exports = {
  async up(queryInterface, Sequelize) {
    // RF55: retrato das estatísticas no momento do palpite, para o replay.
    await queryInterface.addColumn('predictions', 'snapshot', {
      type: Sequelize.JSONB,
      allowNull: true,
    });

    // RF09: o placar palpitado precisa concordar com o vencedor escolhido.
    // Sem isto, "mandante vence por 0 x 2" pagaria o placar exato a quem errou o vencedor.
    await queryInterface.sequelize.query(`
      ALTER TABLE predictions ADD CONSTRAINT predictions_score_matches_choice CHECK (
        predicted_home_goals IS NULL OR predicted_away_goals IS NULL OR
        (choice = 'home' AND predicted_home_goals > predicted_away_goals) OR
        (choice = 'away' AND predicted_home_goals < predicted_away_goals) OR
        (choice = 'draw' AND predicted_home_goals = predicted_away_goals)
      );
    `);
    // Placar palpitado vem sempre em par: meio placar não tem como ser apurado.
    await queryInterface.sequelize.query(`
      ALTER TABLE predictions ADD CONSTRAINT predictions_score_pair CHECK (
        (predicted_home_goals IS NULL) = (predicted_away_goals IS NULL)
      );
    `);

    // B040: índices das agregações por usuário, por dia e por situação.
    await queryInterface.addIndex('predictions', ['user_id', 'created_at'], {
      name: 'predictions_user_created_idx',
    });
    await queryInterface.addIndex('predictions', ['user_id', 'status', 'settled_at'], {
      name: 'predictions_user_status_settled_idx',
    });
    // A apuração procura palpites pendentes por partida; parcial para ficar pequeno.
    await queryInterface.sequelize.query(`
      CREATE INDEX predictions_pending_match_idx ON predictions (match_id)
      WHERE status = 'pending';
    `);
    await queryInterface.addIndex('matches', ['status', 'kickoff_at'], {
      name: 'matches_status_kickoff_idx',
    });

    // Escalação: o técnico aparece no campo, no canto, como no Cartola.
    await queryInterface.addColumn('teams', 'coach_name', {
      type: Sequelize.STRING(140),
      allowNull: true,
    });

    // RF22, RF81, RF60: eventos da partida.
    await queryInterface.createTable('match_events', {
      id: uuid(Sequelize),
      match_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'matches', key: 'id' },
        onDelete: 'CASCADE',
      },
      minute: { type: Sequelize.INTEGER, allowNull: false },
      extra_minute: { type: Sequelize.INTEGER, allowNull: true },
      type: {
        type: Sequelize.ENUM(
          'goal',
          'own_goal',
          'penalty_goal',
          'missed_penalty',
          'yellow_card',
          'red_card',
          'substitution',
        ),
        allowNull: false,
      },
      side: { type: Sequelize.ENUM('home', 'away'), allowNull: false },
      player_name: { type: Sequelize.STRING(140), allowNull: true },
      /** Assistente no gol, ou quem saiu na substituição. */
      related_player_name: { type: Sequelize.STRING(140), allowNull: true },
      ...timestamps(Sequelize),
    });
    await queryInterface.addIndex('match_events', ['match_id', 'minute'], {
      name: 'match_events_match_minute_idx',
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE match_events ADD CONSTRAINT match_events_minute_range
      CHECK (minute >= 0 AND minute <= 130 AND (extra_minute IS NULL OR extra_minute >= 0));
    `);

    // RF84: cada mudança de posição causada por uma apuração.
    await queryInterface.createTable('ranking_changes', {
      id: uuid(Sequelize),
      user_id: userRef(Sequelize),
      match_id: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'matches', key: 'id' },
        onDelete: 'SET NULL',
      },
      previous_position: { type: Sequelize.INTEGER, allowNull: false },
      new_position: { type: Sequelize.INTEGER, allowNull: false },
      points_before: { type: Sequelize.INTEGER, allowNull: false },
      points_after: { type: Sequelize.INTEGER, allowNull: false },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('ranking_changes', ['user_id', 'created_at'], {
      name: 'ranking_changes_user_created_idx',
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE ranking_changes ADD CONSTRAINT ranking_changes_valid
      CHECK (previous_position >= 1 AND new_position >= 1 AND points_after >= 0 AND points_before >= 0);
    `);

    // RF13: quem segue quem.
    await queryInterface.createTable('follows', {
      follower_id: { ...userRef(Sequelize), primaryKey: true },
      followee_id: { ...userRef(Sequelize), primaryKey: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('follows', ['followee_id'], { name: 'follows_followee_idx' });
    await queryInterface.sequelize.query(`
      ALTER TABLE follows ADD CONSTRAINT follows_not_self CHECK (follower_id <> followee_id);
    `);

    const predictionRef = {
      type: Sequelize.UUID,
      allowNull: false,
      references: { model: 'predictions', key: 'id' },
      onDelete: 'CASCADE',
    };

    // RF46: uma curtida por usuário por palpite.
    await queryInterface.createTable('prediction_likes', {
      user_id: { ...userRef(Sequelize), primaryKey: true },
      prediction_id: { ...predictionRef, primaryKey: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('prediction_likes', ['prediction_id'], {
      name: 'prediction_likes_prediction_idx',
    });

    // RF65: cada usuário pode usar cada emoji uma vez por palpite.
    await queryInterface.createTable('prediction_reactions', {
      user_id: { ...userRef(Sequelize), primaryKey: true },
      prediction_id: { ...predictionRef, primaryKey: true },
      emoji: { type: Sequelize.STRING(8), allowNull: false, primaryKey: true },
      created_at: { type: Sequelize.DATE, allowNull: false },
    });
    await queryInterface.addIndex('prediction_reactions', ['prediction_id'], {
      name: 'prediction_reactions_prediction_idx',
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE prediction_reactions ADD CONSTRAINT prediction_reactions_allowed
      CHECK (emoji IN (${REACTIONS.map((emoji) => `'${emoji}'`).join(', ')}));
    `);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('prediction_reactions');
    await queryInterface.dropTable('prediction_likes');
    await queryInterface.dropTable('follows');
    await queryInterface.dropTable('ranking_changes');
    await queryInterface.dropTable('match_events');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_match_events_type";');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_match_events_side";');
    await queryInterface.removeColumn('teams', 'coach_name');
    await queryInterface.removeIndex('matches', 'matches_status_kickoff_idx');
    await queryInterface.sequelize.query('DROP INDEX IF EXISTS predictions_pending_match_idx;');
    await queryInterface.removeIndex('predictions', 'predictions_user_status_settled_idx');
    await queryInterface.removeIndex('predictions', 'predictions_user_created_idx');
    await queryInterface.sequelize.query(
      'ALTER TABLE predictions DROP CONSTRAINT IF EXISTS predictions_score_pair;',
    );
    await queryInterface.sequelize.query(
      'ALTER TABLE predictions DROP CONSTRAINT IF EXISTS predictions_score_matches_choice;',
    );
    await queryInterface.removeColumn('predictions', 'snapshot');
  },
};
