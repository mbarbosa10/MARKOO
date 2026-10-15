// Runtime do MARKOO fora do claude.ai: implementa window.claude.use(nome) para a página
// com o mesmo formato que ela já usa (db, sample, user, downloads, mcp).
//   db        → tabela "docs" no Supabase (caminhos estilo Firestore)
//   sample    → /api/sample (Claude API no servidor)
//   user      → login do Supabase
//   downloads → download direto no navegador
//   mcp       → ainda indisponível (Meta e Canva entram depois)
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

type Dados = Record<string, unknown>;
type Config = { supabaseUrl: string; supabaseAnonKey: string; donos: string[] };

let supabase: SupabaseClient;
let config: Config;
const pronto = iniciar();

async function iniciar(): Promise<Session> {
  const r = await fetch("/api/config");
  config = await r.json();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    mostrarErro("O MARKOO ainda não está configurado: faltam SUPABASE_URL e SUPABASE_ANON_KEY na Vercel.");
    throw new Error("sem configuração");
  }
  supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  const { data } = await supabase.auth.getSession();
  const sessao = data.session ?? (await pedirLogin());
  supabase.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_OUT") location.reload();
  });
  await salvarPerfil(sessao);
  return sessao;
}

async function token(): Promise<string> {
  await pronto;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

/* ---------------- Login ---------------- */

function pedirLogin(): Promise<Session> {
  return new Promise((resolve) => {
    const caixa = document.createElement("div");
    caixa.id = "markoo-login";
    caixa.innerHTML = `
      <style>
        #markoo-login{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#f4f4f5;font-family:Inter,system-ui,sans-serif;padding:16px}
        #markoo-login form{background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:28px;width:100%;max-width:360px;display:grid;gap:12px}
        #markoo-login h1{font-size:20px;margin:0 0 4px;color:#111}
        #markoo-login p{margin:0;color:#5b5b60;font-size:14px}
        #markoo-login label{display:grid;gap:4px;font-size:13px;color:#3f3f46}
        #markoo-login input{font:inherit;padding:10px 12px;border:1px solid #d4d4d8;border-radius:8px}
        #markoo-login button{font:inherit;font-weight:600;padding:10px 12px;border:0;border-radius:8px;background:#111;color:#fff;cursor:pointer}
        #markoo-login button:disabled{opacity:.6;cursor:default}
        #markoo-login .erro{color:#b42318;font-size:13px;min-height:1em}
      </style>
      <form>
        <h1>MARKOO</h1>
        <p>Entre com o e-mail e a senha da sua conta da agência.</p>
        <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
        <label>Senha<input name="senha" type="password" autocomplete="current-password" required></label>
        <button type="submit">Entrar</button>
        <div class="erro" role="alert"></div>
      </form>`;
    document.body.appendChild(caixa);
    const form = caixa.querySelector("form")!;
    const erro = caixa.querySelector(".erro")!;
    const botao = caixa.querySelector("button")!;
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(form);
      botao.disabled = true;
      erro.textContent = "";
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(f.get("email") || "").trim(),
        password: String(f.get("senha") || ""),
      });
      botao.disabled = false;
      if (error || !data.session) {
        erro.textContent = "E-mail ou senha incorretos.";
        return;
      }
      caixa.remove();
      resolve(data.session);
    });
  });
}

function mostrarErro(msg: string) {
  const div = document.createElement("div");
  div.style.cssText = "position:fixed;inset:auto 16px 16px 16px;z-index:9999;padding:12px 16px;border-radius:8px;background:#fdecea;color:#b42318;font:14px Inter,system-ui,sans-serif";
  div.textContent = msg;
  const mostrar = () => document.body.appendChild(div);
  if (document.body) mostrar();
  else addEventListener("DOMContentLoaded", mostrar);
}

async function salvarPerfil(s: Session) {
  const u = s.user;
  const nome = (u.user_metadata?.name as string) || (u.user_metadata?.full_name as string) || (u.email || "").split("@")[0];
  try {
    await gravar(`perfis/${u.id}`, { id: u.id, name: nome });
  } catch (e) {
    console.warn("perfil", e);
  }
}

/* ---------------- db ---------------- */

const limpar = (p: string) => p.replace(/^\/+|\/+$/g, "");
const paiDe = (p: string) => p.split("/").slice(0, -1).join("/");
const idDe = (p: string) => p.split("/").pop() || "";

