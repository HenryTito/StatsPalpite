'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Preferências de alerta, sons e não perturbe (RF20, RF78, RF82). */
  const NotificationPreference = sequelize.define(
    'NotificationPreference',
    {
      userId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      types: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      sounds: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      dndUntil: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'notification_preferences' },
  );

  NotificationPreference.associate = (db) => {
    NotificationPreference.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return NotificationPreference;
};
