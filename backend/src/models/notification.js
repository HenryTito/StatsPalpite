'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Uma notificação da caixa do usuário (B067). */
  const Notification = sequelize.define(
    'Notification',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      matchId: { type: DataTypes.UUID, allowNull: true },
      type: {
        type: DataTypes.ENUM(
          'kickoff',
          'reminder',
          'score',
          'schedule',
          'probability',
          'team_match',
          'test',
        ),
        allowNull: false,
      },
      title: { type: DataTypes.STRING(140), allowNull: false },
      body: { type: DataTypes.STRING(500), allowNull: false },
      data: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
      dedupeKey: { type: DataTypes.STRING(200), allowNull: false },
      delivery: {
        type: DataTypes.ENUM('sent', 'suppressed', 'no_device', 'failed'),
        allowNull: false,
      },
      readAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'notifications' },
  );

  Notification.associate = (db) => {
    Notification.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    Notification.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return Notification;
};
