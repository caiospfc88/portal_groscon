// gerarPDFGenerico.js
const PdfPrinter = require("pdfmake");
const path = require("path");
const fs = require("fs");

const BRAND_PRIMARY = "#035191";
const BRAND_DARK = "#002544";
const SURFACE_ALT = "#F8FAFC";
const SURFACE_SOFT = "#EDF2F7";
const BORDER_LIGHT = "#E2E8F0";
const TEXT_PRIMARY = "#1A202C";
const TEXT_MUTED = "#718096";

const fonts = {
  Roboto: {
    normal: path.resolve(__dirname, "../fonts/roboto/Roboto-Regular.ttf"),
    bold: path.resolve(__dirname, "../fonts/roboto/Roboto-Bold.ttf"),
    italics: path.resolve(__dirname, "../fonts/roboto/Roboto-Italic.ttf"),
    bolditalics: path.resolve(
      __dirname,
      "../fonts/roboto/Roboto-BoldItalic.ttf",
    ),
  },
};

const printer = new PdfPrinter(fonts);

/**
 * formatarBRL(valor)
 * Formata number ou string numérica (incluindo padrão PT-BR "1.234,56") para BRL.
 */
function formatarBRL(valor) {
  try {
    if (typeof valor === "number") {
      if (!isFinite(valor)) return String(valor);
      return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
      }).format(valor);
    }

    const texto = String(valor ?? "").trim();
    if (!texto) return "";

    let limpo = texto.replace(/[R$\s]/g, "");
    if (limpo.includes(",") && limpo.includes(".")) {
      limpo = limpo.replace(/\./g, "").replace(",", ".");
    } else if (limpo.includes(",")) {
      limpo = limpo.replace(",", ".");
    }

    const n = Number(limpo);
    if (!isFinite(n)) return texto;

    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(n);
  } catch {
    return String(valor ?? "");
  }
}

/**
 * formatarPeriodo(dataInicial, dataFinal)
 */
function formatarPeriodo(dataInicial, dataFinal) {
  const toPt = (d) => {
    if (!d) return "";
    const cleaned = String(d).replace(/-/g, "");
    if (cleaned.length !== 8) return String(d);
    return `${cleaned.slice(6, 8)}/${cleaned.slice(4, 6)}/${cleaned.slice(0, 4)}`;
  };
  if (dataInicial && dataFinal)
    return `${toPt(dataInicial)} a ${toPt(dataFinal)}`;
  if (dataInicial) return `Desde ${toPt(dataInicial)}`;
  if (dataFinal) return `Até ${toPt(dataFinal)}`;
  return "";
}

/**
 * Estima a largura segura em pontos (pt) de uma string na fonte Roboto,
 * com folga conservadora para evitar quebras acidentais por diferença de glifo.
 */
function estimarLarguraSegura(texto, fontSize, isBold = false) {
  const str = String(texto ?? "");
  if (!str) return 0;

  let unidades = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === " ") {
      unidades += 0.27;
    } else if ("ilIj|!.,:;'".includes(ch)) {
      unidades += 0.32;
    } else if ("frt1()-/\\[]".includes(ch)) {
      unidades += 0.42;
    } else if (/[0-9]/.test(ch)) {
      unidades += 0.58;
    } else if ("MW".includes(ch)) {
      unidades += 0.92;
    } else if ("DGNOQÓÔÕ".includes(ch)) {
      unidades += 0.72;
    } else if ((ch >= "A" && ch <= "Z") || /[À-ÖØ-Þ]/.test(ch)) {
      unidades += 0.66;
    } else if ("mw".includes(ch)) {
      unidades += 0.85;
    } else {
      unidades += 0.56;
    }
  }

  return unidades * fontSize * (isBold ? 1.08 : 1.0) * 1.05 + 2.5;
}

/**
 * Define apenas se a coluna pode quebrar linha em casos de tabelas muito densas
 * (protege datas, valores monetários, números e códigos curtos contra quebra).
 */
