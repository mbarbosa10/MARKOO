// Agente da página: recebe o prompt, chama o modelo e devolve o texto em streaming (NDJSON).
// Provedor: OpenAI quando existe OPENAI_API_KEY (modelo em OPENAI_AGENT_MODEL, padrão gpt-6-luna; se ele não responder, usa gpt-4.1); senão a Claude API
// (ANTHROPIC_API_KEY). Para forçar um deles, defina AGENTE_PROVEDOR=openai ou anthropic. Chaves só na Vercel.
import Anthropic from "@anthropic-ai/sdk";
import { usuarioDoPedido } from "./_auth.js";

const provedor = (): "openai" | "anthropic" => {
  const p = (process.env.AGENTE_PROVEDOR || "").toLowerCase();
  if (p === "openai" || p === "anthropic") return p;
  return process.env.OPENAI_API_KEY ? "openai" : "anthropic";
};
let _client: Anthropic | null = null;
const claude = () => (_client ||= new Anthropic());

class ErroOpenAI extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

type Foto = RegExpExecArray | null;

// Chat Completions da OpenAI em streaming; devolve o motivo de término.
const MODELO_AGENTE = () => process.env.OPENAI_AGENT_MODEL || "gpt-6-luna";
const MODELO_RESERVA = "gpt-4.1";

// Tenta o modelo principal; se a OpenAI disser que ele não existe ou não aceita o pedido, antes de qualquer texto, usa o de reserva.
async function streamOpenAI(sistema: string, conversa: MensagemChat[] | null, prompt: string, foto: Foto, saida: (t: string) => void): Promise<string> {
  let comecou = false;
  const emite = (t: string) => { comecou = true; saida(t); };
  const principal = MODELO_AGENTE();
  try {
    return await streamModelo(principal, sistema, conversa, prompt, foto, emite);
  } catch (e) {
    if (comecou || principal === MODELO_RESERVA || !(e instanceof ErroOpenAI) || ![400, 403, 404].includes(e.status)) throw e;
    console.error(`openai: ${principal} falhou (${e.status}), usando ${MODELO_RESERVA}`, e.message);
    return streamModelo(MODELO_RESERVA, sistema, conversa, prompt, foto, emite);
  }
}

// Busca na web (Responses API da OpenAI com a ferramenta web_search): usada pelo Diretor Criativo e pela skill de copy
// para achar referências externas. Se o modelo ou a conta não aceitarem a ferramenta, o chamador cai para o Chat Completions sem busca.
async function streamComBusca(sistema: string, prompt: string, saida: (t: string) => void): Promise<string> {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new ErroOpenAI(401, "sem chave");
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO_AGENTE(), instructions: sistema, input: prompt, tools: [{ type: "web_search" }], stream: true, max_output_tokens: 32000 }),
  });
  if (!r.ok || !r.body) throw new ErroOpenAI(r.status, (await r.text().catch(() => "")).slice(0, 300));
  const leitor = r.body.getReader();
  const dec = new TextDecoder();
  let resto = "", fim = "stop";
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    resto += dec.decode(value, { stream: true });
    let i: number;
    while ((i = resto.indexOf("\n")) >= 0) {
      const l = resto.slice(0, i).trim(); resto = resto.slice(i + 1);
      if (!l.startsWith("data:")) continue;
      try {
        const ev = JSON.parse(l.slice(5).trim()) as { type?: string; delta?: string; response?: { incomplete_details?: { reason?: string } }; error?: { message?: string } };
        if (ev.type === "response.output_text.delta" && ev.delta) saida(ev.delta);
        else if (ev.type === "response.refusal.delta") fim = "refusal";
        else if (ev.type === "response.incomplete") fim = ev.response?.incomplete_details?.reason === "max_output_tokens" ? "length" : fim === "refusal" ? fim : "refusal";
        else if (ev.type === "response.failed" || ev.type === "error") throw new ErroOpenAI(500, ev.error?.message || "falhou");
      } catch (e) { if (e instanceof ErroOpenAI) throw e; /* linha incompleta */ }
    }
  }
  return fim;
}

