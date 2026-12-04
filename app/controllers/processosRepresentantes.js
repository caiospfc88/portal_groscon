// app/controllers/processosRepresentantes.js
const models = require("../../db/models");
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const FormData = require("form-data");
require("dotenv").config();

const ETAPAS_MAP = {
  1: "Recebimento / Início",
  2: "Análise dos Documentos",
  3: "Liberação p/ Criar Contrato",
  4: "Montagem do Contrato",
  5: "Liberação para Envio",
  6: "Envio p/ Assinatura (ZapSign)",
  7: "Concluído / Assinado",
};

const WORKER_URL =
  process.env.URL_WORKER_COMUNICACAO || "http://192.168.201.117:3003";
const ZAPSIGN_API_URL =
  process.env.ZAPSIGN_API_URL || "https://api.zapsign.com.br/api/v1";
const ZAPSIGN_API_TOKEN = process.env.ZAPSIGN_API_TOKEN || "";
const URL_PORTAL_REPRESENTANTES =
  process.env.URL_PORTAL_REPRESENTANTES ||
  "http://192.168.201.117:3000/representantes";

const LIMITE_TOTAL_ANEXOS_BYTES = 28 * 1024 * 1024; // ~28 MB (limite Resend após Base64 = 40 MB)

// Extrai o ID do usuário autenticado de forma resiliente
function getUserIdFromReq(req) {
  const raw =
    (req.user && req.user.id) || req.userId || req.body?.usuarioId || null;
  return raw ? Number(raw) : null;
}

function nomeCompletoUsuario(user) {
  if (!user) return "Usuário";
  return `${user.nome || ""} ${user.sobrenome || ""}`.trim() || "Usuário";
}

// Serializa o processo do Sequelize exatamente no formato esperado pelo Front-end
function formatarProcesso(proc) {
  const json = proc.toJSON ? proc.toJSON() : proc;

  const docsOrdenados = (json.documentos || []).sort(
    (a, b) => new Date(a.createdAt) - new Date(b.createdAt),
  );

  const histOrdenado = (json.historicos || []).sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt),
  );

  return {
    id: String(json.id),
    protocolo: json.protocolo,
    representanteNome: json.representante_nome,
    razaoSocial: json.razao_social || undefined,
    documento: json.documento,
    emailRepresentante: json.email_representante,
    telefoneRepresentante: json.telefone_representante || "",
    etapaAtual: Number(json.etapa_atual),
    responsavelAtualId: json.responsavel_atual_id || undefined,
    responsavelAtualNome:
      json.responsavel_atual_nome ||
      (json.responsavelAtual
        ? nomeCompletoUsuario(json.responsavelAtual)
        : "-"),
    responsavelAtualEmail:
      json.responsavel_atual_email ||
      (json.responsavelAtual ? json.responsavelAtual.email : undefined),
    criadoPor: json.criador ? nomeCompletoUsuario(json.criador) : "Sistema",
    criadoEm: json.createdAt,
    atualizadoEm: json.updatedAt,
    emPendencia: Boolean(json.em_pendencia),
    motivoPendencia: json.motivo_pendencia || undefined,
    documentos: docsOrdenados.map((d) => ({
      id: String(d.id),
      nome: d.nome_original,
      tamanho: Number(d.tamanho) || 0,
      tipo: d.mimetype || "application/octet-stream",
      etapaOrigem: Number(d.etapa_origem),
      categoria: d.categoria,
      enviadoPor: d.usuarioEnvio
        ? nomeCompletoUsuario(d.usuarioEnvio)
        : "Sistema",
      criadoEm: d.createdAt,
      url: `/processos-representantes/documentos/${d.id}/download`,
    })),
    historico: histOrdenado.map((h) => ({
      id: String(h.id),
      etapaDe: h.etapa_de ? Number(h.etapa_de) : undefined,
      etapaPara: Number(h.etapa_para),
      acao: h.acao,
      usuario: h.usuario ? nomeCompletoUsuario(h.usuario) : "Sistema / Webhook",
      destinatarioNome:
        h.destinatario_nome ||
        (h.destinatario ? nomeCompletoUsuario(h.destinatario) : undefined),
      destinatarioEmail:
        h.destinatario_email ||
        (h.destinatario ? h.destinatario.email : undefined),
      emailEnviado: Boolean(h.email_enviado),
      qtdAnexos: Number(h.qtd_anexos) || 0,
      observacao: h.observacao || undefined,
      data: h.createdAt,
    })),
    zapsign: {
      status: json.zapsign_status || "NAO_ENVIADO",
      docToken: json.zapsign_doc_token || undefined,
      signUrl:
        json.zapsign_signed_file_url || json.zapsign_sign_url || undefined,
      enviadoEm: json.zapsign_enviado_em || undefined,
      assinadoEm: json.zapsign_assinado_em || undefined,
      documentoContratoId: json.zapsign_documento_id
        ? String(json.zapsign_documento_id)
        : undefined,
      enviarEmail: Boolean(json.zapsign_enviar_email),
      enviarWhatsApp: Boolean(json.zapsign_enviar_whatsapp),
    },
  };
}