function detectarPoliticaQuebra(nomeColuna, amostraValores, maxLen) {
  const colNorm = String(nomeColuna || "").trim();
  const naoVazios = amostraValores.filter((v) => v.length > 0);
  if (naoVazios.length === 0) return { allowWrap: false };

  const total = naoVazios.length;
  const qtdMoeda = naoVazios.filter((v) =>
    /^-?\s*R\$\s*[\d.,]+$/.test(v),
  ).length;
  const qtdData = naoVazios.filter((v) =>
    /^\d{2}\/\d{2}\/\d{4}$/.test(v),
  ).length;
  const qtdNumero = naoVazios.filter((v) =>
    /^-?\d{1,3}(\.\d{3})*(,\d+)?%?$|^-?\d+(\.\d+)?%?$/.test(v),
  ).length;

  const ehIdentificador =
    /^(cota|grupo|vers[aã]o|cod|c[oó]d|id|uf|estado|cpf|cnpj|parc|sit|status|dig|tipo|plano|equipe|tel|fone|cel)/i.test(
      colNorm,
    );

  if (
    qtdMoeda / total >= 0.7 ||
    qtdData / total >= 0.7 ||
    qtdNumero / total >= 0.7 ||
    ehIdentificador ||
    maxLen <= 12
  ) {
    return { allowWrap: false };
  }

  return { allowWrap: true };
}

/**
 * Calcula largura ideal do cabeçalho (em 1 linha ou quebrado em até 2 linhas).
 */
function calcularLarguraHeader(col, headerFontSize, permitirQuebraHeader) {
  const larguraInteira = estimarLarguraSegura(col, headerFontSize, true);
  const palavras = col.split(/\s+/).filter(Boolean);

  if (!permitirQuebraHeader || palavras.length <= 1 || col.length <= 8) {
    return larguraInteira;
  }

  let melhorLargura = larguraInteira;
  for (let i = 1; i < palavras.length; i++) {
    const linha1 = palavras.slice(0, i).join(" ");
    const linha2 = palavras.slice(i).join(" ");
    const maiorLinha = Math.max(
      estimarLarguraSegura(linha1, headerFontSize, true),
      estimarLarguraSegura(linha2, headerFontSize, true),
    );
    if (maiorLinha < melhorLargura) {
      melhorLargura = maiorLinha;
    }
  }

  return melhorLargura;
}

function ajustarArredondamento(widths, larguraAlvo) {
  const rounded = widths.map((w) => Number(w.toFixed(2)));
  const soma = rounded.reduce((a, b) => a + b, 0);
  const diff = Number((larguraAlvo - soma).toFixed(2));

  if (rounded.length > 0 && diff !== 0) {
    const idxMaior = rounded.indexOf(Math.max(...rounded));
    rounded[idxMaior] = Number((rounded[idxMaior] + diff).toFixed(2));
  }
  return rounded;
}

/**
 * Distribui eventual sobra de espaço proporcionalmente sem inflar demais colunas curtas.
 */
function distribuirSobra(baseWidths, metricas, larguraAlvo) {
  const soma = baseWidths.reduce((a, b) => a + b, 0);
  const sobra = larguraAlvo - soma;
  if (sobra <= 0.5) {
    return ajustarArredondamento(baseWidths, larguraAlvo);
  }

  const pesos = metricas.map((m, idx) =>
    m.allowWrap ? baseWidths[idx] * 1.35 : Math.min(baseWidths[idx], 45) * 0.5,
  );
  const somaPesos = pesos.reduce((a, b) => a + b, 0) || 1;

  const finalWidths = baseWidths.map(
    (w, idx) => w + (sobra * pesos[idx]) / somaPesos,
  );
  return ajustarArredondamento(finalWidths, larguraAlvo);
}

/**
 * calcularLayoutTabela(dados, colunas, orientation, marginX)
 * Prioriza ajustar a fonte para evitar quebras de linha dentro das células da tabela,
 * descontando o padding horizontal de cada coluna para evitar qualquer overflow.
 */