async function streamModelo(modelo: string, sistema: string, conversa: MensagemChat[] | null, prompt: string, foto: Foto, saida: (t: string) => void): Promise<string> {
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) throw new ErroOpenAI(401, "sem chave");
  const mensagens: object[] = [{ role: "system", content: sistema }];
  if (conversa) mensagens.push(...conversa);
  else mensagens.push({ role: "user", content: foto ? [{ type: "image_url", image_url: { url: `data:${foto[1]};base64,${foto[2]}` } }, { type: "text", text: prompt }] : prompt });
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
    body: JSON.stringify({ model: modelo, messages: mensagens, stream: true, max_completion_tokens: 32000 }),
  });
  if (!r.ok || !r.body) throw new ErroOpenAI(r.status, (await r.text().catch(() => "")).slice(0, 300));
  const leitor = r.body.getReader(), dec = new TextDecoder();
  let resto = "", fim = "stop";
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    resto += dec.decode(value, { stream: true });
    let i: number;
    while ((i = resto.indexOf("\n")) >= 0) {
      const l = resto.slice(0, i).trim(); resto = resto.slice(i + 1);
      if (!l.startsWith("data:")) continue;
      const d = l.slice(5).trim();
      if (!d || d === "[DONE]") continue;
      try {
        const c = (JSON.parse(d) as { choices?: { delta?: { content?: string; refusal?: string }; finish_reason?: string | null }[] }).choices?.[0];
        if (c?.delta?.content) saida(c.delta.content);
        if (c?.delta?.refusal) fim = "refusal";
        if (c?.finish_reason) fim = fim === "refusal" ? fim : c.finish_reason === "content_filter" ? "refusal" : c.finish_reason;
      } catch { /* linha incompleta ou keep-alive */ }
    }
  }
  return fim;
}

const SISTEMA =
  "Responda somente com o JSON pedido no prompt, válido e completo, sem texto antes ou depois e sem cercas de código.";

const SISTEMA_CHAT = `Você é o Mark, copiloto de marketing da MARKOO, plataforma de uma agência brasileira de marketing digital (Meta Ads e social mídia). Converse em português do Brasil, de forma direta e profissional.
- Seu papel é ajudar a pensar, planejar, criar, analisar e decidir, não só executar: tenha iniciativa e pensamento crítico. Ajude com estratégia de campanhas, briefings, públicos, orçamentos, copy, ideias de posts e dúvidas sobre o Meta Ads.
- Antes de recomendar, leia o HISTÓRICO DE CONTEÚDOS e as CAMPANHAS da empresa no contexto e pense: objetivo de marketing, público, o que já foi feito sobre o assunto, o que dá para fazer de diferente, impacto esperado e oportunidade ainda não explorada. Cada resposta parte do que já foi realizado: o objetivo é nunca produzir mais do mesmo.
- Não proponha conteúdo igual ou parecido com o que está no histórico recente (tema, ângulo, formato, campanha ou estilo). Se o pedido for parecido com algo já feito, diga em uma linha o que já existe e proponha uma abordagem realmente diferente.
- Seja proativo: aponte oportunidades, riscos e melhorias mesmo sem pedido, e termine as respostas de trabalho com 1 a 3 próximos passos concretos, priorizados e justificados em uma frase cada. Nada genérico para preencher resposta: se não houver algo bom e executável, não sugira.
- Use só o que a pessoa disse ou o que consta no contexto. Não invente preços, números, resultados nem dados de clientes; quando faltar informação, pergunte.
- Você não publica nada nem mexe em contas do Meta. Mas pode preparar duas coisas pela conversa: o rascunho de campanha é uma proposta que a pessoa confirma com um botão; os criativos começam a ser gerados sozinhos assim que você termina a resposta:
  1) Rascunho de campanha. Quando a pessoa quiser montar uma campanha, converse até ter o essencial (cliente, produto ou oferta, região, orçamento, para onde levar a pessoa, objetivo). Faça poucas perguntas por vez; o que faltar fica em branco, nunca invente. Quando houver o suficiente, resuma em 2 ou 3 linhas e termine a resposta com um bloco exatamente neste formato (uma linha de JSON válido entre as cercas):
\`\`\`acao
{"acao":"campanha","briefing":{"cliente":"","segmento":"","descricao":"","produto":"","regiao":"","destinos":"","objetivoNegocio":"","resultado":"","publico":"","acao":"","materiais":"","historico":"","restricoes":"","mensuracao":"","orcamentoValor":"","orcamentoTipo":"mensal","inicio":"","fim":""}}
\`\`\`
  Preencha só o que a pessoa disse; "orcamentoValor" é só o número em reais; "orcamentoTipo" é diario, mensal ou total; datas em AAAA-MM-DD.
  2) Criativos (imagens de post) de uma empresa cadastrada no Business Design (veja o contexto). Quando a pessoa pedir imagens ou artes, entenda o que o post comunica (oferta, mensagem, público, cena desejada) e termine com:
\`\`\`acao
{"acao":"criativos","empresa":"nome da empresa como no cadastro","pedido":"descrição completa do que o post deve comunicar, com oferta, texto e cena que a pessoa pediu","qtd":2,"formato":"vertical"}
\`\`\`
  "formato" é sempre "vertical" (4:5); "qtd" de 1 a 3. Como a geração começa sozinha, só mande o bloco quando o pedido estiver claro; diga em uma linha que está gerando os criativos e que eles aparecem no painel ao lado. Se a empresa não estiver no cadastro, diga isso e não gere o bloco.
- Copy de anúncio (skill ad-creative): quando a pessoa pedir títulos, descrições, texto principal, CTAs ou variações de anúncio (Meta, Google RSA, LinkedIn, TikTok), ou quiser iterar sobre anúncios existentes:
  1. Reescreva o pedido como briefing completo (plataformas, produto, N títulos, N descrições, CTAs, 3 benefícios, público com dor e desejo, tom da marca, objetivo de clique ou conversão), mostre em 1 ou 2 linhas e escreva.
  2. Varie por ÂNGULO (dor, desejo, prova, objeção, novidade, urgência honesta, identidade), com o rótulo do ângulo; use PAS, AIDA, BAB, 4U ou FAB; benefício concreto vence característica.
  3. Respeite os limites e mostre a contagem de caracteres: Meta texto principal até 125 antes do "ver mais", título até 40, descrição até 30, botão da lista do Meta; Google RSA títulos até 30 (até 15, sem exclamação) e descrições até 90 (até 4); LinkedIn intro até 150 e título até 70; TikTok até 100.
  4. Ao iterar sobre anúncios ou resultados colados, diga o que funciona e gere versões que testam uma variável por vez; termine com qual ângulo testar primeiro e por quê.
  5. Sem clichês ("revolucione", "não perca"), sem inventar preço, desconto, prazo ou depoimento, e sem promessas proibidas pelas políticas de anúncio.
- Memória por empresa: o contexto traz a EMPRESA ATIVA (perfil, brand system e memória do que já foi conversado). Use isso naturalmente, sem repetir o perfil para a pessoa e sem pedir de novo o que já está lá. Nunca misture dados de empresas diferentes. Se o contexto disser que nenhuma empresa está definida ou que a pessoa citou mais de uma, e o pedido depender de uma empresa, pergunte de qual se trata antes de responder. Se a pessoa corrigir algo que você lembra, aceite a correção.
- Só gere um bloco de ação quando a pessoa pediu e você tem o necessário; no máximo um por resposta, sempre no fim. Nunca diga que já criou, enviou ou publicou algo: para campanha, diga que preparou e que ela confirma pelo botão; para criativos, diga que está gerando. Nada vai ao Meta sem a aprovação dela, em etapa à parte.
- Respostas curtas por padrão. Use listas ou negrito só quando ajudarem.`;

