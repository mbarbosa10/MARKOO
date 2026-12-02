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
LOGO: ${comLogo ? "há uma imagem de referência com o logo da marca; peça para reproduzi-lo fielmente, pequeno, num canto inferior, sem alterar formas nem cores e SEM caixa, quadrado, placa ou fundo atrás dele (o logo aparece direto sobre a imagem, como no arquivo de referência)" : "não há logo; peça para não inventar logotipo nem marca d'água"}

Como pensar, nesta ordem:
1. ÂNGULO. Que verdade específica desta marca (produto concreto, diferencial, cidade ou cultura local, dor ou desejo do público) torna este post só dela? ${n > 1 ? "Cada conceito parte de um ângulo diferente (o momento do cliente, o detalhe do produto, o bastidor, a emoção do resultado). " : ""}Se o conceito servisse a qualquer concorrente do segmento, descarte e refaça.
2. TEXTO DA ARTE. Se o usuário definiu o texto nas respostas, use exatamente como está. Senão, escreva você, quando o tipo de post pedir texto: título de até 8 palavras no jeito que o público fala (como uma mensagem de WhatsApp), sem clichê de agência ("transforme", "descubra", "solução completa"); opcionalmente uma linha de apoio de até 12 palavras e um CTA curto. Português do Brasil com acentos corretos. Nunca invente preço, prazo, telefone, endereço, nome ou número que não esteja na marca ou nas respostas.
3. CENA com especificidade de fotografia: quem aparece (idade aproximada, roupa, gesto, emoção, relação entre as pessoas), onde (ambiente típico do segmento e da cidade, com 3 detalhes e objetos reais), lente e enquadramento (ex.: 35 mm, plano médio, altura dos olhos, profundidade de campo rasa), luz (direção, hora do dia, temperatura) e texturas (pele e tecidos naturais, imperfeições reais). Use ilustração só se o segmento e o tom pedirem; então diga técnica e estilo.
4. COR. Use a paleta em hex com função: fundo cerca de 60%, apoio 30%, destaque 10% (texto, selo, elemento gráfico). Contraste forte entre texto e fundo.
5. COMPOSIÇÃO. Um único ponto focal, hierarquia clara (título, apoio, CTA, logo), alinhamento coerente, margem de segurança, respiro distribuído, nada colado na borda, sem sobreposição com o logo.
6. ELEMENTO GRÁFICO. Um só, simples e temático, nas cores da marca (forma, ícone ou textura), integrado à composição.