// Include padrão para buscar o processo completo com usuários, anexos e histórico
const INCLUDE_COMPLETO = [
  {
    model: models.usuarios,
    as: "criador",
    attributes: ["id", "nome", "sobrenome", "email"],
  },
  {
    model: models.usuarios,
    as: "responsavelAtual",
    attributes: ["id", "nome", "sobrenome", "email"],
  },
  {
    model: models.processo_representante_documentos,
    as: "documentos",
    include: [
      {
        model: models.usuarios,
        as: "usuarioEnvio",
        attributes: ["id", "nome", "sobrenome"],
      },
    ],
  },
  {
    model: models.processo_representante_historicos,
    as: "historicos",
    include: [
      {
        model: models.usuarios,
        as: "usuario",
        attributes: ["id", "nome", "sobrenome"],
      },
      {
        model: models.usuarios,
        as: "destinatario",
        attributes: ["id", "nome", "sobrenome", "email"],
      },
    ],
  },
];

async function buscarProcessoCompleto(id) {
  return models.processos_representantes.findByPk(id, {
    include: INCLUDE_COMPLETO,
  });
}

// Dispara e-mail + múltiplos anexos para o Worker NestJS/RabbitMQ
async function dispararEmailNoWorker(dadosEmail, listaArquivosDisco = []) {
  if (!dadosEmail.to || !String(dadosEmail.to).trim()) {
    console.warn("⚠️ E-mail de destino vazio; disparo para o worker ignorado.");
    return { enviado: false, qtdAnexos: 0 };
  }

  const form = new FormData();
  form.append("dados", JSON.stringify(dadosEmail));

  let totalBytes = 0;
  let qtdAnexos = 0;

  for (const arq of listaArquivosDisco) {
    if (!arq.caminho || !fs.existsSync(arq.caminho)) continue;
    const stats = fs.statSync(arq.caminho);
    if (totalBytes + stats.size > LIMITE_TOTAL_ANEXOS_BYTES) {
      console.warn(
        `⚠️ Anexo ignorado por exceder limite total da Resend (28MB): ${arq.nome}`,
      );
      continue;
    }
    totalBytes += stats.size;
    qtdAnexos++;
    form.append("anexos", fs.createReadStream(arq.caminho), {
      filename: arq.nome,
      contentType: arq.mimetype || "application/octet-stream",
    });
  }

  try {
    await axios.post(`${WORKER_URL}/enviar-processo-representante`, form, {
      headers: form.getHeaders(),
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      timeout: 30000,
    });
    return { enviado: true, qtdAnexos };
  } catch (err) {
    console.error(
      "❌ Falha ao acionar worker de comunicação:",
      err.response?.data || err.message,
    );
    return { enviado: false, qtdAnexos: 0 };
  }
}

// Gera protocolo sequencial anual: REP-2026-001
async function gerarProtocolo() {
  const ano = new Date().getFullYear();
  const total = await models.processos_representantes.count();
  const seq = String(total + 1).padStart(3, "0");
  return `REP-${ano}-${seq}`;
}

