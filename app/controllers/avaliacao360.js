// app/controllers/avaliacao360.js
const models = require("../../db/models");
const axios = require("axios");
require("dotenv").config();

const sequelize = models.sequelize;
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-6.2-sol";

const TOPICOS_360 = [
  {
    numero: 1,
    titulo: "Capacidade de resolver problemas sem simplesmente transferi-los.",
  },
  {
    numero: 2,
    titulo: "Responsabilidade pela qualidade das informações.",
  },
  {
    numero: 3,
    titulo: "Integração e cooperação entre departamentos.",
  },
  {
    numero: 4,
    titulo: "Comprometimento sem necessidade de cobranças constantes.",
  },
  {
    numero: 5,
    titulo: "Maturidade para reconhecer erros e receber feedbacks.",
  },
  {
    numero: 6,
    titulo: "Capacidade de identificar riscos e antecipar problemas.",
  },
  {
    numero: 7,
    titulo:
      "Preocupação com os resultados da empresa, e não apenas com as próprias tarefas.",
  },
];

// Retorna o ciclo semestral atual no formato "YYYY-1" ou "YYYY-2"
function getCicloAtual() {
  if (process.env.AVALIACAO360_CICLO) {
    return process.env.AVALIACAO360_CICLO;
  }
  const agora = new Date();
  const ano = agora.getFullYear();
  const semestre = agora.getMonth() < 6 ? 1 : 2;
  return `${ano}-${semestre}`;
}

function getCicloFromReq(req) {
  const raw = req.query?.ciclo || req.body?.ciclo;
  return raw && String(raw).trim() ? String(raw).trim() : getCicloAtual();
}

function gerarCiclosBase() {
  const agora = new Date();
  const anoAtual = agora.getFullYear();
  const semAtual = agora.getMonth() < 6 ? 1 : 2;

  const lista = [];
  for (let ano = 2026; ano <= anoAtual + 1; ano++) {
    for (let sem = 1; sem <= 2; sem++) {
      if (ano === 2026 && sem === 1) continue;
      if (ano === anoAtual + 1 && sem > semAtual) continue;
      lista.push(`${ano}-${sem}`);
    }
  }
  return lista;
}

function getUserIdFromReq(req) {
  const raw =
    (req.user && req.user.id) ||
    req.userId ||
    req.headers["x-user-id"] ||
    req.query?.usuarioId ||
    req.body?.usuarioId ||
    null;
  return raw ? Number(raw) : null;
}

async function verificarAdmin(req, res) {
  const userId = getUserIdFromReq(req);
  if (!userId) {
    res.status(401).json({ error: "Usuário não autenticado." });
    return null;
  }

  const user = await models.usuarios.findByPk(userId, {
    attributes: ["id", "nome", "acesso"],
  });

  if (!user || String(user.acesso || "").toLowerCase() !== "administrador") {
    res.status(403).json({
      error: "Acesso restrito a administradores.",
    });
    return null;
  }

  return user;
}

async function salvarResumoPorCiclo(ciclo, usuarioId, textoResumo) {
  const existente = await models.avaliacao360_resumos.findOne({
    where: { ciclo, usuario_id: usuarioId },
  });

  if (existente) {
    await existente.update({ resumo_geral: textoResumo });
    return existente;
  }

  return models.avaliacao360_resumos.create({
    ciclo,
    usuario_id: usuarioId,
    resumo_geral: textoResumo,
  });
}

async function obterStatusCiclo(ciclo) {
  const registro = await models.avaliacao360_ciclos.findOne({
    where: { ciclo },
    include: [
      {
        model: models.usuarios,
        as: "publicadoPor",
        attributes: ["id", "nome", "sobrenome"],
        required: false,
      },
    ],
  });

  if (!registro) {
    return {
      ciclo,
      publicado: false,
      publicadoEm: null,
      publicadoPor: null,
    };
  }

  const nomePublicador = registro.publicadoPor
    ? `${registro.publicadoPor.nome} ${registro.publicadoPor.sobrenome || ""}`.trim()
    : null;

  return {
    ciclo,
    publicado: Boolean(registro.publicado),
    publicadoEm: registro.publicado_em || null,
    publicadoPor: nomePublicador,
  };
}

