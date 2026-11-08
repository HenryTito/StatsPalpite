'use strict';

/** Tipos de evento aceitos no domínio (RF22, RF81, RF60). */
const EVENT_TYPES = Object.freeze([
  'goal',
  'own_goal',
  'penalty_goal',
  'missed_penalty',
  'yellow_card',
  'red_card',
  'substitution',
]);

/** Eventos que alteram o placar. Gol contra conta para o lado indicado em `side`. */
const SCORING_TYPES = Object.freeze(['goal', 'own_goal', 'penalty_goal']);

module.exports = (sequelize, DataTypes) => {
  const MatchEvent = sequelize.define(
    'MatchEvent',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      matchId: { type: DataTypes.UUID, allowNull: false },
      minute: { type: DataTypes.INTEGER, allowNull: false },
      /** Acréscimo: 45+2 vira minute 45, extraMinute 2. */
      extraMinute: { type: DataTypes.INTEGER, allowNull: true },
      type: { type: DataTypes.ENUM(...EVENT_TYPES), allowNull: false },
      /** Lado que o evento favorece no placar ou a que o jogador pertence. */
      side: { type: DataTypes.ENUM('home', 'away'), allowNull: false },
      playerName: { type: DataTypes.STRING(140), allowNull: true },
      relatedPlayerName: { type: DataTypes.STRING(140), allowNull: true },
    },
    { tableName: 'match_events', indexes: [{ fields: ['match_id', 'minute'] }] },
  );

  MatchEvent.associate = (db) => {
    MatchEvent.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  MatchEvent.EVENT_TYPES = EVENT_TYPES;
  MatchEvent.SCORING_TYPES = SCORING_TYPES;

  return MatchEvent;
};
