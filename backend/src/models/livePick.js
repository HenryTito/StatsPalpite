'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Palpite ao vivo (RF51): quem marca o próximo gol. Um por pessoa e partida. */
  const LivePick = sequelize.define(
    'LivePick',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      matchId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      pick: { type: DataTypes.ENUM('home', 'away', 'none'), allowNull: false },
      minute: { type: DataTypes.INTEGER, allowNull: true },
    },
    { tableName: 'live_picks' },
  );

  LivePick.associate = (db) => {
    LivePick.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
    LivePick.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return LivePick;
};