// ====================================================================
// 1. USUÁRIO: LISTAR COLEGAS PASSIVOS QUE ELE DEVE AVALIAR NO SEMESTRE
// ====================================================================
module.exports.listarMeusAvaliados = async function (req, res) {
  try {
    const userId = getUserIdFromReq(req);
    if (!userId) {
      return res.status(401).json({ error: "Usuário não identificado." });
    }

    const cicloAtual = getCicloAtual();

    const minhaConfig = await models.avaliacao360_participantes.findOne({
      where: { usuario_id: userId },
    });

    const souAtivo = Boolean(minhaConfig && minhaConfig.ativo);

    if (!souAtivo) {
      return res.json({
        ciclo: cicloAtual,
        ativo: false,
        totalParaAvaliar: 0,
        totalConcluidas: 0,
        avaliados: [],
      });
    }

    const passivos = await models.avaliacao360_participantes.findAll({
      where: { passivo: true },
      include: [
        {
          model: models.usuarios,
          as: "usuario",
          attributes: ["id", "nome", "sobrenome", "email", "acesso"],
        },
      ],
    });

    const minhasRespostas = await models.avaliacao360_respostas.findAll({
      where: {
        ciclo: cicloAtual,
        avaliador_id: userId,
      },
      attributes: ["avaliado_id", "createdAt"],
    });

    const mapaJaAvaliados = new Map();
    minhasRespostas.forEach((r) => {
      mapaJaAvaliados.set(Number(r.avaliado_id), r.createdAt);
    });

    const avaliados = passivos
      .filter(
        (p) =>
          p.usuario &&
          Number(p.usuario.id) !== userId &&
          String(p.usuario.acesso || "").toLowerCase() !== "bloqueado",
      )
      .map((p) => {
        const avaliadoEm = mapaJaAvaliados.get(Number(p.usuario.id)) || null;
        return {
          id: p.usuario.id,
          nome: p.usuario.nome,
          sobrenome: p.usuario.sobrenome || "",
          email: p.usuario.email || "",
          jaAvaliado: Boolean(avaliadoEm),
          avaliadoEm,
        };
      })
      .sort((a, b) => {
        if (a.jaAvaliado !== b.jaAvaliado) return a.jaAvaliado ? 1 : -1;
        return a.nome.localeCompare(b.nome, "pt-BR");
      });

    const totalConcluidas = avaliados.filter((a) => a.jaAvaliado).length;

    return res.json({
      ciclo: cicloAtual,
      ativo: true,
      totalParaAvaliar: avaliados.length,
      totalConcluidas,
      avaliados,
    });
  } catch (err) {
    console.error("Erro listarMeusAvaliados:", err);
    return res
      .status(500)
      .json({ error: "Erro ao carregar lista de avaliação 360." });
  }
};

// ====================================================================
// 2. USUÁRIO: REGISTRAR AVALIAÇÃO ANÔNIMA NO SEMESTRE ATUAL
// ====================================================================
module.exports.registrarAvaliacao = async function (req, res) {
  try {
    const avaliadorId = getUserIdFromReq(req);
    if (!avaliadorId) {
      return res.status(401).json({ error: "Usuário não autenticado." });
    }

    const cicloAtual = getCicloAtual();
    const { avaliadoId, itens, opiniaoGeral } = req.body;
    const avaliadoIdNum = Number(avaliadoId);

    if (!avaliadoIdNum) {
      return res.status(400).json({ error: "Avaliado não informado." });
    }

    if (avaliadoIdNum === avaliadorId) {
      return res
        .status(400)
        .json({ error: "Não é permitido realizar autoavaliação." });
    }

    const [cfgAvaliador, cfgAvaliado] = await Promise.all([
      models.avaliacao360_participantes.findOne({
        where: { usuario_id: avaliadorId, ativo: true },
      }),
      models.avaliacao360_participantes.findOne({
        where: { usuario_id: avaliadoIdNum, passivo: true },
      }),
    ]);

    if (!cfgAvaliador) {
      return res.status(403).json({
        error:
          "Você não está habilitado como participante ativo nesta avaliação.",
      });
    }

    if (!cfgAvaliado) {
      return res.status(400).json({
        error: "O usuário selecionado não está habilitado para ser avaliado.",
      });
    }

    const existente = await models.avaliacao360_respostas.findOne({
      where: {
        ciclo: cicloAtual,
        avaliador_id: avaliadorId,
        avaliado_id: avaliadoIdNum,
      },
    });

    if (existente) {
      return res.status(409).json({
        error:
          "Você já enviou uma avaliação para este colaborador neste semestre.",
      });
    }

    if (!Array.isArray(itens) || itens.length !== 7) {
      return res.status(400).json({
        error: "É obrigatório responder todos os 7 tópicos da avaliação.",
      });
    }

    const campos = {};
    let somaNotas = 0;

    for (let i = 1; i <= 7; i++) {
      const item = itens.find((x) => Number(x.topico) === i);
      if (!item) {
        return res
          .status(400)
          .json({ error: `Tópico ${i} não encontrado na resposta.` });
      }
      const nota = Number(item.nota);
      const comentario = String(item.comentario || "").trim();

      if (Number.isNaN(nota) || nota < 0 || nota > 5) {
        return res
          .status(400)
          .json({ error: `A nota do tópico ${i} deve estar entre 0 e 5.` });
      }
      if (!comentario) {
        return res.status(400).json({
          error: `Escreva sua opinião no tópico 0${i} antes de enviar.`,
        });
      }

      campos[`nota_${i}`] = nota;
      campos[`comentario_${i}`] = comentario;
      somaNotas += nota;
    }

    const opiniaoLimpa = String(opiniaoGeral || "").trim();
    if (!opiniaoLimpa) {
      return res
        .status(400)
        .json({ error: "Preencha o campo de opinião geral sobre o avaliado." });
    }

    const media = Number((somaNotas / 7).toFixed(2));

    await models.avaliacao360_respostas.create({
      ciclo: cicloAtual,
      avaliador_id: avaliadorId,
      avaliado_id: avaliadoIdNum,
      ...campos,
      opiniao_geral: opiniaoLimpa,
      media_notas: media,
    });

    return res.status(201).json({
      sucesso: true,
      ciclo: cicloAtual,
      mensagem: "Avaliação anônima registrada com sucesso!",
    });
  } catch (err) {
    console.error("Erro registrarAvaliacao:", err);
    return res.status(500).json({ error: "Erro ao salvar avaliação 360." });
  }
};