REALISMO: aplique a seção "Cara de humano, não de IA" em todo prompt com pessoas ou cenas reais (flagrante, enquadramento imperfeito, textura real, câmera e grão de filme, avoid específico).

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
      vertical ? "FORMATO vertical 4:5 (feed do Instagram): respiro acima do título, texto abaixo de 14% da altura, margem de segurança de 8% nas bordas." : "FORMATO quadrado 1:1, margem de segurança de 8% nas bordas.",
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

  /* Uso pelo chat da Home: o post sai em camadas editáveis (fundo de IA sem texto + textos, formas e logo), sem passar pelas perguntas. */
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

  // Lista de empresas com validade curta: empresa cadastrada depois de abrir a página também aparece (bug de 2026-12-01).
  async function empresasChat(forcar = false) {
    if (forcar || !est.empresas || Date.now() - (est.empresasEm || 0) > 30000) { await carregarEmpresas(); est.empresasEm = Date.now(); }
    return est.empresas;
  }

  function promptDesign(e, n, s, T) {
    const vertical = s.formato === "vertical";
    return `Você é diretor de arte sênior de uma agência brasileira de publicidade. Monte ${n} post${n > 1 ? "s" : ""} de Instagram EDITÁVEL${n > 1 ? "IS" : ""}, em camadas: o fundo é uma imagem gerada por IA SEM NENHUM TEXTO, e todo o texto, as formas e o logo são camadas separadas que a pessoa vai poder editar.${n > 1 ? " Cada opção tem um CONCEITO DIFERENTE (ângulo, cena e arranjo)." : ""}

MARCA:
${blocoMarca(e)}

PEDIDO: "${s.ideia.trim()}"
DATA DE HOJE: ${new Date().toLocaleDateString("pt-BR")}
TELA: ${T.w} x ${T.h} px (${vertical ? "vertical 4:5, feed do Instagram" : "quadrada 1:1"}). Todas as posições são FRAÇÕES de 0 a 1 da largura (x, w, tam) e da altura (y, h) da tela, com origem no canto superior esquerdo. Margem de segurança de 0,06 em todas as bordas.

Como pensar, nesta ordem:
1. ÂNGULO: que verdade específica desta marca (produto concreto, diferencial, cidade, dor ou desejo do público) torna este post só dela?
2. TEXTO: o que o usuário pediu, exatamente como pediu. Senão, escreva em português do Brasil no jeito que o público fala: título de até 8 palavras, apoio de até 14 palavras, chamada para ação curta. Não invente preço, telefone, endereço nem prazo.
3. FUNDO: escreva "prompt" em inglês (80 a 150 palavras) para o gerador de imagens: cena específica (quem aparece, onde, 3 detalhes reais), lente, luz, paleta da marca, composição. Reserve uma área calma e limpa onde o texto vai ficar (diga qual, por exemplo "the upper 45% of the frame is calm, uncluttered negative space"). Termine com "No text, no letters, no numbers, no logos, no watermarks, no UI." Evite: ${EVITAR}.
4. CAMADAS: de 2 a 6 camadas, a primeira mais ao fundo. Use as cores da paleta (hex) com contraste forte entre texto e o que está atrás dele. Hierarquia clara: título grande, apoio menor, chamada para ação (pode ser texto sobre uma forma de cor de destaque). Texto não pode passar da área calma nem das margens.

Cada camada é um destes objetos:
- {"tipo":"texto","nome":"Título","texto":"...","x":0.08,"y":0.1,"w":0.84,"tam":0.085,"peso":800,"fonte":"moderna|classica|arredondada|impacto","cor":"#ffffff","alinha":"left|center|right","maiusculas":false}  (tam é a altura da letra como fração da largura: 0.04 a 0.12 para títulos, 0.03 a 0.045 para apoio)
- {"tipo":"forma","nome":"Selo","forma":"retangulo|circulo","x":0.08,"y":0.8,"w":0.4,"h":0.07,"cor":"#e11d48","opacidade":1,"raio":24}
"fundo": {"cor":"#hex (cor sólida usada se a imagem falhar)","escurecer":0 a 0.6 (escurece a imagem para o texto claro ler melhor),"prompt":"..."}.
"logo": {"pos":"baixo-esquerda|baixo-direita|topo-esquerda|topo-direita|baixo-centro"} (o app coloca o logo da marca; não crie camada para ele e deixe o espaço livre).
Cada opção traz também "conceito": uma frase curta em português para explicar a ideia ao usuário.

Responda somente com JSON: {"opcoes":[{"conceito":"...","fundo":{...},"camadas":[...],"logo":{"pos":"..."}}]} com exatamente ${n} item${n > 1 ? "s" : ""}.`;
  }

  // Plano B quando o agente não responde: título do próprio pedido sobre a cor da marca.
  function specLocal(e, s) {
    const palavras = s.ideia.trim().replace(/\s+/g, " ").split(" ");
    return { conceito: "Texto do pedido sobre a cor da marca", fundo: { cor: (e.cores || [])[0] || "#111111", escurecer: 0, prompt: "" }, camadas: [
      { tipo: "texto", nome: "Título", texto: palavras.slice(0, 10).join(" "), x: 0.08, y: 0.12, w: 0.84, tam: 0.085, peso: 800, fonte: e.fonte, cor: "#ffffff", alinha: "left" },
      { tipo: "forma", nome: "Destaque", forma: "retangulo", x: 0.08, y: 0.76, w: 0.5, h: 0.07, cor: (e.cores || [])[2] || "#e11d48", opacidade: 1, raio: 24 },
      { tipo: "texto", nome: "Chamada", texto: "Saiba mais", x: 0.11, y: 0.775, w: 0.44, tam: 0.04, peso: 800, fonte: e.fonte, cor: "#ffffff", alinha: "center" },
    ], logo: { pos: "baixo-esquerda" } };
  }

  // ---- Diretor Criativo: base de conhecimento + exemplos da casa (o que os usuários já pediram, salvaram e baixaram) ----
  const palavras = (t) => new Set(norm(t).split(/[^a-z0-9]+/).filter((w) => w.length > 3));
  async function exemplosDaCasa(empresaId, pedido, max = 5, lista = null) {
    let itens = lista || [];
    if (!lista) { try { itens = await listarDaEmpresa(empresaId); } catch (err) { console.warn(err); } }
    const q = palavras(pedido);
    return itens
      .filter((x) => x.ideia || x.conceito)
      .map((x) => ({ x, nota: (x.baixadoEm ? 3 : 0) + [...palavras(`${x.ideia} ${x.conceito}`)].filter((w) => q.has(w)).length }))
      .sort((a, b) => b.nota - a.nota || String(b.x.criadoEm).localeCompare(String(a.x.criadoEm)))
      .slice(0, max)
      .map(({ x }) => x);
  }
  const blocoExemplos = (ex) => ex.length
    ? ex.map((x, i) => `${i + 1}. Pedido: "${String(x.ideia || "").slice(0, 160)}" | Conceito: ${String(x.conceito || "(sem conceito)").slice(0, 160)} | ${x.baixadoEm ? "BAIXADO (o usuário gostou)" : "salvo"}`).join("\n")
    : "(ainda não há criativos desta empresa: baseie-se só na marca e na base de referências)";

  // Direções de arte das referências: cada opção sorteia uma diferente para as artes não saírem com a mesma fonte e o mesmo estilo.
  const DIRECOES = [
    "EDITORIAL DE REVISTA: serifada elegante de alto contraste no título, apoio em sans fina, muito respiro, foto como protagonista, fio fino como grafismo",
    "TIPOGRAFIA GIGANTE: título em sans condensada CAIXA ALTA ocupando a largura, uma palavra em cor de destaque, foto recortada sobrepondo parte das letras",
    "RECORTE SOBRE COR CHAPADA: pessoa ou produto recortado com contorno limpo e sombra suave sobre a cor principal da marca, texto em sans geométrica negrito ao lado",
    "CARTÃO ARREDONDADO: foto cheia e um cartão de cantos arredondados na cor escura da marca com o texto, pílulas pequenas de categoria e chip de CTA com seta",
    "COLAGEM E GRADE: 2 ou 3 fotos verticais lado a lado com ícones em quadradinhos de cor, título em sans pesada na faixa de cor acima",
    "MACRO SENSORIAL: close de textura (mão, terra, produto) com profundidade rasa, título em duas linhas (a segunda em cor de destaque), apoio pequeno com ícone e rótulo flutuante do benefício",
    "MANUSCRITO + SANS: título em sans moderna com uma palavra em letra manuscrita/pincel na cor de destaque, sublinhado ou rabisco à mão como grafismo",
    "MINIMALISTA DE RESPIRO: muito espaço vazio, título pequeno e centralizado em sans fina, uma frase curta, foto pequena ou detalhe isolado",
    "FAIXA DIAGONAL: faixa de cor da marca atravessando a imagem na diagonal com o título em caixa alta, energia e movimento",
  ];
  // Tratamentos de cor e fundo: também variam por opção, para a campanha não repetir o mesmo degradê da marca em todo post.
  const TRATAMENTOS = [
    "FOTO NATURAL SEM OVERLAY: cores reais da cena, nenhum degradê; o texto fica numa área calma da própria foto ou num bloco sólido pequeno",
    "FUNDO CLARO OFF-WHITE: base creme/papel com a foto em moldura ou recorte, texto escuro, cor da marca só em detalhes",
    "COR CHAPADA DE DESTAQUE: bloco grande na cor de DESTAQUE da paleta (não a principal), contraste forte com a foto",
    "DUOTONE: foto em duas cores da paleta da marca, estilo pôster",
    "PRETO E BRANCO COM ACENTO: foto P&B com um único elemento ou palavra na cor da marca",
    "LUZ QUENTE DOCUMENTAL: golden hour com tons terrosos e dourados, grão de filme, sem filtro de cor da marca por cima",
    "TEXTURA E PAPEL: fundo com textura (papel kraft, concreto, tecido), colagem com fita ou recorte rasgado",
    "NOITE / LOW-KEY: cena escura e dramática com luz pontual, texto claro, cor da marca em neon sutil ou contorno",
    "SPLIT SCREEN: metade foto, metade cor sólida da paleta, texto na metade sólida",
    "AÉREO E GRÁFICO: vista de cima (drone/top-down) com formas geométricas da marca sobrepostas",
  ];
  const chave = (t) => String(t || "").split(":")[0].trim();
  const sortear = (lista, n, usados) => {
    const ja = new Set((usados || []).map(chave));
    const embaralha = (l) => l.map((d) => [Math.random(), d]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const novos = embaralha(lista.filter((d) => !ja.has(chave(d))));
    return [...novos, ...embaralha(lista.filter((d) => ja.has(chave(d))))].slice(0, n);
  };
  const sortearDirecoes = (n, usados) => sortear(DIRECOES, n, usados);

  // Skill auxiliar ad-creative: reescreve o pedido como briefing completo e escreve o texto de cada arte (um ângulo por opção).
  async function copyParaCriativo(e, s, n, sample) {
    const pedido = `${window.copyBase?.texto || ""}

========== ESTA TAREFA ==========
Escreva o texto de ${n} arte${n > 1 ? "s" : ""} de anúncio/post de Instagram (formato "Arte do criativo" da seção 4), ${n > 1 ? "cada uma com um ÂNGULO diferente" : "com o ângulo mais forte"}.

MARCA:
${blocoMarca(e)}

PEDIDO DO USUÁRIO: "${s.ideia.trim()}"

Primeiro reescreva o pedido no modelo da seção 1 (campo "briefing"), preenchendo produto, benefícios, público, tom e objetivo a partir da marca. Se o usuário já escreveu o texto da arte, mantenha exatamente o que ele escreveu na variação 1.
Responda somente com JSON: {"briefing":"...","variacoes":[{"angulo":"","titulo":"","destaque":"","apoio":"","cta":""}]} com exatamente ${n} variação${n > 1 ? "ões" : ""}.`;
    try {
      const r = await sample.json(pedido, { modelTier: "complex", busca: true });
      const variacoes = (Array.isArray(r?.variacoes) ? r.variacoes : []).filter((v) => v?.titulo).slice(0, n);
      return { briefing: String(r?.briefing || "").slice(0, 1200), variacoes };
    } catch (err) { console.warn("copy", err); return { briefing: "", variacoes: [] }; }
  }
  const blocoCopy = (c) => !c?.variacoes?.length ? "" : `
BRIEFING (da skill de copy): ${c.briefing || "-"}
TEXTO DA ARTE JÁ ESCRITO PELA SKILL DE COPY (use EXATAMENTE este texto, entre aspas no prompt, na opção correspondente; destaque a palavra indicada em cor):
${c.variacoes.map((v, i) => `opção ${i + 1} [ângulo: ${v.angulo || "-"}]: título "${v.titulo}" (destaque: "${v.destaque || ""}") | apoio "${v.apoio || ""}" | CTA "${v.cta || ""}"`).join("\n")}
`;

  // Últimos tratamentos usados nesta empresa (gravados no desenho de cada criativo salvo).
  const usadosRecentes = (itens, k = 8) => itens.slice(0, k).map((x) => x.design || {}).filter((d) => d.direcao || d.tratamento);

  function promptCriativo(e, comLogo, n, s, exemplos, copy, recentes = [], busca = false) {
    const vertical = s.formato === "vertical";
    // Carrossel: todos os cards seguem a mesma direção e o mesmo tratamento, como uma série.
    const serie = ehCarrossel(s.ideia);
    const direcoes = serie ? Array(n).fill(sortearDirecoes(1, recentes.map((d) => d.direcao))[0]) : sortearDirecoes(n, recentes.map((d) => d.direcao));
    const tratamentos = serie ? Array(n).fill(sortear(TRATAMENTOS, 1, recentes.map((d) => d.tratamento))[0]) : sortear(TRATAMENTOS, n, recentes.map((d) => d.tratamento));
    s._direcoes = direcoes; s._tratamentos = tratamentos;
    // Busca no acervo de referências antes de criar (Mateus, 2026-12-01).
    s._refs = window.referenciasCriativas?.buscarReferencias(e, s.ideia, 3) || [];
    return `${window.criativoBase?.texto || ""}

========== ESTA TAREFA ==========
Escreva ${n} prompt${n > 1 ? "s" : ""} para o gerador de imagens da OpenAI (gpt-image), ${n > 1 ? `cada um com um ARCO DE HISTÓRIA e um CONCEITO DIFERENTES (varie também cena, enquadramento e arranjo)` : "com um conceito forte"}, para o post de Instagram da marca abaixo. A imagem já sai pronta, com o texto da arte e o logo dentro dela.

MARCA:
${blocoMarca(e)}

PEDIDO DO USUÁRIO: "${s.ideia.trim()}"
${blocoCopy(copy)}DATA DE HOJE: ${new Date().toLocaleDateString("pt-BR")}
FORMATO: vertical 4:5 (feed do Instagram, 1080x1350). Respiro generoso: o primeiro texto começa só abaixo de 14% da altura, logo e CTA ficam acima de 86% da altura, e há margem lateral de pelo menos 8%. Diga isso no prompt em inglês ("4:5 portrait composition; leave the top 14% and bottom 14% free of text and logo; generous breathing room above the headline").
DIREÇÃO DE ARTE: ${direcoes.map((d, i) => `opção ${i + 1}: ${d}`).join(" | ")}. ${serie ? `CARROSSEL: as ${n} opções são os CARDS de um mesmo carrossel, na ordem do pedido (opção 1 = card 1 / capa). Todos com a mesma direção, o mesmo tratamento, a mesma grade e o mesmo grafismo, para parecerem uma série; muda só o texto e a cena de cada card.` : "Cada opção segue a SUA direção, com arranjo, grafismo e composição claramente diferentes das outras."}
${s._refs?.length ? `REFERÊNCIAS ICONOGRÁFICAS (busca no acervo da MARKOO para o segmento desta empresa e deste pedido; siga o layout, a hierarquia, os blocos de cor e o tratamento delas, adaptados à marca; não copie textos, marcas nem pessoas):\n${window.referenciasCriativas.textoReferencias(s._refs)}\n` : ""}TIPOGRAFIA FIXA DA MARCA: todo texto de todas as opções usa UMA só família, a do Business Design: ${fonteDe(e)}. Ela substitui qualquer fonte citada na direção de arte (serifada, condensada, manuscrita etc.); da direção use só layout, grafismo e composição. Varie apenas tamanho, peso, caixa e cor. Escreva a fonte no prompt.
TRATAMENTO DE COR E FUNDO: ${tratamentos.map((d, i) => `opção ${i + 1}: ${d}`).join(" | ")}.
NÃO REPITA (já usado nos últimos criativos desta empresa): ${recentes.length ? recentes.map((d) => [d.direcao && chave(d.direcao), d.tratamento && chave(d.tratamento)].filter(Boolean).join(" + ")).join("; ") : "nada registrado ainda"}. PROIBIDO em TODAS as opções: qualquer degradê, fade de cor, céu escurecido ou tingido, vinheta ou faixa escura atrás do texto (deixa a arte genérica). A leitura do texto vem do layout: área calma da foto, bloco ou cartão de cor sólida, tela dividida ou fundo claro. Escreva isso no prompt. Cada campanha precisa parecer uma campanha nova.
${busca ? "PESQUISA: use a busca na web antes de escrever. Procure 3 referências atuais e reais (campanhas, posts de Instagram, portfólios de agência ou Behance) do segmento e do tema do pedido, e tire delas layout, tipografia e tratamento criativo para cada opção. Não copie marcas nem textos de terceiros. Liste as fontes em \"referencias\" de cada opção.\n" : ""}LOGO: ${comLogo ? "há uma imagem de referência com o logo da marca; peça para reproduzi-lo fielmente, pequeno, num canto inferior, sem alterar formas nem cores e SEM caixa, quadrado, placa ou fundo atrás dele (o logo aparece direto sobre a imagem, como no arquivo de referência)" : "não há logo; peça para não inventar logotipo nem marca d'água"}

EXEMPLOS DA CASA (criativos anteriores desta empresa; use como gosto do cliente, nunca copie texto nem cena):
${blocoExemplos(exemplos)}

REALISMO: aplique a seção "Cara de humano, não de IA" em todo prompt com pessoas ou cenas reais (flagrante, enquadramento imperfeito, textura real, câmera e grão de filme, avoid específico).

Evite: ${EVITAR}. Respeite também o que a marca quer evitar.

Cada prompt: em inglês, de 120 a 220 palavras, em parágrafos curtos nesta ordem: cena e conceito; câmera e luz; paleta e composição; texto exato da imagem, em português, entre aspas, com a posição de cada bloco (e a palavra-chave a destacar em cor); logo; lista de "avoid".
Cada item traz também "conceito": uma frase curta em português que explica a ideia ao usuário, citando o arco de história e o insight.

Responda somente com JSON: {"ideias":[{"conceito":"...","prompt":"...","referencias":["título ou URL da referência usada"]}]} com exatamente ${n} item${n > 1 ? "s" : ""}.`;
  }

  // Sinal de que o usuário gostou: criativo baixado.
  async function marcarBaixada(empresaId, id) {
    if (!empresaId || !id) return;
    try {
      const { db } = await capacidades();
      const ref = db.doc(`empresas/${empresaId}/imagens/${id}`);
      const sn = await ref.get();
      if (sn.exists) await ref.set({ ...sn.data(), baixadoEm: new Date().toISOString() });
    } catch (err) { console.warn(err); }
  }

  // Trava final no pedido ao gerador: o modelo de imagem tende a escurecer o topo com degradê da cor da marca para o texto ler.
  // Mateus (2026-12-01): esse degradê deixa a arte genérica, então ele é proibido em toda imagem.
  const SEM_DEGRADE = "STRICT STYLE RULE: absolutely no gradient overlay, no color fade, no darkened or tinted sky, no vignette and no dark band behind the text. Do not tint the photo with the brand color. Text legibility must come only from the layout: a calm area of the photo itself, a solid flat color block or card, a split layout, or a plain light background.";
  // Fonte do Business Design: a mesma em todas as artes e em todos os cards de um carrossel (Mateus, 2026-12-01).
  const FONTE_IMAGEM = {
    moderna: "a bold modern geometric sans-serif (Inter / Helvetica Neue style)",
    classica: "a high-contrast classic serif (Georgia / Didone style)",
    arredondada: "a friendly rounded sans-serif (Nunito / Trebuchet style)",
  };
  const fonteDe = (e) => FONTE_IMAGEM[e?.fonte] || FONTE_IMAGEM.moderna;
  const comTrava = (p, e) => `${String(p || "").trim()}\n\n${SEM_DEGRADE}${e ? `\nTYPOGRAPHY RULE: every piece of text in the image uses one single font family: ${fonteDe(e)}. Do not mix in other typefaces, script or handwritten fonts; vary only size, weight and color.` : ""}`;
  const ehCarrossel = (t) => /carross|\bcards?\b|sequ[eê]ncia|slides?\b/i.test(String(t || ""));

  const promptFundo = (prompt) => `${String(prompt || "").trim()} ${/no text/i.test(prompt || "") ? "" : "No text, no letters, no numbers, no logos, no watermarks, no UI."}`.trim();

  // Lint dos prompts do agente (public/lint-criativo.js): uma rodada de conserto pelo agente, depois correção determinística.
  async function passarLint(ideias, ctx, sample) {
    const lint = window.lintCriativo;
    if (!lint) return ideias;
    let erros = lint.verificar(ideias, ctx);
    if (erros.length) {
      try {
        const r = await sample.json(lint.pedidoConserto(ideias, erros), { modelTier: "complex" });
        const novas = (Array.isArray(r?.ideias) ? r.ideias : []).filter((x) => x?.prompt);
        if (novas.length === ideias.length) {
          const novosErros = lint.verificar(novas, ctx);
          if (novosErros.length < erros.length) { ideias = novas.map((x, i) => ({ ...ideias[i], ...x })); erros = novosErros; }
        }
      } catch (err) { console.warn("lint conserto", err); }
    }
    const final = lint.consertar(ideias, ctx);
    const resto = lint.verificar(final, ctx);
    if (resto.length) console.warn("lint criativo", resto);
    return final;
  }

  // Acha a empresa pelo id da conversa (quando o chat já detectou) ou pelo nome que o agente escreveu.
  const acharEmpresa = (lista, id, alvo) => (alvo && lista.find((x) => norm(x.nome) === alvo))
    || (id && lista.find((x) => x.id === id))
    || lista.find((x) => alvo && norm(x.nome) && (norm(x.nome).includes(alvo) || alvo.includes(norm(x.nome))))
    || lista.find((x) => alvo && norm(x.nome).split(" ").some((w) => w.length >= 5 && alvo.split(" ").includes(w)));
  async function gerarParaChat({ empresa: nome, empresaId, pedido, qtd, formato }) {
    const alvo = norm(nome);
    let lista = await empresasChat();
    let e = acharEmpresa(lista, empresaId, alvo);
    if (!e) { lista = await empresasChat(true); e = acharEmpresa(lista, empresaId, alvo); }
    if (!e) throw new Error(lista.length ? `Não achei a empresa "${nome}" no Business Design. Cadastradas: ${lista.map((x) => x.nome).join(", ")}.` : "Não há empresas cadastradas no Business Design.");
    if (!window.markEditor) throw new Error("O editor de posts não carregou. Recarregue a página.");
    const n = Math.min(3, Math.max(1, Math.round(Number(qtd)) || 2));
    // Mateus (2026-12-01): todo criativo sai em 4:5, o formato do feed do Instagram.
    const s = { ideia: String(pedido || ""), tipo: "auto", perguntas: [], respostas: {}, formato: "vertical", salvas: [] };
    if (!s.ideia.trim()) throw new Error("Faltou dizer o que o post deve comunicar.");
    const { imagem, sample } = await capacidades();
    // O texto da arte e o logo nascem dentro do modelo de imagem: o logo da empresa vai sempre como referência.
    const referencia = e.logo ? await logoPequeno(e.logo) : null;
    let ideias = [];
    try {
      let itens = [];
      try { itens = await listarDaEmpresa(e.id); } catch (err) { console.warn(err); }
      const [exemplos, copy] = await Promise.all([exemplosDaCasa(e.id, s.ideia, 5, itens), copyParaCriativo(e, s, n, sample)]);
      s._copy = copy;
      s._itens = itens;
      const r = await sample.json(promptCriativo(e, !!referencia, n, s, exemplos, copy, usadosRecentes(itens), true), { modelTier: "complex", busca: true });
      ideias = (Array.isArray(r?.ideias) ? r.ideias : []).filter((x) => x?.prompt).slice(0, n);
    } catch (err) {
      console.warn(err);
    }
    const usouAgente = ideias.length > 0;
    if (!usouAgente) ideias = [{ conceito: "", prompt: promptLocal(e, !!referencia, s) }];
    if (usouAgente) ideias = await passarLint(ideias, { fonte: fonteDe(e), fonteChave: e.fonte || "moderna", comLogo: !!referencia, copy: s._copy, serie: ehCarrossel(s.ideia), historico: (s._itens || []).slice(0, 12).map((x) => ({ conceito: x.conceito || x.design?.conceito || "", prompt: x.design?.fundo?.prompt || "" })) }, sample);
    const ref = referencia ? { referencia } : {};
    // Um pedido por conceito, em paralelo, para as opções saírem realmente diferentes.
    const rs = await Promise.allSettled(ideias.map((x) => imagem.gerar({ prompt: comTrava(x.prompt, e), formato: s.formato, n: 1, ...ref })));
    if (rs.every((r) => r.status === "rejected" || !r.value?.[0])) throw rs.find((r) => r.status === "rejected")?.reason || new Error("Não consegui gerar a imagem.");
    const designs = [];
    for (let i = 0; i < ideias.length; i++) {
      const r = rs[i]; if (r.status !== "fulfilled" || !r.value?.[0]) continue;
      // A imagem pronta (com texto e logo) vira o fundo de um desenho sem camadas: baixar, salvar e reabrir continuam funcionando.
      const d = await window.markEditor.deSpec({ conceito: ideias[i].conceito, fundo: { cor: (e.cores || [])[0] || "#111111", escurecer: 0, prompt: ideias[i].prompt }, camadas: [] }, { formato: s.formato, cores: e.cores, fonte: e.fonte, logoSrc: null, bgSrc: r.value[0], bgPrompt: ideias[i].prompt });
      d.empresaId = e.id; d.empresa = e.nome; d.ideia = s.ideia; d.conceito = ideias[i].conceito || d.conceito;
      // Guarda a direção e o tratamento usados: as próximas campanhas da empresa evitam repetir.
      d.direcao = s._direcoes?.[i] || ""; d.tratamento = s._tratamentos?.[i] || "";
      d.referencias = (Array.isArray(ideias[i].referencias) ? ideias[i].referencias : []).map(String).slice(0, 5);
      d.refsAcervo = (s._refs || []).map((r) => r.id);
      designs.push(d);
    }
    return { empresaId: e.id, empresa: e.nome, formato: s.formato, ideia: s.ideia, designs, aviso: usouAgente ? "" : "O agente não montou o pedido; usei uma versão simples." };
  }

  async function novoFundo(d) {
    if (!d?.fundo?.prompt) throw new Error("Este post não tem um pedido de fundo. Envie uma imagem ou descreva um novo fundo.");
    const { imagem } = await capacidades();
    // Sem camadas, a imagem já traz o texto e o logo: refaz do mesmo pedido, com o logo da empresa como referência.
    const pronta = !d.camadas?.length;
    const e = pronta ? (await empresasChat()).find((x) => x.id === d.empresaId) : null;
    const referencia = pronta && e?.logo ? await logoPequeno(e.logo) : null;
    const r = await imagem.gerar({ prompt: pronta ? comTrava(d.fundo.prompt, e) : promptFundo(d.fundo.prompt), formato: d.formato === "quadrado" ? "quadrado" : "vertical", n: 1, ...(referencia ? { referencia } : {}) });
    if (!r[0]) throw new Error("Não consegui gerar o fundo.");
    return r[0];
  }

  // Guarda o arquivo pronto (JPG) e o desenho em camadas, com empresa, autor, data/hora e conversa.
  // Com `id`, atualiza a mesma imagem em vez de criar outra.
  async function salvarDoChat({ empresaId, blob, design, ideia, conceito, formato, conversaId, criadoPor, criadoPorNome, id: idExistente }) {
    const { db, storage } = await capacidades();
    const id = idExistente || novoId();
    const agora = new Date().toISOString();
    await storage.enviar(`${empresaId}/${id}.jpg`, blob);
    let fundoCaminho = "";
    if (design?.fundo?.src) {
      try { await storage.enviar(`${empresaId}/${id}-fundo.jpg`, await (await fetch(design.fundo.src)).blob()); fundoCaminho = `${empresaId}/${id}-fundo.jpg`; } catch (err) { console.warn(err); }
    }
    const leve = design ? JSON.parse(JSON.stringify({ ...design, fundo: { ...design.fundo, src: null, caminho: fundoCaminho }, camadas: design.camadas.map((c) => (c.tipo === "logo" ? { ...c, src: null } : c)), logoSrc: null })) : null;
    const ref = db.doc(`empresas/${empresaId}/imagens/${id}`);
    let criadoEm = agora, baixadoEm = null, autor = { criadoPor: criadoPor || null, criadoPorNome: criadoPorNome || "" };
    if (idExistente) {
      try { const sn = await ref.get(); if (sn.exists) { const o = sn.data(); criadoEm = o.criadoEm || agora; baixadoEm = o.baixadoEm || null; autor = { criadoPor: o.criadoPor || autor.criadoPor, criadoPorNome: o.criadoPorNome || autor.criadoPorNome }; } } catch (err) { console.warn(err); }
    }
    await ref.set({ id, empresaId, caminho: `${empresaId}/${id}.jpg`, ideia: ideia || "", conceito: conceito || "", tipo: "auto", formato: formato || "vertical", legenda: "", editavel: !!leve, design: leve, conversaId: conversaId || null, ...autor, ...(baixadoEm ? { baixadoEm } : {}), criadoEm, atualizadoEm: agora });
    return id;
  }

  // Imagens salvas que pertencem a uma conversa (procura em todas as empresas).
  async function listarDaConversa(conversaId) {
    const { db, storage } = await capacidades();
    const empresas = await empresasChat();
    const saida = [];
    await Promise.all(empresas.map(async (e) => {
      try {
        const snap = await db.collection(`empresas/${e.id}/imagens`).where("conversaId", "==", conversaId).get();
        snap.docs.forEach((d) => saida.push({ ...d.data(), empresa: e.nome }));
      } catch (err) { console.warn(err); }
    }));
    await Promise.all(saida.map((x) => urlDoItem(x, storage)));
    return saida.sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
  }

  // Arte pronta (sem camadas): a imagem gerada fica guardada como fundo; ela é a melhor miniatura e o melhor download.
  // Também recupera os criativos salvos só com a cor de fundo antes da correção de 2026-12-02.
  async function urlDoItem(x, storage) {
    const pronta = x.design && !x.design.camadas?.length && x.design.fundo?.caminho;
    try { x.url = await storage.url(pronta ? x.design.fundo.caminho : x.caminho); } catch { try { x.url = await storage.url(x.caminho); } catch { /* sem link */ } }
  }

  // Todos os criativos de uma empresa (do chat e da tela Imagens IA), do mais novo para o mais antigo.
  async function listarDaEmpresa(empresaId) {
    const { db, storage } = await capacidades();
    const empresas = await empresasChat();
    const nome = empresas.find((e) => e.id === empresaId)?.nome || "";
    const snap = await db.collection(`empresas/${empresaId}/imagens`).orderBy("criadoEm", "desc").get();
    const itens = snap.docs.map((d) => ({ ...d.data(), empresa: nome }));
    await Promise.all(itens.map((x) => urlDoItem(x, storage)));
    return itens;
  }

  // Histórico leve (sem links de imagem) para o contexto do agente e para o lint de repetição.
  async function historicoDaEmpresa(empresaId, k = 12) {
    const { db } = await capacidades();
    const snap = await db.collection(`empresas/${empresaId}/imagens`).orderBy("criadoEm", "desc").limit(k).get();
    return snap.docs.map((d) => d.data());
  }
  const historicoTexto = (itens) => itens.map((x) => {
    const d = x.design || {};
    const estilo = [chave(d.direcao), chave(d.tratamento)].filter(Boolean).join(" + ");
    return `- ${String(x.criadoEm || "").slice(0, 10)} criativo${x.baixadoEm ? " (baixado: o cliente gostou)" : ""}: pedido "${String(x.ideia || d.ideia || "").slice(0, 140)}"${x.conceito || d.conceito ? ` · conceito: ${String(x.conceito || d.conceito).slice(0, 140)}` : ""}${estilo ? ` · estilo: ${estilo}` : ""}`;
  }).join("\n");

  const comoDataUrl = async (url) => {
    try {
      const b = await (await fetch(url)).blob();
      return await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(b); });
    } catch { return url; }
  };

  // Reabre uma imagem salva no editor: o fundo e o logo voltam a ser imagens.
  async function reabrir(item) {
    if (!item?.design) throw new Error("Esta imagem não tem camadas para editar.");
    const { storage } = await capacidades();
    const e = (await empresasChat()).find((x) => x.id === item.empresaId);
    const d = JSON.parse(JSON.stringify(item.design));
    if (d.fundo?.caminho) { try { d.fundo.src = await comoDataUrl(await storage.url(d.fundo.caminho)); } catch (err) { console.warn(err); } }
    const logo = e?.logo ? await logoPequeno(e.logo) : null;
    d.logoSrc = logo;
    d.camadas.forEach((c) => { if (c.tipo === "logo") c.src = logo; });
    d.camadas = d.camadas.filter((c) => c.tipo !== "logo" || c.src);
    d.empresaId = item.empresaId; d.empresa = item.empresa || e?.nome || ""; d.salvoId = item.id; d.conversaId = item.conversaId || null; d.salva = true;
    return d;
  }

  window.imagensIA = { historicoDaEmpresa, historicoTexto, gerarParaChat, salvarDoChat, listarDaConversa, listarDaEmpresa, exemplosDaCasa, marcarBaixada, reabrir, novoFundo, empresas: empresasChat };

  // A tela "Imagens IA" saiu do menu: a criação de imagens acontece no chat. Este módulo só serve o chat e o Business Design.
})();
