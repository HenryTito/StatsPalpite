'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Relação de seguir (RF13). Chave composta: seguir duas vezes não duplica. */
  const Follow = sequelize.define(
    'Follow',
    {
      followerId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      followeeId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
    },
    { tableName: 'follows', updatedAt: false },
  );

  Follow.associate = (db) => {
    Follow.belongsTo(db.User, { foreignKey: 'followerId', as: 'follower' });
    Follow.belongsTo(db.User, { foreignKey: 'followeeId', as: 'followee' });
  };

  return Follow;
};
