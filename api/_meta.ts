// Chamadas à Graph API da Meta com o token do usuário.
export const VERSAO = process.env.META_GRAPH_VERSION || "v23.0";
export const GRAPH = `https://graph.facebook.com/${VERSAO}`;

export class ErroMeta extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

type Params = Record<string, unknown>;

function corpo(params: Params): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    q.set(k, typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  return q;
}

export async function graph(path: string, token: string, opcoes: { method?: "GET" | "POST" | "DELETE"; params?: Params } = {}): Promise<Record<string, any>> {
  const { method = "GET", params = {} } = opcoes;
  const q = corpo({ ...params, access_token: token });
  const url = method === "GET" ? `${GRAPH}/${path}?${q}` : `${GRAPH}/${path}`;
  let r: Response;
  try {
    r = await fetch(url, method === "GET" ? undefined : { method, headers: { "content-type": "application/x-www-form-urlencoded" }, body: q });
  } catch {
    throw new ErroMeta("server_unavailable", "não consegui falar com o Meta");
  }
  const json = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (json.error) {
    const e = json.error;
    if (e.code === 190) throw new ErroMeta("needs_reauth", e.message || "token expirado");
    throw new ErroMeta("tool_error", JSON.stringify(e));
  }
  return json;
}
