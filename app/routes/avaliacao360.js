const { verifyJWT } = require("../utils/auth");

module.exports = function (application) {
  // === ROTAS DO AVALIADOR / COLABORADOR ===
  application.get(
    "/avaliacao360/meus-avaliados",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.listarMeusAvaliados(req, res);
    },
  );

  application.post("/avaliacao360/avaliar", verifyJWT, function (req, res) {
    application.app.controllers.avaliacao360.registrarAvaliacao(req, res);
  });

  application.get("/avaliacao360/minha-media", verifyJWT, function (req, res) {
    application.app.controllers.avaliacao360.obterMinhaMedia(req, res);
  });

  application.get(
    "/avaliacao360/meus-resultados",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.obterMeusResultados(req, res);
    },
  );

  // === ROTAS ADMINISTRATIVAS ===
  application.get(
    "/avaliacao360/admin/participantes",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.listarParticipantes(req, res);
    },
  );

  application.put(
    "/avaliacao360/admin/participantes",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.salvarParticipantes(req, res);
    },
  );

  application.get(
    "/avaliacao360/admin/resultados",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.listarResultadosResumo(req, res);
    },
  );

  application.get(
    "/avaliacao360/admin/resultados/:avaliadoId",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.detalharResultadosAvaliado(
        req,
        res,
      );
    },
  );

  application.put(
    "/avaliacao360/admin/resumo/:avaliadoId",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.salvarResumoAvaliado(req, res);
    },
  );

  application.post(
    "/avaliacao360/admin/resumo-ia/:avaliadoId",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.gerarResumoComOpenAI(req, res);
    },
  );

  application.put(
    "/avaliacao360/admin/ciclo/publicacao",
    verifyJWT,
    function (req, res) {
      application.app.controllers.avaliacao360.alterarPublicacaoCiclo(req, res);
    },
  );
};