function calcularLayoutTabela(dados, colunas, orientation, marginX = 20) {
  const isLandscape = orientation === "landscape";
  const pageWidth = isLandscape ? 841.89 : 595.28;
  const larguraUtil = pageWidth - marginX * 2;
  const totalColunas = colunas.length;

  const padH =
    totalColunas > 15
      ? 1.5
      : totalColunas > 11
        ? 2.5
        : totalColunas > 7
          ? 3
          : 4.5;
  const padV =
    totalColunas > 15
      ? 2.5
      : totalColunas > 11
        ? 3
        : totalColunas > 7
          ? 3.5
          : 4;

  // No pdfmake, paddingLeft + paddingRight de cada coluna soma POR FORA de `widths`
  const larguraConteudo = Math.max(
    100,
    larguraUtil - totalColunas * padH * 2 - 0.5,
  );

  const metricas = colunas.map((col) => {
    let textoMax = "";
    const amostraValores = [];
    const passo = dados.length > 1000 ? Math.ceil(dados.length / 1000) : 1;

    for (let i = 0; i < dados.length; i++) {
      const val = String(dados[i][col] ?? "").trim();
      if (val.length > textoMax.length) {
        textoMax = val;
      }
      if (i % passo === 0) {
        amostraValores.push(val);
      }
    }

    const ordenados = [...amostraValores].sort((a, b) => a.length - b.length);
    const p95Idx = Math.min(
      ordenados.length - 1,
      Math.floor(ordenados.length * 0.95),
    );
    const textoP95 = ordenados[p95Idx] || textoMax;

    const { allowWrap } = detectarPoliticaQuebra(
      col,
      amostraValores,
      textoMax.length,
    );

    return {
      col,
      allowWrap,
      textoMax,
      textoP95,
    };
  });

  // FASE 1: Tenta encaixar 100% dos dados em LINHA ÚNICA (fonte de 9pt até 6pt)
  const fontesLinhaUnica = [9, 8.5, 8, 7.5, 7, 6.5, 6];
  for (const fontSize of fontesLinhaUnica) {
    const headerFontSize = Number(Math.min(fontSize, 8.5).toFixed(1));

    for (const permitirQuebraHeader of [false, true]) {
      const widthsLinhaUnica = metricas.map((m) => {
        const wHeader = calcularLarguraHeader(
          m.col,
          headerFontSize,
          permitirQuebraHeader,
        );
        const wDados = estimarLarguraSegura(m.textoMax, fontSize, false);
        return Math.max(wHeader, wDados, fontSize * 2.6);
      });

      const soma = widthsLinhaUnica.reduce((a, b) => a + b, 0);
      if (soma <= larguraConteudo) {
        return {
          fontSize,
          headerFontSize,
          widths: distribuirSobra(widthsLinhaUnica, metricas, larguraConteudo),
          noWrapFlags: metricas.map(() => false),
          padH,
          padV,
          larguraUtil,
        };
      }
    }
  }

  // FASE 2: Há textos muito longos ou muitas colunas — protege colunas fixas (datas/valores/códigos)
  // contra quebra e permite quebra controlada apenas nas colunas textuais longas.
  const fontesAdaptativas = [8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5];
  for (const fontSize of fontesAdaptativas) {
    const headerFontSize = Number(Math.min(fontSize, 8).toFixed(1));

    const idealWidths = metricas.map((m) => {
      const wHeader = calcularLarguraHeader(m.col, headerFontSize, true);
      const wMax = estimarLarguraSegura(m.textoMax, fontSize, false);
      const wP95 = estimarLarguraSegura(m.textoP95, fontSize, false);
      if (!m.allowWrap) {
        return Math.max(wHeader, wMax, fontSize * 2.5);
      }
      return Math.max(wHeader, Math.min(wMax, Math.max(wP95, fontSize * 18)));
    });

    const minWidths = metricas.map((m) => {
      const wHeader = calcularLarguraHeader(m.col, headerFontSize, true);
      const wMax = estimarLarguraSegura(m.textoMax, fontSize, false);
      const wP95 = estimarLarguraSegura(m.textoP95, fontSize, false);
      if (!m.allowWrap) {
        return Math.max(wHeader, wMax, fontSize * 2.5);
      }
      return Math.max(
        wHeader,
        Math.min(wP95 * 0.55, fontSize * 14),
        fontSize * 6,
      );
    });

    const somaMin = minWidths.reduce((a, b) => a + b, 0);
    if (somaMin <= larguraConteudo) {
      const sobra = larguraConteudo - somaMin;
      const diffs = metricas.map((_, idx) =>
        Math.max(0, idealWidths[idx] - minWidths[idx]),
      );
      const somaDiffs = diffs.reduce((a, b) => a + b, 0);

      const finalWidths = minWidths.map((w, idx) => {
        if (somaDiffs > 0) {
          return w + (sobra * diffs[idx]) / somaDiffs;
        }
        return w + sobra / totalColunas;
      });

      return {
        fontSize,
        headerFontSize,
        widths: ajustarArredondamento(finalWidths, larguraConteudo),
        noWrapFlags: metricas.map((m) => !m.allowWrap),
        padH,
        padV,
        larguraUtil,
      };
    }
  }

  // FASE 3 (Fallback extremo para 18+ colunas): garante 0 overflow lateral
  const fontSizeFallback = 4.5;
  const base = metricas.map((m) => {
    const wHeader = calcularLarguraHeader(m.col, fontSizeFallback, true);
    const wDados = estimarLarguraSegura(m.textoP95, fontSizeFallback, false);
    return Math.max(wHeader, m.allowWrap ? wDados * 0.55 : wDados, 12);
  });
  const somaBase = base.reduce((a, b) => a + b, 0) || 1;
  const scaled = base.map((w) => (w / somaBase) * larguraConteudo);

  return {
    fontSize: fontSizeFallback,
    headerFontSize: fontSizeFallback,
    widths: ajustarArredondamento(scaled, larguraConteudo),
    noWrapFlags: metricas.map(() => false),
    padH,
    padV,
    larguraUtil,
  };
}