// ====================================================================
// 1. LISTAR PROCESSOS
// ====================================================================
module.exports.listarProcessos = async function (req, res) {
  try {
    const lista = await models.processos_representantes.findAll({
      include: INCLUDE_COMPLETO,
      order: [["updatedAt", "DESC"]],
    });

    return res.json(lista.map(formatarProcesso));
  } catch (err) {
    console.error("Erro listarProcessos:", err);
    return res
      .status(500)
      .json({ error: "Erro ao listar processos de representantes." });
  }
};

// ====================================================================
// 2. BUSCAR PROCESSO POR ID
// ====================================================================
module.exports.buscarPorId = async function (req, res) {
  try {
    const proc = await buscarProcessoCompleto(req.params.id);
    if (!proc) {
      return res.status(404).json({ error: "Processo não encontrado." });
    }
    return res.json(formatarProcesso(proc));
  } catch (err) {
    console.error("Erro buscarPorId:", err);
    return res.status(500).json({ error: "Erro ao buscar processo." });
  }
};

// ====================================================================
// 3. CRIAR PROCESSO (ETAPA 1 -> ETAPA 2 + E-MAIL COM ANEXOS)
// ====================================================================
module.exports.criarProcesso = async function (req, res) {
  try {
    const {
      representanteNome,
      razaoSocial,
      documento,
      emailRepresentante,
      telefoneRepresentante,
      destinatarioId,
      destinatarioNome,
      destinatarioEmail, // <-- E-mail sugestivo/editável vindo do front
      observacao,
    } = req.body;

    if (!representanteNome || !documento || !emailRepresentante) {
      return res.status(400).json({
        error: "Nome do representante, CPF/CNPJ e e-mail são obrigatórios.",
      });
    }

    const userId = getUserIdFromReq(req);
    const usuarioCriador = userId
      ? await models.usuarios.findByPk(userId)
      : null;

    const usuarioDestino = destinatarioId
      ? await models.usuarios.findByPk(destinatarioId)
      : null;

    const nomeDestinoFinal =
      (destinatarioNome && destinatarioNome.trim()) ||
      (usuarioDestino ? nomeCompletoUsuario(usuarioDestino) : "Analista");

    // Prioriza o e-mail editado pelo usuário; se vier vazio, usa o do cadastro
    const emailDestinoFinal =
      (destinatarioEmail && destinatarioEmail.trim()) ||
      (usuarioDestino ? usuarioDestino.email : "");

    const protocolo = await gerarProtocolo();

    const processo = await models.processos_representantes.create({
      protocolo,
      representante_nome: representanteNome.trim(),
      razao_social: razaoSocial ? razaoSocial.trim() : null,
      documento: documento.trim(),
      email_representante: emailRepresentante.trim(),
      telefone_representante: telefoneRepresentante
        ? telefoneRepresentante.trim()
        : null,
      etapa_atual: 2,
      usuario_criador_id: userId,
      responsavel_atual_id: usuarioDestino ? usuarioDestino.id : null,
      responsavel_atual_nome: nomeDestinoFinal,
      responsavel_atual_email: emailDestinoFinal || null,
      em_pendencia: false,
      zapsign_status: "NAO_ENVIADO",
    });

    // Salva registros dos arquivos recebidos pelo Multer
    const arquivosRecebidos = Array.isArray(req.files) ? req.files : [];
    const anexosParaEmail = [];

    for (const file of arquivosRecebidos) {
      await models.processo_representante_documentos.create({
        processo_id: processo.id,
        usuario_envio_id: userId,
        nome_original: file.originalname,
        nome_arquivo_disco: file.filename,
        caminho_arquivo: file.path,
        mimetype: file.mimetype,
        tamanho: file.size,
        etapa_origem: 1,
        categoria: "DOCUMENTACAO",
      });

      anexosParaEmail.push({
        caminho: file.path,
        nome: file.originalname,
        mimetype: file.mimetype,
      });
    }

    // Dispara e-mail para o Worker NestJS/RabbitMQ
    const resultadoEmail = await dispararEmailNoWorker(
      {
        to: emailDestinoFinal,
        nomeDestinatario: nomeDestinoFinal,
        protocolo,
        representanteNome: processo.representante_nome,
        razaoSocial: processo.razao_social || "",
        documento: processo.documento,
        emailRepresentante: processo.email_representante,
        telefoneRepresentante: processo.telefone_representante || "",
        etapaNumero: 2,
        etapaTitulo: ETAPAS_MAP[2],
        etapaAnteriorTitulo: ETAPAS_MAP[1],
        acao: "CRIACAO",
        enviadoPor: nomeCompletoUsuario(usuarioCriador),
        observacao: observacao ? observacao.trim() : "",
        linkPortal: URL_PORTAL_REPRESENTANTES,
      },
      anexosParaEmail,
    );

    await models.processo_representante_historicos.create({
      processo_id: processo.id,
      usuario_id: userId,
      destinatario_id: usuarioDestino ? usuarioDestino.id : null,
      destinatario_nome: nomeDestinoFinal,
      destinatario_email: emailDestinoFinal || null,
      etapa_de: 1,
      etapa_para: 2,
      acao: "CRIACAO",
      email_enviado: resultadoEmail.enviado,
      qtd_anexos: resultadoEmail.qtdAnexos,
      observacao:
        (observacao && observacao.trim()) ||
        "Processo iniciado e documentação enviada para análise.",
    });

    const completo = await buscarProcessoCompleto(processo.id);
    return res.status(201).json(formatarProcesso(completo));
  } catch (err) {
    console.error("Erro criarProcesso:", err);
    return res.status(500).json({ error: "Erro ao criar processo." });
  }
};

