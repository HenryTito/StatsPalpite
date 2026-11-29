'use strict';

module.exports = (sequelize, DataTypes) => {
  /**
   * Tempo por tela agregado por dia (RF64). Não há coluna de usuário de
   * propósito: o relatório é anônimo por construção.
   */
  const ScreenTimeReport = sequelize.define(
    'ScreenTimeReport',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      day: { type: DataTypes.DATEONLY, allowNull: false },
      screen: { type: DataTypes.STRING(60), allowNull: false },
      seconds: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
      visits: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    },
    { tableName: 'screen_time_reports' },
  );

  return ScreenTimeReport;
};
