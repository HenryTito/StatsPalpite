'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Aparelho que recebe push (B067). */
  const DeviceToken = sequelize.define(
    'DeviceToken',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      token: { type: DataTypes.STRING(4096), allowNull: false, unique: true },
      provider: { type: DataTypes.ENUM('fcm', 'expo'), allowNull: false, defaultValue: 'fcm' },
      platform: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'android' },
      lastSeenAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    },
    { tableName: 'device_tokens' },
  );

  DeviceToken.associate = (db) => {
    DeviceToken.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return DeviceToken;
};
