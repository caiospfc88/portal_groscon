"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class Avaliacao360Respostas extends Model {
    static associate(models) {
      models.avaliacao360_respostas.belongsTo(models.usuarios, {
        foreignKey: "avaliador_id",
        as: "avaliador",
      });
      models.avaliacao360_respostas.belongsTo(models.usuarios, {
        foreignKey: "avaliado_id",
        as: "avaliado",
      });
    }
  }

  Avaliacao360Respostas.init(
    {
      ciclo: DataTypes.STRING,
      avaliador_id: DataTypes.INTEGER,
      avaliado_id: DataTypes.INTEGER,
      nota_1: DataTypes.INTEGER,
      comentario_1: DataTypes.TEXT,
      nota_2: DataTypes.INTEGER,
      comentario_2: DataTypes.TEXT,
      nota_3: DataTypes.INTEGER,
      comentario_3: DataTypes.TEXT,
      nota_4: DataTypes.INTEGER,
      comentario_4: DataTypes.TEXT,
      nota_5: DataTypes.INTEGER,
      comentario_5: DataTypes.TEXT,
      nota_6: DataTypes.INTEGER,
      comentario_6: DataTypes.TEXT,
      nota_7: DataTypes.INTEGER,
      comentario_7: DataTypes.TEXT,
      opiniao_geral: DataTypes.TEXT,
      media_notas: DataTypes.DECIMAL(4, 2),
    },
    {
      sequelize,
      modelName: "avaliacao360_respostas",
      tableName: "avaliacao360_respostas",
    },
  );

  return Avaliacao360Respostas;
};