// ====================================================================
// 3. USUÁRIO: MINHA MÉDIA (NOTAS SEMPRE VISÍVEIS + STATUS DOS TEXTOS)
// ====================================================================
module.exports.obterMinhaMedia = async function (req, res) {
  try {
    const userId = getUserIdFromReq(req);
    if (!userId) {
      return res.status(401).json({ error: "Usuário não autenticado." });
    }

    const cicloAtual = getCicloAtual();

    const [participacao, statusAtual, ciclosPublicados, respostas] =
      await Promise.all([
        models.avaliacao360_participantes.findOne({
          where: { usuario_id: userId },
          attributes: ["passivo"],
        }),
        obterStatusCiclo(cicloAtual),
        models.avaliacao360_ciclos.findAll({
          where: { publicado: true },
          attributes: ["ciclo"],
          order: [["ciclo", "DESC"]],
        }),
        models.avaliacao360_respostas.findAll({
          where: {
            ciclo: cicloAtual,
            avaliado_id: userId,
          },
          attributes: ["media_notas"],
        }),
      ]);

    const ultimoCicloPublicado = ciclosPublicados[0]?.ciclo || null;
    const totalAvaliacoes = respostas.length;
    const mediaGeral =
      totalAvaliacoes > 0
        ? Number(
            (
              respostas.reduce((acc, r) => acc + Number(r.media_notas), 0) /
              totalAvaliacoes
            ).toFixed(2),
          )
        : null;

    return res.json({
      ciclo: cicloAtual,
      passivo: Boolean(participacao?.passivo),
      publicado: Boolean(statusAtual.publicado),
      publicadoEm: statusAtual.publicadoEm,
      ultimoCicloPublicado,
      totalAvaliacoes,
      mediaGeral,
    });
  } catch (err) {
    console.error("Erro obterMinhaMedia:", err);
    return res
      .status(500)
      .json({ error: "Erro ao consultar sua média da avaliação 360." });
  }
};

