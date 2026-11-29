'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Áudio de até 30 s anexado a um palpite (RF50). O arquivo fica no StorageProvider. */
  const PredictionAudio = sequelize.define(
    'PredictionAudio',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      predictionId: { type: DataTypes.UUID, allowNull: false, unique: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      storageKey: { type: DataTypes.STRING(200), allowNull: false },
      mimeType: { type: DataTypes.STRING(40), allowNull: false },
      sizeBytes: { type: DataTypes.INTEGER, allowNull: false },
      durationMs: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'prediction_audios' },
  );

  PredictionAudio.associate = (db) => {
    PredictionAudio.belongsTo(db.Prediction, { foreignKey: 'predictionId', as: 'prediction' });
    PredictionAudio.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return PredictionAudio;
};
