'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Sinalização de um palpite por outro usuário (RF85). */
  const ContentFlag = sequelize.define(
    'ContentFlag',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      predictionId: { type: DataTypes.UUID, allowNull: false },
      reporterId: { type: DataTypes.UUID, allowNull: false },
      reason: { type: DataTypes.ENUM('spam', 'offensive', 'other'), allowNull: false },
    },
    { tableName: 'content_flags', updatedAt: false },
  );

  ContentFlag.associate = (db) => {
    ContentFlag.belongsTo(db.Prediction, { foreignKey: 'predictionId', as: 'prediction' });
    ContentFlag.belongsTo(db.User, { foreignKey: 'reporterId', as: 'reporter' });
  };

  return ContentFlag;
};
