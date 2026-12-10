"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Avaliacao360Resumos extends Model {
    static associate(models) {
      models.avaliacao360_resumos.belongsTo(models.usuarios, {
        foreignKey: "usuario_id",
        as: "usuario",
      });
    }
  }

  Avaliacao360Resumos.init(
    {
      ciclo: DataTypes.STRING,
      usuario_id: DataTypes.INTEGER,
      resumo_geral: DataTypes.TEXT("long"),
    },
    {
      sequelize,
      modelName: "avaliacao360_resumos",
      tableName: "avaliacao360_resumos",
    },
  );

  return Avaliacao360Resumos;
};
