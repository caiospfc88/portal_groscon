"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class ProcessoRepresentanteHistoricos extends Model {
    static associate(models) {
      models.processo_representante_historicos.belongsTo(
        models.processos_representantes,
        {
          foreignKey: "processo_id",
          as: "processo",
        },
      );

      models.processo_representante_historicos.belongsTo(models.usuarios, {
        foreignKey: "usuario_id",
        as: "usuario",
      });

      models.processo_representante_historicos.belongsTo(models.usuarios, {
        foreignKey: "destinatario_id",
        as: "destinatario",
      });
    }
  }

  ProcessoRepresentanteHistoricos.init(
    {
      processo_id: DataTypes.INTEGER,
      usuario_id: DataTypes.INTEGER,
      destinatario_id: DataTypes.INTEGER,
      destinatario_nome: DataTypes.STRING,
      destinatario_email: DataTypes.STRING,
      etapa_de: DataTypes.INTEGER,
      etapa_para: DataTypes.INTEGER,
      acao: DataTypes.STRING,
      email_enviado: DataTypes.BOOLEAN,
      qtd_anexos: DataTypes.INTEGER,
      observacao: DataTypes.TEXT,
    },
    {
      sequelize,
      modelName: "processo_representante_historicos",
      tableName: "processo_representante_historicos",
    },
  );

  return ProcessoRepresentanteHistoricos;
};