// ====================================================================
// 4. USUÁRIO: MEUS RESULTADOS (NOTAS SEMPRE VISÍVEIS; TEXTOS SÓ SE PUBLICADO)
// ====================================================================
module.exports.obterMeusResultados = async function (req, res) {
  try {
    const userId = getUserIdFromReq(req);
    if (!userId) {
      return res.status(401).json({ error: "Usuário não autenticado." });
    }

    const cicloSelecionado = getCicloFromReq(req);

    const [participacao, statusCiclo, ciclosRespostas, ciclosPublicados] =
      await Promise.all([
        models.avaliacao360_participantes.findOne({
          where: { usuario_id: userId },
          attributes: ["passivo"],
        }),
        obterStatusCiclo(cicloSelecionado),
        models.avaliacao360_respostas.findAll({
          where: { avaliado_id: userId },
          attributes: ["ciclo"],
          group: ["ciclo"],
        }),
        models.avaliacao360_ciclos.findAll({
          where: { publicado: true },
          attributes: ["ciclo"],
          order: [["ciclo", "DESC"]],
        }),
      ]);

    const setCiclos = new Set([
      getCicloAtual(),
      cicloSelecionado,
      ...ciclosRespostas.map((c) => c.ciclo).filter(Boolean),
      ...ciclosPublicados.map((c) => c.ciclo).filter(Boolean),
    ]);
    const ciclosDisponiveis = Array.from(setCiclos).sort((a, b) =>
      b.localeCompare(a),
    );

    const textosLiberados = Boolean(statusCiclo.publicado);

    // Quando não publicado, nem seleciona colunas de comentários/opinião geral no banco
    const atributosResposta = textosLiberados
      ? [
          "id",
          "nota_1",
          "comentario_1",
          "nota_2",
          "comentario_2",
          "nota_3",
          "comentario_3",
          "nota_4",
          "comentario_4",
          "nota_5",
          "comentario_5",
          "nota_6",
          "comentario_6",
          "nota_7",
          "comentario_7",
          "opiniao_geral",
          "media_notas",
        ]
      : [
          "nota_1",
          "nota_2",
          "nota_3",
          "nota_4",
          "nota_5",
          "nota_6",
          "nota_7",
          "media_notas",
        ];

    const [respostas, resumoCiclo] = await Promise.all([
      models.avaliacao360_respostas.findAll({
        where: {
          ciclo: cicloSelecionado,
          avaliado_id: userId,
        },
        attributes: atributosResposta,
        order: textosLiberados
          ? [
              ["media_notas", "DESC"],
              ["id", "ASC"],
            ]
          : undefined,
      }),
      textosLiberados
        ? models.avaliacao360_resumos.findOne({
            where: { ciclo: cicloSelecionado, usuario_id: userId },
          })
        : Promise.resolve(null),
    ]);

    const qtd = respostas.length;

    const mediasTopicos = TOPICOS_360.map((t) => {
      const media =
        qtd > 0
          ? Number(
              (
                respostas.reduce(
                  (acc, r) => acc + Number(r[`nota_${t.numero}`]),
                  0,
                ) / qtd
              ).toFixed(2),
            )
          : 0;

      return {
        topico: t.numero,
        titulo: t.titulo,
        media,
      };
    });

    const mediaGeral =
      qtd > 0
        ? Number(
            (
              respostas.reduce((acc, r) => acc + Number(r.media_notas), 0) / qtd
            ).toFixed(2),
          )
        : null;

    const avaliacoesAnonimas = textosLiberados
      ? respostas.map((r, index) => ({
          id: r.id,
          codigoAnonimo: `Feedback Anônimo #${index + 1}`,
          media: Number(r.media_notas),
          opiniaoGeral: r.opiniao_geral,
          itens: [1, 2, 3, 4, 5, 6, 7].map((num) => ({
            topico: num,
            nota: Number(r[`nota_${num}`]),
            comentario: r[`comentario_${num}`],
          })),
        }))
      : [];

    return res.json({
      ciclo: cicloSelecionado,
      ciclosDisponiveis,
      passivo: Boolean(participacao?.passivo),
      publicado: textosLiberados,
      publicadoEm: statusCiclo.publicadoEm,
      totalAvaliacoes: qtd,
      mediaGeral,
      mediasTopicos,
      resumoGeral: textosLiberados ? resumoCiclo?.resumo_geral || "" : "",
      resumoAtualizadoEm: textosLiberados
        ? resumoCiclo?.updatedAt || null
        : null,
      avaliacoes: avaliacoesAnonimas,
    });
  } catch (err) {
    console.error("Erro obterMeusResultados:", err);
    return res
      .status(500)
      .json({ error: "Erro ao carregar seus feedbacks da avaliação 360." });
  }
};

// ====================================================================
// 5. ADMIN: LISTAR PARTICIPANTES (CONFIGURAÇÃO ATIVO / PASSIVO)
// ====================================================================
module.exports.listarParticipantes = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const usuarios = await models.usuarios.findAll({
      attributes: ["id", "nome", "sobrenome", "login", "email", "acesso"],
      include: [
        {
          model: models.avaliacao360_participantes,
          as: "participacao360",
          required: false,
        },
      ],
      order: [["nome", "ASC"]],
    });

    const lista = usuarios
      .filter((u) => String(u.acesso || "").toLowerCase() !== "bloqueado")
      .map((u) => ({
        usuarioId: u.id,
        nome: u.nome,
        sobrenome: u.sobrenome || "",
        login: u.login,
        email: u.email || "",
        acesso: u.acesso,
        ativo: Boolean(u.participacao360?.ativo),
        passivo: Boolean(u.participacao360?.passivo),
      }));

    return res.json({
      ciclo: getCicloAtual(),
      participantes: lista,
    });
  } catch (err) {
    console.error("Erro listarParticipantes:", err);
    return res
      .status(500)
      .json({ error: "Erro ao listar participantes da avaliação 360." });
  }
};

// ====================================================================
// 6. ADMIN: SALVAR CONFIGURAÇÃO EM LOTE (ATIVO / PASSIVO)
// ====================================================================
module.exports.salvarParticipantes = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const { participantes } = req.body;
    if (!Array.isArray(participantes)) {
      return res
        .status(400)
        .json({ error: "Formato inválido para lista de participantes." });
    }

    for (const p of participantes) {
      const uid = Number(p.usuarioId);
      if (!uid) continue;

      const existente = await models.avaliacao360_participantes.findOne({
        where: { usuario_id: uid },
      });

      if (existente) {
        await existente.update({
          ativo: Boolean(p.ativo),
          passivo: Boolean(p.passivo),
        });
      } else {
        await models.avaliacao360_participantes.create({
          usuario_id: uid,
          ativo: Boolean(p.ativo),
          passivo: Boolean(p.passivo),
        });
      }
    }

    return res.json({
      sucesso: true,
      mensagem: "Configuração de participantes atualizada com sucesso!",
    });
  } catch (err) {
    console.error("Erro salvarParticipantes:", err);
    return res
      .status(500)
      .json({ error: "Erro ao salvar participantes da avaliação 360." });
  }
};

