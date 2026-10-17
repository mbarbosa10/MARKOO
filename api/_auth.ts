// Confere o token de login do Supabase enviado pela página.
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

function tokenDoPedido(request: Request): string | undefined {
  return request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || undefined;
}

export async function usuarioDoPedido(request: Request): Promise<User | null> {
  const token = tokenDoPedido(request);
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return null;
  const supabase = createClient(url, anon, { auth: { persistSession: false } });
  const { data, error } = await supabase.auth.getUser(token);
  return error ? null : data.user;
}

// Cliente que age como o usuário do pedido (as regras de acesso do banco valem para ele).
export function clienteDoUsuario(request: Request): SupabaseClient | null {
  const token = tokenDoPedido(request);
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!token || !url || !anon) return null;
  return createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${token}` } } });
}