// ====================================================================
// 4. AVANÇAR ETAPA (2->3, 3->4, 4->5, 5->6)
// ====================================================================
module.exports.avancarEtapa = async function (req, res) {
  try {
    const processo = await buscarProcessoCompleto(req.params.id);
    if (!processo) {
      return res.status(404).json({ error: "Processo não encontrado." });
    }

    const etapaAtual = Number(processo.etapa_atual);
    const etapaDestino = Number(req.body.etapaDestino) || etapaAtual + 1;

    if (etapaAtual >= 6) {
      return res
        .status(400)
        .json({ error: "Esta etapa deve ser finalizada via ZapSign." });
    }

    const userId = getUserIdFromReq(req);
    const usuarioAcao = userId ? await models.usuarios.findByPk(userId) : null;

    const {
      destinatarioId,
      destinatarioNome,
      destinatarioEmail, // <-- E-mail editável vindo do front
      observacao,
      incluirDocsAnteriores,
    } = req.body;

    const usuarioDestino = destinatarioId
      ? await models.usuarios.findByPk(destinatarioId)
      : null;

    const nomeDestinoFinal =
      (destinatarioNome && destinatarioNome.trim()) ||
      (usuarioDestino ? nomeCompletoUsuario(usuarioDestino) : "Responsável");

    const emailDestinoFinal =
      (destinatarioEmail && destinatarioEmail.trim()) ||
      (usuarioDestino ? usuarioDestino.email : "");

    const arquivosNovos = Array.isArray(req.files) ? req.files : [];
    const categoriaNovoDoc = etapaAtual === 4 ? "CONTRATO" : "ANEXO_ADICIONAL";

    const anexosParaEmail = [];

    // Se marcado, inclui os documentos das etapas anteriores no disparo de e-mail
    const deveIncluirAnteriores =
      incluirDocsAnteriores === true || incluirDocsAnteriores === "true";

    if (deveIncluirAnteriores && Array.isArray(processo.documentos)) {
      for (const docAnterior of processo.documentos) {
        anexosParaEmail.push({
          caminho: docAnterior.caminho_arquivo,
          nome: docAnterior.nome_original,
          mimetype: docAnterior.mimetype,
        });
      }
    }

    // Salva novos anexos enviados nesta etapa
    for (const file of arquivosNovos) {
      await models.processo_representante_documentos.create({
        processo_id: processo.id,
        usuario_envio_id: userId,
        nome_original: file.originalname,
        nome_arquivo_disco: file.filename,
        caminho_arquivo: file.path,
        mimetype: file.mimetype,
        tamanho: file.size,
        etapa_origem: etapaAtual,
        categoria: categoriaNovoDoc,
      });

      anexosParaEmail.push({
        caminho: file.path,
        nome: file.originalname,
        mimetype: file.mimetype,
      });
    }

    await processo.update({
      etapa_atual: etapaDestino,
      responsavel_atual_id: usuarioDestino ? usuarioDestino.id : null,
      responsavel_atual_nome: nomeDestinoFinal,
      responsavel_atual_email: emailDestinoFinal || null,
      em_pendencia: false,
      motivo_pendencia: null,
    });

    const resultadoEmail = await dispararEmailNoWorker(
      {
        to: emailDestinoFinal,
        nomeDestinatario: nomeDestinoFinal,
        protocolo: processo.protocolo,
        representanteNome: processo.representante_nome,
        razaoSocial: processo.razao_social || "",
        documento: processo.documento,
        emailRepresentante: processo.email_representante,
        telefoneRepresentante: processo.telefone_representante || "",
        etapaNumero: etapaDestino,
        etapaTitulo: ETAPAS_MAP[etapaDestino] || `Etapa ${etapaDestino}`,
        etapaAnteriorTitulo: ETAPAS_MAP[etapaAtual] || `Etapa ${etapaAtual}`,
        acao: "AVANCO",
        enviadoPor: nomeCompletoUsuario(usuarioAcao),
        observacao: observacao ? observacao.trim() : "",
        linkPortal: URL_PORTAL_REPRESENTANTES,
      },
      anexosParaEmail,
    );

    await models.processo_representante_historicos.create({
      processo_id: processo.id,
      usuario_id: userId,
      destinatario_id: usuarioDestino ? usuarioDestino.id : null,
      destinatario_nome: nomeDestinoFinal,
      destinatario_email: emailDestinoFinal || null,
      etapa_de: etapaAtual,
      etapa_para: etapaDestino,
      acao: "AVANCO",
      email_enviado: resultadoEmail.enviado,
      qtd_anexos: resultadoEmail.qtdAnexos,
      observacao: observacao ? observacao.trim() : null,
    });

    const atualizado = await buscarProcessoCompleto(processo.id);
    return res.json(formatarProcesso(atualizado));
  } catch (err) {
    console.error("Erro avancarEtapa:", err);
    return res
      .status(500)
      .json({ error: "Erro ao avançar etapa do processo." });
  }
};

