'use strict';

module.exports = (sequelize, DataTypes) => {
  /**
   * Recompensa concedida pelo motor de regras (B081): uma conquista (RF19) ou o
   * bônus do desafio diário (RF61). Única por (usuário, regra, período).
   */
  const UserReward = sequelize.define(
    'UserReward',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      ruleCode: { type: DataTypes.STRING(60), allowNull: false },
      periodKey: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'once' },
      points: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      matchId: { type: DataTypes.UUID, allowNull: true },
    },
    { tableName: 'user_rewards', updatedAt: false },
  );

  UserReward.associate = (db) => {
    UserReward.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    UserReward.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return UserReward;
};
