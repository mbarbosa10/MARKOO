// Webhook do WhatsApp Cloud API: a pessoa manda um áudio descrevendo a campanha e o MARKOO salva o briefing
// como rascunho na conta dela e responde com o resumo. Nada é publicado no Meta por aqui.
// Variáveis na Vercel: WHATSAPP_VERIFY_TOKEN, WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_APP_SECRET
// (ou META_APP_SECRET), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY e ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { assinaturaValida, extrairMensagens, processarMensagem, CAMPOS_BRIEFING, type Dependencias, type Membro } from "./_whatsapp.js";

const GRAPH = "https://graph.facebook.com/v21.0";

const exigir = (nome: string): string => {
  const v = process.env[nome];
  if (!v) throw new Error(`Falta ${nome} na Vercel.`);
  return v;
};

export async function GET(request: Request): Promise<Response> {
  const p = new URL(request.url).searchParams;
  const esperado = process.env.WHATSAPP_VERIFY_TOKEN;
  if (esperado && p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === esperado) {
    return new Response(p.get("hub.challenge") || "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request): Promise<Response> {
  const segredo = process.env.WHATSAPP_APP_SECRET || process.env.META_APP_SECRET;
  if (!segredo) {
    console.error("whatsapp: falta WHATSAPP_APP_SECRET");
    return new Response("Servidor sem segredo configurado.", { status: 500 });
  }
  const bruto = await request.text();
  if (!assinaturaValida(bruto, request.headers.get("x-hub-signature-256"), segredo)) return new Response("Assinatura inválida.", { status: 401 });

  let corpo: unknown;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    return new Response("Corpo inválido.", { status: 400 });
  }

  let deps: Dependencias;
  try {
    deps = dependenciasReais();
  } catch (e) {
    console.error("whatsapp:", e);
    return new Response("ok", { status: 200 });
  }
  for (const m of extrairMensagens(corpo)) {
    try {
      const r = await processarMensagem(m, deps);
      console.log("whatsapp:", m.tipo, r);
    } catch (e) {
      if ((e as { message?: string })?.message === "duplicada") continue;
      console.error("whatsapp: falha ao tratar mensagem", e);
    }
  }
  return new Response("ok", { status: 200 });
}

function dependenciasReais(): Dependencias {
  const banco = createClient(exigir("SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const tokenWa = exigir("WHATSAPP_TOKEN");
  const numeroId = exigir("WHATSAPP_PHONE_NUMBER_ID");

  const gravar = async (caminho: string, dados: Record<string, unknown>) => {
    const { error } = await banco.from("docs").upsert({ path: caminho, parent: caminho.split("/").slice(0, -1).join("/"), data: dados, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  };

  return {
    async membros() {
      const { data, error } = await banco.from("membros").select("user_id,nome,whatsapp").eq("aprovado", true).not("whatsapp", "is", null);
      if (error) throw new Error(error.message);
      return (data || []) as Membro[];
    },
    async jaProcessada(id) {
      const { data } = await banco.from("docs").select("path").eq("path", `whatsapp/${id}`).maybeSingle();
      return !!data;
    },
    async marcarProcessada(id, dados) {
      // Só guarda o instante: o número de quem escreveu não precisa ficar neste registro.
      const { error } = await banco.from("docs").insert({ path: `whatsapp/${id}`, parent: "whatsapp", data: { em: dados.em }, updated_at: new Date().toISOString() });
      if (error?.code === "23505") throw new Error("duplicada");
      if (error) throw new Error(error.message);
    },
    async baixarAudio(audioId) {
      const meta = await fetch(`${GRAPH}/${encodeURIComponent(audioId)}`, { headers: { authorization: `Bearer ${tokenWa}` } });
      if (!meta.ok) throw new Error(`WhatsApp não informou o áudio (${meta.status}).`);
      const { url, mime_type } = (await meta.json()) as { url?: string; mime_type?: string };
      if (!url) throw new Error("WhatsApp não devolveu o endereço do áudio.");
      const arquivo = await fetch(url, { headers: { authorization: `Bearer ${tokenWa}` } });
      if (!arquivo.ok) throw new Error(`Não consegui baixar o áudio (${arquivo.status}).`);
      return { bytes: await arquivo.arrayBuffer(), tipo: mime_type || "audio/ogg" };
    },
    async transcrever({ bytes, tipo }) {
      const ext = /mpeg|mp3/.test(tipo) ? "mp3" : /mp4|aac|m4a/.test(tipo) ? "m4a" : /amr/.test(tipo) ? "amr" : "ogg";
      const form = new FormData();
      form.append("file", new Blob([bytes], { type: tipo.split(";")[0] }), `audio.${ext}`);
      form.append("model", process.env.WHATSAPP_TRANSCRIBE_MODEL || "gpt-4o-transcribe");
      form.append("language", "pt");
      const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { authorization: `Bearer ${exigir("OPENAI_API_KEY")}` }, body: form });
      if (!r.ok) throw new Error(`OpenAI não transcreveu (${r.status}).`);
      return String(((await r.json()) as { text?: string }).text || "");
    },
    async extrairBriefing(fala) {
      const cliente = new Anthropic();
      const campos = CAMPOS_BRIEFING.join(", ");
      const r = await cliente.messages.create({
        model: "claude-opus-5-5",
        max_tokens: 4000,
        system: "Responda somente com o JSON pedido, válido e completo, sem texto antes ou depois e sem cercas de código.",
        messages: [{
          role: "user",
          content: `Você é gerenciador de contas de uma agência brasileira de tráfego pago. O gestor mandou um áudio descrevendo uma campanha de Meta Ads; abaixo está a transcrição. Monte o briefing com as chaves: ${campos}.

Regras:
- Use só o que a pessoa disse. Campo não mencionado fica "". Nunca invente preço, número, telefone, região, orçamento ou resultado.
- "orcamentoValor": só o número em reais, sem R$ nem pontos (ex.: "3000"). "orcamentoTipo": "diario", "mensal" ou "total" (se não ficou claro, "mensal").
- "inicio" e "fim": datas AAAA-MM-DD, resolvendo "semana que vem", "dia 10" etc. a partir de hoje (${new Date().toISOString().slice(0, 10)}); se não deu para saber, "".
- "destinos": para onde levar a pessoa (site com URL, WhatsApp com número, formulário, ligação) exatamente como foi dito.
- Texto em português do Brasil, curto, no estilo de um briefing profissional.
- "faltando": chaves, entre cliente, produto, regiao, orcamentoValor, destinos, objetivoNegocio, acao e publico, que não foram ditas.
- "resumo": duas frases, em português, dizendo o que você entendeu da campanha.

Transcrição:
"""
${fala}
"""

Responda somente com JSON: {"briefing":{...},"faltando":[],"resumo":""}`,
        }],
      });
      const texto = r.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
      const j = JSON.parse(texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1)) as { briefing?: Record<string, string>; faltando?: string[]; resumo?: string };
      return { briefing: j.briefing || {}, faltando: Array.isArray(j.faltando) ? j.faltando.map(String) : [], resumo: String(j.resumo || "") };
    },
    salvarDoc: gravar,
    async responder(para, texto) {
      const r = await fetch(`${GRAPH}/${encodeURIComponent(numeroId)}/messages`, {
        method: "POST",
        headers: { authorization: `Bearer ${tokenWa}`, "content-type": "application/json" },
        body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto.slice(0, 3900) } }),
      });
      if (!r.ok) console.error("whatsapp: resposta não enviada", r.status, await r.text().catch(() => ""));
    },
    agora: () => new Date().toISOString(),
    novoId: () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  };
}
