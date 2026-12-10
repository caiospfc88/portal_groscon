"use strict";

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable("avaliacao360_respostas", {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER,
      },
      ciclo: {
        type: Sequelize.STRING(30),
        allowNull: false,
        defaultValue: "2026",
      },
      avaliador_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      avaliado_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: {
          model: "usuarios",
          key: "id",
        },
        onUpdate: "CASCADE",
        onDelete: "CASCADE",
      },
      nota_1: { type: Sequelize.INTEGER, allowNull: false },
      comentario_1: { type: Sequelize.TEXT, allowNull: false },
      nota_2: { type: Sequelize.INTEGER, allowNull: false },
      comentario_2: { type: Sequelize.TEXT, allowNull: false },
      nota_3: { type: Sequelize.INTEGER, allowNull: false },
      comentario_3: { type: Sequelize.TEXT, allowNull: false },
      nota_4: { type: Sequelize.INTEGER, allowNull: false },
      comentario_4: { type: Sequelize.TEXT, allowNull: false },
      nota_5: { type: Sequelize.INTEGER, allowNull: false },
      comentario_5: { type: Sequelize.TEXT, allowNull: false },
      nota_6: { type: Sequelize.INTEGER, allowNull: false },
      comentario_6: { type: Sequelize.TEXT, allowNull: false },
      nota_7: { type: Sequelize.INTEGER, allowNull: false },
      comentario_7: { type: Sequelize.TEXT, allowNull: false },
      opiniao_geral: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      media_notas: {
        type: Sequelize.DECIMAL(4, 2),
        allowNull: false,
        defaultValue: 0,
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
      "avaliacao360_respostas",
      ["ciclo", "avaliador_id", "avaliado_id"],
      {
        unique: true,
        name: "uq_avaliacao360_ciclo_avaliador_avaliado",
      },
    );
  },

  async down(queryInterface) {
    await queryInterface.dropTable("avaliacao360_respostas");
  },
};
