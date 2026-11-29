'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Inscrição no relatório semanal por e-mail (RF40). */
  const WeeklyReportSubscription = sequelize.define(
    'WeeklyReportSubscription',
    {
      userId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      lastSentAt: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: 'weekly_report_subscriptions' },
  );

  WeeklyReportSubscription.associate = (db) => {
    WeeklyReportSubscription.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return WeeklyReportSubscription;
};
