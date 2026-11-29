'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Time na lista de observação (RF69). */
  const WatchedTeam = sequelize.define(
    'WatchedTeam',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      teamId: { type: DataTypes.UUID, allowNull: false },
    },
    { tableName: 'watched_teams' },
  );

  WatchedTeam.associate = (db) => {
    WatchedTeam.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    WatchedTeam.belongsTo(db.Team, { foreignKey: 'teamId', as: 'team' });
  };

  return WatchedTeam;
};
