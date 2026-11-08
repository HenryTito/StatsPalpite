'use strict';

/** Emojis aceitos (RF65). O banco tem um CHECK com a mesma lista. */
const REACTIONS = Object.freeze(['🔥', '👏', '😂', '😮', '😢']);

module.exports = (sequelize, DataTypes) => {
  const PredictionReaction = sequelize.define(
    'PredictionReaction',
    {
      userId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      predictionId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      emoji: { type: DataTypes.STRING(8), allowNull: false, primaryKey: true },
    },
    { tableName: 'prediction_reactions', updatedAt: false },
  );

  PredictionReaction.associate = (db) => {
    PredictionReaction.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    PredictionReaction.belongsTo(db.Prediction, { foreignKey: 'predictionId', as: 'prediction' });
  };

  PredictionReaction.REACTIONS = REACTIONS;

  return PredictionReaction;
};
