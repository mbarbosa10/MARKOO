// Agente da página: recebe o prompt, chama a Claude API e devolve o texto em streaming (NDJSON).
// A chave fica só na variável de ambiente ANTHROPIC_API_KEY da Vercel.
import Anthropic from "@anthropic-ai/sdk";
import { usuarioDoPedido } from "./_auth.js";

const client = new Anthropic();

const SISTEMA =
  "Responda somente com o JSON pedido no prompt, válido e completo, sem texto antes ou depois e sem cercas de código.";

// "default" para tarefas rápidas da página; "complex" para planos e cronogramas.
const NIVEIS = { default: "medium", complex: "high" } as const;
type Nivel = keyof typeof NIVEIS;

export async function POST(request: Request): Promise<Response> {
  const usuario = await usuarioDoPedido(request);
  if (!usuario) return Response.json({ error: "Faça login para usar o agente." }, { status: 401 });

  let corpo: { prompt?: unknown; tier?: unknown; imagem?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const prompt = typeof corpo.prompt === "string" ? corpo.prompt : "";
  if (!prompt.trim()) return Response.json({ error: "Prompt vazio." }, { status: 400 });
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
          system: SISTEMA,
          thinking: { type: "adaptive" },
          output_config: { effort: NIVEIS[nivel] },
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          messages: [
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
