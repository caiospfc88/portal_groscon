"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("processos_representantes", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      protocolo: {
        type: Sequelize.STRING(30),
        allowNull: false,
        unique: true,
      },
      representante_nome: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      razao_social: {
        type: Sequelize.STRING(180),
        allowNull: true,
      },
      documento: {
        type: Sequelize.STRING(30),
        allowNull: false,
      },
      email_representante: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      telefone_representante: {
        type: Sequelize.STRING(30),
        allowNull: true,
      },
      etapa_atual: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 2,
      },
      usuario_criador_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      responsavel_atual_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      responsavel_atual_nome: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      responsavel_atual_email: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      em_pendencia: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      motivo_pendencia: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      zapsign_status: {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: "NAO_ENVIADO",
      },
      zapsign_doc_token: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      zapsign_sign_url: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      zapsign_signed_file_url: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      zapsign_documento_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      zapsign_enviar_email: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      zapsign_enviar_whatsapp: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
      zapsign_enviado_em: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      zapsign_assinado_em: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE,
      },
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable("processos_representantes");
  },
};
