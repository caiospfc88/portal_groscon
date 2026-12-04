"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("processo_representante_documentos", {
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
      usuario_envio_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "SET NULL",
      },
      nome_original: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      nome_arquivo_disco: {
        type: Sequelize.STRING(255),
        allowNull: false,
      },
      caminho_arquivo: {
        type: Sequelize.STRING(500),
        allowNull: false,
      },
      mimetype: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      tamanho: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      etapa_origem: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 1,
      },
      categoria: {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: "DOCUMENTACAO",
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
    await queryInterface.dropTable("processo_representante_documentos");
  },
};
