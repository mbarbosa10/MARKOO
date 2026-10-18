// Social Mídia → Imagens IA: gera imagens para Instagram com a identidade visual cadastrada em Business Design.
// Módulo à parte da página: usa só as capacidades window.claude (db, sample, imagem, storage, downloads).
(() => {
  const FORMATOS = {
    vertical: { nome: "Vertical (feed 4:5 e story 9:16)", dica: "Sai em 2:3. Mantenha o assunto no centro: o Instagram recorta as bordas." },
    quadrado: { nome: "Quadrado (1:1)", dica: "Sai em 1:1, igual ao post quadrado do feed." },
  };

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const novoId = () => "img_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const FONTES = { moderna: "modern sans-serif", classica: "classic serif", arredondada: "friendly rounded sans-serif" };

  const est = {
    ativa: false,
    cap: null,
    empresas: null,
    empresaId: "",
    ideia: "",
    texto: "",
    formato: "vertical",
    qtd: 2,
    usarLogo: true,
    gerando: null,
    erro: null,
    aviso: null,
    opcoes: [],
    legenda: "",
    salvas: [],
    urls: {},
    carregandoSalvas: false,
  };

  const empresa = () => (est.empresas || []).find((e) => e.id === est.empresaId) || null;
  const $main = () => document.getElementById("main");

  async function capacidades() {
    if (est.cap) return est.cap;
    const c = window.claude;
    if (!c || !c.use) throw new Error("O MARKOO não está pronto. Recarregue a página.");
    const [db, sample, imagem, storage, downloads] = await Promise.all(["db", "sample", "imagem", "storage", "downloads"].map((n) => c.use(n)));
    est.cap = { db, sample, imagem, storage, downloads };
    return est.cap;
  }

  async function carregarEmpresas() {
    const { db } = await capacidades();
    const snap = await db.collection("empresas").orderBy("atualizadoEm", "desc").get();
    est.empresas = snap.docs.map((d) => d.data());
    if (!est.empresaId && est.empresas.length) est.empresaId = est.empresas[0].id;
  }

  async function carregarSalvas() {
    est.salvas = [];
    est.urls = {};
    const e = empresa();
    if (!e) return;
    est.carregandoSalvas = true;
    desenhar();
    try {
      const { db, storage } = await capacidades();
      const snap = await db.collection(`empresas/${e.id}/imagens`).orderBy("criadoEm", "desc").get();
      est.salvas = snap.docs.map((d) => d.data());
      await Promise.all(est.salvas.map(async (s) => { try { est.urls[s.id] = await storage.url(s.caminho); } catch { /* imagem sem link */ } }));
    } catch (err) {
      est.erro = "Não consegui carregar as imagens salvas.";
      console.warn(err);
    }
    est.carregandoSalvas = false;
    desenhar();
  }

  // Reduz o logo antes de enviar, para o pedido caber no limite da Vercel.
  function logoPequeno(src) {
    return new Promise((ok) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 512 / Math.max(img.width, img.height, 1));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        ok(c.toDataURL("image/png"));
      };
      img.onerror = () => ok(null);
      img.src = src;
    });
  }

  function briefing(e) {
    const linhas = [
      ["Empresa", e.nome], ["Segmento", e.segmento], ["Cidade", e.cidade], ["Tom de voz", e.tom], ["Público", e.publico],
      ["Produtos e serviços", e.produtos], ["Diferenciais", e.diferenciais], ["Objetivo nas redes", e.objetivos], ["Evitar", e.evitar],
    ].filter(([, v]) => v);
    const [c1, c2, c3] = e.cores || [];
    linhas.push(["Cores da marca (hex)", `principal ${c1 || "-"}, apoio ${c2 || "-"}, destaque ${c3 || "-"}`]);
    linhas.push(["Estilo de letra", FONTES[e.fonte] || FONTES.moderna]);
    return linhas.map(([k, v]) => `${k}: ${v}`).join("\n");
  }

  async function montarPrompt(e) {
    const { sample } = await capacidades();
    const vertical = est.formato === "vertical";
    const pedido = `Você cria o prompt para um gerador de imagens (gpt-image) que faz a imagem de um post de Instagram.

MARCA:
${briefing(e)}

IDEIA DO POST: ${est.ideia}
FORMATO: ${vertical ? "vertical 2:3, assunto principal centralizado com margem de segurança nas bordas (o Instagram recorta para 4:5 ou 9:16)" : "quadrado 1:1"}
TEXTO NA IMAGEM: ${est.texto ? `renderizar exatamente, sem erros de ortografia: "${est.texto}"` : "nenhum"}

Regras do prompt: em inglês, entre 80 e 150 palavras; descreva cena, estilo (fotografia ou ilustração coerente com o segmento), iluminação e composição; use a paleta da marca nos hex informados (fundo, objetos, luz); deixe uma área limpa para respiro; ${est.texto ? "descreva a tipografia do texto no estilo de letra da marca" : "escreva 'no text, no letters, no logos, no watermark'"}; não invente logos nem marcas; respeite o que a marca quer evitar.
Escreva também uma legenda curta em português do Brasil no tom de voz da marca, com 3 a 5 hashtags.

Responda somente com JSON: {"prompt": "...", "legenda": "..."}`;
    try {
      const r = await sample.json(pedido);
      if (!r || typeof r.prompt !== "string" || !r.prompt.trim()) throw new Error("O agente não montou o pedido da imagem.");
      return { prompt: r.prompt.trim(), legenda: typeof r.legenda === "string" ? r.legenda.trim() : "" };
    } catch (err) {
      /* Sem o agente de texto, a imagem sai com um pedido montado aqui mesmo; só a legenda fica de fora. */
      console.warn(err);
      est.aviso = `Sem legenda sugerida: ${err instanceof Error ? err.message : "o agente não respondeu"}`;
      return { prompt: promptLocal(e), legenda: "" };
    }
  }

  function promptLocal(e) {
    const vertical = est.formato === "vertical";
    const [c1, c2, c3] = e.cores || [];
    return [
      `Instagram post image for ${e.nome || "a brand"}${e.segmento ? `, a ${e.segmento}` : ""}${e.cidade ? ` in ${e.cidade}, Brazil` : ""}.`,
      `Subject: ${est.ideia}.`,
      `Brand palette: ${[c1, c2, c3].filter(Boolean).join(", ")}; use these colors for background, objects and light.`,
      e.tom ? `Mood: ${e.tom}.` : "",
      e.publico ? `Audience: ${e.publico}.` : "",
      vertical ? "Vertical 2:3 composition, main subject centered with safe margins on all edges." : "Square 1:1 composition.",
      "Professional advertising look, natural lighting, clean area for breathing room.",
      est.texto ? `Render this text exactly, spelled correctly: "${est.texto}".` : "No text, no letters, no logos, no watermark.",
      e.evitar ? `Avoid: ${e.evitar}.` : "",
    ].filter(Boolean).join(" ");
  }

  async function gerar() {
    const e = empresa();
    if (!e || !est.ideia.trim() || est.gerando) return;
    est.erro = null;
    est.aviso = null;
    est.opcoes = [];
    est.legenda = "";
    try {
      const { imagem } = await capacidades();
      est.gerando = "Montando o pedido com a identidade da marca…";
      desenhar();
      const { prompt, legenda } = await montarPrompt(e);
      est.gerando = `Gerando ${est.qtd === 1 ? "a imagem" : est.qtd + " opções"}… leva até um minuto.`;
      desenhar();
      const referencia = est.usarLogo && e.logo ? await logoPequeno(e.logo) : null;
      est.opcoes = await imagem.gerar({ prompt, formato: est.formato, n: est.qtd, ...(referencia ? { referencia } : {}) });
      est.legenda = legenda;
    } catch (err) {
      est.erro = err instanceof Error ? err.message : "Não consegui gerar a imagem.";
    }
    est.gerando = null;
    desenhar();
  }

  async function salvar(i) {
    const e = empresa();
    const src = est.opcoes[i];
    if (!e || !src) return;
    try {
      const { db, storage } = await capacidades();
      const id = novoId();
      const blob = await (await fetch(src)).blob();
      const caminho = `${e.id}/${id}.jpg`;
      await storage.enviar(caminho, blob);
      await db.doc(`empresas/${e.id}/imagens/${id}`).set({ id, empresaId: e.id, caminho, ideia: est.ideia, formato: est.formato, legenda: est.legenda, criadoEm: new Date().toISOString() });
      est.opcoes[i] = null;
      est.opcoes = est.opcoes.filter(Boolean);
      await carregarSalvas();
    } catch (err) {
      est.erro = err instanceof Error ? err.message : "Não consegui salvar a imagem.";
      desenhar();
    }
  }

  async function baixar(src, nome) {
    const { downloads } = await capacidades();
    await downloads.save({ filename: nome, data: await (await fetch(src)).blob() });
  }

  async function excluir(id) {
    const s = est.salvas.find((x) => x.id === id);
    const e = empresa();
    if (!s || !e || !confirm("Excluir esta imagem?")) return;
    try {
      const { db, storage } = await capacidades();
      await storage.apagar(s.caminho);
      await db.doc(`empresas/${e.id}/imagens/${id}`).delete();
      await carregarSalvas();
    } catch (err) {
      est.erro = err instanceof Error ? err.message : "Não consegui excluir.";
      desenhar();
    }
  }

  function html() {
    if (est.empresas === null) return `<div id="imgIA"><div class="state-big">Carregando…</div></div>`;
    const e = empresa();
    const intro = `<div class="intro"><div class="stack" style="gap:6px"><h1 class="hero">Imagens com IA</h1><p class="muted">Crie a imagem de um post de Instagram a partir da identidade visual da empresa: cores, estilo de letra, tom de voz, público e logo do Business Design.</p></div></div>`;
    if (!est.empresas.length) return `<div id="imgIA">${intro}<div class="state-big">Cadastre uma empresa em Business Design para gerar imagens com a identidade dela.</div></div>`;
    const cores = (e.cores || []).map((c) => `<span title="${esc(c)}" style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${esc(c)};border:1px solid rgba(0,0,0,.15)"></span>`).join("");
    const opcoes = est.opcoes.length
      ? `<div class="panel stack"><h2>Opções geradas</h2><div class="emp-grid">${est.opcoes.map((src, i) => `<article class="emp-card"><img src="${esc(src)}" alt="Opção ${i + 1}" style="width:100%;border-radius:10px;display:block"><div class="row" style="gap:6px;flex-wrap:wrap"><button class="b sm primary" type="button" data-ia="salvar" data-i="${i}">Salvar na empresa</button><button class="b sm" type="button" data-ia="baixar" data-i="${i}">Baixar</button></div></article>`).join("")}</div>${est.legenda ? `<div class="stack" style="gap:6px"><strong>Legenda sugerida</strong><p style="white-space:pre-wrap;margin:0">${esc(est.legenda)}</p><div><button class="b sm" type="button" data-ia="copiar">Copiar legenda</button></div></div>` : ""}</div>`
      : "";
    const salvas = `<div class="panel stack"><h2>Imagens salvas de ${esc(e.nome || "esta empresa")}</h2>${
      est.carregandoSalvas ? `<p class="muted">Carregando…</p>`
      : est.salvas.length ? `<div class="emp-grid">${est.salvas.map((s) => `<article class="emp-card">${est.urls[s.id] ? `<img src="${esc(est.urls[s.id])}" alt="${esc(s.ideia)}" style="width:100%;border-radius:10px;display:block">` : `<div class="state-big">Imagem indisponível</div>`}<span class="muted s">${esc(s.ideia)}</span><div class="row" style="gap:6px"><button class="b sm" type="button" data-ia="baixar-salva" data-id="${esc(s.id)}">Baixar</button><button class="b sm ghost" type="button" data-ia="excluir" data-id="${esc(s.id)}">Excluir</button></div></article>`).join("")}</div>`
      : `<p class="muted">Nenhuma imagem salva ainda.</p>`
    }</div>`;
    return `<div id="imgIA">${intro}
      ${est.erro ? `<div class="state-big bad" role="alert">${esc(est.erro)}</div>` : ""}
      ${est.aviso ? `<p class="muted s" role="status">${esc(est.aviso)}</p>` : ""}
      <div class="panel stack">
        <div class="grid2">
          <label class="f">Empresa<select data-ia-campo="empresaId">${est.empresas.map((x) => `<option value="${esc(x.id)}" ${x.id === est.empresaId ? "selected" : ""}>${esc(x.nome || "Sem nome")}</option>`).join("")}</select></label>
          <div class="f"><span>Cores da marca</span><div class="row" style="gap:8px;align-items:center">${cores}<span class="muted s">${e.logo ? "com logo cadastrado" : "sem logo cadastrado"}</span></div></div>
          <label class="f full">Ideia da imagem <small>o que o post mostra</small><textarea data-ia-campo="ideia" rows="3" placeholder="ex.: promoção de limpeza dental, paciente sorrindo, ambiente claro e acolhedor">${esc(est.ideia)}</textarea></label>
          <label class="f full">Texto dentro da imagem <small>opcional; escrito exatamente assim</small><input data-ia-campo="texto" value="${esc(est.texto)}" maxlength="80" placeholder="ex.: Limpeza por R$ 99"></label>
          <label class="f">Formato<select data-ia-campo="formato">${Object.entries(FORMATOS).map(([k, v]) => `<option value="${k}" ${k === est.formato ? "selected" : ""}>${esc(v.nome)}</option>`).join("")}</select><small>${esc(FORMATOS[est.formato].dica)}</small></label>
          <label class="f">Quantas opções<select data-ia-campo="qtd">${[1, 2, 3].map((n) => `<option value="${n}" ${n === est.qtd ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          ${e.logo ? `<label class="check full"><input type="checkbox" data-ia-campo="usarLogo" ${est.usarLogo ? "checked" : ""}> Usar o logo como referência de marca</label>` : ""}
        </div>
        <div class="row" style="justify-content:flex-end;gap:12px;align-items:center">${est.gerando ? `<span class="muted" role="status">${esc(est.gerando)}</span>` : ""}<button class="b primary" type="button" data-ia="gerar" ${est.gerando || !est.ideia.trim() ? "disabled" : ""}>Gerar imagens</button></div>
      </div>
      ${opcoes}${salvas}</div>`;
  }

  function desenhar() {
    const main = $main();
    if (!main || !est.ativa) return;
    const antes = document.activeElement?.getAttribute?.("data-ia-campo");
    const pos = document.activeElement?.selectionStart;
    main.innerHTML = html();
    if (antes) {
      const el = main.querySelector(`[data-ia-campo="${antes}"]`);
      if (el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT")) { el.focus(); try { el.setSelectionRange(pos, pos); } catch { /* campo sem cursor */ } }
    }
  }

  async function abrir() {
    est.ativa = true;
    marcarNav(true);
    est.erro = null;
    desenhar();
    try {
      await carregarEmpresas();
    } catch (err) {
      est.empresas = [];
      est.erro = err instanceof Error ? err.message : "Não consegui carregar as empresas.";
    }
    desenhar();
    carregarSalvas();
  }

  function marcarNav(sim) {
    const b = document.getElementById("btnImg");
    if (!b) return;
    if (sim) {
      document.querySelectorAll(".nav-i[aria-current]").forEach((x) => x.setAttribute("aria-current", "false"));
      b.setAttribute("aria-current", "page");
    } else b.setAttribute("aria-current", "false");
  }

  function iniciar() {
    const sub = document.getElementById("navSocial");
    const main = $main();
    if (!sub || !main || document.getElementById("btnImg")) return;
    const b = document.createElement("button");
    b.className = "nav-i sub";
    b.id = "btnImg";
    b.type = "button";
    b.title = "Imagens IA";
    b.innerHTML = `<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4" width="13" height="12" rx="2"/><circle cx="8" cy="8.5" r="1.4"/><path d="m4 14 3.6-3.4a1 1 0 0 1 1.4 0L11 12.5l1.6-1.6a1 1 0 0 1 1.4 0L16 13"/></svg><span class="txt">Imagens IA</span>`;
    sub.appendChild(b);
    b.addEventListener("click", abrir);
    // Qualquer outro item do menu fecha esta tela.
    document.querySelector("aside")?.addEventListener("click", (ev) => {
      const t = ev.target.closest?.(".nav-i");
      if (t && t !== b && !t.classList.contains("nav-grp")) { est.ativa = false; marcarNav(false); }
    }, true);
    // Se a página redesenhar o conteúdo sem o usuário trocar de tela, volta para esta.
    new MutationObserver(() => { if (est.ativa && !document.getElementById("imgIA")) desenhar(); }).observe(main, { childList: true });

    main.addEventListener("input", (ev) => {
      const k = ev.target.getAttribute?.("data-ia-campo");
      if (!est.ativa || !k) return;
      if (k === "ideia" || k === "texto") {
        est[k] = ev.target.value;
        const g = main.querySelector('[data-ia="gerar"]');
        if (g) g.disabled = !!est.gerando || !est.ideia.trim();
      }
    });
    main.addEventListener("change", (ev) => {
      const k = ev.target.getAttribute?.("data-ia-campo");
      if (!est.ativa || !k) return;
      if (k === "usarLogo") est.usarLogo = ev.target.checked;
      else if (k === "qtd") est.qtd = Number(ev.target.value) || 1;
      else if (k === "formato") { est.formato = ev.target.value; desenhar(); }
      else if (k === "empresaId") { est.empresaId = ev.target.value; est.opcoes = []; est.legenda = ""; est.erro = null; desenhar(); carregarSalvas(); }
    });
    main.addEventListener("click", async (ev) => {
      const t = ev.target.closest?.("[data-ia]");
      if (!est.ativa || !t) return;
      const a = t.getAttribute("data-ia");
      if (a === "gerar") gerar();
      else if (a === "salvar") salvar(Number(t.getAttribute("data-i")));
      else if (a === "baixar") baixar(est.opcoes[Number(t.getAttribute("data-i"))], `${(empresa()?.nome || "marca").toLowerCase().replace(/\W+/g, "-")}-${Date.now().toString(36)}.jpg`).catch(() => {});
      else if (a === "baixar-salva") { const u = est.urls[t.getAttribute("data-id")]; if (u) baixar(u, `${t.getAttribute("data-id")}.jpg`).catch(() => {}); }
      else if (a === "excluir") excluir(t.getAttribute("data-id"));
      else if (a === "copiar") { try { await navigator.clipboard.writeText(est.legenda); t.textContent = "Copiada"; } catch { t.textContent = "Não consegui copiar"; } }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
