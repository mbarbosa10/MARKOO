// Editor de posts em camadas (estilo Manus): o post é um desenho em SVG com fundo, textos, formas e logo,
// e tudo pode ser mudado: texto, fonte, cor, tamanho, posição (arrastando), ordem, fundo e logo.
// Expõe window.markEditor: deSpec (monta o desenho a partir do pedido do agente), criar (painel de edição) e exportar (PNG/JPG).
(() => {
  "use strict";
  if (window.markEditor) return;

  const FONTES = {
    moderna: { nome: "Moderna", css: "Inter, 'Helvetica Neue', Arial, sans-serif" },
    classica: { nome: "Clássica (serifa)", css: "Georgia, 'Times New Roman', serif" },
    arredondada: { nome: "Arredondada", css: "'Trebuchet MS', 'Segoe UI', Verdana, sans-serif" },
    impacto: { nome: "Impacto", css: "Impact, 'Arial Narrow Bold', 'Arial Black', sans-serif" },
  };
  const TAMANHOS = { vertical: { w: 1080, h: 1350 }, quadrado: { w: 1080, h: 1080 } };
  const PESOS = { 400: "Normal", 600: "Semi-negrito", 800: "Negrito" };

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const hex = (v, f) => {
    const t = String(v || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(t)) return t.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(t)) return "#" + [...t.slice(1)].map((c) => c + c).join("").toLowerCase();
    return f;
  };
  const num = (v, a, b, f) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.min(b, Math.max(a, Number(v))) : f);
  const uid = () => "c" + Math.random().toString(36).slice(2, 8);

  /* ---------- cores e contraste ---------- */
  const lumDe = (h) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a, b) => { const x = lumDe(a), y = lumDe(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const misturar = (h, alvo, t) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t) + alvo * t).toString(16).padStart(2, "0")).join("");

  /* ---------- texto: quebra de linhas por medição ---------- */
  let _g = null;
  const g2d = () => (_g ||= document.createElement("canvas").getContext("2d"));
  const fonteCss = (c) => `${c.peso} ${c.tam}px ${(FONTES[c.fonte] || FONTES.moderna).css}`;
  function linhas(c) {
    const g = g2d(); g.font = fonteCss(c);
    const texto = c.maiusculas ? String(c.texto).toUpperCase() : String(c.texto);
    const out = [];
    for (const par of texto.split("\n")) {
      let atual = "";
      for (const p of par.split(/\s+/).filter(Boolean)) {
        const t = atual ? atual + " " + p : p;
        if (!atual || g.measureText(t).width <= c.w) atual = t; else { out.push(atual); atual = p; }
      }
      out.push(atual);
    }
    return out;
  }
  const altura = (c) => Math.max(1, linhas(c).length) * c.tam * c.lh;
  const caixa = (c) => (c.tipo === "texto" ? { x: c.x, y: c.y, w: c.w, h: altura(c) } : { x: c.x, y: c.y, w: c.w, h: c.h });

  /* ---------- SVG ---------- */
  function camadaSvg(c, ui) {
    const op = c.opacidade ?? 1;
    if (c.tipo === "texto") {
      const L = linhas(c), ancora = c.alinha === "center" ? "middle" : c.alinha === "right" ? "end" : "start";
      const x = c.alinha === "center" ? c.x + c.w / 2 : c.alinha === "right" ? c.x + c.w : c.x;
      const t = L.map((l, i) => `<text x="${x.toFixed(1)}" y="${(c.y + i * c.tam * c.lh + c.tam * 0.92).toFixed(1)}" text-anchor="${ancora}" xml:space="preserve">${esc(l)}</text>`).join("");
      return `<g data-id="${c.id}" font-family="${esc((FONTES[c.fonte] || FONTES.moderna).css)}" font-size="${c.tam}" font-weight="${c.peso}" fill="${c.cor}" opacity="${op}"${ui ? ' style="cursor:move"' : ""}>${ui ? `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${altura(c)}" fill="transparent"/>` : ""}${t}</g>`;
    }
    if (c.tipo === "forma") {
      const f = c.forma === "circulo" ? `<ellipse cx="${c.x + c.w / 2}" cy="${c.y + c.h / 2}" rx="${c.w / 2}" ry="${c.h / 2}" fill="${c.cor}"/>` : `<rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" rx="${c.raio || 0}" fill="${c.cor}"/>`;
      return `<g data-id="${c.id}" opacity="${op}"${ui ? ' style="cursor:move"' : ""}>${f}</g>`;
    }
    if (c.tipo === "logo") return `<g data-id="${c.id}" opacity="${op}"${ui ? ' style="cursor:move"' : ""}><image href="${esc(c.src)}" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" preserveAspectRatio="xMidYMid meet"/></g>`;
    return "";
  }

  function svgConteudo(d, sel, ui) {
    const f = d.fundo;
    const fundo = `<g data-id="fundo"${ui ? ' style="cursor:pointer"' : ""}><rect width="${d.w}" height="${d.h}" fill="${f.cor}"/>${f.src ? `<image href="${esc(f.src)}" x="0" y="0" width="${d.w}" height="${d.h}" preserveAspectRatio="xMidYMid slice"/>` : ""}${f.escurecer > 0 ? `<rect width="${d.w}" height="${d.h}" fill="#000" opacity="${f.escurecer}" pointer-events="none"/>` : ""}</g>`;
    let sobre = "";
    if (ui && sel && sel !== "fundo") {
      const c = d.camadas.find((x) => x.id === sel);
      if (c) {
        const b = caixa(c), e = d.w / 180;
        sobre = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="#3b82f6" stroke-width="${e}" stroke-dasharray="${e * 3} ${e * 2}" pointer-events="none"/><rect data-alca="1" x="${b.x + b.w - e * 3}" y="${b.y + b.h - e * 3}" width="${e * 6}" height="${e * 6}" rx="${e}" fill="#3b82f6" stroke="#fff" stroke-width="${e * 0.7}" style="cursor:nwse-resize"/>`;
      }
    }
    return fundo + d.camadas.map((c) => camadaSvg(c, ui)).join("") + sobre;
  }
  const svgCompleto = (d) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${d.w}" height="${d.h}" viewBox="0 0 ${d.w} ${d.h}">${svgConteudo(d, null, false)}</svg>`;

  /* ---------- imagens ---------- */
  const carregar = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("Não consegui abrir a imagem.")); i.src = src; });
  async function luminosidade(src) {
    try {
      const i = await carregar(src), c = document.createElement("canvas"); c.width = c.height = 24;
      const g = c.getContext("2d"); g.drawImage(i, 0, 0, 24, 24);
      const px = g.getImageData(0, 0, 24, 24).data; let s = 0;
      for (let k = 0; k < px.length; k += 4) { const v = [px[k], px[k + 1], px[k + 2]].map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); s += 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }
      return s / (px.length / 4);
    } catch { return null; }
  }
  const lumParaHex = (l) => { const v = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)); const h = Math.min(255, Math.max(0, v)).toString(16).padStart(2, "0"); return "#" + h + h + h; };

  // O fundo é desenhado direto no canvas: imagem embutida num SVG carregado como <img> pode sair em branco
  // (o navegador dispara onload antes de decodificar a foto), e o arquivo salvo ficava só com a cor de fundo (bug 2026-12-02).
  async function exportar(d, tipo = "image/png", qualidade = 0.92) {
    const c = document.createElement("canvas"); c.width = d.w; c.height = d.h;
    const g = c.getContext("2d");
    g.fillStyle = d.fundo?.cor || "#111111"; g.fillRect(0, 0, d.w, d.h);
    if (d.fundo?.src) {
      const f = await carregar(d.fundo.src);
      if (f.decode) await f.decode().catch(() => {});
      const k = Math.max(d.w / f.naturalWidth, d.h / f.naturalHeight), w = f.naturalWidth * k, h = f.naturalHeight * k;
      g.drawImage(f, (d.w - w) / 2, (d.h - h) / 2, w, h);
    }
    if (d.fundo?.escurecer > 0) { g.globalAlpha = d.fundo.escurecer; g.fillStyle = "#000"; g.fillRect(0, 0, d.w, d.h); g.globalAlpha = 1; }
    if (d.camadas?.length) {
      // Logos também vão direto no canvas; o resto (texto e formas) vem do SVG sem imagens.
      const semFundo = { ...d, fundo: { cor: "transparent", escurecer: 0 }, camadas: d.camadas.filter((x) => x.tipo !== "logo") };
      const url = URL.createObjectURL(new Blob([svgCompleto(semFundo)], { type: "image/svg+xml;charset=utf-8" }));
      try { g.drawImage(await carregar(url), 0, 0, d.w, d.h); } finally { URL.revokeObjectURL(url); }
      for (const l of d.camadas.filter((x) => x.tipo === "logo" && x.src)) {
        try {
          const i = await carregar(l.src); const k = Math.min(l.w / i.naturalWidth, l.h / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k;
          g.globalAlpha = l.opacidade ?? 1; g.drawImage(i, l.x + (l.w - w) / 2, l.y + (l.h - h) / 2, w, h); g.globalAlpha = 1;
        } catch { /* logo que não abre não impede o arquivo */ }
      }
    }
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("Não consegui gerar o arquivo."))), tipo, qualidade));
  }

  /* ---------- do pedido do agente para o desenho ---------- */
  // spec: {conceito, fundo:{cor, escurecer, prompt}, camadas:[{tipo:"texto"|"forma", ...}], logo:{pos}} com posições em frações (0 a 1).
  async function deSpec(spec, ctx) {
    const T = TAMANHOS[ctx.formato] || TAMANHOS.vertical, W = T.w, H = T.h;
    const pal = (ctx.cores || []).map((c) => hex(c, null)).filter(Boolean);
    const corFundo = hex(spec?.fundo?.cor, pal[0] || "#111111");
    const fundo = { cor: corFundo, src: ctx.bgSrc || null, escurecer: num(spec?.fundo?.escurecer, 0, 0.8, 0), prompt: String(spec?.fundo?.prompt || ctx.bgPrompt || "") };
    // Luminosidade efetiva do fundo, para corrigir texto ilegível.
    let lum = lumDe(corFundo);
    if (fundo.src) { const l = await luminosidade(fundo.src); if (l !== null) lum = l; }
    const base = lumParaHex(lum * (1 - fundo.escurecer));
    const camadas = [];
    for (const s of Array.isArray(spec?.camadas) ? spec.camadas.slice(0, 10) : []) {
      if (s?.tipo === "forma") {
        const w = num(s.w, 0.02, 1, 0.3) * W, h = num(s.h, 0.01, 1, 0.1) * H;
        camadas.push({ id: uid(), tipo: "forma", nome: String(s.nome || "Forma").slice(0, 30), forma: s.forma === "circulo" ? "circulo" : "retangulo", x: Math.min(W - w, num(s.x, 0, 1, 0) * W), y: Math.min(H - h, num(s.y, 0, 1, 0) * H), w, h, cor: hex(s.cor, pal[2] || "#e11d48"), opacidade: num(s.opacidade, 0.05, 1, 1), raio: num(s.raio, 0, 200, 0) });
      } else if (s?.tipo === "texto" && String(s.texto || "").trim()) {
        const w = num(s.w, 0.15, 1, 0.8) * W, tam = Math.round(num(s.tam, 0.022, 0.2, 0.05) * W);
        const sobreForma = false;
        let cor = hex(s.cor, "#ffffff");
        if (!sobreForma && contraste(cor, base) < 3) cor = contraste("#ffffff", base) >= contraste("#111111", base) ? "#ffffff" : "#111111";
        camadas.push({ id: uid(), tipo: "texto", nome: String(s.nome || String(s.texto)).slice(0, 24), texto: String(s.texto).slice(0, 400), x: Math.min(W - w, num(s.x, 0, 1, 0.08) * W), y: num(s.y, 0, 1, 0.1) * H, w, tam, peso: [400, 600, 800].includes(Number(s.peso)) ? Number(s.peso) : 800, fonte: FONTES[s.fonte] ? s.fonte : ctx.fonte && FONTES[ctx.fonte] ? ctx.fonte : "moderna", cor, alinha: ["left", "center", "right"].includes(s.alinha) ? s.alinha : "left", lh: 1.12, maiusculas: !!s.maiusculas, opacidade: 1 });
      }
    }
    // O texto que cai sobre uma forma de cor própria é conferido contra a cor da forma, não contra o fundo.
    for (const t of camadas.filter((c) => c.tipo === "texto")) {
      const b = caixa(t), sob = camadas.slice(0, camadas.indexOf(t)).reverse().find((f) => f.tipo === "forma" && f.opacidade >= 0.6 && f.x <= b.x + b.w / 2 && f.x + f.w >= b.x + b.w / 2 && f.y <= b.y + b.h / 2 && f.y + f.h >= b.y + b.h / 2);
      const ref = sob ? sob.cor : base;
      if (contraste(t.cor, ref) < 3) t.cor = contraste("#ffffff", ref) >= contraste("#111111", ref) ? "#ffffff" : "#111111";
    }
    if (ctx.logoSrc) {
      try {
        const i = await carregar(ctx.logoSrc), w = Math.round(W * 0.2), h = Math.round((w * i.naturalHeight) / Math.max(1, i.naturalWidth)), m = Math.round(W * 0.05);
        const pos = String(spec?.logo?.pos || "baixo-esquerda");
        const x = /direita/.test(pos) ? W - w - m : /centro/.test(pos) ? (W - w) / 2 : m, y = /topo/.test(pos) ? m : H - h - m;
        camadas.push({ id: uid(), tipo: "logo", nome: "Logo", src: ctx.logoSrc, x, y, w, h, _r: h / Math.max(1, w), opacidade: 1 });
      } catch { /* logo inválida: segue sem */ }
    }
    return { id: uid(), formato: ctx.formato === "quadrado" ? "quadrado" : "vertical", w: W, h: H, conceito: String(spec?.conceito || "").slice(0, 160), fundo, camadas, logoSrc: ctx.logoSrc || null, cores: pal.slice(0, 3), fonte: ctx.fonte || "moderna" };
  }

  /* ---------- painel de edição ---------- */
  const css = `.ed{display:flex;flex-direction:column;gap:12px;min-width:0}
.ed-top{display:flex;align-items:center;justify-content:space-between;gap:8px}.ed-top h3{margin:0;font-size:1rem}
.ed-ths{display:flex;gap:8px;overflow-x:auto;padding:2px 2px 6px}.ed-th{flex:none;width:64px;border:2px solid transparent;border-radius:8px;padding:0;background:var(--soft,#eee);cursor:pointer;overflow:hidden;line-height:0}
.ed-th[aria-pressed=true]{border-color:#3b82f6}.ed-th svg{width:100%;height:auto;display:block}
.ed-stage{border:1px solid var(--line,#e3e1da);border-radius:10px;overflow:hidden;line-height:0;background:#ddd;touch-action:none}.ed-stage svg{width:100%;height:auto;display:block;user-select:none;-webkit-user-select:none}
.ed-cap{font-size:.82em;color:var(--muted,#777);margin:0}
.ed-bar{display:flex;flex-wrap:wrap;gap:6px}
.ed-camadas{display:flex;flex-wrap:wrap;gap:6px}.ed-camadas button[aria-pressed=true]{background:#111;color:#fff}
.ed-props{display:flex;flex-direction:column;gap:10px;border-top:1px solid var(--line,#e3e1da);padding-top:10px}
.ed-props label{display:flex;flex-direction:column;gap:3px;font-size:.82em;color:var(--muted,#777)}
.ed-props input[type=text],.ed-props textarea,.ed-props select{font:inherit;color:var(--text,inherit);width:100%;box-sizing:border-box}
.ed-props input[type=color]{width:100%;height:34px;padding:2px}
.ed-g2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ed-ft{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.ed-msg{font-size:.82em;color:var(--muted,#777)}`;

  function criar(host, opts = {}, estado = null) {
    if (!document.getElementById("edCss")) { const st = document.createElement("style"); st.id = "edCss"; st.textContent = css; document.head.appendChild(st); }
    const S = estado || {};
    Object.assign(S, { designs: S.designs || [], sel: S.sel || null, camada: S.camada || "fundo", hist: S.hist || {}, refaz: S.refaz || {}, ultimo: 0, msg: "", ocupado: false });
    const atual = () => S.designs.find((d) => d.id === S.sel) || null;
    const camada = (id) => atual()?.camadas.find((c) => c.id === id) || null;
    const q = (s) => host.querySelector(s);

    host.innerHTML = `<div class="ed" tabindex="-1"><div class="ed-top"><h3>Criativos</h3><button class="b" type="button" data-ed="fechar" aria-label="Fechar o painel de criativos">Fechar</button></div>
      <div class="ed-ths" data-ed-ths role="group" aria-label="Opções de criativo"></div>
      <div class="ed-stage"><svg data-ed-svg role="img" aria-label="Prévia do criativo"></svg></div><p class="ed-cap" data-ed-cap></p>
      <div class="ed-bar" data-ed-bar></div><div class="ed-camadas" data-ed-camadas role="group" aria-label="Camadas"></div>
      <div class="ed-props" data-ed-props></div>
      <div class="ed-ft"><button class="b primary" type="button" data-ed="baixar">Baixar PNG</button><button class="b" type="button" data-ed="salvar">Salvar na empresa</button>${opts.canva ? `<button class="b" type="button" data-ed="canva">Abrir no Canva</button>` : ""}<span class="ed-msg" data-ed-msg role="status"></span></div></div>`;
    const svg = q("[data-ed-svg]");

    // ----- histórico -----
    const foto = (d) => ({ camadas: structuredClone(d.camadas), fundo: { ...d.fundo } });
    function marca(forcar) {
      const d = atual(); if (!d) return;
      const agora = Date.now();
      if (!forcar && agora - S.ultimo < 700) return;
      S.ultimo = agora; (S.hist[d.id] ||= []).push(foto(d)); if (S.hist[d.id].length > 60) S.hist[d.id].shift(); S.refaz[d.id] = [];
    }
    function desfazer(refazer) {
      const d = atual(); if (!d) return;
      const de = (refazer ? S.refaz : S.hist)[d.id] || [], para = (refazer ? S.hist : S.refaz)[d.id] ||= [];
      const f = de.pop(); if (!f) return;
      para.push(foto(d)); d.camadas = f.camadas; d.fundo = f.fundo; d.salva = false;
      if (S.camada !== "fundo" && !camada(S.camada)) S.camada = "fundo";
      pinta();
    }

    // ----- desenho -----
    function pintaPalco() {
      const d = atual(); if (!d) { svg.innerHTML = ""; return; }
      svg.setAttribute("viewBox", `0 0 ${d.w} ${d.h}`);
      svg.innerHTML = svgConteudo(d, S.camada, true);
      const th = q(`[data-th="${d.id}"]`); if (th) th.innerHTML = svgCompleto(d).replace(/ width="\d+" height="\d+"/, "");
    }
    function pintaThumbs() {
      q("[data-ed-ths]").innerHTML = S.designs.map((d, i) => `<button type="button" class="ed-th" data-th="${d.id}" data-ed="opcao" data-id="${d.id}" aria-pressed="${d.id === S.sel}" aria-label="Opção ${i + 1}${d.conceito ? ": " + esc(d.conceito) : ""}">${svgCompleto(d).replace(/ width="\d+" height="\d+"/, "")}</button>`).join("");
    }
    function pintaBarra() {
      const d = atual();
      q("[data-ed-cap]").textContent = d ? (d.conceito ? d.conceito + " · " : "") + (d.formato === "quadrado" ? "Quadrado 1:1" : "Vertical 4:5") + " · arraste para mover, puxe o canto para redimensionar" : "";
      q("[data-ed-bar]").innerHTML = d ? `<button class="b sm ghost" type="button" data-ed="desfazer" ${(S.hist[d.id] || []).length ? "" : "disabled"}>Desfazer</button><button class="b sm ghost" type="button" data-ed="refazer" ${(S.refaz[d.id] || []).length ? "" : "disabled"}>Refazer</button><button class="b sm" type="button" data-ed="novo-texto">+ Texto</button><button class="b sm" type="button" data-ed="nova-forma">+ Forma</button>${d.logoSrc && !d.camadas.some((c) => c.tipo === "logo") ? `<button class="b sm" type="button" data-ed="novo-logo">+ Logo</button>` : ""}` : "";
      q("[data-ed-camadas]").innerHTML = d ? [`<button class="b sm" type="button" data-ed="camada" data-id="fundo" aria-pressed="${S.camada === "fundo"}">Fundo</button>`].concat([...d.camadas].reverse().map((c) => `<button class="b sm" type="button" data-ed="camada" data-id="${c.id}" aria-pressed="${S.camada === c.id}">${esc(c.tipo === "texto" ? c.nome || "Texto" : c.tipo === "logo" ? "Logo" : c.nome || "Forma")}</button>`)).join("") : "";
    }
    const cmp = (rot, ctrl) => `<label>${rot}${ctrl}</label>`;
    const rng = (p, v, a, b, st = 1) => `<input type="range" data-p="${p}" min="${a}" max="${b}" step="${st}" value="${v}">`;
    function pintaProps() {
      const d = atual(), el = q("[data-ed-props]"); if (!d) { el.innerHTML = ""; return; }
      const c = S.camada === "fundo" ? null : camada(S.camada);
      if (!c) {
        el.innerHTML = `<strong>Fundo</strong><div class="ed-g2">${cmp("Cor", `<input type="color" data-p="fundo.cor" value="${d.fundo.cor}">`)}${cmp("Escurecer a imagem", rng("fundo.escurecer", d.fundo.escurecer, 0, 0.8, 0.02))}</div>
          <div class="ed-bar"><button class="b sm" type="button" data-ed="novo-fundo" ${S.ocupado || !opts.novoFundo ? "disabled" : ""}>Gerar outro fundo com IA</button><button class="b sm" type="button" data-ed="enviar-fundo">Enviar imagem</button>${d.fundo.src ? `<button class="b sm ghost" type="button" data-ed="tirar-fundo">Tirar imagem</button>` : ""}</div>
          <input type="file" accept="image/*" data-ed-file hidden>`;
        return;
      }
      const ordem = `<div class="ed-bar"><button class="b sm ghost" type="button" data-ed="frente">Para frente</button><button class="b sm ghost" type="button" data-ed="tras">Para trás</button><button class="b sm ghost" type="button" data-ed="duplicar">Duplicar</button><button class="b sm ghost" type="button" data-ed="excluir">Excluir</button></div>`;
      const pos = `<div class="ed-g2">${cmp("Posição X", `<input type="number" data-p="x" value="${Math.round(c.x)}" step="5">`)}${cmp("Posição Y", `<input type="number" data-p="y" value="${Math.round(c.y)}" step="5">`)}</div>`;
      if (c.tipo === "texto") {
        el.innerHTML = `<strong>Texto</strong>${cmp("Conteúdo", `<textarea data-p="texto" rows="3" maxlength="400">${esc(c.texto)}</textarea>`)}
          <div class="ed-g2">${cmp("Fonte", `<select data-p="fonte">${Object.entries(FONTES).map(([k, v]) => `<option value="${k}" ${c.fonte === k ? "selected" : ""}>${v.nome}</option>`).join("")}</select>`)}${cmp("Peso", `<select data-p="peso">${Object.entries(PESOS).map(([k, v]) => `<option value="${k}" ${c.peso === +k ? "selected" : ""}>${v}</option>`).join("")}</select>`)}
          ${cmp("Cor", `<input type="color" data-p="cor" value="${c.cor}">`)}${cmp("Alinhamento", `<select data-p="alinha">${[["left", "Esquerda"], ["center", "Centro"], ["right", "Direita"]].map(([k, v]) => `<option value="${k}" ${c.alinha === k ? "selected" : ""}>${v}</option>`).join("")}</select>`)}</div>
          ${cmp("Tamanho", rng("tam", c.tam, 16, 240))}${cmp("Largura da caixa", rng("w", Math.round(c.w), 80, d.w))}${cmp("Opacidade", rng("opacidade", c.opacidade, 0.1, 1, 0.05))}
          <label style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" data-p="maiusculas" ${c.maiusculas ? "checked" : ""}> Tudo em maiúsculas</label>${pos}${ordem}`;
      } else if (c.tipo === "forma") {
        el.innerHTML = `<strong>Forma</strong><div class="ed-g2">${cmp("Formato", `<select data-p="forma"><option value="retangulo" ${c.forma === "retangulo" ? "selected" : ""}>Retângulo</option><option value="circulo" ${c.forma === "circulo" ? "selected" : ""}>Círculo</option></select>`)}${cmp("Cor", `<input type="color" data-p="cor" value="${c.cor}">`)}</div>
          ${cmp("Largura", rng("w", Math.round(c.w), 20, d.w))}${cmp("Altura", rng("h", Math.round(c.h), 10, d.h))}${cmp("Cantos arredondados", rng("raio", c.raio || 0, 0, 200))}${cmp("Opacidade", rng("opacidade", c.opacidade, 0.05, 1, 0.05))}${pos}${ordem}`;
      } else {
        el.innerHTML = `<strong>Logo</strong>${cmp("Tamanho", rng("w", Math.round(c.w), 60, d.w))}${cmp("Opacidade", rng("opacidade", c.opacidade, 0.1, 1, 0.05))}${pos}${ordem}`;
      }
    }
    function pinta() { pintaThumbs(); pintaPalco(); pintaBarra(); pintaProps(); }
    const diz = (t) => { S.msg = t; q("[data-ed-msg]").textContent = t; };

    // ----- ações -----
    function selecionar(id) { if (S.camada === id) return; S.camada = id; pintaPalco(); pintaBarra(); pintaProps(); }
    function aplica(p, valor, el) {
      const d = atual(); if (!d) return;
      marca(); d.salva = false; diz("");
      if (p === "fundo.cor") d.fundo.cor = valor;
      else if (p === "fundo.escurecer") d.fundo.escurecer = Number(valor);
      else {
        const c = camada(S.camada); if (!c) return;
        if (["x", "y", "w", "h", "tam", "raio"].includes(p)) c[p] = Number(valor) || 0;
        else if (p === "opacidade") c.opacidade = Number(valor);
        else if (p === "peso") c.peso = Number(valor);
        else if (p === "maiusculas") c.maiusculas = !!el.checked;
        else c[p] = valor;
        if (c.tipo === "logo" && p === "w" && c.src) { const r = c._r || c.h / Math.max(1, c.w); c.h = Math.round(c.w * r); }
      }
      pintaPalco(); pintaBarra();
    }
    async function ajusteLogo(c) { if (c.tipo === "logo" && !c._r) c._r = c.h / Math.max(1, c.w); }

    async function acao(a, id, ev) {
      const d = atual();
      if (a === "fechar") return opts.fechar?.();
      if (a === "opcao") { S.sel = id; S.camada = "fundo"; diz(""); return pinta(); }
      if (!d) return;
      if (a === "camada") return selecionar(id);
      if (a === "desfazer") return desfazer(false);
      if (a === "refazer") return desfazer(true);
      if (a === "novo-texto") { marca(true); const c = { id: uid(), tipo: "texto", nome: "Novo texto", texto: "Novo texto", x: d.w * 0.1, y: d.h * 0.4, w: d.w * 0.8, tam: Math.round(d.w * 0.06), peso: 800, fonte: d.fonte || "moderna", cor: contraste("#ffffff", d.fundo.cor) >= 3 ? "#ffffff" : "#111111", alinha: "left", lh: 1.12, maiusculas: false, opacidade: 1 }; d.camadas.push(c); S.camada = c.id; d.salva = false; return pinta(); }
      if (a === "nova-forma") { marca(true); const c = { id: uid(), tipo: "forma", nome: "Forma", forma: "retangulo", x: d.w * 0.1, y: d.h * 0.1, w: d.w * 0.3, h: d.h * 0.08, cor: d.cores?.[2] || "#e11d48", opacidade: 1, raio: 12 }; d.camadas.push(c); S.camada = c.id; d.salva = false; return pinta(); }
      if (a === "novo-logo") { try { marca(true); const i = await carregar(d.logoSrc), w = Math.round(d.w * 0.2), h = Math.round((w * i.naturalHeight) / Math.max(1, i.naturalWidth)); const c = { id: uid(), tipo: "logo", nome: "Logo", src: d.logoSrc, x: d.w * 0.05, y: d.h - h - d.w * 0.05, w, h, _r: h / Math.max(1, w), opacidade: 1 }; d.camadas.push(c); S.camada = c.id; d.salva = false; return pinta(); } catch { return diz("Não consegui abrir a logo."); } }
      const c = S.camada === "fundo" ? null : camada(S.camada);
      if (a === "excluir" && c) { marca(true); d.camadas = d.camadas.filter((x) => x.id !== c.id); S.camada = "fundo"; d.salva = false; return pinta(); }
      if (a === "duplicar" && c) { marca(true); const n = { ...structuredClone(c), id: uid(), x: c.x + 24, y: c.y + 24 }; d.camadas.push(n); S.camada = n.id; d.salva = false; return pinta(); }
      if ((a === "frente" || a === "tras") && c) { marca(true); const i = d.camadas.indexOf(c), j = a === "frente" ? Math.min(d.camadas.length - 1, i + 1) : Math.max(0, i - 1); d.camadas.splice(i, 1); d.camadas.splice(j, 0, c); d.salva = false; return pinta(); }
      if (a === "tirar-fundo") { marca(true); d.fundo.src = null; d.salva = false; return pinta(); }
      if (a === "enviar-fundo") return q("[data-ed-file]")?.click();
      if (a === "novo-fundo") {
        if (!opts.novoFundo || S.ocupado) return;
        S.ocupado = true; diz("Gerando outro fundo… leva até um minuto."); pintaProps();
        try { const src = await opts.novoFundo(d); marca(true); d.fundo.src = src; d.salva = false; diz(""); } catch (e) { diz(e?.message || "Não consegui gerar o fundo."); }
        S.ocupado = false; return pinta();
      }
      if (a === "baixar") {
        try { diz("Preparando o arquivo…"); const b = await exportar(d, "image/png"); await opts.baixar?.(b, `${(d.conceito || "criativo").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "criativo"}.png`, d); diz("Pronto."); }
        catch (e) { diz(e?.message || "Não consegui baixar."); }
        return;
      }
      if (a === "canva") {
        if (!opts.canva) return;
        // A aba abre já no clique (senão o navegador bloqueia) e recebe o link do Canva quando ele chega.
        const aba = window.open("about:blank", "_blank");
        try { diz("Enviando para o seu Canva…"); const b = await exportar(d, "image/jpeg", 0.92); const r = await opts.canva(d, b); if (aba) aba.location.href = r.editUrl; else window.open(r.editUrl, "_blank"); diz("Aberto no Canva."); }
        catch (e) { aba?.close(); diz(e?.message || "Não consegui enviar para o Canva."); }
        return;
      }
      if (a === "salvar") {
        if (!opts.salvar) return;
        try { diz("Salvando…"); const b = await exportar(d, "image/jpeg", 0.92); await opts.salvar(d, b); d.salva = true; diz("Salva na empresa."); }
        catch (e) { diz(e?.message || "Não consegui salvar."); }
      }
    }

    // ----- eventos -----
    host.addEventListener("click", (ev) => { const t = ev.target.closest("[data-ed]"); if (t && host.contains(t)) acao(t.dataset.ed, t.dataset.id, ev); });
    host.addEventListener("input", (ev) => { const p = ev.target.dataset?.p; if (p) aplica(p, ev.target.type === "checkbox" ? ev.target.checked : ev.target.value, ev.target); });
    host.addEventListener("change", (ev) => {
      if (ev.target.matches?.("[data-ed-file]")) {
        const f = ev.target.files?.[0]; if (!f) return;
        const r = new FileReader();
        r.onload = async () => {
          try {
            const i = await carregar(String(r.result)), k = Math.min(1, 1800 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
            c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
            const d = atual(); if (!d) return; marca(true); d.fundo.src = c.toDataURL("image/jpeg", 0.88); d.salva = false; pinta();
          } catch (e) { diz(e?.message || "Não consegui usar esta imagem."); }
        };
        r.readAsDataURL(f); ev.target.value = "";
      }
      const p = ev.target.dataset?.p; if (p && (ev.target.tagName === "SELECT" || ev.target.type === "checkbox")) { pintaProps(); }
    });
    host.addEventListener("keydown", (ev) => {
      const campo = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
      if (campo) return;
      const d = atual(), c = S.camada === "fundo" ? null : camada(S.camada); if (!d) return;
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); return desfazer(ev.shiftKey); }
      if (!c) return;
      if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); return acao("excluir"); }
      const passo = ev.shiftKey ? 20 : 4, mv = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[ev.key];
      if (mv) { ev.preventDefault(); marca(); c.x += mv[0]; c.y += mv[1]; d.salva = false; pintaPalco(); pintaProps(); }
    });
    // arrastar e redimensionar no próprio desenho
    const ponto = (ev) => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
    let arr = null, quadro = 0;
    svg.addEventListener("pointerdown", (ev) => {
      const alca = ev.target.closest("[data-alca]"), g = ev.target.closest("[data-id]");
      if (!alca && !g) return;
      const id = alca ? S.camada : g.dataset.id;
      if (id !== S.camada) { S.camada = id; pintaBarra(); pintaProps(); }
      const c = id === "fundo" ? null : camada(id); if (!c) { pintaPalco(); return; }
      ajusteLogo(c); marca(true);
      const p = ponto(ev); arr = { c, modo: alca ? "tam" : "mov", x0: p.x, y0: p.y, cx: c.x, cy: c.y, cw: c.w, ch: c.h };
      svg.setPointerCapture(ev.pointerId); ev.preventDefault(); pintaPalco();
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!arr) return;
      const p = ponto(ev), dx = p.x - arr.x0, dy = p.y - arr.y0, c = arr.c, d = atual();
      if (arr.modo === "mov") { c.x = Math.round(arr.cx + dx); c.y = Math.round(arr.cy + dy); }
      else if (c.tipo === "texto") c.w = Math.max(80, Math.round(arr.cw + dx));
      else if (c.tipo === "logo") { c.w = Math.max(40, Math.round(arr.cw + dx)); c.h = Math.round(c.w * (c._r || arr.ch / arr.cw)); }
      else { c.w = Math.max(20, Math.round(arr.cw + dx)); c.h = Math.max(10, Math.round(arr.ch + dy)); }
      if (d) d.salva = false;
      if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; pintaPalco(); });
    });
    const solta = () => { if (arr) { arr = null; pintaPalco(); pintaProps(); } };
    svg.addEventListener("pointerup", solta); svg.addEventListener("pointercancel", solta);

    return {
      estado: S,
      definir(designs) {
        S.designs = designs;
        if (!atual()) { S.sel = designs[designs.length - 1]?.id || null; S.camada = "fundo"; }
        pinta(); diz(S.msg);
      },
      selecionar(id) { if (S.designs.some((d) => d.id === id)) { S.sel = id; S.camada = "fundo"; pinta(); } },
    };
  }

  window.markEditor = { FONTES, TAMANHOS, deSpec, criar, exportar, svgCompleto, linhas, contraste, hex };
})();
