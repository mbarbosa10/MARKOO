// Acervo de referências iconográficas por segmento (imagens em referencias/criativos/<segmento>/ do projeto).
// Antes de cada criação, buscarReferencias() escolhe as do segmento da empresa e do pedido; só elas vão para o Diretor Criativo.
// Nova referência = novo item em REFS (id, segmentos, titulo, texto); novo segmento = nova entrada em TAGS.
(function () {
  const TAGS = {"agro": ["agro", "agronegocio", "fazenda", "campo", "safra", "rural", "produtor", "gado", "colheita", "agricola", "agricultura", "pecuaria", "lavoura", "plantio"], "mercado": ["mercado", "supermercado", "quitanda", "hortifruti", "feira", "varejo", "atacarejo", "atacado", "mercearia", "sacolao", "emporio", "fruta", "frutas", "verdura", "verduras", "legume", "legumes", "banana", "acougue"], "oferta": ["oferta", "ofertas", "promocao", "promo", "preco", "desconto", "r$", "kg", "liquida", "queima"]};
  const REFS = [
  {
    "id": "agro-01",
    "segmentos": [
      "agro"
    ],
    "titulo": "grade-identidade-escura (tech no campo, 4 posts em sistema)",
    "texto": "- Verde-floresta profundo + um verde-limão de destaque; branco para o título. O destaque pinta **só a palavra-chave** do título (\"ao *satélite*\", \"*lucros*\", \"*responsabilidade*\", \"*consciência*\").\n- Sistema repetido em todos os posts: logo pequeno no topo/rodapé esquerdo, tagline mínima no canto oposto (\"Conectamos dados e natureza\"), grafismo de arcos que lembra o logo.\n- Alterna **foto aérea/paisagem** (escala, dados) e **retrato humano** (confiança). Rostos reais, maduros, luz de golden hour, sem cara de banco de imagens.\n- Hierarquia: título grande, apoio fino em 2 linhas, pílulas pequenas de categoria (\"Análises Inteligentes\", \"Dica do Produtor\"), seta de ação.\n- Cartão arredondado verde-escuro sobre a foto para o texto ler sem escurecer a imagem toda."
  },
  {
    "id": "agro-02",
    "segmentos": [
      "agro"
    ],
    "titulo": "mão-na-terra (post único, vertical)",
    "texto": "- **Macro de mão na terra**, luz lateral quente, profundidade de campo rasa: emoção e tato antes de qualquer explicação.\n- Texto no terço inferior: título em duas linhas, 1ª branca e 2ª em verde-limão (\"Produzir com / *inteligência.*\"), apoio pequeno com ícone, chip \"Conte conosco ↙\" em vidro fosco (glassmorphism).\n- Rótulo flutuante verde-água com o benefício (\"Mais eficiência em cada safra\").\n- Área calma para o texto está no desfoque da terra; nada de texto sobre a mão."
  },
  {
    "id": "agro-03",
    "segmentos": [
      "agro"
    ],
    "titulo": "grade-verde-limão (conteúdo educativo/institucional, 4 posts)",
    "texto": "- Fundo **verde-limão chapado** alternando com foto de pessoa ou paisagem; título em verde-escuro sobre o limão, branco sobre foto.\n- Padrões: (1) retrato de animal/pessoa em close com texto no canto inferior; (2) colagem de 3 fotos verticais com ícones em quadradinhos limão sob título longo; (3) retrato emocional (olhos fechados, \"paz merecida\") com cartão escuro arredondado; (4) paisagem de pôr do sol com pessoa de costas e título centralizado no topo.\n- Títulos **emocionais e curtos**, no tom de frase de campo (\"Cuidar do gado é cuidar do futuro\", \"Depois da colheita, vem a paz merecida\"), com a palavra-chave destacada em cor.\n- Sempre: chip de CTA (\"Fale conosco ↙\"), rótulos pequenos com o benefício."
  },
  {
    "id": "agro-04",
    "segmentos": [
      "agro"
    ],
    "titulo": "recorte-humano (referência de foto; banco de imagens com marca d'água, usar só como estilo, nunca a imagem)",
    "texto": "- Pessoa **recortada** (fundo removido) para colocar sobre cor chapada da marca ou paisagem desfocada: o recorte dá profundidade e deixa o texto respirar ao lado.\n- Enquadramento **cortado de propósito**: rosto fora do quadro ou parcial, foco no gesto (mão tocando a planta), corpo em movimento. Parece flagrante, não pose.\n- Roupa de trabalho real: camisa de sarja cáqui com mangas dobradas e amassadas, jeans gasto, cinto de couro marcado. Pele com veias, pelos, sol e sujeira.\n- Contraluz de fim de tarde com borda dourada no contorno (rim light), cores terrosas dessaturadas."
  },
  {
    "id": "mercado-01",
    "segmentos": [
      "mercado"
    ],
    "titulo": "quitanda-pergunta-amarela (post de convite, série com mercado-02)",
    "texto": "- Foto **lifestyle real** e cheia: cliente sorrindo escolhendo fruta na quitanda, flagrante, luz quente de janela, prateleiras de madeira, caixotes e frutas em primeiro plano desfocadas. Nada de produto isolado: a cena é o convite.\n- Título em **pergunta coloquial** (\"Tá esperando o quê?\") em caixa alta, peso pesado, preto sobre um **bloco amarelo chapado levemente inclinado** no meio da imagem; apoio curto em outro bloco branco inclinado logo abaixo (\"Venha para a nossa quitanda!\").\n- Os blocos de texto ficam sobre a área menos importante da foto (tronco/roupa), nunca sobre o rosto nem sobre a mão que pega a fruta.\n- Pequenos rabiscos feitos à mão (estrelinhas/brilhos laranja) encostados nos blocos dão o tom divertido; o @ da loja numa pílula branca arredondada no rodapé central.\n- Tom: bairro, alegre, próximo. Paleta: cores reais da feira + amarelo de destaque + preto."
  },
  {
    "id": "mercado-02",
    "segmentos": [
      "mercado"
    ],
    "titulo": "quitanda-role-carrinho (mesma série do mercado-01)",
    "texto": "- Mesmo sistema do mercado-01 com outra cena: cliente olhando para a câmera com o **carrinho** e a cesta de palha, melancia e frutas no carrinho, caixotes de madeira ao fundo.\n- Título em pergunta-convite (\"Que tal um rolê na quitanda?\") preto em caixa alta sobre **bloco branco**; apoio emocional (\"E sair com o coração quentinho.\") branco sobre **bloco terracota/vermelho** inclinado.\n- **Seta desenhada à mão** saindo do texto e apontando para o carrinho (o produto); rabiscos amarelos de brilho.\n- Aprendizado: série = mesma grade de blocos inclinados, mesma tipografia e mesmos rabiscos; muda a cena, a cor do bloco de apoio e a frase."
  },
  {
    "id": "mercado-03",
    "segmentos": [
      "mercado",
      "oferta"
    ],
    "titulo": "oferta-do-dia-banana (post de oferta com preço)",
    "texto": "- **Sem foto de cena**: produto **recortado** (cacho de banana real, com pintinhas, sombra suave) sobreposto a **blocos de cor chapada**: cartão azul-royal arredondado, fundo laranja e uma onda amarela no rodapé. Cores vivas e quentes = varejo.\n- Hierarquia de oferta: logo pequeno do mercado no topo; título enorme \"OFERTA DO DIA\" em caixa alta, peso pesado, cor creme sobre o azul; nome do produto em caixa alta azul num **cartão creme arredondado**; **preço gigante** \"R$ 6,99\" com os centavos menores e elevados e a unidade \"KG\" ao lado.\n- O produto atravessa a borda entre os dois cartões (sai do azul e entra no creme): dá volume e guia o olho do título até o preço.\n- Rodapé pequeno com a condição (\"ofertas válidas somente hoje ou enquanto durarem os estoques\") e contato. Só use preço, unidade, validade e contato que o usuário informou; nunca invente.\n- Para mercado: o preço e o produto são os protagonistas; no máximo 3 blocos de texto além do preço."
  }
];
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const palavras = (t) => norm(t).match(/r\$|[a-z0-9]+/g) || [];
  // Pontua cada segmento: o que a empresa é pesa mais que o pedido de agora.
  function segmentosDe(empresa, pedido) {
    const emp = new Set(palavras([empresa?.segmento, empresa?.nome, empresa?.descricao, empresa?.produtos].filter(Boolean).join(" ")));
    const ped = new Set(palavras(pedido));
    return Object.entries(TAGS).map(([seg, tags]) => [seg, tags.reduce((n, t) => n + (emp.has(t) ? 2 : 0) + (ped.has(t) ? 1 : 0), 0)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  }
  function buscarReferencias(empresa, pedido, k = 3) {
    const segs = segmentosDe(empresa, pedido);
    if (!segs.length) return [];
    const peso = Object.fromEntries(segs);
    return REFS.map((r) => [r, r.segmentos.reduce((n, s) => n + (peso[s] || 0), 0)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, k).map(([r]) => r);
  }
  const textoReferencias = (refs) => refs.map((r) => `### ${r.id} ${r.titulo}\n${r.texto}`).join("\n");
  const api = { REFS, TAGS, segmentosDe, buscarReferencias, textoReferencias };
  if (typeof window !== "undefined") window.referenciasCriativas = api; else globalThis.referenciasCriativas = api;
})();
