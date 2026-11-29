'use strict';

/**
 * Sprint 3, Motor 8: administração e governança, personalização e moderação.
 *
 * - result_corrections: cada correção de resultado feita pelo admin (RF14),
 *   com o placar anterior, para auditoria e para refazer a conta se preciso.
 * - content_flags + predictions.moderation_status: moderação colaborativa
 *   (RF85). Um usuário sinaliza uma vez cada palpite; o estado da moderação
 *   fica no próprio palpite para o feed filtrar sem junção.
 * - screen_time_reports: tempo por tela (RF64), agregado por dia e tela, sem
 *   nenhuma coluna de usuário: o anonimato é garantido pelo esquema, não por
 *   promessa do código.
 * - users.followed_league_ids: ligas que o usuário acompanha (RF58). Nulo é
 *   "todas", que é o comportamento de antes.
 */
/**
 * O gatilho da Sprint 1 recusa qualquer UPDATE de palpite pendente depois do
 * apito — inclusive mudar só o estado da moderação. Sinalizar um palpite de
 * jogo em andamento falharia. A versão abaixo deixa passar o UPDATE que não
 * toca nenhuma coluna do palpite em si (escolha, aposta, placar, partida,
 * situação): a regra continua valendo para tudo que muda a aposta.
 */
const KICKOFF_GUARD_V2 = `
  CREATE OR REPLACE FUNCTION prevent_prediction_after_kickoff()
  RETURNS trigger
  LANGUAGE plpgsql AS $$
  DECLARE
    kickoff timestamptz;
    match_status text;
  BEGIN
    IF NEW.status <> 'pending' THEN
      RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE'
       AND NEW.status = OLD.status
       AND NEW.match_id = OLD.match_id
       AND NEW.choice = OLD.choice
       AND NEW.stake = OLD.stake
       AND NEW.predicted_home_goals IS NOT DISTINCT FROM OLD.predicted_home_goals
       AND NEW.predicted_away_goals IS NOT DISTINCT FROM OLD.predicted_away_goals
       AND NEW.justification IS NOT DISTINCT FROM OLD.justification THEN
      RETURN NEW;
    END IF;

    SELECT kickoff_at, status::text INTO kickoff, match_status
    FROM matches WHERE id = NEW.match_id;

    IF match_status IS NOT NULL AND match_status NOT IN ('scheduled', 'postponed') THEN
      RAISE EXCEPTION 'Partida não está mais aberta a palpites (situação: %)', match_status
        USING ERRCODE = 'check_violation';
    END IF;

    IF kickoff IS NOT NULL AND kickoff <= now() THEN
      RAISE EXCEPTION 'Partida já começou: não é possível registrar ou manter palpite pendente'
        USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
  END;
  $$;
`;

/**
 * Até aqui, apagar uma liga ou um time apagava em cascata as partidas, e
 * apagar uma partida apagava os palpites — com histórico e pontos dos
 * usuários. Com o painel de administração (RF14) esse DELETE fica a um toque.
 * Passa a ser RESTRICT: o banco recusa, e o painel responde 409 explicando.
 */
const RESTRICTED_KEYS = [
  { table: 'matches', name: 'matches_league_id_fkey', column: 'league_id', ref: 'leagues' },
  { table: 'matches', name: 'matches_home_team_id_fkey', column: 'home_team_id', ref: 'teams' },
  { table: 'matches', name: 'matches_away_team_id_fkey', column: 'away_team_id', ref: 'teams' },
  { table: 'predictions', name: 'predictions_match_id_fkey', column: 'match_id', ref: 'matches' },
];

async function setDeleteRule(queryInterface, rule) {
  for (const key of RESTRICTED_KEYS) {
    await queryInterface.sequelize.query(`
      ALTER TABLE ${key.table} DROP CONSTRAINT IF EXISTS ${key.name};
      ALTER TABLE ${key.table} ADD CONSTRAINT ${key.name}
        FOREIGN KEY (${key.column}) REFERENCES ${key.ref}(id) ON DELETE ${rule};
    `);
  }
}

module.exports = {
  async up(queryInterface, Sequelize) {
    const { DataTypes } = Sequelize;
    const now = { type: DataTypes.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') };

    await queryInterface.createTable('result_corrections', {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: Sequelize.literal('gen_random_uuid()') },
      match_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'matches', key: 'id' },
        onDelete: 'CASCADE',
      },
      corrected_by: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      previous_home_goals: { type: DataTypes.INTEGER, allowNull: true },
      previous_away_goals: { type: DataTypes.INTEGER, allowNull: true },
      previous_status: { type: DataTypes.STRING(20), allowNull: false },
      home_goals: { type: DataTypes.INTEGER, allowNull: false },
      away_goals: { type: DataTypes.INTEGER, allowNull: false },
      reason: { type: DataTypes.STRING(300), allowNull: false },
      predictions_rescored: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
    });
    await queryInterface.addIndex('result_corrections', ['match_id'], {
      name: 'result_corrections_match_idx',
    });
    await queryInterface.sequelize.query(`
      ALTER TABLE result_corrections
        ADD CONSTRAINT result_corrections_goals_non_negative
        CHECK (home_goals >= 0 AND away_goals >= 0)
    `);

    await queryInterface.addColumn('predictions', 'moderation_status', {
      type: DataTypes.ENUM('visible', 'hidden', 'approved', 'removed'),
      allowNull: false,
      defaultValue: 'visible',
    });
    await queryInterface.addColumn('predictions', 'moderated_at', {
      type: DataTypes.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('predictions', 'moderated_by', {
      type: DataTypes.UUID,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    });

    await queryInterface.createTable('content_flags', {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: Sequelize.literal('gen_random_uuid()') },
      prediction_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'predictions', key: 'id' },
        onDelete: 'CASCADE',
      },
      reporter_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'users', key: 'id' },
        onDelete: 'CASCADE',
      },
      reason: { type: DataTypes.ENUM('spam', 'offensive', 'other'), allowNull: false },
      created_at: now,
    });
    await queryInterface.addConstraint('content_flags', {
      fields: ['prediction_id', 'reporter_id'],
      type: 'unique',
      name: 'content_flags_one_per_reporter',
    });

    await queryInterface.createTable('screen_time_reports', {
      id: { type: DataTypes.UUID, primaryKey: true, defaultValue: Sequelize.literal('gen_random_uuid()') },
      day: { type: DataTypes.DATEONLY, allowNull: false },
      screen: { type: DataTypes.STRING(60), allowNull: false },
      seconds: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
      visits: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      created_at: now,
      updated_at: now,
    });
    await queryInterface.addConstraint('screen_time_reports', {
      fields: ['day', 'screen'],
      type: 'unique',
      name: 'screen_time_reports_day_screen',
    });

    await queryInterface.addColumn('users', 'followed_league_ids', {
      type: DataTypes.JSONB,
      allowNull: true,
    });

    await queryInterface.sequelize.query(KICKOFF_GUARD_V2);
    await setDeleteRule(queryInterface, 'RESTRICT');
  },

  async down(queryInterface) {
    await setDeleteRule(queryInterface, 'CASCADE');
    await queryInterface.removeColumn('users', 'followed_league_ids');
    await queryInterface.dropTable('screen_time_reports');
    await queryInterface.dropTable('content_flags');
    await queryInterface.removeColumn('predictions', 'moderated_by');
    await queryInterface.removeColumn('predictions', 'moderated_at');
    await queryInterface.removeColumn('predictions', 'moderation_status');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_predictions_moderation_status"; DROP TYPE IF EXISTS "enum_content_flags_reason";',
    );
    await queryInterface.dropTable('result_corrections');
  },
};
