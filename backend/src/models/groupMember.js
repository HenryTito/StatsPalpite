'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Participação num grupo. A data de entrada marca o início do ranking do grupo. */
  const GroupMember = sequelize.define(
    'GroupMember',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      groupId: { type: DataTypes.UUID, allowNull: false },
      userId: { type: DataTypes.UUID, allowNull: false },
      role: { type: DataTypes.ENUM('owner', 'member'), allowNull: false, defaultValue: 'member' },
    },
    { tableName: 'group_members' },
  );

  GroupMember.associate = (db) => {
    GroupMember.belongsTo(db.Group, { foreignKey: 'groupId', as: 'group' });
    GroupMember.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
  };

  return GroupMember;
};
