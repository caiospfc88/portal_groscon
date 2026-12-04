"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("processo_representante_historicos", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      processo_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "processos_representantes",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      usuario_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      destinatario_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      destinatario_nome: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      destinatario_email: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      etapa_de: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      etapa_para: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      acao: {
        type: Sequelize.STRING(30),
        allowNull: false,
      },
      email_enviado: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      qtd_anexos: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      observacao: {
        type: Sequelize.TEXT,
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
    await queryInterface.dropTable("processo_representante_historicos");
  },
};
