'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Uma mudança de posição causada por uma apuração (RF84). */
  const RankingChange = sequelize.define(
    'RankingChange',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      matchId: { type: DataTypes.UUID, allowNull: true },
      previousPosition: { type: DataTypes.INTEGER, allowNull: false },
      newPosition: { type: DataTypes.INTEGER, allowNull: false },
      pointsBefore: { type: DataTypes.INTEGER, allowNull: false },
      pointsAfter: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'ranking_changes', updatedAt: false },
  );

  RankingChange.associate = (db) => {
    RankingChange.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    RankingChange.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return RankingChange;
};