async function gravar(caminho: string, dados: Dados) {
  const path = limpar(caminho);
  const { error } = await supabase
    .from("docs")
    .upsert({ path, parent: paiDe(path), data: dados, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

function snapDoc(path: string, dados: Dados | null) {
  return { id: idDe(path), ref: doc(path), exists: dados !== null, data: () => (dados === null ? undefined : structuredClone(dados)) };
}

function doc(caminho: string) {
  const path = limpar(caminho);
  return {
    id: idDe(path),
    path,
    async get() {
      await pronto;
      const { data, error } = await supabase.from("docs").select("data").eq("path", path).maybeSingle();
      if (error) throw new Error(error.message);
      return snapDoc(path, (data?.data as Dados) ?? null);
    },
    async set(dados: Dados, opcoes?: { merge?: boolean }) {
      await pronto;
      if (opcoes?.merge) {
        const atual = (await this.get()).data() || {};
        return gravar(path, { ...atual, ...dados });
      }
      return gravar(path, dados);
    },
    async update(dados: Dados) {
      await pronto;
      const atual = (await this.get()).data();
      if (!atual) throw new Error("Documento não encontrado.");
      return gravar(path, { ...atual, ...dados });
    },
    async delete() {
      await pronto;
      const { error } = await supabase.from("docs").delete().eq("path", path);
      if (error) throw new Error(error.message);
    },
    collection: (sub: string) => collection(`${path}/${sub}`),
  };
}

type Filtro = { campo: string; op: string; valor: unknown };
type Consulta = { filtros: Filtro[]; ordem: { campo: string; dir: "asc" | "desc" }[]; limite: number | null };

const campo = (d: Dados, c: string) => c.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dados)[k] : undefined), d);

function comparar(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === undefined || a === null) return -1;
  if (b === undefined || b === null) return 1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function passa(d: Dados, f: Filtro): boolean {
  const v = campo(d, f.campo);
  switch (f.op) {
    case "==": return v === f.valor;
    case "!=": return v !== f.valor;
    case "<": return comparar(v, f.valor) < 0;
    case "<=": return comparar(v, f.valor) <= 0;
    case ">": return comparar(v, f.valor) > 0;
    case ">=": return comparar(v, f.valor) >= 0;
    case "in": return Array.isArray(f.valor) && f.valor.includes(v);
    case "array-contains": return Array.isArray(v) && v.includes(f.valor);
    default: return true;
  }
}

type SnapConsulta = { docs: ReturnType<typeof snapDoc>[]; size: number; empty: boolean; forEach: (fn: (d: ReturnType<typeof snapDoc>) => void) => void };
interface Colecao {
  id: string;
  path: string;
  doc(id?: string): ReturnType<typeof doc>;
  add(dados: Dados): Promise<ReturnType<typeof doc>>;
  where(c: string, op: string, valor: unknown): Colecao;
  orderBy(c: string, dir?: "asc" | "desc"): Colecao;
  limit(n: number): Colecao;
  get(): Promise<SnapConsulta>;
  onSnapshot(proximo: (s: SnapConsulta) => void, falha?: (e: unknown) => void): () => void;
}

