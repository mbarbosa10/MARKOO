// A busca no acervo escolhe as referências do segmento da empresa e do pedido.
const test = require("node:test");
const assert = require("node:assert");
require("../public/referencias.js");
const R = globalThis.referenciasCriativas;
const ids = (e, p) => R.buscarReferencias(e, p).map((r) => r.id);

test("mercado com oferta traz a referência de oferta primeiro", () => {
  assert.deepStrictEqual(ids({ nome: "Bonamix", segmento: "Supermercado" }, "promoção de banana prata kg por 4,00 reais")[0], "mercado-03");
});
test("agro traz só referências de agro", () => {
  assert.ok(ids({ nome: "Terracode", segmento: "tecnologia para o agronegócio" }, "post sobre safra").every((id) => id.startsWith("agro-")));
});
test("segmento sem acervo não inventa referência", () => {
  assert.deepStrictEqual(ids({ nome: "Stack", segmento: "software" }, "post de vagas"), []);
});
test("toda referência tem texto e segmento conhecido", () => {
  R.REFS.forEach((r) => { assert.ok(r.texto.length > 80, r.id); r.segmentos.forEach((s) => assert.ok(R.TAGS[s], r.id + " " + s)); });
});
