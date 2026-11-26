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
    tipo: "auto",
    fase: "ideia",
    perguntas: [],
    respostas: {},
    formato: "vertical",
    qtd: 2,
    usarLogo: true,
    gerando: null,
    erro: null,
    aviso: null,
    opcoes: [],
    conceitos: [],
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

  /* Tipos de post (A a H) e duas variações de arranjo por tipo; a variação alterna conforme os posts já salvos do mesmo tipo. */
  const TIPOS = {
    auto: { nome: "Deixar a IA escolher pelo pedido", layout: ["Escolha o arranjo que melhor serve ao pedido, sem repetir um modelo genérico."] },
    depoimento: { nome: "Depoimento / avaliação de cliente", layout: ["Aspas grandes decorativas na cor de destaque, a frase do cliente em destaque central e o nome da pessoa logo abaixo, em fonte menor.", "Cartão claro com a frase do cliente, estrelas de avaliação e o nome da pessoa no rodapé do cartão, sobre fundo na cor principal."] },
    educativo: { nome: "Dica / conteúdo educativo", layout: ["Título curto e forte no alto, um ou dois pontos curtos logo abaixo e um ícone temático grande como elemento de arte.", "Faixa de tag no topo, título grande no centro e o ponto principal em um bloco de apoio na cor clara."] },
    pergunta: { nome: "Pergunta para engajar", layout: ["A pergunta grande e centralizada, ocupando o espaço, com um elemento gráfico simples ao redor e fundo limpo.", "A pergunta em destaque sobre um bloco na cor principal, com ícone de comentário ou enquete discreto."] },
    conquista: { nome: "Conquista / prova social com foto", layout: ["Foto real-looking de pessoa em momento de conquista ocupando a maior parte, com faixa de texto sólida sobre uma borda, sem cobrir o rosto.", "Foto de topo (sem sobreposição) e abaixo um bloco sólido na cor principal com o texto."] },
    oferta: { nome: "Oferta / promoção", layout: ["O preço ou condição como protagonista, em fonte gigante na cor de destaque, com o nome do produto acima e o convite abaixo.", "Produto ou cena em destaque com selo circular de oferta na cor de destaque e texto de condição ao lado."] },
    marco: { nome: "Marco numérico (anos, clientes)", layout: ["Número gigante como herói, seguido da frase curta no mesmo bloco de texto, fundo limpo na cor principal.", "Número gigante no centro rodeado por elementos gráficos discretos, com a frase de apoio logo abaixo."] },
    data: { nome: "Data comemorativa / homenagem", layout: ["Ilustração ou cena alusiva à data, com a saudação em destaque e a marca discreta no rodapé.", "Composição de elementos da data nas cores da marca, saudação centralizada e margem generosa."] },
    aviso: { nome: "Comunicado / aviso rápido", layout: ["Fundo sólido na cor principal, o aviso em letras grandes e legíveis e um ícone simples de informação.", "Bloco claro com título do aviso, dois ou três itens curtos e um ícone temático."] },
  };

  const FONTES_NOME = FONTES;

  function blocoMarca(e) {
    const [c1, c2, c3] = e.cores || [];
    return [
      e.nome && `Empresa: ${e.nome}`, e.segmento && `Segmento: ${e.segmento}`, e.cidade && `Cidade: ${e.cidade}`,
      e.publico && `Público-alvo / ICP (quem compra, idade, dores e desejos): ${e.publico}`, e.tom && `Tom de voz / comunicação: ${e.tom}`,
      e.produtos && `Produtos e serviços: ${e.produtos}`, e.diferenciais && `Diferenciais: ${e.diferenciais}`, e.objetivos && `Objetivo nas redes: ${e.objetivos}`,
      e.evitar && `O que evitar: ${e.evitar}`,
      (e.instagram || e.site) && `Dados factuais (use só se o post pedir contato, exatamente como estão): ${[e.instagram && `Instagram ${e.instagram}`, e.site && `Site/WhatsApp ${e.site}`].filter(Boolean).join("; ")}`,
      `Paleta (hex): principal ${c1 || "-"}, apoio ${c2 || "-"}, destaque ${c3 || "-"}`,
      `Estilo de letra: ${FONTES_NOME[e.fonte] || FONTES_NOME.moderna}`,
    ].filter(Boolean).join("\n");
  }

  const respostasTxt = (s = est) => s.perguntas.map((p) => `- ${p.pergunta} → ${(s.respostas[p.id] || "").trim() || "(sem resposta: use o melhor critério para a marca)"}`).join("\n");
  const catalogoTipos = () => Object.entries(TIPOS).map(([k, t]) => `${k} (${t.nome}): ${t.layout.map((l, i) => `variação ${i}: ${l}`).join(" | ")}`).join("\n");
  const usadosPorTipo = (s = est) => JSON.stringify((s.salvas || []).reduce((m, x) => { const k = x.tipo || "auto"; m[k] = (m[k] || 0) + 1; return m; }, {}));

  function promptPerguntas(e) {
    return `Você é diretor de arte e estrategista de social media de uma agência brasileira. O usuário pediu uma imagem de post para o Instagram da marca abaixo. Antes de gerar, faça perguntas críticas para a imagem sair específica, assertiva e profissional, nunca genérica.

MARCA (cadastro do Business Design; já é conhecido, não pergunte o que está aqui):
${blocoMarca(e)}

PEDIDO DO USUÁRIO: "${est.ideia.trim()}"
DATA DE HOJE: ${new Date().toLocaleDateString("pt-BR")}

Regras:
- De 3 a 5 perguntas, as mais decisivas para o resultado, em português do Brasil, curtas e diretas.
- Cada pergunta traz de 3 a 5 respostas sugeridas, específicas para esta marca e para o ICP dela; o usuário pode escolher uma ou escrever outra.
- Cubra o que mais muda a imagem: o objetivo do post e a mensagem ou oferta exata (condição, prazo; preço só se o usuário informar); quem aparece na imagem e em que cena (idade, relação entre as pessoas, ambiente, emoção); o texto que vai escrito na imagem e a chamada para ação, com as palavras exatas; o clima e o nível de sofisticação coerentes com o ICP; o que não pode aparecer.
- Não pergunte cores, tom de voz, público nem segmento: já estão no cadastro. Não repita o que o pedido já respondeu.
- Escolha também o tipo de post que melhor serve ao pedido, entre: ${Object.keys(TIPOS).join(", ")}.

Responda somente com JSON: {"tipo":"oferta","perguntas":[{"id":"p1","pergunta":"...","opcoes":["...","..."]}]}`;
  }

  const EVITAR = "cena de banco de imagens (aperto de mão, equipe sorrindo para a câmera em escritório genérico, laptop com café, joinha), pessoas perfeitas e plastificadas, gradientes neon aleatórios, ícones 3D flutuando sem sentido, excesso de elementos, texto além do definido, marca d'água, mãos ou dedos deformados, logotipo inventado";

  function promptFinal(e, comLogo, n, s = est) {
    const vertical = s.formato === "vertical";
    return `Você é diretor de arte sênior de uma agência brasileira de publicidade. Escreva ${n} prompt${n > 1 ? "s" : ""} para o gerador de imagens da OpenAI (gpt-image), ${n > 1 ? "cada um com um CONCEITO DIFERENTE" : "com um conceito forte"}, para o post de Instagram da marca abaixo. O resultado tem que parecer peça de campanha real, nunca imagem de banco de imagens.

MARCA:
${blocoMarca(e)}

PEDIDO DO USUÁRIO: "${s.ideia.trim()}"
RESPOSTAS DO USUÁRIO ÀS PERGUNTAS:
${respostasTxt(s)}

TIPO DE POST SUGERIDO: ${s.tipo}
ARRANJOS POR TIPO (alterne a variação com o histórico; posts salvos desta marca por tipo: ${usadosPorTipo(s)}; prefira a variação número = quantidade salva do tipo escolhido, módulo 2${n > 1 ? "; nas opções seguintes use arranjos diferentes" : ""}):
${catalogoTipos()}
FORMATO: ${vertical ? "vertical 2:3; o Instagram recorta para 4:5 e 9:16, então todo o conteúdo importante (assunto, texto, logo) fica na faixa central, com margem de segurança de pelo menos 8% em todas as bordas" : "quadrado 1:1, com margem de segurança de pelo menos 8% em todas as bordas"}
LOGO: ${comLogo ? "há uma imagem de referência com o logo da marca; peça para reproduzi-lo fielmente, pequeno, num canto inferior, sem alterar formas nem cores" : "não há logo; peça para não inventar logotipo nem marca d'água"}

Como pensar, nesta ordem:
1. ÂNGULO. Que verdade específica desta marca (produto concreto, diferencial, cidade ou cultura local, dor ou desejo do público) torna este post só dela? ${n > 1 ? "Cada conceito parte de um ângulo diferente (o momento do cliente, o detalhe do produto, o bastidor, a emoção do resultado). " : ""}Se o conceito servisse a qualquer concorrente do segmento, descarte e refaça.
2. TEXTO DA ARTE. Se o usuário definiu o texto nas respostas, use exatamente como está. Senão, escreva você, quando o tipo de post pedir texto: título de até 8 palavras no jeito que o público fala (como uma mensagem de WhatsApp), sem clichê de agência ("transforme", "descubra", "solução completa"); opcionalmente uma linha de apoio de até 12 palavras e um CTA curto. Português do Brasil com acentos corretos. Nunca invente preço, prazo, telefone, endereço, nome ou número que não esteja na marca ou nas respostas.
3. CENA com especificidade de fotografia: quem aparece (idade aproximada, roupa, gesto, emoção, relação entre as pessoas), onde (ambiente típico do segmento e da cidade, com 3 detalhes e objetos reais), lente e enquadramento (ex.: 35 mm, plano médio, altura dos olhos, profundidade de campo rasa), luz (direção, hora do dia, temperatura) e texturas (pele e tecidos naturais, imperfeições reais). Use ilustração só se o segmento e o tom pedirem; então diga técnica e estilo.
4. COR. Use a paleta em hex com função: fundo cerca de 60%, apoio 30%, destaque 10% (texto, selo, elemento gráfico). Contraste forte entre texto e fundo.
5. COMPOSIÇÃO. Um único ponto focal, hierarquia clara (título, apoio, CTA, logo), alinhamento coerente, margem de segurança, respiro distribuído, nada colado na borda, sem sobreposição com o logo.
6. ELEMENTO GRÁFICO. Um só, simples e temático, nas cores da marca (forma, ícone ou textura), integrado à composição.

Evite: ${EVITAR}. Respeite também o que a marca quer evitar.

Cada prompt: em inglês, de 120 a 220 palavras, em parágrafos curtos nesta ordem: cena e conceito; câmera e luz; paleta e composição; texto exato da imagem, em português, entre aspas (ou "no text in the image" se não houver texto); lista de "avoid".
${n > 1 ? `Os ${n} conceitos devem ser claramente diferentes entre si em cena, enquadramento e arranjo.\n` : ""}Cada item traz também "conceito": uma frase curta em português, para explicar a ideia ao usuário.

Responda somente com JSON: {"ideias":[{"conceito":"...","prompt":"..."}]} com exatamente ${n} item${n > 1 ? "s" : ""}.`;
  }

  /* Plano B sem o agente: pedido, respostas e marca viram o prompt direto. */
  function promptLocal(e, comLogo, s = est) {
    const vertical = s.formato === "vertical";
    const respostas = s.perguntas.filter((p) => (s.respostas[p.id] || "").trim()).map((p) => `${p.pergunta} ${s.respostas[p.id].trim()}`).join("\n");
    return [
      "Crie a arte de um post de Instagram, com acabamento profissional de agência de publicidade, a partir da identidade visual da marca.",
      `O QUE O POST COMUNICA (pedido do usuário):\n${s.ideia.trim()}`,
      respostas && `DETALHES DADOS PELO USUÁRIO:\n${respostas}`,
      `IDENTIDADE DA MARCA:\n${blocoMarca(e)}`,
      "ESTILO VISUAL: deduza a linguagem visual (fotografia ou ilustração, cena, luz, clima, sofisticação) do segmento, do tom e do público, como um diretor de arte. Cena específica desta marca, com pessoas, ambiente, gestos e objetos concretos, lente e luz definidas; um único ponto focal; fotografia natural, sem pele plástica. Use a paleta da marca em fundo (60%), apoio (30%) e destaque (10%).",
      `Evite: ${EVITAR}.`,
      "Texto na imagem só se o usuário pediu, escrito exatamente como pediu, com contraste forte e sem erros; não invente preço, telefone nem endereço.",
      comLogo ? "LOGO: a imagem de referência é o logo da marca; reproduza-o fielmente, pequeno, num canto inferior." : "Não invente logotipos nem marca d'água.",
      vertical ? "FORMATO vertical 2:3: conteúdo importante na faixa central (o Instagram recorta para 4:5 e 9:16), margem de segurança de 8% nas bordas." : "FORMATO quadrado 1:1, margem de segurança de 8% nas bordas.",
    ].filter(Boolean).join("\n\n");
  }

  async function continuar() {
    const e = empresa();
    if (!e || !est.ideia.trim() || est.gerando) return;
    est.erro = null;
    est.aviso = null;
    est.opcoes = [];
    est.conceitos = [];
    est.gerando = "O agente está lendo a marca e preparando as perguntas…";
    desenhar();
    try {
      const { sample } = await capacidades();
      const r = await sample.json(promptPerguntas(e));
      const lista = (Array.isArray(r?.perguntas) ? r.perguntas : [])
        .map((p, i) => ({ id: `p${i + 1}`, pergunta: String(p?.pergunta || "").trim(), opcoes: (Array.isArray(p?.opcoes) ? p.opcoes : []).map((o) => String(o).trim()).filter(Boolean).slice(0, 5) }))
        .filter((p) => p.pergunta)
        .slice(0, 5);
      if (!lista.length) throw new Error("o agente não trouxe perguntas");
      est.perguntas = lista;
      est.respostas = {};
      est.tipo = TIPOS[r?.tipo] ? r.tipo : "auto";
      est.fase = "perguntas";
      est.gerando = null;
      desenhar();
    } catch (err) {
      console.warn(err);
      est.perguntas = [];
      est.respostas = {};
      est.aviso = `O agente não conseguiu fazer as perguntas agora (${err instanceof Error ? err.message : "erro"}). Gerei direto com o que você escreveu.`;
      est.gerando = null;
      await gerarImagem();
    }
  }

  async function gerarImagem() {
    const e = empresa();
    if (!e || !est.ideia.trim() || est.gerando) return;
    est.erro = null;
    est.opcoes = [];
    est.conceitos = [];
    try {
      const { imagem, sample } = await capacidades();
      const referencia = est.usarLogo && e.logo ? await logoPequeno(e.logo) : null;
      est.gerando = `O agente está criando ${est.qtd === 1 ? "o conceito" : est.qtd + " conceitos diferentes"} com tudo que você respondeu…`;
      desenhar();
      let ideias = [];
      if (est.perguntas.length) {
        try {
          const r = await sample.json(promptFinal(e, !!referencia, est.qtd), { modelTier: "complex" });
          ideias = (Array.isArray(r?.ideias) ? r.ideias : []).map((x) => ({ conceito: String(x?.conceito || "").trim(), prompt: String(x?.prompt || "").trim() })).filter((x) => x.prompt).slice(0, est.qtd);
        } catch (err) {
          console.warn(err);
        }
      }
      const doAgente = ideias.length > 0;
      if (!doAgente) {
        ideias = [{ conceito: "", prompt: promptLocal(e, !!referencia) }];
        if (est.perguntas.length) est.aviso = "O agente não montou o pedido; usei o que você escreveu e respondeu diretamente.";
      }
      est.pedido = ideias[0].prompt;
      est.gerando = `Gerando ${est.qtd === 1 ? "a imagem" : est.qtd + " opções"}… leva até um minuto.`;
      desenhar();
      const ref = referencia ? { referencia } : {};
      if (doAgente) {
        // Um pedido por conceito: as opções saem realmente diferentes, não variações do mesmo prompt.
        const rs = await Promise.allSettled(ideias.map((x) => imagem.gerar({ prompt: x.prompt, formato: est.formato, n: 1, ...ref })));
        rs.forEach((r, k) => { if (r.status === "fulfilled" && r.value[0]) { est.opcoes.push(r.value[0]); est.conceitos.push(ideias[k].conceito); } });
        if (!est.opcoes.length) throw rs.find((r) => r.status === "rejected")?.reason || new Error("Não consegui gerar a imagem.");
        if (est.opcoes.length < ideias.length) est.aviso = "Algumas opções não saíram desta vez. As outras estão abaixo.";
      } else {
        est.opcoes = await imagem.gerar({ prompt: ideias[0].prompt, formato: est.formato, n: est.qtd, ...ref });
      }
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
      await db.doc(`empresas/${e.id}/imagens/${id}`).set({ id, empresaId: e.id, caminho, ideia: est.ideia, conceito: est.conceitos[i] || "", tipo: est.tipo, formato: est.formato, legenda: est.legenda, criadoEm: new Date().toISOString() });
      est.opcoes.splice(i, 1);
      est.conceitos.splice(i, 1);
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

  function painelPerguntas() {
    return `<div class="stack" style="gap:14px"><div><h3>Antes de gerar, algumas perguntas</h3><p class="muted s">O agente leu a marca e o público dela. Escolha uma sugestão ou escreva a sua; quanto mais específico, menos genérica fica a imagem.</p></div>${est.perguntas.map((p) => `<div class="f"><span>${esc(p.pergunta)}</span><div class="row" style="gap:8px;flex-wrap:wrap">${p.opcoes.map((o, i) => `<button class="b sm ${est.respostas[p.id] === o ? "primary" : "ghost"}" type="button" data-ia="opcao" data-p="${esc(p.id)}" data-o="${i}" aria-pressed="${est.respostas[p.id] === o}">${esc(o)}</button>`).join("")}</div><input data-ia-resp="${esc(p.id)}" value="${esc(est.respostas[p.id] || "")}" maxlength="200" placeholder="ou escreva a sua resposta" ${est.gerando ? "disabled" : ""}></div>`).join("")}</div>`;
  }

  function html() {
    if (est.empresas === null) return `<div id="imgIA"><div class="state-big">Carregando…</div></div>`;
    const e = empresa();
    const intro = `<div class="intro"><div class="stack" style="gap:6px"><h1 class="hero">Imagens com IA</h1><p class="muted">Crie a imagem de um post de Instagram a partir da identidade visual da empresa: cores, estilo de letra, tom de voz, público e logo do Business Design.</p></div></div>`;
    if (!est.empresas.length) return `<div id="imgIA">${intro}<div class="state-big">Cadastre uma empresa em Business Design para gerar imagens com a identidade dela.</div></div>`;
    const cores = (e.cores || []).map((c) => `<span title="${esc(c)}" style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${esc(c)};border:1px solid rgba(0,0,0,.15)"></span>`).join("");
    const opcoes = est.opcoes.length
      ? `<div class="panel stack"><h2>Opções geradas</h2><div class="emp-grid">${est.opcoes.map((src, i) => `<article class="emp-card"><img src="${esc(src)}" alt="Opção ${i + 1}" style="width:100%;border-radius:10px;display:block">${est.conceitos[i] ? `<span class="muted s">${esc(est.conceitos[i])}</span>` : ""}<div class="row" style="gap:6px;flex-wrap:wrap"><button class="b sm primary" type="button" data-ia="salvar" data-i="${i}">Salvar na empresa</button><button class="b sm" type="button" data-ia="baixar" data-i="${i}">Baixar</button></div></article>`).join("")}</div>${est.legenda ? `<div class="stack" style="gap:6px"><strong>Legenda sugerida</strong><p style="white-space:pre-wrap;margin:0">${esc(est.legenda)}</p><div><button class="b sm" type="button" data-ia="copiar">Copiar legenda</button></div></div>` : ""}</div>`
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
          <label class="f full">Ideia <small>diga o que você precisa; o agente faz perguntas antes de gerar</small><textarea data-ia-campo="ideia" rows="3" ${est.fase === "perguntas" || est.gerando ? "disabled" : ""} placeholder="ex.: quero uma foto comemorativa de Dia dos Pais para a clínica">${esc(est.ideia)}</textarea></label>
          <label class="f">Formato<select data-ia-campo="formato">${Object.entries(FORMATOS).map(([k, v]) => `<option value="${k}" ${k === est.formato ? "selected" : ""}>${esc(v.nome)}</option>`).join("")}</select><small>${esc(FORMATOS[est.formato].dica)}</small></label>
          <label class="f">Quantas opções<select data-ia-campo="qtd">${[1, 2, 3].map((n) => `<option value="${n}" ${n === est.qtd ? "selected" : ""}>${n}</option>`).join("")}</select></label>
          ${e.logo ? `<label class="check full"><input type="checkbox" data-ia-campo="usarLogo" ${est.usarLogo ? "checked" : ""}> Usar o logo como referência de marca</label>` : ""}
        </div>
        ${est.fase === "perguntas" ? painelPerguntas() : ""}
        <div class="row" style="justify-content:flex-end;gap:12px;align-items:center">${est.gerando ? `<span class="muted" role="status">${esc(est.gerando)}</span>` : ""}${est.fase === "perguntas" ? `<button class="b ghost" type="button" data-ia="voltar" ${est.gerando ? "disabled" : ""}>Voltar</button><button class="b primary" type="button" data-ia="gerar-final" ${est.gerando ? "disabled" : ""}>Gerar imagens</button>` : `<button class="b primary" type="button" data-ia="gerar" ${est.gerando || !est.ideia.trim() ? "disabled" : ""}>Continuar</button>`}</div>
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
    window.markooForaDoChat?.();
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
      const r = ev.target.getAttribute?.("data-ia-resp");
      if (est.ativa && r) { est.respostas[r] = ev.target.value; return; }
      const k = ev.target.getAttribute?.("data-ia-campo");
      if (!est.ativa || !k) return;
      if (k === "ideia") {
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
      else if (k === "empresaId") { est.empresaId = ev.target.value; est.opcoes = []; est.conceitos = []; est.legenda = ""; est.erro = null; est.aviso = null; est.fase = "ideia"; est.perguntas = []; est.respostas = {}; desenhar(); carregarSalvas(); }
    });
    main.addEventListener("click", async (ev) => {
      const t = ev.target.closest?.("[data-ia]");
      if (!est.ativa || !t) return;
      const a = t.getAttribute("data-ia");
      if (a === "gerar") continuar();
      else if (a === "gerar-final") gerarImagem();
      else if (a === "voltar") { est.fase = "ideia"; est.perguntas = []; est.respostas = {}; est.aviso = null; desenhar(); }
      else if (a === "opcao") { const p = est.perguntas.find((x) => x.id === t.getAttribute("data-p")); const o = p?.opcoes[Number(t.getAttribute("data-o"))]; if (p && o) { est.respostas[p.id] = est.respostas[p.id] === o ? "" : o; desenhar(); } }
      else if (a === "salvar") salvar(Number(t.getAttribute("data-i")));
      else if (a === "baixar") baixar(est.opcoes[Number(t.getAttribute("data-i"))], `${(empresa()?.nome || "marca").toLowerCase().replace(/\W+/g, "-")}-${Date.now().toString(36)}.jpg`).catch(() => {});
      else if (a === "baixar-salva") { const u = est.urls[t.getAttribute("data-id")]; if (u) baixar(u, `${t.getAttribute("data-id")}.jpg`).catch(() => {}); }
      else if (a === "excluir") excluir(t.getAttribute("data-id"));
      else if (a === "copiar") { try { await navigator.clipboard.writeText(est.legenda); t.textContent = "Copiada"; } catch { t.textContent = "Não consegui copiar"; } }
    });
  }

  /* Uso pelo chat da Home: gera as imagens a partir de um pedido já conversado, sem passar pelas perguntas. */
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

  async function empresasChat() {
    if (!est.empresas) await carregarEmpresas();
    return est.empresas;
  }

  async function gerarParaChat({ empresa: nome, pedido, qtd, formato }) {
    const lista = await empresasChat();
    const alvo = norm(nome);
    const e = lista.find((x) => norm(x.nome) === alvo) || lista.find((x) => alvo && (norm(x.nome).includes(alvo) || alvo.includes(norm(x.nome))));
    if (!e) throw new Error(lista.length ? `Não achei a empresa "${nome}" no Business Design. Cadastradas: ${lista.map((x) => x.nome).join(", ")}.` : "Não há empresas cadastradas no Business Design.");
    const n = Math.min(3, Math.max(1, Math.round(Number(qtd)) || 2));
    const s = { ideia: String(pedido || ""), tipo: "auto", perguntas: [], respostas: {}, formato: formato === "quadrado" ? "quadrado" : "vertical", salvas: [] };
    if (!s.ideia.trim()) throw new Error("Faltou dizer o que o post deve comunicar.");
    const { imagem, sample } = await capacidades();
    const referencia = e.logo ? await logoPequeno(e.logo) : null;
    let ideias = [];
    try {
      const r = await sample.json(promptFinal(e, !!referencia, n, s), { modelTier: "complex" });
      ideias = (Array.isArray(r?.ideias) ? r.ideias : []).map((x) => ({ conceito: String(x?.conceito || "").trim(), prompt: String(x?.prompt || "").trim() })).filter((x) => x.prompt).slice(0, n);
    } catch (err) {
      console.warn(err);
    }
    const ref = referencia ? { referencia } : {};
    const opcoes = [], conceitos = [];
    if (ideias.length) {
      const rs = await Promise.allSettled(ideias.map((x) => imagem.gerar({ prompt: x.prompt, formato: s.formato, n: 1, ...ref })));
      rs.forEach((r, k) => { if (r.status === "fulfilled" && r.value[0]) { opcoes.push(r.value[0]); conceitos.push(ideias[k].conceito); } });
      if (!opcoes.length) throw rs.find((r) => r.status === "rejected")?.reason || new Error("Não consegui gerar a imagem.");
    } else {
      const r = await imagem.gerar({ prompt: promptLocal(e, !!referencia, s), formato: s.formato, n, ...ref });
      r.forEach((x) => { opcoes.push(x); conceitos.push(""); });
    }
    return { empresaId: e.id, empresa: e.nome, formato: s.formato, ideia: s.ideia, opcoes, conceitos };
  }

  async function salvarDoChat({ empresaId, src, ideia, conceito, formato }) {
    const { db, storage } = await capacidades();
    const id = novoId();
    const blob = await (await fetch(src)).blob();
    const caminho = `${empresaId}/${id}.jpg`;
    await storage.enviar(caminho, blob);
    await db.doc(`empresas/${empresaId}/imagens/${id}`).set({ id, empresaId, caminho, ideia: ideia || "", conceito: conceito || "", tipo: "auto", formato: formato || "vertical", legenda: "", criadoEm: new Date().toISOString() });
    return id;
  }

  window.imagensIA = { gerarParaChat, salvarDoChat, empresas: empresasChat };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
