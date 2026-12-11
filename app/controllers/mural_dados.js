const models = require("../../db/models");
const { Op } = require("sequelize");

module.exports.listarDadosMural = async function (req, res) {
  var dados = await models.mural_dados.findAll();
  res.send(dados);
};

module.exports.listarDadosMuralAnualSemestre1 = async function (req, res) {
  var dados = await models.mural_dados.findAll({
    where: { ano: req.query.ano, mes: { [Op.lte]: 6 } },
  });
  res.send(dados);
};

module.exports.listarDadosMuralAnualSemestre2 = async function (req, res) {
  var dados = await models.mural_dados.findAll({
    where: { ano: req.query.ano, mes: { [Op.gt]: 6 } },
  });
  res.send(dados);
};

module.exports.consultarDadosMural = async function (req, res) {
  var dados = await models.mural_dados.findOne({
    where: { id: req.query.id },
  });
  res.send(dados);
};

module.exports.cadastrarDadosMural = async function (req, res) {
  var dados = await models.mural_dados.create({
    ano: req.body.ano,
    mes: req.body.mes,
    valor: req.body.valor,
    id_mural_descricao: req.body.id_mural_descricao,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  res.json({ Dados: dados, Msg: "Cadastrada com sucesso!" });
};
module.exports.alterarDadosMural = async function (req, res) {
  var dados = await models.mural_dados.findOne({ where: req.body.id });
  dados.update(req.body);
  res.json({ Dados: dados, Msg: "Atualizado com sucesso!" });
};
module.exports.excluirDadosMural = async function (req, res) {
  var dados = await models.mural_dados.findOne({ where: req.body.id });
  dados.destroy();
  res.json({ Dados: dados, Msg: "Excluido com sucesso!" });
};

module.exports.filtrarDadosMural = async function (req, res) {
  try {
    const { anos, meses, id_mural_descricao } = req.body;

    if (!Array.isArray(anos) || !Array.isArray(meses) || !id_mural_descricao) {
      return res.status(400).json({ Msg: "Parâmetros inválidos." });
    }

    const dados = await models.mural_dados.findAll({
      attributes: ["ano", "mes", "valor"],
      where: {
        ano: { [Op.in]: anos },
        mes: { [Op.in]: meses },
        id_mural_descricao: id_mural_descricao,
      },
    });

    res.json(dados);
  } catch (error) {
    console.error("Erro ao buscar mural_dados:", error);
    res.status(500).json({ Msg: "Erro interno no servidor." });
  }
};

module.exports.listarAnosMural = async function (req, res) {
  try {
    const rows = await models.mural_dados.findAll({
      attributes: ["ano"],
      group: ["ano"],
      order: [["ano", "ASC"]],
      raw: true,
    });

    const anos = rows
      .map((r) => Number(r.ano))
      .filter((a) => !Number.isNaN(a) && a > 0);

    return res.json(anos);
  } catch (error) {
    console.error("Erro ao listar anos do mural:", error);
    return res.status(500).json({ Msg: "Erro ao listar anos do mural." });
  }
};

module.exports.criarAnoMural = async function (req, res) {
  const transaction = await models.sequelize.transaction();
  try {
    // 1. Descobre o último ano já existente no banco
    const maxAnoBanco = await models.mural_dados.max("ano", { transaction });
    const anoBase = Number(maxAnoBanco) || new Date().getFullYear();

    // Se o front enviar um ano específico, usa ele; senão, gera sempre o próximo ano
    const anoNovo = req.body?.ano ? Number(req.body.ano) : anoBase + 1;

    if (Number.isNaN(anoNovo) || anoNovo < 2000 || anoNovo > 2100) {
      await transaction.rollback();
      return res.status(400).json({ Msg: "Ano inválido para criação." });
    }

    // 2. Busca todos os indicadores cadastrados em mural_descricao
    let descricoes = await models.mural_descricao.findAll({
      attributes: ["id"],
      order: [["id", "ASC"]],
      raw: true,
      transaction,
    });

    // Fallback caso a busca direta em mural_descricao venha vazia
    if (!descricoes || descricoes.length === 0) {
      const distinctIds = await models.mural_dados.findAll({
        attributes: ["id_mural_descricao"],
        group: ["id_mural_descricao"],
        raw: true,
        transaction,
      });
      descricoes = distinctIds.map((d) => ({ id: d.id_mural_descricao }));
    }

    if (descricoes.length === 0) {
      await transaction.rollback();
      return res.status(400).json({
        Msg: "Nenhum indicador encontrado em mural_descricao para gerar o ano.",
      });
    }

    // 3. Verifica registros já existentes neste ano para evitar duplicação
    const existentes = await models.mural_dados.findAll({
      attributes: ["mes", "id_mural_descricao"],
      where: { ano: anoNovo },
      raw: true,
      transaction,
    });

    const chavesExistentes = new Set(
      existentes.map((e) => `${e.mes}-${e.id_mural_descricao}`),
    );

    const agora = new Date();
    const registrosParaCriar = [];

    for (const desc of descricoes) {
      for (let mes = 1; mes <= 12; mes++) {
        const chave = `${mes}-${desc.id}`;
        if (!chavesExistentes.has(chave)) {
          registrosParaCriar.push({
            ano: anoNovo,
            mes,
            valor: 0,
            id_mural_descricao: desc.id,
            createdAt: agora,
            updatedAt: agora,
          });
        }
      }
    }

    if (registrosParaCriar.length === 0) {
      await transaction.rollback();
      return res.status(409).json({
        Msg: `O ano ${anoNovo} já possui todos os registros cadastrados.`,
      });
    }

    await models.mural_dados.bulkCreate(registrosParaCriar, { transaction });
    await transaction.commit();

    return res.status(201).json({
      ano: anoNovo,
      totalRegistrosCriados: registrosParaCriar.length,
      Msg: `Ano ${anoNovo} criado com sucesso com valores zerados!`,
    });
  } catch (error) {
    await transaction.rollback();
    console.error("Erro ao criar ano no mural:", error);
    return res.status(500).json({ Msg: "Erro ao criar novo ano no mural." });
  }
};
