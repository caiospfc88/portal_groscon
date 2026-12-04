const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { verifyJWT } = require("../utils/auth");

const uploadDir = path.resolve(
  __dirname,
  "../../uploads/processos_representantes",
);

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname);
    const base = path
      .basename(file.originalname, ext)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9_-]/g, "_");
    cb(null, `${Date.now()}_${Math.round(Math.random() * 1e4)}_${base}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB por arquivo
    files: 15,
  },
});

module.exports = function (application) {
  application.get("/processos-representantes", verifyJWT, function (req, res) {
    application.app.controllers.processosRepresentantes.listarProcessos(
      req,
      res,
    );
  });

  application.get(
    "/processos-representantes/:id",
    verifyJWT,
    function (req, res) {
      application.app.controllers.processosRepresentantes.buscarPorId(req, res);
    },
  );

  application.post(
    "/processos-representantes",
    verifyJWT,
    upload.array("anexos", 15),
    function (req, res) {
      application.app.controllers.processosRepresentantes.criarProcesso(
        req,
        res,
      );
    },
  );

  application.post(
    "/processos-representantes/:id/avancar",
    verifyJWT,
    upload.array("anexos", 15),
    function (req, res) {
      application.app.controllers.processosRepresentantes.avancarEtapa(
        req,
        res,
      );
    },
  );

  application.post(
    "/processos-representantes/:id/devolver",
    verifyJWT,
    function (req, res) {
      application.app.controllers.processosRepresentantes.devolverEtapa(
        req,
        res,
      );
    },
  );

  application.post(
    "/processos-representantes/:id/zapsign",
    verifyJWT,
    function (req, res) {
      application.app.controllers.processosRepresentantes.enviarParaZapSign(
        req,
        res,
      );
    },
  );

  application.get(
    "/processos-representantes/:id/zapsign/status",
    verifyJWT,
    function (req, res) {
      application.app.controllers.processosRepresentantes.consultarStatusZapSign(
        req,
        res,
      );
    },
  );

  application.get(
    "/processos-representantes/documentos/:docId/download",
    verifyJWT,
    function (req, res) {
      application.app.controllers.processosRepresentantes.baixarDocumento(
        req,
        res,
      );
    },
  );

  // Webhook público chamado pela ZapSign quando o representante assina
  application.post("/webhooks/zapsign", function (req, res) {
    application.app.controllers.processosRepresentantes.webhookZapSign(
      req,
      res,
    );
  });
};