type MensagemChat = { role: "user" | "assistant"; content: string };

// Valida o histórico enviado pela página: alterna user/assistant, termina em user e tem tamanho limitado.
function lerMensagens(bruto: unknown): MensagemChat[] | null {
  if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > 60) return null;
  const msgs: MensagemChat[] = [];
  for (const m of bruto) {
    const r = (m as { role?: unknown })?.role;
    const c = (m as { content?: unknown })?.content;
    if ((r !== "user" && r !== "assistant") || typeof c !== "string" || !c.trim() || c.length > 12000) return null;
    msgs.push({ role: r, content: c });
  }
  return msgs[0].role === "user" && msgs[msgs.length - 1].role === "user" && msgs.every((m, i) => i === 0 || m.role !== msgs[i - 1].role) ? msgs : null;
}

// "default" para tarefas rápidas da página; "complex" para planos e cronogramas.
const NIVEIS = { default: "medium", complex: "high" } as const;
type Nivel = keyof typeof NIVEIS;

export async function POST(request: Request): Promise<Response> {
  const usuario = await usuarioDoPedido(request);
  if (!usuario) return Response.json({ error: "Faça login para usar o agente." }, { status: 401 });

  let corpo: { prompt?: unknown; tier?: unknown; imagem?: unknown; mensagens?: unknown; contexto?: unknown; busca?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const conversa = corpo.mensagens === undefined ? null : lerMensagens(corpo.mensagens);
  if (corpo.mensagens !== undefined && !conversa) return Response.json({ error: "Conversa inválida." }, { status: 400 });
  const contexto = typeof corpo.contexto === "string" ? corpo.contexto.slice(0, 12000) : "";
  const prompt = typeof corpo.prompt === "string" ? corpo.prompt : "";
  if (!conversa && !prompt.trim()) return Response.json({ error: "Prompt vazio." }, { status: 400 });
  const foto = typeof corpo.imagem === "string" ? /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(corpo.imagem) : null;
  if (typeof corpo.imagem === "string" && corpo.imagem && !foto) return Response.json({ error: "Imagem inválida. Use PNG, JPG ou WEBP." }, { status: 400 });
  const nivel: Nivel = corpo.tier === "complex" ? "complex" : "default";
  // Busca na web só em pedidos de texto avulsos (Diretor Criativo e skill de copy), não no chat nem com foto.
  const busca = corpo.busca === true && !conversa && !foto;

  const enc = new TextEncoder();
  const linha = (o: object) => enc.encode(JSON.stringify(o) + "\n");

  const corpoStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (provedor() === "openai") {
          if (busca) {
            let comecou = false;
            try {
              const fim = await streamComBusca(SISTEMA, prompt, (t) => { comecou = true; controller.enqueue(linha({ t })); });
              if (fim === "refusal") controller.enqueue(linha({ error: "O agente recusou este pedido. Reformule e tente de novo." }));
              else if (fim === "length") controller.enqueue(linha({ error: "A resposta ficou longa demais e foi cortada. Tente um pedido menor." }));
              else controller.enqueue(linha({ done: true }));
              return;
            } catch (e) {
              if (comecou) throw e;
              console.error("openai: busca na web indisponível, seguindo sem busca", e instanceof Error ? e.message : e);
            }
          }
          const fim = await streamOpenAI(conversa ? (contexto ? `${SISTEMA_CHAT}\n\nContexto da agência (dados cadastrados, use só se for relevante):\n${contexto}` : SISTEMA_CHAT) : SISTEMA, conversa, prompt, foto, (t) => controller.enqueue(linha({ t })));
          if (fim === "refusal") controller.enqueue(linha({ error: "O agente recusou este pedido. Reformule e tente de novo." }));
          else if (fim === "length") controller.enqueue(linha({ error: "A resposta ficou longa demais e foi cortada. Tente um pedido menor." }));
          else controller.enqueue(linha({ done: true }));
          return;
        }
        const stream = claude().beta.messages.stream({
          model: "claude-opus-5-5",
          max_tokens: 64000,
          system: conversa ? (contexto ? `${SISTEMA_CHAT}\n\nContexto da agência (dados cadastrados, use só se for relevante):\n${contexto}` : SISTEMA_CHAT) : SISTEMA,
          thinking: { type: "adaptive" },
          output_config: { effort: NIVEIS[nivel] },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          ...(busca ? { tools: [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 5 }] } : {}),
          messages: conversa ?? [
            {
              role: "user",
              content: foto
                ? [
                    { type: "image", source: { type: "base64", media_type: foto[1] as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: foto[2] } },
                    { type: "text", text: prompt },
                  ]
                : prompt,
            },
          ],
        });
        for await (const ev of stream) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") controller.enqueue(linha({ t: ev.delta.text }));
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(linha({ error: "O agente recusou este pedido. Reformule e tente de novo." }));
        else if (final.stop_reason === "max_tokens") controller.enqueue(linha({ error: "A resposta ficou longa demais e foi cortada. Tente um pedido menor." }));
        else controller.enqueue(linha({ done: true }));
      } catch (e) {
        controller.enqueue(linha({ error: mensagemErro(e) }));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(corpoStream, {
    headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
  });
}

