'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Partida favorita (RF38). `removedAt` marca a remoção para a sincronização. */
  const FavoriteMatch = sequelize.define(
    'FavoriteMatch',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      matchId: { type: DataTypes.UUID, allowNull: false },
      removedAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'favorite_matches' },
  );

  FavoriteMatch.associate = (db) => {
    FavoriteMatch.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    FavoriteMatch.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return FavoriteMatch;
};
