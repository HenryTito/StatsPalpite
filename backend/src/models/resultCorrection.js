'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Correção de resultado feita por um administrador (RF14). */
  const ResultCorrection = sequelize.define(
    'ResultCorrection',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      matchId: { type: DataTypes.UUID, allowNull: false },
      correctedBy: { type: DataTypes.UUID, allowNull: true },
      previousHomeGoals: { type: DataTypes.INTEGER, allowNull: true },
      previousAwayGoals: { type: DataTypes.INTEGER, allowNull: true },
      previousStatus: { type: DataTypes.STRING(20), allowNull: false },
      homeGoals: { type: DataTypes.INTEGER, allowNull: false },
      awayGoals: { type: DataTypes.INTEGER, allowNull: false },
      reason: { type: DataTypes.STRING(300), allowNull: false },
      predictionsRescored: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'result_corrections', updatedAt: false },
  );

  ResultCorrection.associate = (db) => {
    ResultCorrection.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
    ResultCorrection.belongsTo(db.User, { foreignKey: 'correctedBy', as: 'admin' });
  };

  return ResultCorrection;
};
