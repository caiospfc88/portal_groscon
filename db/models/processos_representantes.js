"use strict";
const { Model } = require("sequelize");

module.exports = (sequelize, DataTypes) => {
  class ProcessosRepresentantes extends Model {
    static associate(models) {
      models.processos_representantes.belongsTo(models.usuarios, {
        foreignKey: "usuario_criador_id",
        as: "criador",
      });

      models.processos_representantes.belongsTo(models.usuarios, {
        foreignKey: "responsavel_atual_id",
        as: "responsavelAtual",
      });

      models.processos_representantes.hasMany(
        models.processo_representante_documentos,
        {
          foreignKey: "processo_id",
          as: "documentos",
        },
      );

      models.processos_representantes.hasMany(
        models.processo_representante_historicos,
        {
          foreignKey: "processo_id",
          as: "historicos",
        },
      );
    }
  }

  ProcessosRepresentantes.init(
    {
      protocolo: DataTypes.STRING,
      representante_nome: DataTypes.STRING,
      razao_social: DataTypes.STRING,
      documento: DataTypes.STRING,
      email_representante: DataTypes.STRING,
      telefone_representante: DataTypes.STRING,
      etapa_atual: DataTypes.INTEGER,
      usuario_criador_id: DataTypes.INTEGER,
      responsavel_atual_id: DataTypes.INTEGER,
      responsavel_atual_nome: DataTypes.STRING,
      responsavel_atual_email: DataTypes.STRING,
      em_pendencia: DataTypes.BOOLEAN,
      motivo_pendencia: DataTypes.TEXT,
      zapsign_status: DataTypes.STRING,
      zapsign_doc_token: DataTypes.STRING,
      zapsign_sign_url: DataTypes.TEXT,
      zapsign_signed_file_url: DataTypes.TEXT,
      zapsign_documento_id: DataTypes.INTEGER,
      zapsign_enviar_email: DataTypes.BOOLEAN,
      zapsign_enviar_whatsapp: DataTypes.BOOLEAN,
      zapsign_enviado_em: DataTypes.DATE,
      zapsign_assinado_em: DataTypes.DATE,
    },
    {
      sequelize,
      modelName: "processos_representantes",
      tableName: "processos_representantes",
    },
  );

  return ProcessosRepresentantes;
};