// ====================================================================
// 5. DEVOLVER PROCESSO PARA AJUSTE
// ====================================================================
module.exports.devolverEtapa = async function (req, res) {
  try {
    const processo = await buscarProcessoCompleto(req.params.id);
    if (!processo) {
      return res.status(404).json({ error: "Processo não encontrado." });
    }

    const etapaAtual = Number(processo.etapa_atual);
    const etapaDestino =
      Number(req.body.etapaDestino) || Math.max(1, etapaAtual - 1);

    const { destinatarioId, destinatarioNome, destinatarioEmail, motivo } =
      req.body;

    if (!motivo || !motivo.trim()) {
      return res
        .status(400)
        .json({ error: "O motivo da devolução é obrigatório." });
    }

    const userId = getUserIdFromReq(req);
    const usuarioAcao = userId ? await models.usuarios.findByPk(userId) : null;
    const usuarioDestino = destinatarioId
      ? await models.usuarios.findByPk(destinatarioId)
      : null;

    const nomeDestinoFinal =
      (destinatarioNome && destinatarioNome.trim()) ||
      (usuarioDestino
        ? nomeCompletoUsuario(usuarioDestino)
        : processo.responsavel_atual_nome);

    const emailDestinoFinal =
      (destinatarioEmail && destinatarioEmail.trim()) ||
      (usuarioDestino
        ? usuarioDestino.email
        : processo.responsavel_atual_email);

    await processo.update({
      etapa_atual: etapaDestino,
      responsavel_atual_id: usuarioDestino
        ? usuarioDestino.id
        : processo.responsavel_atual_id,
      responsavel_atual_nome: nomeDestinoFinal,
      responsavel_atual_email: emailDestinoFinal || null,
      em_pendencia: true,
      motivo_pendencia: motivo.trim(),
    });

    const resultadoEmail = await dispararEmailNoWorker(
      {
        to: emailDestinoFinal,
        nomeDestinatario: nomeDestinoFinal,
        protocolo: processo.protocolo,
        representanteNome: processo.representante_nome,
        razaoSocial: processo.razao_social || "",
        documento: processo.documento,
        emailRepresentante: processo.email_representante,
        telefoneRepresentante: processo.telefone_representante || "",
        etapaNumero: etapaDestino,
        etapaTitulo: ETAPAS_MAP[etapaDestino],
        etapaAnteriorTitulo: ETAPAS_MAP[etapaAtual],
        acao: "DEVOLUCAO",
        enviadoPor: nomeCompletoUsuario(usuarioAcao),
        observacao: motivo.trim(),
        linkPortal: URL_PORTAL_REPRESENTANTES,
      },
      [],
    );

    await models.processo_representante_historicos.create({
      processo_id: processo.id,
      usuario_id: userId,
      destinatario_id: usuarioDestino ? usuarioDestino.id : null,
      destinatario_nome: nomeDestinoFinal,
      destinatario_email: emailDestinoFinal || null,
      etapa_de: etapaAtual,
      etapa_para: etapaDestino,
      acao: "DEVOLUCAO",
      email_enviado: resultadoEmail.enviado,
      qtd_anexos: 0,
      observacao: motivo.trim(),
    });

    const atualizado = await buscarProcessoCompleto(processo.id);
    return res.json(formatarProcesso(atualizado));
  } catch (err) {
    console.error("Erro devolverEtapa:", err);
    return res.status(500).json({ error: "Erro ao devolver processo." });
  }
};