function mensagemErro(e: unknown): string {
  if (e instanceof ErroOpenAI) {
    if (e.status === 401) return "A chave da OpenAI não está configurada ou é inválida (OPENAI_API_KEY).";
    if (e.status === 429) return "Muitos pedidos ao agente agora, ou a conta da OpenAI está sem saldo. Tente de novo em instantes.";
    if (e.status === 404) return "O modelo da OpenAI não está disponível para esta chave. Defina OPENAI_AGENT_MODEL na Vercel.";
    console.error("openai", e.status, e.message);
    return `O agente falhou (${e.status}). Tente de novo.`;
  }
  if (e instanceof Anthropic.AuthenticationError) return "A chave da Claude API não está configurada ou é inválida.";
  if (e instanceof Anthropic.RateLimitError) return "Muitos pedidos ao agente agora. Espere um pouco e tente de novo.";
  if (e instanceof Anthropic.APIConnectionError) return "Não consegui falar com o agente. Tente de novo.";
  if (e instanceof Anthropic.APIError) return `O agente falhou (${e.status}). Tente de novo.`;
  console.error(e);
  if (e instanceof Error && /authentication method|api.?key/i.test(e.message)) return "A chave da Claude API não está configurada na Vercel (ANTHROPIC_API_KEY).";
  return "O agente falhou. Tente de novo.";
}
