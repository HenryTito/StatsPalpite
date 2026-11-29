'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Item sincronizado entre dispositivos (RF21), resolvido por timestamp. */
  const SyncItem = sequelize.define(
    'SyncItem',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      namespace: { type: DataTypes.STRING(40), allowNull: false },
      itemKey: { type: DataTypes.STRING(120), allowNull: false },
      value: { type: DataTypes.JSONB, allowNull: true },
      deleted: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      clientUpdatedAt: { type: DataTypes.DATE, allowNull: false },
      serverUpdatedAt: { type: DataTypes.DATE, allowNull: false },
    },
    { tableName: 'sync_items', timestamps: false },
  );

  SyncItem.associate = (db) => {
    SyncItem.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return SyncItem;
};
