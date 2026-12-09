const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

module.exports = {
  local: {
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_BASE,
    host: process.env.DB_HOST,
    dialect: "mysql",
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: console.log,
  },
  development: {
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_BASE,
    host: process.env.DB_HOST,
    dialect: "mysql",
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: console.log,
  },
  test: {
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_BASE,
    host: process.env.DB_HOST,
    dialect: "mysql",
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: console.log,
  },
  production: {
    username: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_BASE,
    host: process.env.DB_HOST,
    dialect: "mysql",
    dialectOptions: {
      allowPublicKeyRetrieval: true,
    },
    logging: console.log,
  },
};
