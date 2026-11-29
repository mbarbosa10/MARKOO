// Memória do Mark por empresa: perfil (Business Design) + fatos aprendidos nas conversas.
// Guarda em empresas/{id}/memoria/{memId}. Expõe window.markMemoria para o chat da Home e desenha a tela
// "Memória do Mark" (Social Mídia), onde a pessoa vê, edita, adiciona e apaga o que o Mark lembra.
(() => {
  "use strict";
  const TIPOS = { decisao: "Decisão", preferencia: "Preferência", resultado: "Resultado", fato: "Fato" };
  const LIMITE = 120; // fatos por empresa; passando disso, os aprendidos mais antigos saem
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const novoId = () => "mem_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const data = (iso) => { try { return new Date(iso).toLocaleDateString("pt-BR"); } catch { return ""; } };

  /* ---------- lógica pura (também usada pelos testes) ---------- */
  const tokens = (t) => new Set(norm(t).split(" ").filter((x) => x.length >= 3));
  function parecidos(a, b) {
    const na = norm(a), nb = norm(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (Math.min(na.length, nb.length) >= 15 && (na.includes(nb) || nb.includes(na))) return true;
    const ta = tokens(a), tb = tokens(b);
    if (!ta.size || !tb.size) return false;
    let comum = 0;
    ta.forEach((x) => { if (tb.has(x)) comum++; });
    return comum / (ta.size + tb.size - comum) >= 0.7;
  }

  const CAMPOS_PERFIL = [
    ["nome", "Nome"], ["segmento", "Nicho / segmento"], ["cidade", "Cidade ou região"], ["publico", "Público-alvo"], ["tom", "Tom de voz"],
    ["produtos", "Ofertas, produtos e serviços"], ["diferenciais", "Diferenciais"], ["concorrentes", "Concorrentes"], ["objetivos", "Objetivos"],
    ["orcamento", "Orçamento de mídia"], ["evitar", "O que evitar"], ["instagram", "Instagram"], ["site", "Site ou WhatsApp"],
  ];
  const FONTES = { moderna: "moderna, sem serifa", classica: "clássica, com serifa", arredondada: "leve e arredondada" };

  function perfilTexto(e) {
    const linhas = CAMPOS_PERFIL.map(([k, r]) => (String(e?.[k] ?? "").trim() ? `${r}: ${String(e[k]).trim().replace(/\s+/g, " ").slice(0, 600)}` : "")).filter(Boolean);
    const [c1, c2, c3] = e?.cores || [];
    if (c1 || c2 || c3) linhas.push(`Brand system: cores (hex) principal ${c1 || "-"}, apoio ${c2 || "-"}, destaque ${c3 || "-"}; estilo de letra ${FONTES[e.fonte] || FONTES.moderna}; logo ${e.logo ? "cadastrada" : "não cadastrada"}`);
    return linhas.join("\n");
  }

  function memoriaTexto(itens, max = 4500) {
    const out = []; let n = 0;
    for (const m of itens) {
      const l = `- [${TIPOS[m.tipo] || "Fato"}] ${String(m.texto).replace(/\s+/g, " ")}${m.criadoEm ? ` (${data(m.criadoEm)})` : ""}`;
      if (n + l.length > max) break;
      out.push(l); n += l.length + 1;
    }
    return out.join("\n");
  }

  function limpaFatos(brutos, existentes, perfil) {
    const aceitos = [];
    for (const f of Array.isArray(brutos) ? brutos : []) {
      const texto = String(f?.texto || "").replace(/\s+/g, " ").trim().slice(0, 240);
      if (texto.length < 8) continue;
      const tipo = TIPOS[f?.tipo] ? f.tipo : "fato";
      if (existentes.some((m) => parecidos(m.texto, texto)) || aceitos.some((m) => parecidos(m.texto, texto))) continue;
      if (perfil && perfil.split("\n").some((l) => parecidos(l.replace(/^[^:]+:\s*/, ""), texto))) continue;
      aceitos.push({ tipo, texto });
    }
    return aceitos.slice(0, 6);
  }

  /* ---------- acesso a dados ---------- */
  const est = { ativa: false, cap: null, empresas: null, empresaId: "", itens: null, carregando: false, erro: null, editando: null, excluir: null, limpar: false, tipo: "fato", texto: "" };

  async function capacidades() {
    if (est.cap) return est.cap;
    const c = window.claude;
    if (!c || !c.use) throw new Error("O MARKOO não está pronto. Recarregue a página.");
    const [db, sample] = await Promise.all(["db", "sample"].map((n) => c.use(n)));
    est.cap = { db, sample };
    return est.cap;
  }

  async function listar(eid) {
    const { db } = await capacidades();
    const snap = await db.collection(`empresas/${eid}/memoria`).orderBy("criadoEm", "desc").get();
    return snap.docs.map((d) => d.data()).filter((m) => m && m.id && m.texto);
  }

  async function gravar(eid, item) {
    const { db } = await capacidades();
    await db.doc(`empresas/${eid}/memoria/${item.id}`).set(JSON.parse(JSON.stringify(item)));
  }

  // Salva fatos novos sem duplicar; devolve só os que entraram.
  async function adicionar(eid, fatos, { origem = "mark", conversaId = null, perfil = "" } = {}) {
    const existentes = await listar(eid);
    const novos = limpaFatos(fatos, existentes, perfil);
    const agora = new Date().toISOString();
    const salvos = [];
    for (const f of novos) {
      const item = { id: novoId(), empresaId: eid, tipo: f.tipo, texto: f.texto, origem, conversaId, criadoEm: agora, atualizadoEm: agora };
      await gravar(eid, item);
      salvos.push(item);
    }
    // Acima do limite, descarta os aprendidos mais antigos (os escritos à mão ficam).
    const todos = [...salvos, ...existentes];
    const excesso = todos.length - LIMITE;
    if (excesso > 0) {
      const { db } = await capacidades();
      for (const m of todos.filter((x) => x.origem === "mark").reverse().slice(0, excesso)) await db.doc(`empresas/${eid}/memoria/${m.id}`).delete();
    }
    return salvos;
  }

  async function apagar(eid, id) {
    const { db } = await capacidades();
    await db.doc(`empresas/${eid}/memoria/${id}`).delete();
  }

  /* ---------- aprendizado ---------- */
  function promptExtrair(empresa, trechos, existentes) {
    const conversa = trechos.map((t) => `${t.role === "user" ? "Usuário" : "Mark"}: ${String(t.content).slice(0, 2500)}`).join("\n\n");
    return `Você mantém a memória de um assistente de uma agência de marketing sobre UMA empresa: ${empresa.nome}.

PERFIL JÁ CADASTRADO (não repita):
${perfilTexto(empresa) || "(vazio)"}

JÁ LEMBRADO (não repita nem reescreva):
${existentes.length ? memoriaTexto(existentes.slice(0, 60), 4000) : "(nada ainda)"}

CONVERSA (somente os trechos sobre esta empresa):
${conversa}

Extraia só fatos NOVOS e úteis para conversas futuras sobre esta empresa, ditos ou decididos pelo usuário:
- decisao: o que foi aprovado, escolhido ou descartado.
- preferencia: como o usuário gosta que as coisas sejam feitas (estilo, tom, formatos, o que não gosta).
- resultado: números, o que funcionou ou não funcionou.
- fato: novidades do negócio (produto, preço, promoção, prazo, concorrente, equipe).

Regras: não invente. Uma sugestão do Mark só vale se o usuário aceitou. Não registre perguntas, dúvidas nem conversa genérica. Nada que já esteja no perfil ou na memória. Nada de outras empresas. Cada fato é uma frase curta e autônoma (entende-se sozinha, sem "ele", "isso" ou "como falamos"), em português do Brasil. No máximo 6; se não há nada útil, devolva a lista vazia.

Responda somente com JSON: {"fatos":[{"tipo":"decisao|preferencia|resultado|fato","texto":""}]}`;
  }

  async function extrair({ empresa, trechos, conversaId }) {
    if (!empresa?.id || !trechos?.length) return [];
    const { sample } = await capacidades();
    const existentes = await listar(empresa.id);
    const r = await sample.json(promptExtrair(empresa, trechos, existentes));
    return adicionar(empresa.id, r?.fatos, { origem: "mark", conversaId: conversaId || null, perfil: perfilTexto(empresa) });
  }

  window.markMemoria = { TIPOS, listar, adicionar, apagar, extrair, perfilTexto, memoriaTexto, parecidos, limpaFatos, norm };

  /* ---------- tela "Memória do Mark" ---------- */
  const $main = () => document.getElementById("main");
  const empresa = () => (est.empresas || []).find((e) => e.id === est.empresaId) || null;

  async function carregarEmpresas() {
    const { db } = await capacidades();
    const snap = await db.collection("empresas").orderBy("atualizadoEm", "desc").get();
    est.empresas = snap.docs.map((d) => d.data());
    if (!est.empresaId && est.empresas.length) est.empresaId = est.empresas[0].id;
  }

  async function carregarItens() {
    const e = empresa();
    est.itens = null; est.editando = null; est.excluir = null; est.limpar = false;
    if (!e) return;
    est.carregando = true; desenhar();
    try { est.itens = await listar(e.id); est.erro = null; }
    catch (err) { console.warn(err); est.itens = []; est.erro = "Não consegui carregar a memória desta empresa."; }
    est.carregando = false; desenhar();
  }

  function linha(m) {
    const ed = est.editando === m.id;
    const conf = est.excluir === m.id;
    const corpo = ed
      ? `<textarea data-mm-edit rows="2" maxlength="240" aria-label="Editar o que o Mark lembra">${esc(m.texto)}</textarea>
         <div class="row" style="gap:8px"><select data-mm-edit-tipo aria-label="Tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${m.tipo === k ? "selected" : ""}>${v}</option>`).join("")}</select>
         <button class="b sm primary" type="button" data-mm="salvar-edicao" data-id="${esc(m.id)}">Salvar</button><button class="b sm ghost" type="button" data-mm="cancelar">Cancelar</button></div>`
      : `<div>${esc(m.texto)}</div>`;
    const acoes = ed ? "" : conf
      ? `<span class="muted s">Apagar esta lembrança?</span><button class="b sm" type="button" data-mm="apagar-sim" data-id="${esc(m.id)}">Apagar</button><button class="b sm ghost" type="button" data-mm="apagar-nao">Manter</button>`
      : `<button class="b sm ghost" type="button" data-mm="editar" data-id="${esc(m.id)}">Editar</button><button class="b sm ghost" type="button" data-mm="apagar" data-id="${esc(m.id)}">Apagar</button>`;
    return `<li class="mm-item"><div class="mm-corpo"><span class="mm-tag mm-${esc(m.tipo)}">${esc(TIPOS[m.tipo] || "Fato")}</span>${corpo}<small class="muted">${m.origem === "mark" ? "Aprendido pelo Mark" : "Escrito por você"} · ${esc(data(m.criadoEm))}</small></div><div class="mm-acoes">${acoes}</div></li>`;
  }

  function html() {
    const intro = `<div class="intro"><div class="stack" style="gap:6px"><h1 class="hero">Memória do Mark</h1><p class="muted">O que o Mark lembra de cada empresa. Ele usa o perfil do Business Design e estas anotações em todo chat, sem você precisar explicar de novo. Edite ou apague o que estiver errado.</p></div></div>`;
    if (est.empresas === null) return `<div id="memMk">${intro}<div class="state-big">Carregando…</div></div>`;
    if (!est.empresas.length) return `<div id="memMk">${intro}<div class="state-big">Cadastre uma empresa em Business Design para o Mark começar a lembrar dela.</div></div>`;
    const e = empresa();
    const sel = `<label class="f">Empresa<select data-mm-emp>${est.empresas.map((x) => `<option value="${esc(x.id)}" ${x.id === est.empresaId ? "selected" : ""}>${esc(x.nome || "Sem nome")}</option>`).join("")}</select></label>`;
    const perfil = perfilTexto(e);
    const lista = est.carregando || est.itens === null ? `<p class="muted">Carregando…</p>`
      : est.itens.length ? `<ul class="mm-lista">${est.itens.map(linha).join("")}</ul>` : `<p class="muted">O Mark ainda não anotou nada desta empresa. Ele aprende conforme vocês conversam, e você também pode escrever abaixo.</p>`;
    const limpar = est.itens?.length ? (est.limpar
      ? `<div class="row" style="gap:8px;align-items:center"><span class="muted s">Apagar todas as ${est.itens.length} lembranças de ${esc(e.nome)}?</span><button class="b sm" type="button" data-mm="limpar-sim">Apagar tudo</button><button class="b sm ghost" type="button" data-mm="limpar-nao">Cancelar</button></div>`
      : `<div><button class="b sm ghost" type="button" data-mm="limpar">Apagar tudo desta empresa</button></div>`) : "";
    return `<div id="memMk">${intro}
      <div class="panel stack">${sel}</div>
      ${est.erro ? `<div class="state-big bad" role="alert">${esc(est.erro)}</div>` : ""}
      <div class="panel stack"><h2>O que o Mark lembra de ${esc(e.nome || "esta empresa")}</h2>${lista}${limpar}
        <div class="mm-novo"><h3>Adicionar uma lembrança</h3><div class="row" style="gap:8px;flex-wrap:wrap"><select data-mm-tipo aria-label="Tipo">${Object.entries(TIPOS).map(([k, v]) => `<option value="${k}" ${est.tipo === k ? "selected" : ""}>${v}</option>`).join("")}</select>
        <input data-mm-texto maxlength="240" placeholder="ex.: Aprovou promoção de 20% no clareamento até 30/11" value="${esc(est.texto)}" style="flex:1;min-width:220px"><button class="b primary" type="button" data-mm="adicionar" ${est.texto.trim().length < 8 ? "disabled" : ""}>Adicionar</button></div></div></div>
      <div class="panel stack"><h2>Perfil cadastrado</h2><p class="muted">Vem do Business Design e também vai para o Mark. Para mudar, edite a empresa lá.</p>${perfil ? `<pre class="mm-perfil">${esc(perfil)}</pre>` : `<p class="muted">Perfil vazio.</p>`}</div></div>`;
  }

  function desenhar() {
    const main = $main();
    if (!main || !est.ativa) return;
    const antes = document.activeElement?.hasAttribute?.("data-mm-texto");
    const pos = document.activeElement?.selectionStart;
    main.innerHTML = html();
    if (antes) { const el = main.querySelector("[data-mm-texto]"); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* sem cursor */ } } }
  }

  function marcarNav(sim) {
    const b = document.getElementById("btnMem");
    if (!b) return;
    if (sim) { document.querySelectorAll(".nav-i[aria-current]").forEach((x) => x.setAttribute("aria-current", "false")); b.setAttribute("aria-current", "page"); }
    else b.setAttribute("aria-current", "false");
  }

  async function abrir() {
    est.ativa = true; est.erro = null;
    window.markooForaDoChat?.();
    
    marcarNav(true); desenhar();
    try { await carregarEmpresas(); } catch (err) { console.warn(err); est.empresas = []; est.erro = "Não consegui carregar as empresas."; }
    desenhar();
    await carregarItens();
  }

  async function acao(a, id) {
    const e = empresa(); if (!e) return;
    try {
      if (a === "editar") { est.editando = id; est.excluir = null; return desenhar(); }
      if (a === "cancelar") { est.editando = null; return desenhar(); }
      if (a === "apagar") { est.excluir = id; est.editando = null; return desenhar(); }
      if (a === "apagar-nao") { est.excluir = null; return desenhar(); }
      if (a === "apagar-sim") { await apagar(e.id, id); est.itens = est.itens.filter((m) => m.id !== id); est.excluir = null; return desenhar(); }
      if (a === "limpar") { est.limpar = true; return desenhar(); }
      if (a === "limpar-nao") { est.limpar = false; return desenhar(); }
      if (a === "limpar-sim") { for (const m of est.itens) await apagar(e.id, m.id); est.itens = []; est.limpar = false; return desenhar(); }
      if (a === "salvar-edicao") {
        const texto = String($main().querySelector("[data-mm-edit]")?.value || "").replace(/\s+/g, " ").trim().slice(0, 240);
        const tipo = $main().querySelector("[data-mm-edit-tipo]")?.value;
        const m = est.itens.find((x) => x.id === id);
        if (!m || texto.length < 3) return;
        Object.assign(m, { texto, tipo: TIPOS[tipo] ? tipo : m.tipo, atualizadoEm: new Date().toISOString() });
        await gravar(e.id, m); est.editando = null; return desenhar();
      }
      if (a === "adicionar") {
        const texto = est.texto.replace(/\s+/g, " ").trim().slice(0, 240);
        if (texto.length < 8) return;
        if (est.itens.some((m) => parecidos(m.texto, texto))) { est.erro = "O Mark já lembra algo muito parecido com isso."; return desenhar(); }
        const agora = new Date().toISOString();
        const item = { id: novoId(), empresaId: e.id, tipo: est.tipo, texto, origem: "manual", conversaId: null, criadoEm: agora, atualizadoEm: agora };
        await gravar(e.id, item); est.itens.unshift(item); est.texto = ""; est.erro = null; return desenhar();
      }
    } catch (err) { console.warn(err); est.erro = "Não consegui salvar a alteração. Tente de novo."; desenhar(); }
  }

  function iniciar() {
    const sub = document.getElementById("navSocial");
    const main = $main();
    if (!sub || !main || document.getElementById("btnMem")) return;
    const st = document.createElement("style");
    st.textContent = `.mm-lista{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
.mm-item{display:flex;gap:12px;justify-content:space-between;align-items:flex-start;border:1px solid var(--line,#e3e1da);border-radius:12px;padding:10px 12px}
.mm-corpo{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1;overflow-wrap:anywhere}.mm-corpo textarea{width:100%}
.mm-acoes{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;align-items:center}
.mm-tag{align-self:flex-start;font-size:.72em;font-weight:600;padding:1px 8px;border-radius:999px;background:var(--soft,#f1f0ec)}
.mm-novo{display:flex;flex-direction:column;gap:8px;border-top:1px solid var(--line,#e3e1da);padding-top:12px}.mm-novo h3{margin:0}
.mm-perfil{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;font-size:.9em;margin:0;background:var(--soft,#f1f0ec);padding:12px;border-radius:10px}
@media (max-width:640px){.mm-item{flex-direction:column}.mm-acoes{justify-content:flex-start}}`;
    document.head.appendChild(st);
    const b = document.createElement("button");
    b.className = "nav-i sub"; b.id = "btnMem"; b.type = "button"; b.title = "Memória do Mark";
    b.innerHTML = `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3.5a3 3 0 0 0-3 3 2.8 2.8 0 0 0-1 2.2c0 1 .5 1.8 1.3 2.3A3 3 0 0 0 7 16.5h.5V3.5H7zM13 3.5a3 3 0 0 1 3 3 2.8 2.8 0 0 1 1 2.2c0 1-.5 1.8-1.3 2.3A3 3 0 0 1 13 16.5h-.5V3.5h.5z"/><path d="M10 3v14"/></svg><span class="txt">Memória do Mark</span>`;
    // O item saiu da barra lateral: a tela abre pelo menu do usuário (window.memoriaMark.abrir).
    b.addEventListener("click", abrir);
    window.memoriaMark = { abrir };
    document.querySelector("aside")?.addEventListener("click", (ev) => {
      const t = ev.target.closest?.(".nav-i");
      if (t && t !== b && !t.classList.contains("nav-grp")) { est.ativa = false; marcarNav(false); }
    }, true);
    new MutationObserver(() => { if (est.ativa && !document.getElementById("memMk")) desenhar(); }).observe(main, { childList: true });
    main.addEventListener("input", (ev) => {
      if (!est.ativa || !ev.target.hasAttribute?.("data-mm-texto")) return;
      est.texto = ev.target.value;
      const bt = main.querySelector('[data-mm="adicionar"]'); if (bt) bt.disabled = est.texto.trim().length < 8;
    });
    main.addEventListener("change", (ev) => {
      if (!est.ativa) return;
      if (ev.target.hasAttribute?.("data-mm-emp")) { est.empresaId = ev.target.value; est.erro = null; carregarItens(); }
      else if (ev.target.hasAttribute?.("data-mm-tipo")) est.tipo = ev.target.value;
    });
    main.addEventListener("click", (ev) => {
      const t = ev.target.closest?.("[data-mm]");
      if (est.ativa && t) acao(t.getAttribute("data-mm"), t.getAttribute("data-id"));
    });
    main.addEventListener("keydown", (ev) => {
      if (est.ativa && ev.key === "Enter" && ev.target.hasAttribute?.("data-mm-texto")) { ev.preventDefault(); acao("adicionar"); }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
