/* Núcleo do EcoPlantão: regras de valor + geração da planilha a partir do modelo.
   Funciona no navegador (window.EcoCore) e no Node (para testes). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EcoCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Valores oficiais da planilha: 1100/0,95 e 100/0,95 -> 22000/19 e 2000/19.
  // Contas em inteiros (centavos) para não haver erro de ponto flutuante.
  const REGRAS = { porPeriodo: 10, pesoEstresse: 2, periodoNum: 22000, extraNum: 2000, den: 19 };

  const TIPO_ECO = "ECOCARDIOGRAMA";
  const TIPO_ESTRESSE = "ECOCARDIOGRAMA ESTRESSE";
  const PERIODO_INTRAOP = "Intraoperatório";
  const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO",
    "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

  const TITULOS = { MORUMBI: "REDE D'OR SÃO LUIZ MORUMBI" };

  // ---------- regras ----------
  function peso(a) { return a.tipoExame === TIPO_ESTRESSE ? REGRAS.pesoEstresse : 1; }

  function agruparPeriodos(atendimentos) {
    const ord = atendimentos.map((a, i) => [a, i])
      .sort((x, y) => (x[0].data < y[0].data ? -1 : x[0].data > y[0].data ? 1 : x[1] - y[1]))
      .map((x) => x[0]);
    const periodos = [], indice = new Map();
    for (const a of ord) {
      if (a.tipoPeriodo === PERIODO_INTRAOP) {
        periodos.push({ data: a.data, tipoPeriodo: a.tipoPeriodo, atendimentos: [a] });
        continue;
      }
      const k = a.data + "|" + a.tipoPeriodo;
      if (!indice.has(k)) {
        const p = { data: a.data, tipoPeriodo: a.tipoPeriodo, atendimentos: [] };
        indice.set(k, p); periodos.push(p);
      }
      indice.get(k).atendimentos.push(a);
    }
    return periodos.map((p, i) => [p, i])
      .sort((x, y) => (x[0].data < y[0].data ? -1 : x[0].data > y[0].data ? 1 : x[1] - y[1]))
      .map((x) => x[0]);
  }

  const qtdFisica = (p) => p.atendimentos.length;
  const qtdPonderada = (p) => p.atendimentos.reduce((s, a) => s + peso(a), 0);
  const extras = (p) => (p.tipoPeriodo === PERIODO_INTRAOP ? 0 : Math.max(0, qtdPonderada(p) - REGRAS.porPeriodo));

  /** valor do período em centavos (inteiro), arredondado meio-para-cima */
  function valorCentavos(p) {
    const num = REGRAS.periodoNum + extras(p) * REGRAS.extraNum;           // em "reais x 19"
    return Math.floor((num * 100 * 2 + REGRAS.den) / (REGRAS.den * 2));
  }
  const totalCentavos = (periodos) => periodos.reduce((s, p) => s + valorCentavos(p), 0);

  function alertas(periodos, informados) {
    const out = [];
    const vistos = new Map();
    for (const p of periodos) for (const a of p.atendimentos) {
      const k = String(a.atend);
      if (!vistos.has(k)) vistos.set(k, []);
      vistos.get(k).push(dm(p.data) + " " + p.tipoPeriodo);
    }
    for (const [k, onde] of vistos) if (onde.length > 1)
      out.push({ nivel: "info", texto: "Atendimento " + k + " aparece " + onde.length + " vezes (" + onde.join("; ") + "). Pode ser exame repetido a pedido: confira a etiqueta." });
    if (informados) for (const p of periodos) {
      const qi = informados[p.data + "|" + p.tipoPeriodo];
      if (qi != null && p.tipoPeriodo !== PERIODO_INTRAOP && qi !== qtdPonderada(p))
        out.push({ nivel: "aviso", texto: dm(p.data) + " " + p.tipoPeriodo + ": informado " + qi + " exames, as etiquetas somam " + qtdPonderada(p) + "." });
    }
    return out;
  }
  const dm = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  // ---------- planilha ----------
  const clone = (o) => JSON.parse(JSON.stringify(o));

  /** Preenche o modelo (xlsx do hospital) e devolve ArrayBuffer/Buffer do novo xlsx. */
  async function gerarXlsx(ExcelJS, modelo, o) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(modelo);
    const prod = wb.getWorksheet("PRODUÇÃO");
    const cib = wb.getWorksheet("CIBAN");
    const cols = "ABCDEF".split("");

    const normal = {}, negrito = {};
    for (const c of cols) { normal[c] = clone(prod.getCell(c + "2").style); negrito[c] = clone(prod.getCell(c + "15").style); }
    const stQtd = clone(prod.getCell("G2").style), stVal = clone(prod.getCell("H2").style);
    const stTotG = clone(prod.getCell("G42").style), stTotH = clone(prod.getCell("H42").style);
    const vazio = clone(prod.getCell("A41").style);
    const altura = prod.getRow(2).height;

    for (const m of [...prod.model.merges]) prod.unMergeCells(m);
    for (let r = 2; r <= 70; r++) {
      for (let c = 1; c <= 8; c++) { const cell = prod.getCell(r, c); cell.value = null; cell.style = clone(vazio); }
      prod.getRow(r).height = undefined;
    }

    let r = 2;
    for (const p of o.periodos) {
      const ini = r;
      for (const a of p.atendimentos) {
        const estresse = a.tipoExame === TIPO_ESTRESSE;
        for (let k = 0; k < (estresse ? 2 : 1); k++) {
          const [y, m, d] = p.data.split("-").map(Number);
          const vals = [new Date(Date.UTC(y, m - 1, d)), Number(a.atend), p.tipoPeriodo, o.unidade, o.medico, a.tipoExame];
          cols.forEach((c, i) => { const cell = prod.getCell(c + r); cell.value = vals[i]; cell.style = clone((estresse ? negrito : normal)[c]); });
          prod.getRow(r).height = altura;
          r++;
        }
      }
      const fim = r - 1;
      for (let row = ini; row <= fim; row++) { prod.getCell("G" + row).style = clone(stQtd); prod.getCell("H" + row).style = clone(stVal); }
      prod.getCell("G" + ini).value = qtdPonderada(p);
      prod.getCell("H" + ini).value = valorCentavos(p) / 100;
      if (fim > ini) { prod.mergeCells("G" + ini + ":G" + fim); prod.mergeCells("H" + ini + ":H" + fim); }
    }
    const ultima = r - 1, linhaTotal = ultima + 3;
    const tot = totalCentavos(o.periodos) / 100;
    prod.getCell("G" + linhaTotal).value = "VALOR TOTAL";
    prod.getCell("G" + linhaTotal).style = clone(stTotG);
    prod.getCell("H" + linhaTotal).value = { formula: "SUM(H2:H" + ultima + ")", result: tot };
    prod.getCell("H" + linhaTotal).style = clone(stTotH);

    cib.getCell("B2").value = o.titulo || TITULOS[o.unidade] || o.unidade;
    cib.getCell("J10").value = MESES[o.mes - 1] + "/" + o.ano;
    cib.getCell("J11").value = o.medico;
    cib.getCell("W16").value = { formula: "PRODUÇÃO!H" + linhaTotal, result: tot };
    cib.getCell("W19").value = { formula: "W16", result: tot };

    return wb.xlsx.writeBuffer();
  }

  return { REGRAS, TIPO_ECO, TIPO_ESTRESSE, PERIODO_INTRAOP, MESES, TITULOS,
    agruparPeriodos, qtdFisica, qtdPonderada, extras, valorCentavos, totalCentavos, alertas, brl, dm, gerarXlsx };
});
