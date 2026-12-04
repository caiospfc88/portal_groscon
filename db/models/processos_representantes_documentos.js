"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class ProcessoRepresentanteDocumentos extends Model {
    static associate(models) {
      models.processo_representante_documentos.belongsTo(
        models.processos_representantes,
        {
          foreignKey: "processo_id",
          as: "processo",
        },
      );

      models.processo_representante_documentos.belongsTo(models.usuarios, {
        foreignKey: "usuario_envio_id",
        as: "usuarioEnvio",
      });
    }
  }

  ProcessoRepresentanteDocumentos.init(
    {
      processo_id: DataTypes.INTEGER,
      usuario_envio_id: DataTypes.INTEGER,
      nome_original: DataTypes.STRING,
      nome_arquivo_disco: DataTypes.STRING,
      caminho_arquivo: DataTypes.STRING,
      mimetype: DataTypes.STRING,
      tamanho: DataTypes.INTEGER,
      etapa_origem: DataTypes.INTEGER,
      categoria: DataTypes.STRING,
    },
    {
      sequelize,
      modelName: "processo_representante_documentos",
      tableName: "processo_representante_documentos",
    },
  );

  return ProcessoRepresentanteDocumentos;
};
