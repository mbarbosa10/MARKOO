// Mark, o mascote: espia por cima da caixa de mensagem da conversa, passeia de um lado para o outro,
// olha para o cursor, acena quando clicado e reage ao agente. Pode ser desligado no menu; respeita "reduzir movimento".
(() => {
  "use strict";
  if (window.markPet) return;
  const W = 84, H = 96;
  const $ = (q) => document.querySelector(q);
  const aleat = (a, b) => a + Math.random() * (b - a);
  const reduz = matchMedia("(prefers-reduced-motion: reduce)");

  let ligado = true;
  try { ligado = localStorage.getItem("markoo.mark") !== "0"; } catch {}

  const el = document.createElement("div");
  el.className = "pet";
  el.id = "markPet";
  el.tabIndex = 0;
  el.setAttribute("role", "button");
  el.setAttribute("aria-label", "Mark, o mascote. Clique para ele falar");
  el.innerHTML = `<div class="pet-up"><div class="pet-bubble" aria-hidden="true" hidden></div><div class="pet-flip"><img class="pet-img" src="mark2.png" alt="" draggable="false" width="${W}" height="${H}"></div></div>`;
  const up = el.firstElementChild, balao = up.firstElementChild, img = up.querySelector(".pet-img");

  let px = 40, py = -200;         // posição atual (canto do mascote)
  let andando = false, ocupadoAte = 0, pensando = false, dormindo = false;
  let ultimaAtiv = Date.now(), ultimaFala = Date.now(), ultimaDica = -1, timerFala = 0, timerCiclo = 0, cliques = [];
  let ponteiro = null;

  const DICAS = {
    home: ["Pergunte qualquer coisa sobre campanhas, públicos ou posts.", "Quer anunciar? Clique em Criar, no menu.", "Shift+Enter quebra a linha sem enviar.", "Eu conheço as empresas do Business Design. Pode citar pelo nome."],
    inicio: ["Anúncios? Aqui nós podemos ir muito longe!", "Escolha a conta e eu monto o rascunho no Meta."],
    campanhas: ["Aqui ficam os rascunhos. Nada vai ao ar sem o seu clique.", "Clique em uma campanha para ver o plano."],
    empresas: ["Anexe a logo e eu tiro as cores da marca.", "Quanto mais completo o cadastro, melhores ficam as artes."],
    social: ["Gere um cronograma por empresa e ajuste cada post.", "Posts com [inserir…] precisam de um dado seu."],
    geral: ["Oi! Eu sou o Mark.", "Precisando de ideia, é só chamar.", "Estou de olho nos seus rascunhos."],
  };
  const dica = () => {
    const l = (DICAS[document.body.dataset.tela] || []).concat(DICAS.geral);
    let i; do { i = Math.floor(Math.random() * l.length); } while (l.length > 1 && i === ultimaDica);
    ultimaDica = i; return l[i];
  };

  function piso() {
    const comp = document.body.classList.contains("em-chat") ? $(".chat-comp") : null;
    if (comp) {
      const r = comp.getBoundingClientRect();
      if (r.width > W + 40 && r.top > H * 0.4) return { y: r.top - H + 12, x0: r.left + 12, x1: r.right - W - 12, sobe: 10 };
    }
    const c = ($("#col") || document.body).getBoundingClientRect();
    return { y: innerHeight - H * 0.62, x0: Math.max(0, c.left) + 16, x1: Math.max(c.left + 16, Math.min(innerWidth, c.right) - W - 16), sobe: Math.round(H * 0.38) };
  }

  function pos(x, y, dur, ease) {
    px = x; py = y;
    el.style.transition = dur ? `transform ${dur}s ${ease || "linear"}` : "none";
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  const agora = () => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top }; };
  function parar() { if (!andando) return; const a = agora(); andando = false; el.classList.remove("anda"); pos(a.x, a.y, 0); }
  function virar(dir) { el.style.setProperty("--f", dir); }
  function efeito(cls, ms) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }

  function fala(txt, ms = 3200) {
    clearTimeout(timerFala); ultimaFala = Date.now();
    balao.textContent = txt; balao.hidden = false; balao.style.setProperty("--bx", "0px");
    el.setAttribute("aria-label", "Mark diz: " + txt);
    const r = balao.getBoundingClientRect(), m = 8;
    const dx = r.left < m ? m - r.left : r.right > innerWidth - m ? innerWidth - m - r.right : 0;
    balao.style.setProperty("--bx", dx + "px");
    if (ms) timerFala = setTimeout(calar, ms);
  }
  function calar() { clearTimeout(timerFala); balao.hidden = true; el.setAttribute("aria-label", "Mark, o mascote. Clique para ele falar"); }

  function sprite(src) { const novo = new URL(src, location.href).href; if (img.src !== novo) img.src = src; }
  function acena(txt) {
    parar(); acordar(true); pensando = false;
    const f = piso(); up.style.setProperty("--sobe", f.sobe + "px");
    sprite("mark.png"); el.classList.add("em-pe");
    fala(txt || dica(), 3800);
    ocupadoAte = Date.now() + 4000;
    setTimeout(() => { if (!pensando) { sprite("mark2.png"); el.classList.remove("em-pe"); } }, 4000);
  }

  function anda(x) {
    const f = piso(), alvo = Math.min(Math.max(x, f.x0), Math.max(f.x0, f.x1));
    const dist = Math.abs(alvo - px);
    if (dist < 24) return false;
    const dur = Math.max(0.7, dist / 62);
    virar(alvo > px ? -1 : 1); andando = true; el.classList.add("anda");
    pos(alvo, f.y, dur);
    ocupadoAte = Date.now() + dur * 1000 + 250;
    setTimeout(() => { if (andando && Date.now() >= ocupadoAte - 300) { andando = false; el.classList.remove("anda"); } }, dur * 1000 + 40);
    return true;
  }
  function pula() { parar(); efeito("pula", 560); ocupadoAte = Date.now() + 700; }
  function olha() { virar(Math.random() < 0.5 ? 1 : -1); efeito("olha", 900); ocupadoAte = Date.now() + 900; }

  function dormir() { dormindo = true; parar(); el.classList.add("dorme"); }
  function acordar(silencio) { if (!dormindo) return; dormindo = false; el.classList.remove("dorme"); if (!silencio) { efeito("pula", 560); fala("Voltei! O que vamos fazer?", 2600); } }
  function atividade() { ultimaAtiv = Date.now(); if (dormindo) acordar(); }

  // O Mark só fica ativo na conversa: ao mudar de módulo ele some e para tudo; ao voltar, reaparece.
  const fora = () => el.classList.contains("fora");
  function sincroniza() {
    const deve = ligado && document.body.classList.contains("em-chat");
    if (deve === !fora()) return;
    if (!deve) {
      parar(); calar(); pensando = false; ocupadoAte = 0; cliques = [];
      el.classList.remove("pensa", "em-pe", "pula", "olha", "triste", "gira"); sprite("mark2.png");
      el.classList.add("fora");
    } else {
      el.classList.remove("fora"); py = -200; ocupadoAte = Date.now() + 800; ultimaAtiv = Date.now(); reposiciona();
    }
  }

  // Ajusta a posição quando o layout muda (janela, caixa de mensagem que cresce, troca de tela).
  function reposiciona() {
    if (andando || fora()) return;
    const f = piso(), x = Math.min(Math.max(px, f.x0), Math.max(f.x0, f.x1));
    up.style.setProperty("--sobe", f.sobe + "px");
    if (Math.abs(x - px) > 1 || Math.abs(f.y - py) > 1) pos(x, f.y, py < -100 ? 0 : 0.25, "ease-out");
  }

  function ciclo() {
    clearTimeout(timerCiclo);
    let prox = 700;
    sincroniza();
    if (ligado && !document.hidden && !fora()) {
      if (reduz.matches) prox = 1500;
      else if (!pensando && !dormindo && Date.now() >= ocupadoAte) {
        if (Date.now() - ultimaAtiv > 60000) dormir();
        else {
          const s = Math.random(), f = piso();
          if (s < 0.6) anda(aleat(f.x0, f.x1));
          else if (s < 0.7) pula();
          else if (s < 0.78) olha();
          else if (s < 0.9 && ponteiro && Date.now() - ultimaAtiv < 20000 && ponteiro.x > f.x0 - 40 && ponteiro.x < f.x1 + W + 40) anda(ponteiro.x - W / 2);
          else if (Date.now() - ultimaFala > 25000) fala(dica(), 3600);
          prox = aleat(1800, 4500);
        }
      }
    }
    timerCiclo = setTimeout(ciclo, prox);
  }

  // O que o resto da página pode pedir ao Mark.
  const api = {
    oi(txt) { if (ligado && !fora()) acena(txt); },
    fala(txt, ms) { if (ligado && !fora()) fala(txt, ms); },
    reage(tipo) {
      if (!ligado || fora()) return;
      if (tipo === "pensa") { parar(); pensando = true; el.classList.add("pensa"); fala("Pensando…", 0); ocupadoAte = Infinity; return; }
      pensando = false; el.classList.remove("pensa"); ocupadoAte = 0;
      if (tipo === "ok") { efeito("pula", 560); fala("Pronto!", 2200); }
      else if (tipo === "erro") { efeito("triste", 900); fala("Ops, deu erro. Tente de novo.", 3800); }
      else calar();
    },
    ligar(v) { definir(v); },
  };
  window.markPet = api;

  function definir(v) {
    ligado = !!v; el.hidden = !ligado; document.body.classList.toggle("mark-on", ligado); sincroniza();
    const b = $("#btnMark"); if (b) { b.setAttribute("aria-pressed", String(ligado)); b.title = b.textContent = ligado ? "Esconder o Mark" : "Chamar o Mark"; }
    try { localStorage.setItem("markoo.mark", ligado ? "1" : "0"); } catch {}
    if (ligado) { py = -200; reposiciona(); ciclo(); }
  }

  function clique() {
    const t = Date.now(); cliques = cliques.filter((c) => t - c < 3000); cliques.push(t); atividade();
    if (cliques.length >= 5) { cliques = []; parar(); efeito("gira", 800); fala("Hehe, cócegas!", 2400); ocupadoAte = Date.now() + 1500; return; }
    acena();
  }

  function iniciar() {
    ocupadoAte = Date.now() + 3000; // deixa o cumprimento da página entrar primeiro
    document.body.appendChild(el);
    el.addEventListener("click", clique);
    el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); clique(); } });
    el.addEventListener("pointerenter", () => { if (!andando && !pensando && !el.classList.contains("em-pe")) { efeito("pula", 560); } });
    addEventListener("pointermove", (ev) => { ponteiro = { x: ev.clientX, y: ev.clientY }; atividade(); }, { passive: true });
    addEventListener("keydown", atividade, { passive: true });
    addEventListener("resize", () => { if (!andando) reposiciona(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) ciclo(); });
    setInterval(() => { sincroniza(); if (ligado && !document.hidden) reposiciona(); }, 350);
    $("#btnMark")?.addEventListener("click", () => definir(!ligado));
    definir(ligado);
  }
  if (document.body) iniciar(); else addEventListener("DOMContentLoaded", iniciar, { once: true });
})();
