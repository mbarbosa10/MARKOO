// Canva de cada usuário (Canva Connect API). Cada pessoa liga a própria conta com o login do Canva (OAuth com PKCE);
// os tokens ficam na tabela canva_contas, com RLS: só o próprio usuário lê e grava a linha dele.
// Variáveis na Vercel: CANVA_CLIENT_ID e CANVA_CLIENT_SECRET (criados em canva.dev), SUPABASE_URL e SUPABASE_ANON_KEY.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { usuarioDoPedido } from "./_auth.js";

const API = "https://api.canva.com/rest/v1";
const ESCOPOS = "asset:read asset:write design:content:read design:content:write design:meta:read profile:read";

type Conta = { user_id: string; access_token: string; refresh_token: string; expira_em: string; escopo?: string };

const exigir = (k: string) => { const v = process.env[k]; if (!v) throw new Erro(`Falta configurar ${k} na Vercel.`, 500); return v; };
class Erro extends Error { constructor(m: string, public status = 400) { super(m); } }
const basic = () => "Basic " + Buffer.from(`${exigir("CANVA_CLIENT_ID")}:${exigir("CANVA_CLIENT_SECRET")}`).toString("base64");

// Banco com o token do próprio usuário: a RLS garante que ele só toca a própria conta do Canva.
function bancoDo(request: Request): SupabaseClient {
  const jwt = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  return createClient(exigir("SUPABASE_URL"), exigir("SUPABASE_ANON_KEY"), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
}

async function pedirToken(corpo: Record<string, string>) {
  const r = await fetch(`${API}/oauth/token`, { method: "POST", headers: { authorization: basic(), "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(corpo) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; error_description?: string };
  if (!r.ok || !j.access_token || !j.refresh_token) throw new Erro(j.error === "invalid_grant" ? "A conexão com o Canva expirou. Conecte de novo." : `O Canva recusou o login${j.error_description ? `: ${j.error_description}` : "."}`, 401);
  return { access_token: j.access_token, refresh_token: j.refresh_token, expira_em: new Date(Date.now() + ((j.expires_in || 14400) - 120) * 1000).toISOString(), escopo: j.scope || "" };
}

// Token válido: renova quando está perto de vencer. O refresh token do Canva é de uso único, então a linha é regravada a cada renovação.
async function tokenValido(banco: SupabaseClient, userId: string): Promise<string> {
  const { data } = await banco.from("canva_contas").select("*").eq("user_id", userId).maybeSingle();
  const c = data as Conta | null;
  if (!c) throw new Erro("Conecte o seu Canva primeiro.", 409);
  if (new Date(c.expira_em).getTime() > Date.now()) return c.access_token;
  const novo = await pedirToken({ grant_type: "refresh_token", refresh_token: c.refresh_token });
  const { error } = await banco.from("canva_contas").update({ ...novo, atualizado_em: new Date().toISOString() }).eq("user_id", userId);
  if (error) throw new Erro("Não consegui guardar a conexão com o Canva.", 500);
  return novo.access_token;
}

async function canva(tok: string, caminho: string, init: RequestInit = {}) {
  const r = await fetch(`${API}${caminho}`, { ...init, headers: { authorization: `Bearer ${tok}`, ...(init.headers || {}) } });
  const j = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (r.status === 429) throw new Erro("O Canva pediu para esperar um pouco. Tente de novo em um minuto.", 429);
  if (!r.ok) throw new Erro(`O Canva recusou o pedido${j?.message ? `: ${j.message}` : "."}`, r.status === 401 ? 401 : 502);
  return j;
}
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function aguardar(tok: string, caminho: string, tentativas = 30) {
  for (let i = 0; i < tentativas; i++) {
    const { job } = await canva(tok, caminho);
    if (job?.status === "success") return job;
    if (job?.status === "failed") throw new Erro(`O Canva não concluiu: ${job?.error?.message || job?.error?.code || "erro"}.`, 502);
    await espera(i < 5 ? 800 : 1500);
  }
  throw new Erro("O Canva demorou demais para responder. Tente de novo.", 504);
}

// Envia a arte pronta para o Canva do usuário e devolve o link de edição.
async function enviarArte(tok: string, b: { imagem?: string; titulo?: string; largura?: number; altura?: number }) {
  const base64 = String(b.imagem || "").replace(/^data:[^,]+,/, "");
  if (!base64) throw new Erro("Faltou a imagem.");
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length > 15 * 1024 * 1024) throw new Erro("A imagem é grande demais para o Canva.");
  const nome = String(b.titulo || "Criativo MARKOO").slice(0, 50);
  const up = await canva(tok, "/asset-uploads", { method: "POST", headers: { "content-type": "application/octet-stream", "asset-upload-metadata": JSON.stringify({ name_base64: Buffer.from(nome).toString("base64") }) }, body: bytes });
  const job = await aguardar(tok, `/asset-uploads/${up.job.id}`);
  const largura = Math.min(8000, Math.max(40, Math.round(Number(b.largura) || 1080))), altura = Math.min(8000, Math.max(40, Math.round(Number(b.altura) || 1350)));
  const d = await canva(tok, "/designs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "type_and_asset", design_type: { type: "custom", width: largura, height: altura }, asset_id: job.asset.id, title: nome }) });
  return { designId: d.design.id, editUrl: d.design.urls?.edit_url, viewUrl: d.design.urls?.view_url };
}

export async function GET(): Promise<Response> {
  // Valores públicos para montar o login do Canva na página.
  return Response.json({ clientId: process.env.CANVA_CLIENT_ID || "", escopos: ESCOPOS }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const usuario = await usuarioDoPedido(request);
    if (!usuario) throw new Erro("Faça login para usar o Canva.", 401);
    const b = (await request.json().catch(() => ({}))) as Record<string, any>;
    const banco = bancoDo(request);
    if (b.acao === "status") {
      const { data } = await banco.from("canva_contas").select("user_id, atualizado_em").eq("user_id", usuario.id).maybeSingle();
      return Response.json({ conectado: !!data, configurado: !!process.env.CANVA_CLIENT_ID && !!process.env.CANVA_CLIENT_SECRET });
    }
    if (b.acao === "trocar") {
      if (typeof b.code !== "string" || typeof b.verifier !== "string" || typeof b.redirectUri !== "string") throw new Erro("Login do Canva incompleto.");
      const t = await pedirToken({ grant_type: "authorization_code", code: b.code, code_verifier: b.verifier, redirect_uri: b.redirectUri });
      const { error } = await banco.from("canva_contas").upsert({ user_id: usuario.id, ...t, atualizado_em: new Date().toISOString() });
      if (error) throw new Erro("Não consegui guardar a conexão com o Canva.", 500);
      return Response.json({ conectado: true });
    }
    if (b.acao === "desconectar") {
      await banco.from("canva_contas").delete().eq("user_id", usuario.id);
      return Response.json({ conectado: false });
    }
    if (b.acao === "enviar") return Response.json(await enviarArte(await tokenValido(banco, usuario.id), b));
    if (b.acao === "exportar") {
      const tok = await tokenValido(banco, usuario.id);
      const ex = await canva(tok, "/exports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ design_id: String(b.designId || ""), format: { type: "png" } }) });
      const job = await aguardar(tok, `/exports/${ex.job.id}`);
      return Response.json({ urls: job.urls || [] });
    }
    throw new Erro("Ação desconhecida.");
  } catch (e) {
    const err = e instanceof Erro ? e : new Erro("O Canva não respondeu. Tente de novo.", 502);
    if (!(e instanceof Erro)) console.error("canva", e);
    return Response.json({ error: err.message }, { status: err.status });
  }
}
