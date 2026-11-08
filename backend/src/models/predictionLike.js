'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Curtida em palpite (RF46). Uma por usuário por palpite. */
  const PredictionLike = sequelize.define(
    'PredictionLike',
    {
      userId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      predictionId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    },
    { tableName: 'prediction_likes', updatedAt: false },
  );

  PredictionLike.associate = (db) => {
    PredictionLike.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    PredictionLike.belongsTo(db.Prediction, { foreignKey: 'predictionId', as: 'prediction' });
  };

  return PredictionLike;
};
