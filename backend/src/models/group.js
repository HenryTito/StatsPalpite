'use strict';

module.exports = (sequelize, DataTypes) => {
  /** Grupo privado (RF23): entra-se só pelo código de convite. */
  const Group = sequelize.define(
    'Group',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      name: { type: DataTypes.STRING(40), allowNull: false },
      ownerId: { type: DataTypes.UUID, allowNull: false },
      inviteCode: { type: DataTypes.STRING(8), allowNull: false, unique: true },
    },
    { tableName: 'groups' },
  );

  Group.associate = (db) => {
    Group.belongsTo(db.User, { foreignKey: 'ownerId', as: 'owner' });
    Group.hasMany(db.GroupMember, { foreignKey: 'groupId', as: 'members' });
  };

  return Group;
};