// ====================================================================
// 7. ADMIN: PUBLICAR / OCULTAR COMENTÁRIOS E RESUMO DE UM SEMESTRE
// ====================================================================
module.exports.alterarPublicacaoCiclo = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const ciclo = getCicloFromReq(req);
    const publicar = Boolean(req.body?.publicado);

    const existente = await models.avaliacao360_ciclos.findOne({
      where: { ciclo },
    });

    const payload = {
      publicado: publicar,
      publicado_em: publicar ? new Date() : null,
      publicado_por_id: publicar ? admin.id : null,
    };

    if (existente) {
      await existente.update(payload);
    } else {
      await models.avaliacao360_ciclos.create({
        ciclo,
        ...payload,
      });
    }

    const statusCiclo = await obterStatusCiclo(ciclo);

    return res.json({
      sucesso: true,
      mensagem: publicar
        ? `Comentários e resumo do ciclo ${ciclo} publicados para os colaboradores!`
        : `Comentários e resumo do ciclo ${ciclo} ocultados novamente.`,
      statusCiclo,
    });
  } catch (err) {
    console.error("Erro alterarPublicacaoCiclo:", err);
    return res
      .status(500)
      .json({ error: "Erro ao atualizar status de publicação do semestre." });
  }
};

// ====================================================================
// 8. ADMIN: RESUMO DOS AVALIADOS + ADESÃO DOS AVALIADORES + STATUS CICLO
// ====================================================================
module.exports.listarResultadosResumo = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const cicloSelecionado = getCicloFromReq(req);

    const [
      participantesConfig,
      respostasCiclo,
      contagemPorAvaliador,
      resumosCiclo,
      ciclosBanco,
      statusCiclo,
    ] = await Promise.all([
      models.avaliacao360_participantes.findAll({
        include: [
          {
            model: models.usuarios,
            as: "usuario",
            attributes: ["id", "nome", "sobrenome", "login", "email", "acesso"],
          },
        ],
      }),
      models.avaliacao360_respostas.findAll({
        where: { ciclo: cicloSelecionado },
        attributes: [
          "id",
          "avaliado_id",
          "nota_1",
          "nota_2",
          "nota_3",
          "nota_4",
          "nota_5",
          "nota_6",
          "nota_7",
          "media_notas",
        ],
      }),
      models.avaliacao360_respostas.findAll({
        attributes: [
          "avaliador_id",
          [
            sequelize.fn(
              "COUNT",
              sequelize.fn("DISTINCT", sequelize.col("avaliado_id")),
            ),
            "totalFeitas",
          ],
        ],
        where: { ciclo: cicloSelecionado },
        group: ["avaliador_id"],
        raw: true,
      }),
      models.avaliacao360_resumos.findAll({
        where: { ciclo: cicloSelecionado },
      }),
      models.avaliacao360_respostas.findAll({
        attributes: ["ciclo"],
        group: ["ciclo"],
      }),
      obterStatusCiclo(cicloSelecionado),
    ]);

    const setCiclos = new Set([
      ...gerarCiclosBase(),
      getCicloAtual(),
      cicloSelecionado,
      ...ciclosBanco.map((c) => c.ciclo).filter(Boolean),
    ]);
    const ciclosDisponiveis = Array.from(setCiclos).sort((a, b) =>
      b.localeCompare(a),
    );

    const participantesValidos = participantesConfig.filter(
      (p) =>
        p.usuario &&
        String(p.usuario.acesso || "").toLowerCase() !== "bloqueado",
    );

    const ativosValidos = participantesValidos.filter((p) => Boolean(p.ativo));
    const passivosValidos = participantesValidos.filter((p) =>
      Boolean(p.passivo),
    );

    const totalAtivos = ativosValidos.length;
    const passivosIds = new Set(
      passivosValidos.map((p) => Number(p.usuario.id)),
    );
    const totalPassivosConfig = passivosIds.size;

    const mapaRespostas = new Map();
    respostasCiclo.forEach((r) => {
      const key = Number(r.avaliado_id);
      if (!mapaRespostas.has(key)) mapaRespostas.set(key, []);
      mapaRespostas.get(key).push(r);
    });

    const mapaResumos = new Map();
    resumosCiclo.forEach((r) => {
      mapaResumos.set(Number(r.usuario_id), r);
    });

    const idsAvaliadosExtras = Array.from(mapaRespostas.keys()).filter(
      (id) => !passivosIds.has(id),
    );

    const mapaFeitas = new Map();
    contagemPorAvaliador.forEach((row) => {
      mapaFeitas.set(Number(row.avaliador_id), Number(row.totalFeitas || 0));
    });

    const idsAtivosValidos = new Set(
      ativosValidos.map((p) => Number(p.usuario.id)),
    );
    const idsAvaliadoresExtras = Array.from(mapaFeitas.keys()).filter(
      (id) => !idsAtivosValidos.has(id),
    );

    const idsUsuariosExtras = Array.from(
      new Set([...idsAvaliadosExtras, ...idsAvaliadoresExtras]),
    );

    const mapaUsuariosExtras = new Map();
    if (idsUsuariosExtras.length > 0) {
      const extras = await models.usuarios.findAll({
        where: { id: idsUsuariosExtras },
        attributes: ["id", "nome", "sobrenome", "login", "email", "acesso"],
      });
      extras.forEach((u) => mapaUsuariosExtras.set(Number(u.id), u));
    }

    const todosAvaliados = [
      ...passivosValidos.map((p) => ({
        usuario: p.usuario,
        ativo: Boolean(p.ativo),
      })),
      ...idsAvaliadosExtras
        .map((id) => mapaUsuariosExtras.get(id))
        .filter(Boolean)
        .map((u) => ({
          usuario: u,
          ativo: false,
        })),
    ];

    const resultados = todosAvaliados
      .map(({ usuario, ativo }) => {
        const uid = Number(usuario.id);
        const lista = mapaRespostas.get(uid) || [];
        const qtd = lista.length;
        const resumoObj = mapaResumos.get(uid);

        const esperado = Math.max(0, ativo ? totalAtivos - 1 : totalAtivos);

        const mediaGeral =
          qtd > 0
            ? Number(
                (
                  lista.reduce(
                    (acc, item) => acc + Number(item.media_notas),
                    0,
                  ) / qtd
                ).toFixed(2),
              )
            : 0;

        const mediasTopicos = [1, 2, 3, 4, 5, 6, 7].map((num) => {
          const mediaTopico =
            qtd > 0
              ? Number(
                  (
                    lista.reduce(
                      (acc, item) => acc + Number(item[`nota_${num}`]),
                      0,
                    ) / qtd
                  ).toFixed(2),
                )
              : 0;
          return { topico: num, media: mediaTopico };
        });

        return {
          usuarioId: uid,
          nome: usuario.nome,
          sobrenome: usuario.sobrenome || "",
          email: usuario.email || "",
          totalAvaliacoes: qtd,
          totalEsperado: esperado,
          mediaGeral,
          mediasTopicos,
          temResumo: Boolean(
            resumoObj?.resumo_geral && resumoObj.resumo_geral.trim(),
          ),
          resumoAtualizadoEm: resumoObj?.updatedAt || null,
        };
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

    const montarItemAdesao = (usuario, isAtivo) => {
      const uid = Number(usuario.id);
      const ehPassivo = passivosIds.has(uid);
      const totalParaAvaliar = isAtivo
        ? Math.max(0, totalPassivosConfig - (ehPassivo ? 1 : 0))
        : 0;
      const avaliacoesFeitas = mapaFeitas.get(uid) || 0;
      const faltantes = Math.max(0, totalParaAvaliar - avaliacoesFeitas);
      const percentual =
        totalParaAvaliar > 0
          ? Math.min(
              100,
              Math.round((avaliacoesFeitas / totalParaAvaliar) * 100),
            )
          : 100;

      let status = "CONCLUIDO";
      if (totalParaAvaliar > 0) {
        if (avaliacoesFeitas === 0) status = "PENDENTE";
        else if (avaliacoesFeitas < totalParaAvaliar) status = "EM_ANDAMENTO";
      }

      return {
        usuarioId: uid,
        nome: usuario.nome || "",
        sobrenome: usuario.sobrenome || "",
        login: usuario.login || "",
        email: usuario.email || "",
        ativo: isAtivo,
        passivo: ehPassivo,
        avaliacoesFeitas,
        totalParaAvaliar,
        faltantes,
        percentual,
        status,
      };
    };

    const pesoStatus = { PENDENTE: 0, EM_ANDAMENTO: 1, CONCLUIDO: 2 };

    const acompanhamentoAvaliadores = [
      ...ativosValidos.map((p) => montarItemAdesao(p.usuario, true)),
      ...idsAvaliadoresExtras
        .map((id) => mapaUsuariosExtras.get(id))
        .filter(Boolean)
        .map((u) => montarItemAdesao(u, false)),
    ].sort((a, b) => {
      if (pesoStatus[a.status] !== pesoStatus[b.status]) {
        return pesoStatus[a.status] - pesoStatus[b.status];
      }
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1;
      if (b.faltantes !== a.faltantes) return b.faltantes - a.faltantes;
      return `${a.nome} ${a.sobrenome}`.localeCompare(
        `${b.nome} ${b.sobrenome}`,
        "pt-BR",
      );
    });

    return res.json({
      ciclo: cicloSelecionado,
      cicloAtual: getCicloAtual(),
      ciclosDisponiveis,
      statusCiclo,
      totalAtivos,
      totalPassivos: resultados.length,
      resultados,
      acompanhamentoAvaliadores,
    });
  } catch (err) {
    console.error("Erro listarResultadosResumo:", err);
    return res
      .status(500)
      .json({ error: "Erro ao listar resultados da avaliação 360." });
  }
};

