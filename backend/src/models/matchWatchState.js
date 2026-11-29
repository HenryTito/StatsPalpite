'use strict';

module.exports = (sequelize, DataTypes) => {
  /**
   * Estado de uma partida na última passada do motor de notificações. A
   * diferença para o estado atual é o que vira alerta de placar (RF20),
   * horário (RF29) e probabilidade (RF57).
   */
  const MatchWatchState = sequelize.define(
    'MatchWatchState',
    {
      matchId: { type: DataTypes.UUID, allowNull: false, primaryKey: true },
      kickoffAt: { type: DataTypes.DATE, allowNull: false },
      status: { type: DataTypes.STRING(20), allowNull: false },
      homeGoals: { type: DataTypes.INTEGER, allowNull: true },
      awayGoals: { type: DataTypes.INTEGER, allowNull: true },
      probHome: { type: DataTypes.INTEGER, allowNull: true },
      probDraw: { type: DataTypes.INTEGER, allowNull: true },
      probAway: { type: DataTypes.INTEGER, allowNull: true },
    },
    { tableName: 'match_watch_states' },
  );

  return MatchWatchState;
};
