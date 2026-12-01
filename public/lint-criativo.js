// Lint dos criativos: cada falha do agente vira uma regra aqui, não mais uma linha no prompt (Mateus, 2026-12-01).
// Roda sobre os prompts que o Diretor Criativo devolve, antes de ir para o gerador de imagem.
// Para cada regra: `verificar` aponta o problema; `consertar` (quando existe) corrige de forma determinística.
// Nova falha vista numa arte → nova regra em REGRAS + um caso em test/lint-criativo.test.cjs.
(function (raiz) {
  // Frase negada ("no gradient", "avoid script fonts", "sem degradê") não é violação: é o próprio pedido de evitar.
  const NEGA = /\b(no|not|never|avoid|avoiding|without|don'?t|do not|nenhum|nenhuma|sem|evite|nunca|proibido|free of)\b/i;
  const frases = (p) => String(p || "").split(/(?<=[.;!?])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
  const afirmadas = (p, re) => frases(p).filter((f) => re.test(f) && !NEGA.test(f));
  const tirarFrases = (p, re) => {
    const ruins = new Set(afirmadas(p, re));
    return String(p || "").split(/(\n+)/).map((linha) => /^\n+$/.test(linha) ? linha : linha.split(/(?<=[.;!?])\s+/).filter((f) => !ruins.has(f.trim())).join(" ")).join("").replace(/\n{3,}/g, "\n\n").trim();
  };

  const DEGRADE = /\bgradients?\b|degrad[eê]|\bfades?\b|\bfading\b|vignett|darken(?:ed|ing)? (?:sky|top|overlay|band)|tinted sky|dark band|colou?r wash/i;
  const SERIFADA = /(?<!sans[- ])\bserif\b|didone|georgia|garamond|times new roman|bodoni|playfair/i;
  const SEM_SERIFA = /sans[- ]serif|\bgrotesk|\bgrotesque\b|helvetica|\binter\b|montserrat|futura/i;
  const MANUSCRITA = /\bscript\b|handwrit|hand-lettered|\bbrush\b|calligraph|cursive|marker font/i;
  const CONDENSADA = /\bcondensed\b|\bcompressed\b|bebas|impact\b/i;
  // O que a fonte do Business Design exige estar escrito e o que ela proíbe.
  const FONTES = {
    moderna: { exige: /sans/i, proibe: [SERIFADA, MANUSCRITA, CONDENSADA, /\brounded (?:sans|font|typeface)/i] },
    classica: { exige: SERIFADA, proibe: [SEM_SERIFA, MANUSCRITA, CONDENSADA, /\brounded (?:sans|font|typeface)/i] },
    arredondada: { exige: /rounded/i, proibe: [SERIFADA, MANUSCRITA, CONDENSADA] },
  };
  // Grafismo puramente decorativo vira ruído (anéis, linhas, formas soltas) no gerador de imagem.
  const GRAFISMO = /concentric|\brings?\b|\borbits?\b|thin (?:circle|circular|line)s?|circles? (?:graphic|motif|ornament|overlay|outline)|círculos?|decorative (?:lines?|shapes?|circles?)|abstract (?:lines?|shapes?)|geometric (?:lines|shapes) overlay/i;
  // Chip, pílula, etiqueta, botão ou vidro fosco só existem com o texto exato dentro; sem ele o gerador desenha uma caixa vazia.
  const MICRO_UI = /\b(chips?|pills?|tags?|labels?|badges?|stickers?|bubbles?|buttons?|frosted|glass(?:morphism)?|translucent (?:card|panel|box))\b|pílula|etiqueta|rótulo|vidro fosco/i;
  const vazios = (p) => afirmadas(p, MICRO_UI).filter((f) => !/["“”«»]/.test(f));
  const LOGO_EM_CAIXA = /logo[^.;]{0,60}\b(box|boxed|badge|square|plate|container|patch|frame|tile)\b|\b(box|badge|plate|square|tile)\b[^.;]{0,40}\blogo/i;
  const palavras = (p) => String(p || "").toLowerCase().match(/[a-zà-ú0-9]+/g) || [];
  const parecidos = (a, b) => {
    const A = new Set(palavras(a)), B = new Set(palavras(b));
    if (!A.size || !B.size) return 0;
    let c = 0; A.forEach((w) => B.has(w) && c++);
    return c / (A.size + B.size - c);
  };

  // Cada regra nasce de uma falha real; `origem` diz qual.
  const REGRAS = [
    {
      id: "sem-degrade", origem: "2026-12-01: degradê verde repetido deixava as artes genéricas",
      verificar: (p) => afirmadas(p, DEGRADE).map((f) => `pede degradê/fade/vinheta: "${f.slice(0, 90)}"`),
      consertar: (p) => tirarFrases(p, DEGRADE),
    },
    {
      id: "fonte-unica", origem: "2026-12-01: carrossel saiu com uma fonte diferente em cada card",
      verificar: (p, c) => {
        const f = FONTES[c.fonteChave] || FONTES.moderna;
        const erros = f.proibe.flatMap((re) => afirmadas(p, re).map((x) => `fonte fora da marca: "${x.slice(0, 90)}"`));
        if (!f.exige.test(p)) erros.push(`não escreve a fonte da marca (${c.fonte})`);
        return erros;
      },
      consertar: (p, c) => {
        const f = FONTES[c.fonteChave] || FONTES.moderna;
        let s = f.proibe.reduce((acc, re) => tirarFrases(acc, re), p);
        if (!f.exige.test(s)) s += `\n\nAll text in ${c.fonte}.`;
        return s;
      },
    },
    {
      id: "formato-4-5", origem: "2026-12-01: texto colado no topo quando a arte saía em outro formato",
      verificar: (p) => /4\s*:\s*5/.test(p) ? [] : ["não pede composição 4:5"],
      consertar: (p) => /4\s*:\s*5/.test(p) ? p : `${p}\n\n4:5 portrait composition.`,
    },
    {
      id: "respiro-topo", origem: "2026-12-01: título começava sem padding no topo",
      verificar: (p) => /\btop\b[^.]{0,40}\b(free|margin|breathing|space|empty|clear)|breathing room/i.test(p) ? [] : ["não reserva respiro no topo"],
      consertar: (p) => /\btop\b[^.]{0,40}\b(free|margin|breathing|space|empty|clear)|breathing room/i.test(p) ? p : `${p}\n\nLeave the top 14% and bottom 14% free of text and logo; generous breathing room above the headline.`,
    },
    {
      id: "logo-sem-caixa", origem: "2026-11-30: logo vinha dentro de um quadrado",
      verificar: (p, c) => !c.comLogo ? [] : [
        ...(/\blogo\b/i.test(p) ? [] : ["não posiciona o logo da referência"]),
        ...afirmadas(p, LOGO_EM_CAIXA).map((f) => `logo em caixa/placa: "${f.slice(0, 90)}"`),
      ],
      consertar: (p, c) => {
        if (!c.comLogo) return p;
        const s = tirarFrases(p, LOGO_EM_CAIXA);
        return /\blogo\b/i.test(s) ? s : `${s}\n\nReproduce the reference logo faithfully, small, in a bottom corner, directly on the image with no box or plate behind it.`;
      },
    },
    {
      id: "sem-grafismo-solto", origem: "2026-12-01: círculos pretos concêntricos aleatórios na foto",
      verificar: (p) => afirmadas(p, GRAFISMO).map((f) => `grafismo decorativo sem função: "${f.slice(0, 90)}"`),
      consertar: (p) => tirarFrases(p, GRAFISMO),
    },
    {
      id: "elemento-com-texto", origem: "2026-12-01: card esbranquiçado de vidro sem texto nenhum na arte",
      verificar: (p) => vazios(p).map((f) => `elemento de interface sem o texto exato entre aspas: "${f.slice(0, 90)}"`),
      consertar: (p) => { const ruins = new Set(vazios(p)); return tirarFrases(p, { test: (f) => ruins.has(f) }); },
    },
    {
      id: "texto-da-copy", origem: "2026-12-01: texto da arte não seguia a skill de copy",
      verificar: (p, c, i) => {
        const t = c.copy?.variacoes?.[i]?.titulo;
        return t && !String(p).toLowerCase().includes(String(t).toLowerCase().trim()) ? [`não usa o título da copy: "${t}"`] : [];
      },
    },
  ];
  // Regras entre opções (precisam ver todas de uma vez).
  const REGRAS_CONJUNTO = [
    {
      id: "opcoes-diferentes", origem: "2026-12-01: estilos das opções muito parecidos",
      verificar: (lista, c) => {
        if (c.serie) return [];
        const erros = [];
        for (let i = 0; i < lista.length; i++) for (let j = i + 1; j < lista.length; j++) {
          if (parecidos(lista[i].prompt, lista[j].prompt) > 0.75) erros.push({ regra: "opcoes-diferentes", opcao: j, msg: `opção ${j + 1} quase igual à opção ${i + 1}` });
        }
        return erros;
      },
    },
    {
      id: "diferente-do-historico", origem: "2026-12-01: Mateus pediu que nada saia igual ou parecido com o que já foi gerado",
      verificar: (lista, c) => {
        const hist = (c.historico || []).filter((h) => h.conceito || h.prompt);
        const erros = [];
        lista.forEach((x, i) => {
          const k = hist.findIndex((h) => (h.conceito && parecidos(x.conceito, h.conceito) > 0.5) || (h.prompt && parecidos(x.prompt, h.prompt) > 0.6));
          if (k >= 0) erros.push({ regra: "diferente-do-historico", opcao: i, msg: `opção ${i + 1} repete um criativo recente da empresa ("${String(hist[k].conceito || hist[k].prompt).slice(0, 80)}"); troque o conceito e a cena por uma abordagem realmente diferente` });
        });
        return erros;
      },
    },
  ];

  function verificar(ideias, ctx) {
    const c = ctx || {};
    const erros = [];
    (ideias || []).forEach((x, i) => REGRAS.forEach((r) => r.verificar(String(x?.prompt || ""), c, i).forEach((msg) => erros.push({ regra: r.id, opcao: i, msg }))));
    REGRAS_CONJUNTO.forEach((r) => erros.push(...r.verificar(ideias || [], c)));
    return erros;
  }

  // Correção determinística do que tem conserto sem o modelo.
  function consertar(ideias, ctx) {
    const c = ctx || {};
    return (ideias || []).map((x, i) => ({ ...x, prompt: REGRAS.reduce((p, r) => (r.consertar && r.verificar(p, c, i).length ? r.consertar(p, c, i) : p), String(x?.prompt || "")) }));
  }

  // Pedido curto de conserto para o agente, gerado só a partir do relatório do lint.
  const pedidoConserto = (ideias, erros) => `Corrija apenas os problemas listados nos prompts abaixo e mantenha todo o resto igual (conceito, cena, texto da arte, referências).
PROBLEMAS:
${erros.map((e) => `- opção ${e.opcao + 1} [${e.regra}]: ${e.msg}`).join("\n")}

PROMPTS:
${JSON.stringify({ ideias })}

Responda somente com JSON no mesmo formato: {"ideias":[...]} com exatamente ${ideias.length} item${ideias.length > 1 ? "s" : ""}.`;

  const api = { REGRAS, REGRAS_CONJUNTO, verificar, consertar, pedidoConserto };
  raiz.lintCriativo = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
