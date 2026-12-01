// Cada regra do lint tem um caso tirado da falha que a originou.
const test = require("node:test");
const assert = require("node:assert");
require("../public/lint-criativo.js");
const lint = globalThis.lintCriativo;

const fonte = "a bold modern geometric sans-serif (Inter / Helvetica Neue style)";
const ctx = { fonte, fonteChave: "moderna", comLogo: true, copy: { variacoes: [{ titulo: "Colheita que rende" }] } };
const bom = `4:5 portrait composition; leave the top 14% and bottom 14% free of text and logo. Farmer at golden hour, candid. Headline "Colheita que rende" in ${fonte}. Reproduce the reference logo small in the bottom right corner. Avoid: gradients, vignette, script fonts.`;
const regras = (p, c = ctx) => lint.verificar([{ prompt: p }], c).map((e) => e.regra);

test("prompt limpo passa sem erros (negações não contam)", () => {
  assert.deepStrictEqual(regras(bom), []);
});
test("sem-degrade: pede degradê", () => {
  const p = bom + " A deep green gradient fades over the sky behind the title.";
  assert.ok(regras(p).includes("sem-degrade"));
  assert.ok(!/gradient/.test(lint.consertar([{ prompt: p }], ctx)[0].prompt.replace(/Avoid:[^\n]*/, "")));
});
test("fonte-unica: serifada ou manuscrita com marca moderna", () => {
  assert.ok(regras(bom + " Subtitle in an elegant Didone serif.").includes("fonte-unica"));
  assert.ok(regras(bom + " One word in hand-lettered brush script.").includes("fonte-unica"));
  const c = lint.consertar([{ prompt: bom + " Subtitle in an elegant Didone serif." }], ctx)[0].prompt;
  assert.deepStrictEqual(regras(c), []);
});
test("fonte-unica: marca clássica exige serifa e proíbe sans", () => {
  const c2 = { ...ctx, fonteChave: "classica", fonte: "a high-contrast classic serif" };
  assert.ok(regras(bom, c2).includes("fonte-unica"));
});
test("formato e respiro", () => {
  const p = "Farmer at golden hour. Headline \"Colheita que rende\" in a sans. Logo bottom right.";
  const r = regras(p);
  assert.ok(r.includes("formato-4-5") && r.includes("respiro-topo"));
  assert.deepStrictEqual(regras(lint.consertar([{ prompt: p }], ctx)[0].prompt), []);
});
test("logo-sem-caixa", () => {
  assert.ok(regras(bom + " Place the logo inside a white square badge.").includes("logo-sem-caixa"));
});
test("texto-da-copy", () => {
  assert.ok(regras(bom.replace("Colheita que rende", "Outro título")).includes("texto-da-copy"));
});
test("opcoes-diferentes, exceto em carrossel", () => {
  const dois = [{ prompt: bom }, { prompt: bom }];
  assert.ok(lint.verificar(dois, { ...ctx, copy: null }).some((e) => e.regra === "opcoes-diferentes"));
  assert.ok(!lint.verificar(dois, { ...ctx, copy: null, serie: true }).some((e) => e.regra === "opcoes-diferentes"));
});
test("toda regra registra a falha de origem", () => {
  [...lint.REGRAS, ...lint.REGRAS_CONJUNTO].forEach((r) => assert.ok(r.origem, r.id));
});
test("diferente-do-historico: conceito ou prompt repetido de criativo recente", () => {
  const hist = [{ conceito: "Produtor no campo ao pôr do sol mostrando o celular", prompt: bom }];
  const c = { ...ctx, historico: hist };
  assert.ok(lint.verificar([{ conceito: "Produtor no campo ao pôr do sol mostrando o celular", prompt: "x" }], c).some((e) => e.regra === "diferente-do-historico"));
  assert.ok(!lint.verificar([{ conceito: "Mapa de talhões desenhado à mão", prompt: "Top-down illustration of field plots" }], c).some((e) => e.regra === "diferente-do-historico"));
});
test("sem-grafismo-solto: círculos concêntricos decorativos", () => {
  const p = bom + " Thin black concentric circles overlap the hand and notebook as a graphic motif.";
  assert.ok(regras(p).includes("sem-grafismo-solto"));
  assert.deepStrictEqual(regras(lint.consertar([{ prompt: p }], ctx)[0].prompt), []);
  assert.ok(!regras(bom + " No circles or rings.").includes("sem-grafismo-solto"));
});
test("elemento-com-texto: chip de vidro fosco sem texto", () => {
  const p = bom + " A frosted glass chip floats at the top right.";
  assert.ok(regras(p).includes("elemento-com-texto"));
  assert.deepStrictEqual(regras(lint.consertar([{ prompt: p }], ctx)[0].prompt), []);
  assert.ok(!regras(bom + ' A frosted glass chip reads "Fale conosco".').includes("elemento-com-texto"));
});
