"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("avaliacao360_resumos", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      ciclo: {
        type: Sequelize.STRING(30),
        allowNull: false,
      },
      usuario_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      resumo_geral: {
        type: Sequelize.TEXT("long"),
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

    await queryInterface.addIndex(
      "avaliacao360_resumos",
      ["ciclo", "usuario_id"],
      {
        unique: true,
        name: "uq_avaliacao360_resumo_ciclo_usuario",
      },
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("avaliacao360_resumos");
  },
};