function collection(caminho: string, q: Consulta = { filtros: [], ordem: [], limite: null }): Colecao {
  const path = limpar(caminho);

  async function buscar(): Promise<SnapConsulta> {
    await pronto;
    const { data, error } = await supabase.from("docs").select("path,data").eq("parent", path);
    if (error) throw new Error(error.message);
    let linhas = (data || []).map((r) => ({ path: r.path as string, dados: r.data as Dados }));
    linhas = linhas.filter((l) => q.filtros.every((f) => passa(l.dados, f)));
    if (q.ordem.length)
      linhas.sort((a, b) => {
        for (const o of q.ordem) {
          const c = comparar(campo(a.dados, o.campo), campo(b.dados, o.campo));
          if (c) return o.dir === "desc" ? -c : c;
        }
        return 0;
      });
    if (q.limite != null) linhas = linhas.slice(0, q.limite);
    const docs = linhas.map((l) => snapDoc(l.path, l.dados));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (fn: (d: (typeof docs)[number]) => void) => docs.forEach(fn) };
  }

  return {
    id: idDe(path),
    path,
    doc: (id?: string) => doc(`${path}/${id || crypto.randomUUID()}`),
    async add(dados: Dados) {
      const d = doc(`${path}/${crypto.randomUUID()}`);
      await d.set(dados);
      return d;
    },
    where: (c: string, op: string, valor: unknown) => collection(path, { ...q, filtros: [...q.filtros, { campo: c, op, valor }] }),
    orderBy: (c: string, dir: "asc" | "desc" = "asc") => collection(path, { ...q, ordem: [...q.ordem, { campo: c, dir }] }),
    limit: (n: number) => collection(path, { ...q, limite: n }),
    get: buscar,
    onSnapshot(proximo: (s: SnapConsulta) => void, falha?: (e: unknown) => void) {
      let ativo = true;
      let espera: ReturnType<typeof setTimeout> | undefined;
      const atualizar = () => buscar().then((s) => ativo && proximo(s), (e) => ativo && falha?.(e));
      const agendar = () => {
        clearTimeout(espera);
        espera = setTimeout(atualizar, 150);
      };
      atualizar();
      let canal: ReturnType<SupabaseClient["channel"]> | null = null;
      pronto.then(() => {
        if (!ativo) return;
        canal = supabase
          .channel(`docs:${path}:${crypto.randomUUID()}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: `parent=eq.${path}` }, agendar)
          .subscribe();
      });
      // Reserva caso o tempo real caia: confere de novo a cada 30 s com a aba aberta.
      const relogio = setInterval(() => document.visibilityState !== "hidden" && atualizar(), 30000);
      return () => {
        ativo = false;
        clearTimeout(espera);
        clearInterval(relogio);
        if (canal) supabase.removeChannel(canal);
      };
    },
  };
}

const db = { doc, collection };

/* ---------------- sample ---------------- */

type OpcoesSample = { modelTier?: "default" | "complex"; cache?: boolean; onText?: (p: { text: string }) => void };

async function gerarTexto(prompt: string, op: OpcoesSample = {}): Promise<string> {
  const r = await fetch("/api/sample", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` },
    body: JSON.stringify({ prompt, tier: op.modelTier || "default" }),
  });
  if (!r.ok || !r.body) {
    const corpo = await r.json().catch(() => ({}));
    throw new Error(corpo.error || `O agente falhou (${r.status}).`);
  }
  const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let texto = "";
  let resto = "";
  let fim = false;
  for (;;) {
    const { value, done } = await leitor.read();
    if (done) break;
    resto += value;
    const linhas = resto.split("\n");
    resto = linhas.pop() || "";
    for (const l of linhas) {
      if (!l.trim()) continue;
      const m = JSON.parse(l);
      if (m.error) throw new Error(m.error);
      if (m.done) fim = true;
      if (m.t) {
        texto += m.t;
        op.onText?.({ text: texto });
      }
    }
  }
  if (!fim) throw new Error("A resposta do agente foi interrompida. Tente de novo.");
  return texto;
}

function lerJson(texto: string): unknown {
  const t = texto.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const ini = t.search(/[[{]/);
    const fim = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
    if (ini >= 0 && fim > ini) return JSON.parse(t.slice(ini, fim + 1));
    throw new Error("O agente não devolveu um JSON válido. Tente de novo.");
  }
}

const sample = {
  text: (prompt: string, op?: OpcoesSample) => gerarTexto(prompt, op),
  json: async (prompt: string, op?: OpcoesSample) => lerJson(await gerarTexto(prompt, op)),
};

/* ---------------- user ---------------- */

const user = {
  async id() {
    return (await pronto).user.id;
  },
  async isOwner() {
    const email = ((await pronto).user.email || "").toLowerCase();
    return config.donos.includes(email);
  },
  async profiles(ids: string[]) {
    await pronto;
    const lista = [...new Set(ids.filter(Boolean))];
    if (!lista.length) return {};
    const { data, error } = await supabase.from("docs").select("data").in("path", lista.map((id) => `perfis/${id}`));
    if (error) throw new Error(error.message);
    const out: Record<string, { name: string }> = {};
    for (const r of data || []) {
      const p = r.data as { id: string; name: string };
      out[p.id] = { name: p.name };
    }
    return out;
  },
  async signOut() {
    await supabase.auth.signOut();
  },
};

/* ---------------- downloads ---------------- */

const downloads = {
  async save({ filename, data }: { filename: string; data: Blob | string }) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};

/* ---------------- window.claude ---------------- */

const capacidades: Record<string, unknown> = { db, sample, user, downloads };

(window as unknown as { claude: unknown }).claude = {
  async use(nome: string) {
    if (nome === "downloads") return downloads;
    if (!(nome in capacidades)) throw new Error(`"${nome}" ainda não está disponível no MARKOO.`);
    await pronto;
    return capacidades[nome];
  },
};
