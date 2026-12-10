"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("avaliacao360_participantes", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      usuario_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      ativo: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment: "Quando true, o usuário pode avaliar outros colegas",
      },
      passivo: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        comment:
          "Quando true, o usuário será avaliado pelos participantes ativos",
      },
      resumo_geral: {
        type: Sequelize.TEXT("long"),
        allowNull: true,
        comment: "Resumo consolidado (manual ou gerado pela OpenAI)",
      },
      resumo_atualizado_em: {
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
    await queryInterface.dropTable("avaliacao360_participantes");
  },
};
