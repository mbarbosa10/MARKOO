// Agente da página: recebe o prompt, chama a Claude API e devolve o texto em streaming (NDJSON).
// A chave fica só na variável de ambiente ANTHROPIC_API_KEY da Vercel.
import Anthropic from "@anthropic-ai/sdk";
import { usuarioDoPedido } from "./_auth.js";

const client = new Anthropic();

const SISTEMA =
  "Responda somente com o JSON pedido no prompt, válido e completo, sem texto antes ou depois e sem cercas de código.";

const SISTEMA_CHAT = `Você é o Mark, assistente da MARKOO, plataforma de uma agência brasileira de marketing digital (Meta Ads e social mídia). Converse em português do Brasil, de forma direta e profissional.
- Ajude com estratégia de campanhas, briefings, públicos, orçamentos, copy, ideias de posts e dúvidas sobre o Meta Ads.
- Use só o que a pessoa disse ou o que consta no contexto. Não invente preços, números, resultados nem dados de clientes; quando faltar informação, pergunte.
- Você não publica nada nem mexe em contas: para montar uma campanha, oriente a pessoa a usar "Criar campanha" no menu.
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

  let corpo: { prompt?: unknown; tier?: unknown; imagem?: unknown; mensagens?: unknown; contexto?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const conversa = corpo.mensagens === undefined ? null : lerMensagens(corpo.mensagens);
  if (corpo.mensagens !== undefined && !conversa) return Response.json({ error: "Conversa inválida." }, { status: 400 });
  const contexto = typeof corpo.contexto === "string" ? corpo.contexto.slice(0, 6000) : "";
  const prompt = typeof corpo.prompt === "string" ? corpo.prompt : "";
  if (!conversa && !prompt.trim()) return Response.json({ error: "Prompt vazio." }, { status: 400 });
  const foto = typeof corpo.imagem === "string" ? /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(corpo.imagem) : null;
  if (typeof corpo.imagem === "string" && corpo.imagem && !foto) return Response.json({ error: "Imagem inválida. Use PNG, JPG ou WEBP." }, { status: 400 });
  const nivel: Nivel = corpo.tier === "complex" ? "complex" : "default";

  const enc = new TextEncoder();
  const linha = (o: object) => enc.encode(JSON.stringify(o) + "\n");

  const corpoStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const stream = client.beta.messages.stream({
          model: "claude-opus-5-5",
          max_tokens: 64000,
          system: conversa ? (contexto ? `${SISTEMA_CHAT}\n\nContexto da agência (dados cadastrados, use só se for relevante):\n${contexto}` : SISTEMA_CHAT) : SISTEMA,
          thinking: { type: "adaptive" },
          output_config: { effort: NIVEIS[nivel] },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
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
  if (e instanceof Anthropic.AuthenticationError) return "A chave da Claude API não está configurada ou é inválida.";
  if (e instanceof Anthropic.RateLimitError) return "Muitos pedidos ao agente agora. Espere um pouco e tente de novo.";
  if (e instanceof Anthropic.APIConnectionError) return "Não consegui falar com o agente. Tente de novo.";
  if (e instanceof Anthropic.APIError) return `O agente falhou (${e.status}). Tente de novo.`;
  console.error(e);
  if (e instanceof Error && /authentication method|api.?key/i.test(e.message)) return "A chave da Claude API não está configurada na Vercel (ANTHROPIC_API_KEY).";
  return "O agente falhou. Tente de novo.";
}
