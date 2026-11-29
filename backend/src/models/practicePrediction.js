'use strict';

module.exports = (sequelize, DataTypes) => {
  /**
   * Palpite do modo prática (RF79), em partida já encerrada. Vive numa tabela
   * própria justamente para não tocar users.points, o ranking nem o orçamento.
   */
  const PracticePrediction = sequelize.define(
    'PracticePrediction',
    {
      id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
      userId: { type: DataTypes.UUID, allowNull: false },
      matchId: { type: DataTypes.UUID, allowNull: false },
      choice: {
        type: DataTypes.STRING(5),
        allowNull: false,
        validate: { isIn: [['home', 'draw', 'away']] },
      },
      predictedHomeGoals: { type: DataTypes.INTEGER, allowNull: true },
      predictedAwayGoals: { type: DataTypes.INTEGER, allowNull: true },
      status: { type: DataTypes.STRING(5), allowNull: false, validate: { isIn: [['won', 'lost']] } },
      pointsAwarded: { type: DataTypes.INTEGER, allowNull: false },
    },
    { tableName: 'practice_predictions', updatedAt: false },
  );

  PracticePrediction.associate = (db) => {
    PracticePrediction.belongsTo(db.User, { foreignKey: 'userId', as: 'user' });
    PracticePrediction.belongsTo(db.Match, { foreignKey: 'matchId', as: 'match' });
  };

  return PracticePrediction;
};