// ====================================================================
// 9. ADMIN: DETALHAR AVALIAÇÕES ANÔNIMAS DE UM COLABORADOR NO SEMESTRE
// ====================================================================
module.exports.detalharResultadosAvaliado = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const avaliadoId = Number(req.params.avaliadoId);
    const cicloSelecionado = getCicloFromReq(req);

    if (!avaliadoId) {
      return res.status(400).json({ error: "ID do avaliado inválido." });
    }

    const [usuario, resumoCiclo, respostas] = await Promise.all([
      models.usuarios.findByPk(avaliadoId, {
        attributes: ["id", "nome", "sobrenome", "email"],
      }),
      models.avaliacao360_resumos.findOne({
        where: { ciclo: cicloSelecionado, usuario_id: avaliadoId },
      }),
      models.avaliacao360_respostas.findAll({
        where: {
          ciclo: cicloSelecionado,
          avaliado_id: avaliadoId,
        },
        attributes: [
          "id",
          "nota_1",
          "comentario_1",
          "nota_2",
          "comentario_2",
          "nota_3",
          "comentario_3",
          "nota_4",
          "comentario_4",
          "nota_5",
          "comentario_5",
          "nota_6",
          "comentario_6",
          "nota_7",
          "comentario_7",
          "opiniao_geral",
          "media_notas",
          "createdAt",
        ],
        order: [["id", "ASC"]],
      }),
    ]);

    if (!usuario) {
      return res.status(404).json({ error: "Colaborador não encontrado." });
    }

    const qtd = respostas.length;

    const mediasTopicos = TOPICOS_360.map((t) => {
      const media =
        qtd > 0
          ? Number(
              (
                respostas.reduce(
                  (acc, r) => acc + Number(r[`nota_${t.numero}`]),
                  0,
                ) / qtd
              ).toFixed(2),
            )
          : 0;
      return {
        topico: t.numero,
        titulo: t.titulo,
        media,
      };
    });

    const mediaGeral =
      qtd > 0
        ? Number(
            (
              respostas.reduce((acc, r) => acc + Number(r.media_notas), 0) / qtd
            ).toFixed(2),
          )
        : 0;

    const avaliacoesAnonimas = respostas.map((r, index) => ({
      id: r.id,
      codigoAnonimo: `Avaliação Anônima #${index + 1}`,
      media: Number(r.media_notas),
      opiniaoGeral: r.opiniao_geral,
      criadoEm: r.createdAt,
      itens: [1, 2, 3, 4, 5, 6, 7].map((num) => ({
        topico: num,
        nota: Number(r[`nota_${num}`]),
        comentario: r[`comentario_${num}`],
      })),
    }));

    return res.json({
      ciclo: cicloSelecionado,
      avaliado: {
        id: usuario.id,
        nome: usuario.nome,
        sobrenome: usuario.sobrenome || "",
        email: usuario.email || "",
      },
      totalAvaliacoes: qtd,
      mediaGeral,
      mediasTopicos,
      resumoGeral: resumoCiclo?.resumo_geral || "",
      resumoAtualizadoEm: resumoCiclo?.updatedAt || null,
      avaliacoes: avaliacoesAnonimas,
    });
  } catch (err) {
    console.error("Erro detalharResultadosAvaliado:", err);
    return res
      .status(500)
      .json({ error: "Erro ao carregar detalhes do avaliado." });
  }
};