// ====================================================================
// 6. ETAPA 6: ENVIAR CONTRATO PARA ASSINATURA VIA API ZAPSIGN
// ====================================================================
module.exports.enviarParaZapSign = async function (req, res) {
  try {
    if (!ZAPSIGN_API_TOKEN) {
      return res.status(500).json({
        error: "ZAPSIGN_API_TOKEN não configurado no .env do servidor.",
      });
    }

    const processo = await buscarProcessoCompleto(req.params.id);
    if (!processo) {
      return res.status(404).json({ error: "Processo não encontrado." });
    }

    const { documentoId, signatario, observacao } = req.body;
    const docContrato = await models.processo_representante_documentos.findOne({
      where: { id: documentoId, processo_id: processo.id },
    });

    if (!docContrato || !fs.existsSync(docContrato.caminho_arquivo)) {
      return res
        .status(404)
        .json({ error: "Arquivo PDF do contrato não encontrado no servidor." });
    }

    const pdfBase64 = fs
      .readFileSync(docContrato.caminho_arquivo)
      .toString("base64");

    // Limpa telefone para padrão ZapSign (somente dígitos sem DDI 55 duplicado)
    let telefoneLimpo = String(
      signatario?.telefone || processo.telefone_representante || "",
    ).replace(/\D/g, "");
    if (telefoneLimpo.startsWith("55") && telefoneLimpo.length >= 12) {
      telefoneLimpo = telefoneLimpo.slice(2);
    }

    const exigirSelfie = Boolean(signatario?.exigirSelfie);
    const exigirFotoDocumento = Boolean(signatario?.exigirFotoDocumento);

    const payloadZapSign = {
      name: `Contrato Representante - ${processo.representante_nome} (${processo.protocolo})`,
      base64_pdf: pdfBase64,
      lang: "pt-br",
      external_id: processo.protocolo,
      signers: [
        {
          name: signatario?.nome || processo.representante_nome,
          email: signatario?.email || processo.email_representante,
          phone_country: telefoneLimpo ? "55" : "",
          phone_number: telefoneLimpo,
          send_automatic_email: Boolean(signatario?.enviarEmail),
          send_automatic_whatsapp: Boolean(
            signatario?.enviarWhatsApp && telefoneLimpo,
          ),
          require_selfie_photo: exigirSelfie,
          require_document_photo: exigirFotoDocumento,
        },
      ],
    };

    const zapRes = await axios.post(
      `${ZAPSIGN_API_URL}/docs/`,
      payloadZapSign,
      {
        headers: {
          Authorization: `Bearer ${ZAPSIGN_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        timeout: 30000,
      },
    );

    const zapData = zapRes.data;
    const signUrl =
      (Array.isArray(zapData.signers) && zapData.signers[0]?.sign_url) || null;

    const agora = new Date();
    await processo.update({
      zapsign_status: "PENDENTE",
      zapsign_doc_token: zapData.token,
      zapsign_sign_url: signUrl,
      zapsign_documento_id: docContrato.id,
      zapsign_enviar_email: Boolean(signatario?.enviarEmail),
      zapsign_enviar_whatsapp: Boolean(signatario?.enviarWhatsApp),
      zapsign_enviado_em: agora,
    });

    const validacoesExigidas = [
      exigirSelfie && "Selfie",
      exigirFotoDocumento && "Foto do Documento",
    ].filter(Boolean);

    const sufixoValidacoes =
      validacoesExigidas.length > 0
        ? ` | Validações: ${validacoesExigidas.join(" + ")}`
        : "";

    const userId = getUserIdFromReq(req);
    await models.processo_representante_historicos.create({
      processo_id: processo.id,
      usuario_id: userId,
      destinatario_nome: signatario?.nome || processo.representante_nome,
      destinatario_email: signatario?.email || processo.email_representante,
      etapa_de: 6,
      etapa_para: 6,
      acao: "ZAPSIGN_ENVIO",
      email_enviado: Boolean(signatario?.enviarEmail),
      qtd_anexos: 1,
      observacao:
        observacao ||
        `Contrato "${docContrato.nome_original}" enviado via ZapSign (Token: ${zapData.token})${sufixoValidacoes}.`,
    });

    const atualizado = await buscarProcessoCompleto(processo.id);
    return res.json(formatarProcesso(atualizado));
  } catch (err) {
    console.error("Erro enviarParaZapSign:", err.response?.data || err.message);
    return res.status(500).json({
      error: "Erro ao enviar documento para a ZapSign.",
      detalhes: err.response?.data || err.message,
    });
  }
};

// ====================================================================
// 7. CONSULTAR STATUS NA ZAPSIGN (SOB DEMANDA)
// ====================================================================
module.exports.consultarStatusZapSign = async function (req, res) {
  try {
    if (!ZAPSIGN_API_TOKEN) {
      return res
        .status(500)
        .json({ error: "ZAPSIGN_API_TOKEN não configurado." });
    }

    const processo = await buscarProcessoCompleto(req.params.id);
    if (!processo || !processo.zapsign_doc_token) {
      return res.status(404).json({
        error: "Processo não encontrado ou ainda não enviado para a ZapSign.",
      });
    }

    const zapRes = await axios.get(
      `${ZAPSIGN_API_URL}/docs/${processo.zapsign_doc_token}/`,
      {
        headers: { Authorization: `Bearer ${ZAPSIGN_API_TOKEN}` },
        timeout: 20000,
      },
    );

    const statusZap = String(zapRes.data?.status || "").toLowerCase();
    const signedFileUrl = zapRes.data?.signed_file || null;

    if (statusZap === "signed" && Number(processo.etapa_atual) !== 7) {
      await concluirProcessoPorZapSign(processo, signedFileUrl);
    } else if (statusZap === "refused") {
      await processo.update({ zapsign_status: "RECUSADO" });
    }

    const atualizado = await buscarProcessoCompleto(processo.id);
    return res.json(formatarProcesso(atualizado));
  } catch (err) {
    console.error(
      "Erro consultarStatusZapSign:",
      err.response?.data || err.message,
    );
    return res
      .status(500)
      .json({ error: "Erro ao consultar status na ZapSign." });
  }
};

// ====================================================================
// 8. WEBHOOK ZAPSIGN (ATUALIZAÇÃO AUTOMÁTICA QUANDO ASSINADO)
// ====================================================================
async function concluirProcessoPorZapSign(processo, signedFileUrl) {
  const agora = new Date();
  await processo.update({
    etapa_atual: 7,
    zapsign_status: "ASSINADO",
    zapsign_signed_file_url: signedFileUrl || processo.zapsign_signed_file_url,
    zapsign_assinado_em: agora,
    em_pendencia: false,
    motivo_pendencia: null,
  });

  // Notifica por e-mail o responsável atual sobre a assinatura concluída
  const emailNotificacao = processo.responsavel_atual_email;
  let emailEnviado = false;

  if (emailNotificacao) {
    const resEmail = await dispararEmailNoWorker(
      {
        to: emailNotificacao,
        nomeDestinatario: processo.responsavel_atual_nome || "Equipe Groscon",
        protocolo: processo.protocolo,
        representanteNome: processo.representante_nome,
        razaoSocial: processo.razao_social || "",
        documento: processo.documento,
        emailRepresentante: processo.email_representante,
        telefoneRepresentante: processo.telefone_representante || "",
        etapaNumero: 7,
        etapaTitulo: ETAPAS_MAP[7],
        etapaAnteriorTitulo: ETAPAS_MAP[6],
        acao: "ZAPSIGN_CONCLUIDO",
        enviadoPor: "ZapSign (Assinatura Digital)",
        observacao: "O representante assinou o contrato digitalmente.",
        linkPortal: URL_PORTAL_REPRESENTANTES,
      },
      [],
    );
    emailEnviado = resEmail.enviado;
  }

  await models.processo_representante_historicos.create({
    processo_id: processo.id,
    usuario_id: null,
    destinatario_id: processo.responsavel_atual_id,
    destinatario_nome: processo.responsavel_atual_nome,
    destinatario_email: emailNotificacao,
    etapa_de: 6,
    etapa_para: 7,
    acao: "ZAPSIGN_ASSINADO",
    email_enviado: emailEnviado,
    qtd_anexos: 0,
    observacao: "Assinatura digital confirmada pela ZapSign.",
  });
}

module.exports.webhookZapSign = async function (req, res) {
  try {
    const { event_type, token, signed_file, external_id } = req.body || {};
    console.log(`🔔 [Webhook ZapSign] Evento: ${event_type} | Token: ${token}`);

    if (event_type === "doc_signed" && (token || external_id)) {
      const whereClause = token
        ? { zapsign_doc_token: token }
        : { protocolo: external_id };

      const processo = await models.processos_representantes.findOne({
        where: whereClause,
      });

      if (processo && Number(processo.etapa_atual) !== 7) {
        await concluirProcessoPorZapSign(processo, signed_file || null);
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error("Erro webhookZapSign:", err);
    return res
      .status(500)
      .json({ error: "Erro ao processar webhook ZapSign." });
  }
};

// ====================================================================
// 9. DOWNLOAD AUTENTICADO DE DOCUMENTO ANEXADO
// ====================================================================
module.exports.baixarDocumento = async function (req, res) {
  try {
    const doc = await models.processo_representante_documentos.findByPk(
      req.params.docId,
    );

    if (!doc || !fs.existsSync(doc.caminho_arquivo)) {
      return res.status(404).json({ error: "Documento não encontrado." });
    }

    return res.download(path.resolve(doc.caminho_arquivo), doc.nome_original);
  } catch (err) {
    console.error("Erro baixarDocumento:", err);
    return res.status(500).json({ error: "Erro ao baixar documento." });
  }
};
