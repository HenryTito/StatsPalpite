'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Desafio diário (RF61): uma partida por dia, com pontos extras para quem acertar. */
  const DailyChallenge = sequelize.define(
    'DailyChallenge',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      day: { type: DataTypes.DATEONLY, allowNull: false, unique: true },
      matchId: { type: DataTypes.UUID, allowNull: false },
      bonusPoints: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'daily_challenges' },
  );

  DailyChallenge.associate = (db) => {
    DailyChallenge.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return DailyChallenge;
};
