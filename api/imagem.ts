// Gera imagens para posts de Instagram no serviço de imagens da OpenAI.
// A chave fica só na variável de ambiente OPENAI_API_KEY da Vercel.
import { usuarioDoPedido } from "./_auth.js";

const MODELO = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.5-flare";
// Se o modelo não existir na conta, descobre um disponível (gpt-image mais novo; senão dall-e-3) e guarda enquanto a função estiver quente.
let modeloDescoberto: string | null = null;
async function descobrirModelo(chave: string, excluir: string): Promise<string | null> {
  try {
    const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${chave}` } });
    const ids = ((await r.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) ?? [];
    const imagem = ids.filter((id) => /^gpt-image/.test(id) && !/mini/.test(id) && id !== excluir).sort().reverse();
    return imagem[0] ?? ids.find((id) => /^gpt-image/.test(id) && id !== excluir) ?? (ids.includes("dall-e-3") && excluir !== "dall-e-3" ? "dall-e-3" : null);
  } catch { return null; }
}
// "high" renderiza texto e detalhes melhor (e custa mais por imagem); use OPENAI_IMAGE_QUALITY=medium para economizar.
const QUALIDADE = ["low", "medium", "high"].includes(process.env.OPENAI_IMAGE_QUALITY ?? "") ? process.env.OPENAI_IMAGE_QUALITY! : "high";
// Post do Instagram em 4:5 (1024x1280). Se o modelo não aceitar esse tamanho, cai para 2:3 (1024x1536) e o app corta para 4:5.
const TAMANHOS = { quadrado: "1024x1024", vertical: "1024x1280" } as const;
const VERTICAL_RESERVA = "1024x1536";
type Formato = keyof typeof TAMANHOS;

type Corpo = { prompt?: unknown; formato?: unknown; n?: unknown; referencia?: unknown };
type RespostaOpenAI = { data?: { b64_json?: string }[]; error?: { message?: string; code?: string } };

const falha = (mensagem: string, status: number) => Response.json({ error: mensagem }, { status });

function mensagemErro(status: number, e?: RespostaOpenAI["error"]): string {
  if (status === 401) return "A chave da OpenAI não está configurada ou é inválida.";
  if (status === 429) return "Muitos pedidos à OpenAI agora, ou o saldo da conta acabou. Espere um pouco e tente de novo.";
  if (e?.code === "moderation_blocked" || /safety|moderation/i.test(e?.message ?? "")) return "O serviço recusou este pedido por segurança. Reformule a ideia e tente de novo.";
  const detalhe = (e?.message ?? "").replace(/\s+/g, " ").slice(0, 180);
  if (status === 403) return `A OpenAI negou o acesso ao modelo de imagem (403). Em platform.openai.com, verifique a organização (Settings > Organization > Verification). ${detalhe}`.trim();
  if (status === 404) return `O modelo de imagem não existe nesta conta (404). Confira OPENAI_IMAGE_MODEL. ${detalhe}`.trim();
  return `A OpenAI não gerou a imagem (${status}). ${detalhe || "Tente de novo."}`.trim();
}

export async function POST(request: Request): Promise<Response> {
  if (!(await usuarioDoPedido(request))) return falha("Faça login para gerar imagens.", 401);
  const chave = process.env.OPENAI_API_KEY;
  if (!chave) return falha("Falta OPENAI_API_KEY na Vercel.", 500);

  let corpo: Corpo;
  try {
    corpo = await request.json();
  } catch {
    return falha("Pedido inválido.", 400);
  }
  const prompt = typeof corpo.prompt === "string" ? corpo.prompt.trim() : "";
  if (!prompt) return falha("Descreva a imagem.", 400);
  const formato: Formato = corpo.formato === "quadrado" ? "quadrado" : "vertical";
  const n = Math.min(Math.max(Number(corpo.n) || 1, 1), 3);
  const referencia = typeof corpo.referencia === "string" && corpo.referencia.startsWith("data:image/") ? corpo.referencia : null;

  let tamanho: string = TAMANHOS[formato];
  const monta = (modelo: string): [Record<string, unknown>, Record<string, unknown>] => {
    if (modelo.startsWith("dall-e")) {
      const dalle = { model: modelo, prompt, size: formato === "quadrado" ? "1024x1024" : "1024x1792", n: 1, response_format: "b64_json" };
      return [dalle, dalle];
    }
    const base = { model: modelo, prompt, size: tamanho, n };
    return [{ ...base, quality: QUALIDADE, output_format: "jpeg", output_compression: 85 }, base];
  };
  const enviar = async (opcoes: Record<string, unknown>): Promise<Response> => {
    if (referencia && !String(opcoes.model).startsWith("dall-e")) {
      const [cabecalho, dados] = referencia.split(",", 2);
      const tipo = /data:([^;]+)/.exec(cabecalho)?.[1] ?? "image/png";
      const form = new FormData();
      for (const [k, v] of Object.entries(opcoes)) form.append(k, String(v));
      form.append("image[]", new Blob([Buffer.from(dados ?? "", "base64")], { type: tipo }), "logo.png");
      return fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { authorization: `Bearer ${chave}` }, body: form });
    }
    return fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: JSON.stringify(opcoes),
    });
  };
  let r: Response;
  try {
    let modelo = modeloDescoberto ?? MODELO;
    let [completas, minimas] = monta(modelo);
    r = await enviar(completas);
    for (let volta = 0; volta < 3 && (r.status === 400 || r.status === 404); volta++) {
      const detalhe = await r.clone().json().catch(() => ({}));
      const texto = JSON.stringify(detalhe?.error ?? "");
      console.error("openai images", r.status, texto);
      if (/does not exist|model_not_found/i.test(texto)) {
        // modelo inexistente nesta conta: procura outro e tenta de novo
        const outro = await descobrirModelo(chave, modelo);
        if (!outro) break;
        modelo = modeloDescoberto = outro;
        [completas, minimas] = monta(modelo);
        r = await enviar(completas);
      } else if (r.status === 400 && /size/i.test(texto) && tamanho !== VERTICAL_RESERVA && formato === "vertical") {
        // tamanho 4:5 não aceito por este modelo: usa 2:3 e o app recorta para 4:5
        tamanho = VERTICAL_RESERVA;
        [completas, minimas] = monta(modelo);
        r = await enviar(completas);
      } else if (volta === 0 && r.status === 400 && !/moderation|safety/i.test(texto)) {
        r = await enviar(minimas); // parâmetro não aceito: repete só com o essencial
        if (r.status !== 400) break;
      } else break;
    }
  } catch {
    return falha("Não consegui falar com a OpenAI. Tente de novo.", 502);
  }
  const json = (await r.json().catch(() => ({}))) as RespostaOpenAI;
  if (!r.ok) {
    console.error("openai images", r.status, json.error);
    return falha(mensagemErro(r.status, json.error), 502);
  }
  const imagens = (json.data ?? []).map((d) => d.b64_json).filter((b): b is string => !!b);
  if (!imagens.length) return falha("A OpenAI não devolveu imagem. Tente de novo.", 502);
  return Response.json({ imagens }, { headers: { "cache-control": "no-store" } });
}
