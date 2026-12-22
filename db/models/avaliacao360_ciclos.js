"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Avaliacao360Ciclos extends Model {
    static associate(models) {
      models.avaliacao360_ciclos.belongsTo(models.usuarios, {
        foreignKey: "publicado_por_id",
        as: "publicadoPor",
      });
    }
  }

  Avaliacao360Ciclos.init(
    {
      ciclo: {
        type: DataTypes.STRING(20),
        allowNull: false,
        unique: true,
      },
      publicado: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      publicado_em: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      publicado_por_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
    },
    {
      sequelize,
      modelName: "avaliacao360_ciclos",
      tableName: "avaliacao360_ciclos",
    },
  );

  return Avaliacao360Ciclos;
};