/**
 * gerarRelatorioPDF(dados, relatorio, usuario, complemento, total = null, representantes = null)
 */
function gerarRelatorioPDF(
  dados,
  relatorio,
  usuario,
  complemento,
  total = null,
  representantes = null,
) {
  const agora = new Date();
  const dataEmissao = agora.toLocaleDateString("pt-BR");
  const horaEmissao = agora.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });

  return new Promise((resolve, reject) => {
    if (!Array.isArray(dados) || dados.length === 0) {
      return reject(new Error("Dados inválidos ou vazios."));
    }

    const colunas = Object.keys(dados[0]);
    const orientation =
      relatorio?.pdfOrientation === "portrait" ||
      relatorio?.pdfOrientation === "landscape"
        ? relatorio.pdfOrientation
        : colunas.length > 7
          ? "landscape"
          : "portrait";

    const marginX = 20;
    const layoutInfo = calcularLayoutTabela(
      dados,
      colunas,
      orientation,
      marginX,
    );

    const corpoTabela = [
      colunas.map((coluna) => ({
        text: coluna,
        style: "tableHeader",
      })),
      ...dados.map((item) =>
        colunas.map((coluna, idx) => {
          const raw = item[coluna];
          const vazio = raw === null || raw === undefined || raw === "";
          return {
            text: vazio ? "-" : String(raw),
            color: vazio ? "#A0AEC0" : TEXT_PRIMARY,
            ...(layoutInfo.noWrapFlags[idx] ? { noWrap: true } : {}),
          };
        }),
      ),
    ];

    const logoPath = "img/logo.jpg";
    const temLogo = fs.existsSync(path.resolve(process.cwd(), logoPath));

    // --- Bloco opcional de totais ---
    let blocoTotal = null;
    if (total !== null && total !== undefined) {
      const linhasTotais =
        typeof total === "object" && !Array.isArray(total)
          ? Object.entries(total).map(([chave, valor]) => [
              { text: `${chave}:`, style: "totalLabel" },
              {
                text:
                  typeof valor === "number"
                    ? formatarBRL(valor)
                    : String(valor ?? ""),
                style: "totalValue",
              },
            ])
          : [
              [
                { text: "Total:", style: "totalLabel" },
                {
                  text:
                    typeof total === "number"
                      ? formatarBRL(total)
                      : String(total),
                  style: "totalValue",
                },
              ],
            ];

      blocoTotal = {
        unbreakable: true,
        margin: [0, 12, 0, 0],
        columns: [
          { width: "*", text: "" },
          {
            width: "auto",
            table: {
              widths: ["auto", "auto"],
              body: [
                [
                  {
                    text: "RESUMO DE TOTAIS",
                    colSpan: 2,
                    fontSize: 7.5,
                    bold: true,
                    color: BRAND_PRIMARY,
                    fillColor: "#EBF4FF",
                    margin: [0, 1, 0, 1],
                  },
                  {},
                ],
                ...linhasTotais,
              ],
            },
            layout: {
              hLineWidth: (i, node) =>
                i === 0 || i === 1 || i === node.table.body.length ? 0.6 : 0.3,
              vLineWidth: (i) => (i === 0 ? 2.5 : 0),
              hLineColor: (i) => (i <= 1 ? "#BEE3F8" : BORDER_LIGHT),
              vLineColor: () => BRAND_PRIMARY,
              fillColor: (rowIndex) =>
                rowIndex === 0 ? "#EBF4FF" : SURFACE_ALT,
              paddingLeft: () => 8,
              paddingRight: () => 10,
              paddingTop: () => 4,
              paddingBottom: () => 4,
            },
          },
        ],
      };
    }

    // --- Bloco opcional de representantes ---
    let blocoRepresentantes = null;
    if (Array.isArray(representantes) && representantes.length > 0) {
      const headerReps = [
        { text: "Representante", style: "tableHeaderReps" },
        { text: "Período", style: "tableHeaderReps" },
        { text: "Cotas", style: "tableHeaderReps" },
        { text: "Valor", style: "tableHeaderReps" },
      ];

      const bodyReps = representantes.map((r) => [
        {
          text: `${r.codigo ?? ""} - ${r.nome ?? ""}`.replace(/^\s*-\s*/, ""),
        },
        {
          text: formatarPeriodo(r.dataSqlInicial, r.dataSqlFinal) || "-",
          noWrap: true,
        },
        {
          text: String(r.quantidadeCotas ?? "-"),
        },
        {
          text:
            typeof r.valor === "number"
              ? formatarBRL(r.valor)
              : String(r.valor ?? "-"),
          bold: true,
          color: BRAND_DARK,
          noWrap: true,
        },
      ]);

      blocoRepresentantes = {
        pageBreak: "before",
        stack: [
          {
            text: "REPRESENTANTES ADICIONADOS",
            fontSize: 13,
            bold: true,
            color: BRAND_DARK,
            margin: [0, 0, 0, 2],
          },
          {
            text: "Períodos, quantidades de cotas e valores associados a cada representante",
            fontSize: 8.5,
            color: TEXT_MUTED,
            margin: [0, 0, 0, 10],
          },
          {
            table: {
              headerRows: 1,
              dontBreakRows: true,
              widths: ["*", 125, 55, 100],
              body: [headerReps, ...bodyReps],
            },
            layout: {
              hLineWidth: (i, node) =>
                i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.35,
              vLineWidth: () => 0,
              hLineColor: (i) => (i <= 1 ? BRAND_DARK : BORDER_LIGHT),
              fillColor: (rowIndex) =>
                rowIndex === 0
                  ? BRAND_PRIMARY
                  : rowIndex % 2 === 0
                    ? SURFACE_ALT
                    : "#FFFFFF",
              paddingLeft: () => 7,
              paddingRight: () => 7,
              paddingTop: () => 5,
              paddingBottom: () => 5,
            },
            style: "tabelaRepresentantes",
          },
        ],
      };
    }

    const tituloRelatorio = String(
      relatorio?.pdfTitulo || relatorio?.label || "RELATÓRIO",
    ).toUpperCase();
    const categoriaRelatorio = relatorio?.categoria
      ? String(relatorio.categoria).toUpperCase()
      : "";
    const complementoTexto = complemento ? String(complemento).trim() : "";

    const docDefinition = {
      pageSize: "A4",
      pageOrientation: orientation,
      pageMargins: [marginX, 18, marginX, 42],
      content: [
        // Barra superior institucional
        {
          canvas: [
            {
              type: "rect",
              x: 0,
              y: 0,
              w: layoutInfo.larguraUtil,
              h: 3.5,
              r: 1.5,
              color: BRAND_PRIMARY,
            },
          ],
          margin: [0, 0, 0, 10],
        },

        // Cabeçalho: Logo à esquerda + Metadados à direita
        {
          columns: [
            temLogo
              ? {
                  image: logoPath,
                  width: 115,
                  margin: [0, 0, 10, 0],
                }
              : {
                  text: "PORTAL GROSCON",
                  fontSize: 14,
                  bold: true,
                  color: BRAND_PRIMARY,
                  margin: [0, 4, 10, 0],
                },
            {
              width: "*",
              stack: [
                {
                  text: [
                    { text: "Emitido por: ", color: TEXT_MUTED },
                    {
                      text: usuario?.nome || "Sistema",
                      bold: true,
                      color: TEXT_PRIMARY,
                    },
                  ],
                  alignment: "right",
                  fontSize: 7.5,
                },
                {
                  text: [
                    { text: "Emissão: ", color: TEXT_MUTED },
                    {
                      text: `${dataEmissao} às ${horaEmissao}`,
                      color: TEXT_PRIMARY,
                    },
                  ],
                  alignment: "right",
                  fontSize: 7.5,
                  margin: [0, 2, 0, 0],
                },
                {
                  text: [
                    { text: "Registros: ", color: TEXT_MUTED },
                    {
                      text: String(dados.length),
                      bold: true,
                      color: BRAND_PRIMARY,
                    },
                  ],
                  alignment: "right",
                  fontSize: 7.5,
                  margin: [0, 2, 0, 0],
                },
              ],
            },
          ],
          margin: [0, 0, 0, 10],
        },

        // Card de título e filtros
        {
          table: {
            widths: ["*"],
            body: [
              [
                {
                  stack: [
                    ...(categoriaRelatorio
                      ? [
                          {
                            text: categoriaRelatorio,
                            fontSize: 7,
                            bold: true,
                            color: BRAND_PRIMARY,
                            characterSpacing: 0.8,
                            margin: [0, 0, 0, 2],
                          },
                        ]
                      : []),
                    {
                      text: tituloRelatorio,
                      style: "header",
                    },
                    ...(complementoTexto
                      ? [
                          {
                            text: complementoTexto,
                            style: "subHeader",
                            margin: [0, 3, 0, 0],
                          },
                        ]
                      : []),
                  ],
                  fillColor: SURFACE_ALT,
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: (i) => (i === 0 ? 3 : 0.5),
            hLineColor: () => BORDER_LIGHT,
            vLineColor: (i) => (i === 0 ? BRAND_PRIMARY : BORDER_LIGHT),
            paddingLeft: () => 10,
            paddingRight: () => 10,
            paddingTop: () => 7,
            paddingBottom: () => 7,
          },
          margin: [0, 0, 0, 12],
        },

        // Tabela principal (100% centralizada)
        {
          table: {
            headerRows: 1,
            dontBreakRows: true,
            keepWithHeaderRows: 1,
            widths: layoutInfo.widths,
            body: corpoTabela,
          },
          layout: {
            hLineWidth: (i, node) => {
              if (i === 0) return 0;
              if (i === 1) return 1;
              if (i === node.table.body.length) return 0.8;
              return 0.35;
            },
            vLineWidth: () => 0,
            hLineColor: (i, node) => {
              if (i === 1) return BRAND_DARK;
              if (i === node.table.body.length) return "#CBD5E0";
              return BORDER_LIGHT;
            },
            fillColor: (rowIndex) => {
              if (rowIndex === 0) return BRAND_PRIMARY;
              return rowIndex % 2 === 0 ? SURFACE_ALT : "#FFFFFF";
            },
            paddingLeft: () => layoutInfo.padH,
            paddingRight: () => layoutInfo.padH,
            paddingTop: (rowIndex) =>
              rowIndex === 0 ? layoutInfo.padV + 1.5 : layoutInfo.padV,
            paddingBottom: (rowIndex) =>
              rowIndex === 0 ? layoutInfo.padV + 1.5 : layoutInfo.padV,
          },
          style: "tabela",
        },

        ...(blocoTotal ? [blocoTotal] : []),
        ...(blocoRepresentantes ? [blocoRepresentantes] : []),
      ],

      styles: {
        header: {
          fontSize: 13,
          bold: true,
          color: BRAND_DARK,
          alignment: "left",
        },
        subHeader: {
          fontSize: 8.5,
          color: "#4A5568",
          alignment: "left",
        },
        tableHeader: {
          bold: true,
          color: "#FFFFFF",
          alignment: "center",
          fontSize: layoutInfo.headerFontSize,
          lineHeight: 1.15,
        },
        tabela: {
          fontSize: layoutInfo.fontSize,
          alignment: "center",
          lineHeight: 1.2,
          color: TEXT_PRIMARY,
        },
        totalLabel: {
          fontSize: 8.5,
          color: "#4A5568",
          alignment: "right",
        },
        totalValue: {
          fontSize: 8.5,
          bold: true,
          color: BRAND_DARK,
          alignment: "right",
        },
        tableHeaderReps: {
          bold: true,
          color: "#FFFFFF",
          alignment: "center",
          fontSize: 9,
          lineHeight: 1.2,
        },
        tabelaRepresentantes: {
          fontSize: 8.5,
          alignment: "center",
          color: TEXT_PRIMARY,
          lineHeight: 1.25,
        },
      },

      footer: function (currentPage, pageCount) {
        return {
          margin: [marginX, 6, marginX, 0],
          stack: [
            {
              canvas: [
                {
                  type: "line",
                  x1: 0,
                  y1: 0,
                  x2: layoutInfo.larguraUtil,
                  y2: 0,
                  lineWidth: 0.5,
                  lineColor: SURFACE_SOFT,
                },
              ],
              margin: [0, 0, 0, 5],
            },
            {
              columnGap: 14,
              columns: [
                {
                  width: "*",
                  text: relatorio?.descricao || "",
                  fontSize: 6.5,
                  color: TEXT_MUTED,
                  alignment: "left",
                },
                {
                  width: 72,
                  text: `Página ${currentPage} de ${pageCount}`,
                  fontSize: 7,
                  bold: true,
                  color: BRAND_DARK,
                  alignment: "right",
                  noWrap: true,
                },
              ],
            },
          ],
        };
      },

      defaultStyle: {
        font: "Roboto",
        color: TEXT_PRIMARY,
      },
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    const chunks = [];

    pdfDoc.on("data", (chunk) => chunks.push(chunk));
    pdfDoc.on("end", () => resolve(Buffer.concat(chunks)));
    pdfDoc.on("error", reject);

    pdfDoc.end();
  });
}

module.exports = { gerarRelatorioPDF };