// ====================================================================
// 10. ADMIN: SALVAR RESUMO CONSOLIDADO DO AVALIADO NO SEMESTRE
// ====================================================================
module.exports.salvarResumoAvaliado = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const avaliadoId = Number(req.params.avaliadoId);
    const cicloSelecionado = getCicloFromReq(req);
    const { resumoGeral } = req.body;

    const salvo = await salvarResumoPorCiclo(
      cicloSelecionado,
      avaliadoId,
      resumoGeral != null ? String(resumoGeral).trim() : "",
    );

    return res.json({
      sucesso: true,
      ciclo: cicloSelecionado,
      resumoGeral: salvo.resumo_geral,
      resumoAtualizadoEm: salvo.updatedAt,
    });
  } catch (err) {
    console.error("Erro salvarResumoAvaliado:", err);
    return res.status(500).json({ error: "Erro ao salvar resumo." });
  }
};

// ====================================================================
// 11. ADMIN: GERAR ANÁLISE E RESUMO VIA OPENAI (POR SEMESTRE)
// ====================================================================
module.exports.gerarResumoComOpenAI = async function (req, res) {
  try {
    const admin = await verificarAdmin(req, res);
    if (!admin) return;

    const apiKey = process.env.OPEN_AI_KEY || process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        error: "Chave da OpenAI (OPEN_AI_KEY) não configurada no servidor.",
      });
    }

    const avaliadoId = Number(req.params.avaliadoId);
    const cicloSelecionado = getCicloFromReq(req);
    const { avaliacaoIds, salvarAutomaticamente } = req.body;

    if (!Array.isArray(avaliacaoIds) || avaliacaoIds.length === 0) {
      return res.status(400).json({
        error: "Selecione pelo menos uma avaliação para enviar à OpenAI.",
      });
    }

    const usuario = await models.usuarios.findByPk(avaliadoId, {
      attributes: ["id", "nome", "sobrenome"],
    });

    if (!usuario) {
      return res.status(404).json({ error: "Avaliado não encontrado." });
    }

    const respostasSelecionadas = await models.avaliacao360_respostas.findAll({
      where: {
        id: avaliacaoIds.map(Number),
        avaliado_id: avaliadoId,
        ciclo: cicloSelecionado,
      },
      attributes: [
        "id",
        "nota_1",
        "comentario_1",
        "nota_2",
        "comentario_2",
        "nota_3",
        "comentario_3",
        "nota_4",
        "comentario_4",
        "nota_5",
        "comentario_5",
        "nota_6",
        "comentario_6",
        "nota_7",
        "comentario_7",
        "opiniao_geral",
        "media_notas",
      ],
      order: [["id", "ASC"]],
    });

    if (respostasSelecionadas.length === 0) {
      return res.status(404).json({
        error:
          "Nenhuma das avaliações selecionadas foi encontrada neste semestre.",
      });
    }

    const nomeAvaliado = `${usuario.nome} ${usuario.sobrenome || ""}`.trim();

    const textoAvaliacoes = respostasSelecionadas
      .map((r, idx) => {
        const linhasTopicos = TOPICOS_360.map(
          (t) =>
            `  - Tópico 0${t.numero} (${t.titulo}) | Nota: ${r[`nota_${t.numero}`]}/5 | Opinião: ${r[`comentario_${t.numero}`]}`,
        ).join("\n");

        return `=== AVALIAÇÃO ANÔNIMA #${idx + 1} (Média: ${r.media_notas}/5) ===\n${linhasTopicos}\n  - Opinião Geral: ${r.opiniao_geral}`;
      })
      .join("\n\n");

    const systemPrompt =
      "Você é um especialista sênior em Gestão de Pessoas e People Analytics. " +
      "Sua tarefa é analisar avaliações 360 graus ANÔNIMAS de um colaborador e produzir um resumo executivo claro, respeitoso, imparcial e construtivo em Português do Brasil. " +
      "Nunca tente identificar avaliadores nem cite trechos que possam expor quem escreveu. " +
      "Estruture a resposta em texto limpo (sem tabelas e sem markdown com asteriscos excessivos) contendo:\n" +
      "1. Visão Geral do Desempenho\n" +
      "2. Principais Pontos Fortes\n" +
      "3. Pontos de Atenção e Desenvolvimento\n" +
      "4. Recomendações Práticas para Feedback / PDI";

    const userPrompt = `Colaborador avaliado: ${nomeAvaliado}\nPeríodo/Ciclo: ${cicloSelecionado}\nTotal de avaliações selecionadas: ${respostasSelecionadas.length}\n\nDados das avaliações anônimas:\n\n${textoAvaliacoes}`;

    const aiResponse = await axios.post(
      "https://api.openai.com/v1/chat/completions",
      {
        model: OPENAI_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      },
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        timeout: 60000,
      },
    );

    const resumoGerado =
      aiResponse.data?.choices?.[0]?.message?.content?.trim() || "";

    if (!resumoGerado) {
      throw new Error("A OpenAI não retornou conteúdo de análise.");
    }

    let atualizadoEm = null;
    if (salvarAutomaticamente) {
      const salvo = await salvarResumoPorCiclo(
        cicloSelecionado,
        avaliadoId,
        resumoGerado,
      );
      atualizadoEm = salvo.updatedAt;
    }

    return res.json({
      sucesso: true,
      ciclo: cicloSelecionado,
      resumo: resumoGerado,
      qtdAvaliacoesAnalisadas: respostasSelecionadas.length,
      salvo: Boolean(salvarAutomaticamente),
      resumoAtualizadoEm: atualizadoEm,
    });
  } catch (err) {
    console.error(
      "Erro gerarResumoComOpenAI:",
      err.response?.data || err.message,
    );
    return res.status(500).json({
      error:
        err.response?.data?.error?.message ||
        "Erro ao gerar resumo com a OpenAI.",
    });
  }
};
