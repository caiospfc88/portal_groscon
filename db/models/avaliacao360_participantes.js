"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Avaliacao360Participantes extends Model {
    static associate(models) {
      models.avaliacao360_participantes.belongsTo(models.usuarios, {
        foreignKey: "usuario_id",
        as: "usuario",
      });
    }
  }

  Avaliacao360Participantes.init(
    {
      usuario_id: DataTypes.INTEGER,
      ativo: DataTypes.BOOLEAN,
      passivo: DataTypes.BOOLEAN,
      resumo_geral: DataTypes.TEXT("long"),
      resumo_atualizado_em: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: "avaliacao360_participantes",
      tableName: "avaliacao360_participantes",
    },
  );

  return Avaliacao360Participantes;
};
