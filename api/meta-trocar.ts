// Troca o código devolvido pelo Facebook Login por um token de longa duração e o guarda para o usuário.
import { clienteDoUsuario, usuarioDoPedido } from "./_auth.js";
import { GRAPH } from "./_meta.js";

export async function POST(request: Request): Promise<Response> {
  const usuario = await usuarioDoPedido(request);
  const supabase = clienteDoUsuario(request);
  if (!usuario || !supabase) return Response.json({ error: "Faça login para conectar o Meta Ads." }, { status: 401 });

  const appId = process.env.META_APP_ID;
  const segredo = process.env.META_APP_SECRET;
  if (!appId || !segredo) return Response.json({ error: "Faltam META_APP_ID e META_APP_SECRET na Vercel." }, { status: 500 });

  let corpo: { code?: unknown; redirect_uri?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ error: "Pedido inválido." }, { status: 400 });
  }
  if (typeof corpo.code !== "string" || typeof corpo.redirect_uri !== "string") return Response.json({ error: "Pedido inválido." }, { status: 400 });

  const curto = await (await fetch(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: appId, client_secret: segredo, redirect_uri: corpo.redirect_uri, code: corpo.code })}`)).json() as { access_token?: string; error?: { message?: string } };
  if (!curto.access_token) return Response.json({ error: `O Meta recusou o login: ${curto.error?.message ?? "código inválido"}` }, { status: 400 });

  const longo = await (await fetch(`${GRAPH}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: appId, client_secret: segredo, fb_exchange_token: curto.access_token })}`)).json() as { access_token?: string; expires_in?: number };
  const token = longo.access_token ?? curto.access_token;
  const expiraEm = longo.expires_in ? new Date(Date.now() + longo.expires_in * 1000).toISOString() : null;

  const eu = await (await fetch(`${GRAPH}/me?${new URLSearchParams({ fields: "id,name", access_token: token })}`)).json() as { id?: string; name?: string };
  if (!eu.id) return Response.json({ error: "Não consegui ler o seu perfil no Meta." }, { status: 400 });

  const { error } = await supabase.from("meta_conexoes").upsert({ user_id: usuario.id, meta_user_id: eu.id, meta_nome: eu.name ?? null, token, expira_em: expiraEm, atualizado_em: new Date().toISOString() });
  if (error) return Response.json({ error: "Não consegui salvar a conexão." }, { status: 500 });
  return Response.json({ nome: eu.name ?? null });
}
