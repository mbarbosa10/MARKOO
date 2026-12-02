// Runtime do MARKOO fora do claude.ai: implementa window.claude.use(nome) para a página
// com o mesmo formato que ela já usa (db, sample, user, downloads, mcp).
//   db        → tabela "docs" no Supabase (caminhos estilo Firestore)
//   sample    → /api/sample (Claude API no servidor)
//   user      → login do Supabase
//   downloads → download direto no navegador
//   mcp       → ainda indisponível (Meta e Canva entram depois)
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

type Dados = Record<string, unknown>;
type Config = { supabaseUrl: string; supabaseAnonKey: string };
type Membro = { id: number; user_id: string; email: string; nome: string; whatsapp: string | null; papel: "dono" | "membro"; aprovado: boolean; criado_em: string };

let supabase: SupabaseClient;
let config: Config;
let eu: Membro;
const pronto = iniciar();
pronto.catch(() => {});

function aguardarCorpo(): Promise<void> {
  return document.body ? Promise.resolve() : new Promise<void>((ok) => addEventListener("DOMContentLoaded", () => ok(), { once: true }));
}

async function iniciar(): Promise<Session> {
  try {
    return await iniciarAcesso();
  } catch (e) {
    if (!(e instanceof ErroJaMostrado)) mostrarErro(`O MARKOO não conseguiu iniciar: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  }
}

class ErroJaMostrado extends Error {}

async function iniciarAcesso(): Promise<Session> {
  await aguardarCorpo();
  const r = await fetch("/api/config");
  if (!r.ok) throw new Error(`o servidor não respondeu em /api/config (código ${r.status}). Confira o deploy na Vercel.`);
  config = await r.json();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    mostrarErro("O MARKOO ainda não está configurado: faltam SUPABASE_URL e SUPABASE_ANON_KEY na Vercel (marque também o ambiente Preview).");
    throw new ErroJaMostrado("sem configuração");
  }
  supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  let sessao = (await supabase.auth.getSession()).data.session;
  for (;;) {
    sessao ??= await pedirAcesso();
    const m = await meuRegistro(sessao);
    if (m?.aprovado) {
      eu = m;
      break;
    }
    await telaEspera(m);
  }
  supabase.auth.onAuthStateChange((evento) => {
    if (evento === "SIGNED_OUT") location.reload();
  });
  await salvarPerfil(sessao);
  // Com o cartão do usuário na página (menu lateral), Equipe e Sair ficam no menu dele; sem ele, a barra flutuante de sempre.
  if (!document.getElementById("userCard")) {
    const barra = document.createElement("div");
    barra.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9000;display:flex;gap:8px";
    document.body.appendChild(barra);
    if (eu.papel === "dono") botaoEquipe(barra);
    botaoSair(barra);
  }
  return sessao;
}

async function token(): Promise<string> {
  await pronto;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

async function meuRegistro(s: Session): Promise<Membro | null> {
  const { data } = await supabase.from("membros").select("*").eq("user_id", s.user.id).maybeSingle();
  return (data as Membro) ?? null;
}

/* ---------------- Acesso: entrar, criar conta, aguardar aprovação ---------------- */

const ESTILO = `
  .mk-tela{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#f4f4f5;font-family:Inter,system-ui,sans-serif;padding:16px;overflow:auto}
  .mk-tela .cx{background:#fff;border:1px solid #e4e4e7;border-radius:12px;padding:28px;width:100%;max-width:380px;display:grid;gap:12px;box-sizing:border-box}
  .mk-tela h1{font-size:20px;margin:0 0 4px;color:#111}
  .mk-tela p{margin:0;color:#5b5b60;font-size:14px;line-height:1.45}
  .mk-tela label{display:grid;gap:4px;font-size:13px;color:#3f3f46}
  .mk-tela input{font:inherit;padding:10px 12px;border:1px solid #d4d4d8;border-radius:8px}
  .mk-tela button{font:inherit;font-weight:600;padding:10px 12px;border:0;border-radius:8px;background:#111;color:#fff;cursor:pointer}
  .mk-tela button.sec{background:#fff;color:#111;border:1px solid #d4d4d8}
  .mk-tela button:disabled{opacity:.6;cursor:default}
  .mk-tela .abas{display:grid;grid-template-columns:1fr 1fr;gap:4px;background:#f4f4f5;border-radius:8px;padding:4px}
  .mk-tela .abas button{background:transparent;color:#5b5b60;padding:8px}
  .mk-tela .abas button.on{background:#fff;color:#111;box-shadow:0 0 0 1px #e4e4e7}
  .mk-tela .erro{color:#b42318;font-size:13px;min-height:1em}
  .mk-tela .ok{color:#17804c;font-size:13px}
`;

function abrirTela(html: string): HTMLDivElement {
  const caixa = document.createElement("div");
  caixa.className = "mk-tela";
  caixa.innerHTML = `<style>${ESTILO}</style><div class="cx">${html}</div>`;
  document.body.appendChild(caixa);
  return caixa;
}

function pedirAcesso(): Promise<Session> {
  return new Promise((resolve) => {
    const caixa = abrirTela(`
      <h1>MARKOO</h1>
      <p class="sub"></p>
      <form>
        <div style="display:grid;gap:12px">
          <label class="so-criar" hidden>Nome completo<input name="nome" autocomplete="name" minlength="5"></label>
          <label class="so-criar" hidden>WhatsApp (com DDD)<input name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" placeholder="(63) 99999-9999"></label>
          <label>E-mail<input name="email" type="email" autocomplete="username" required></label>
          <label>Senha<input name="senha" type="password" autocomplete="current-password" minlength="6" required></label>
          <button type="submit">Entrar</button>
          <div class="erro" role="alert"></div>
          <div class="ok"></div>
        </div>
      </form>
      <button type="button" class="sec" data-troca>Criar conta</button>
      <p class="dica"></p>`);
    const form = caixa.querySelector("form")!;
    const erro = caixa.querySelector<HTMLElement>(".erro")!;
    const ok = caixa.querySelector<HTMLElement>(".ok")!;
    const sub = caixa.querySelector<HTMLElement>(".sub")!;
    const dica = caixa.querySelector<HTMLElement>(".dica")!;
    const botao = form.querySelector<HTMLButtonElement>("button[type=submit]")!;
    const troca = caixa.querySelector<HTMLButtonElement>("[data-troca]")!;
    const camposCriar = caixa.querySelectorAll<HTMLElement>(".so-criar");
    const nomeIn = form.querySelector<HTMLInputElement>("input[name=nome]")!;
    const zapIn = form.querySelector<HTMLInputElement>("input[name=whatsapp]")!;
    const senha = form.querySelector<HTMLInputElement>("input[name=senha]")!;
    let modo: "entrar" | "criar" = "entrar";
    const mostrar = (m: "entrar" | "criar") => {
      modo = m;
      const criar = m === "criar";
      camposCriar.forEach((c) => (c.hidden = !criar));
      nomeIn.required = zapIn.required = criar;
      sub.textContent = criar ? "Crie a sua conta." : "Entre com o seu e-mail e a sua senha.";
      botao.textContent = criar ? "Criar conta" : "Entrar";
      troca.textContent = criar ? "Já tenho conta" : "Criar conta";
      dica.textContent = criar ? "Quem cria a conta primeiro vira dono. Os demais entram depois que um dono aprovar." : "";
      senha.autocomplete = criar ? "new-password" : "current-password";
      erro.textContent = ok.textContent = "";
    };
    mostrar("entrar");
    troca.addEventListener("click", () => mostrar(modo === "entrar" ? "criar" : "entrar"));
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(form);
      const email = String(f.get("email") || "").trim();
      const password = String(f.get("senha") || "");
      erro.textContent = ok.textContent = "";
      if (modo === "entrar") {
        botao.disabled = true;
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        botao.disabled = false;
        if (error || !data.session) {
          erro.textContent = "E-mail ou senha incorretos.";
          return;
        }
        caixa.remove();
        resolve(data.session);
        return;
      }
      const nome = String(f.get("nome") || "").trim().replace(/\s+/g, " ");
      const whatsapp = String(f.get("whatsapp") || "").replace(/\D/g, "");
      if (nome.split(" ").length < 2) {
        erro.textContent = "Digite o nome completo, com sobrenome.";
        return;
      }
      if (whatsapp.length < 10 || whatsapp.length > 13) {
        erro.textContent = "Digite o WhatsApp com DDD, por exemplo (63) 99999-9999.";
        return;
      }
      botao.disabled = true;
      const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name: nome, whatsapp } } });
      botao.disabled = false;
      if (error) {
        erro.textContent = /registered|already/i.test(error.message) ? "Este e-mail já tem conta. Toque em \"Já tenho conta\"." : `Não consegui criar a conta: ${error.message}`;
        return;
      }
      if (!data.session) {
        mostrar("entrar");
        ok.textContent = "Conta criada. Confirme o e-mail que enviamos e depois entre.";
        return;
      }
      caixa.remove();
      resolve(data.session);
    });
  });
}

function telaEspera(m: Membro | null): Promise<void> {
  return new Promise((resolve) => {
    const caixa = abrirTela(`
      <h1>Aguardando aprovação</h1>
      <p>${m ? "Sua conta foi criada. Um dono do MARKOO precisa aprovar o seu acesso." : "Não encontrei o cadastro desta conta. Saia e crie a conta de novo."}</p>
      <button type="button" data-ac="ver">Verificar de novo</button>
      <button type="button" class="sec" data-ac="sair">Sair</button>`);
    caixa.querySelector("[data-ac=ver]")!.addEventListener("click", () => {
      caixa.remove();
      resolve();
    });
    caixa.querySelector("[data-ac=sair]")!.addEventListener("click", async () => {
      await supabase.auth.signOut();
    });
  });
}

/* ---------------- Equipe (só para donos) ---------------- */

const ESTILO_BOTAO = "font:600 13px Inter,system-ui,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid #d4d4d8;background:#fff;color:#111;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.12)";

function botaoSair(barra: HTMLElement) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = "Sair";
  b.style.cssText = ESTILO_BOTAO;
  barra.appendChild(b);
  b.addEventListener("click", () => supabase.auth.signOut());
}

function botaoEquipe(barra: HTMLElement) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = "Equipe";
  b.style.cssText = ESTILO_BOTAO;
  barra.appendChild(b);
  const contar = async () => {
    const { count } = await supabase.from("membros").select("user_id", { count: "exact", head: true }).eq("aprovado", false);
    b.textContent = count ? `Equipe (${count} aguardando)` : "Equipe";
  };
  contar();
  b.addEventListener("click", () => painelEquipe(contar));
}

async function painelEquipe(aoFechar: () => void) {
  const caixa = abrirTela(`<h1>Equipe</h1><div class="lista" style="display:grid;gap:8px"></div><div class="erro" role="alert"></div><button type="button" class="sec" data-ac="fechar">Fechar</button>`);
  const lista = caixa.querySelector<HTMLElement>(".lista")!;
  const erro = caixa.querySelector<HTMLElement>(".erro")!;
  caixa.querySelector("[data-ac=fechar]")!.addEventListener("click", () => {
    caixa.remove();
    aoFechar();
  });
  const desenhar = async () => {
    const { data, error } = await supabase.from("membros").select("*").order("criado_em");
    if (error) {
      erro.textContent = "Não consegui carregar a equipe.";
      return;
    }
    lista.innerHTML = "";
    for (const m of data as Membro[]) {
      const linha = document.createElement("div");
      linha.style.cssText = "display:flex;gap:8px;align-items:center;justify-content:space-between;border:1px solid #e4e4e7;border-radius:8px;padding:8px 10px";
      const info = document.createElement("div");
      info.style.cssText = "min-width:0;font-size:13px;color:#111";
      const quem = document.createElement("div");
      quem.style.fontWeight = "600";
      quem.textContent = `${m.nome}${m.papel === "dono" ? " (dono)" : ""}`;
      const mail = document.createElement("div");
      mail.style.cssText = "color:#5b5b60;overflow:hidden;text-overflow:ellipsis";
      mail.textContent = `${m.email}${m.whatsapp ? ` · ${m.whatsapp}` : ""} · ${m.aprovado ? "aprovado" : "aguardando"}`;
      info.append(quem, mail);
      linha.appendChild(info);
      if (m.user_id !== eu.user_id) {
        const acao = document.createElement("button");
        acao.type = "button";
        acao.className = m.aprovado ? "sec" : "";
        acao.style.whiteSpace = "nowrap";
        acao.textContent = m.aprovado ? "Remover acesso" : "Aprovar";
        acao.addEventListener("click", async () => {
          acao.disabled = true;
          const { error: e } = await supabase.from("membros").update({ aprovado: !m.aprovado }).eq("user_id", m.user_id);
          if (e) erro.textContent = "Não consegui salvar a mudança.";
          await desenhar();
        });
        linha.appendChild(acao);
      }
      lista.appendChild(linha);
    }
  };
  await desenhar();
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
  try {
    await gravar(`perfis/${u.id}`, { id: u.id, name: eu.nome });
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

type OpcoesSample = { modelTier?: "default" | "complex"; cache?: boolean; imagem?: string; busca?: boolean; onText?: (p: { text: string }) => void };
type MensagemChat = { role: "user" | "assistant"; content: string };

const gerarTexto = (prompt: string, op: OpcoesSample = {}) => enviarAoAgente({ prompt, tier: op.modelTier || "default", imagem: op.imagem, busca: !!op.busca }, op);

async function enviarAoAgente(corpo: Record<string, unknown>, op: OpcoesSample): Promise<string> {
  const r = await fetch("/api/sample", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` },
    body: JSON.stringify(corpo),
  });
  if (!r.ok || !r.body) {
    const erro = await r.json().catch(() => ({}));
    throw new Error(erro.error || `O agente falhou (${r.status}).`);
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
  // Conversa do chat da Home: histórico completo (termina numa fala do usuário) e contexto opcional da agência.
  chat: (mensagens: MensagemChat[], op: OpcoesSample & { contexto?: string } = {}) => enviarAoAgente({ mensagens, contexto: op.contexto || "" }, op),
};

/* ---------------- user ---------------- */

const user = {
  async id() {
    return (await pronto).user.id;
  },
  async isOwner() {
    await pronto;
    return eu.papel === "dono";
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
  async equipe() {
    await pronto;
    if (eu.papel === "dono") await painelEquipe(() => {});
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

/* ---------------- imagens com IA e arquivos ---------------- */

type OpcoesImagem = { prompt: string; formato: "quadrado" | "vertical"; n?: number; referencia?: string };

const imagem = {
  // Devolve as imagens como data URLs prontas para <img>.
  async gerar(op: OpcoesImagem): Promise<string[]> {
    await pronto;
    const r = await fetch("/api/imagem", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` },
      body: JSON.stringify(op),
    });
    const j = (await r.json().catch(() => ({}))) as { imagens?: string[]; error?: string };
    if (!r.ok || !j.imagens) throw new Error(j.error || "Não consegui gerar a imagem. Tente de novo.");
    return j.imagens.map((b) => `data:image/jpeg;base64,${b}`);
  },
};

const storage = {
  async enviar(caminho: string, blob: Blob): Promise<void> {
    await pronto;
    const { error } = await supabase.storage.from("imagens").upload(caminho, blob, { contentType: blob.type || "image/jpeg" });
    if (error) throw new Error("Não consegui salvar a imagem.");
  },
  async url(caminho: string): Promise<string> {
    await pronto;
    const { data, error } = await supabase.storage.from("imagens").createSignedUrl(caminho, 3600);
    if (error || !data) throw new Error("Não consegui abrir a imagem.");
    return data.signedUrl;
  },
  async apagar(caminho: string): Promise<void> {
    await pronto;
    const { error } = await supabase.storage.from("imagens").remove([caminho]);
    if (error) throw new Error("Não consegui excluir a imagem.");
  },
};

/* ---------------- Canva de cada usuário ---------------- */
// Login do Canva com PKCE: o verificador fica no sessionStorage até a volta em /canva-retorno.html.
const b64url = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function canvaApi(corpo: Record<string, unknown>) {
  await pronto;
  const r = await fetch("/api/canva", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${await token()}` }, body: JSON.stringify(corpo) });
  const j = (await r.json().catch(() => ({}))) as Record<string, any>;
  if (!r.ok) throw new Error(j.error || "O Canva não respondeu.");
  return j;
}
const canvaCap = {
  status: () => canvaApi({ acao: "status" }) as Promise<{ conectado: boolean; configurado: boolean }>,
  async conectar(): Promise<void> {
    const cfg = (await (await fetch("/api/canva")).json()) as { clientId: string; escopos: string };
    if (!cfg.clientId) throw new Error("O Canva ainda não foi configurado na MARKOO (falta o CANVA_CLIENT_ID na Vercel).");
    const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
    const estado = b64url(crypto.getRandomValues(new Uint8Array(16)));
    const desafio = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    const redirectUri = `${location.origin}/canva-retorno.html`;
    sessionStorage.setItem("markoo.canva", JSON.stringify({ verifier, estado, redirectUri, volta: location.href }));
    const q = new URLSearchParams({ response_type: "code", client_id: cfg.clientId, scope: cfg.escopos, code_challenge: desafio, code_challenge_method: "S256", state: estado, redirect_uri: redirectUri });
    location.href = `https://www.canva.com/api/oauth/authorize?${q}`;
  },
  // Chamado pela página quando volta do Canva com ?canva_code=...&canva_state=...
  async concluir(code: string, estado: string): Promise<boolean> {
    const s = JSON.parse(sessionStorage.getItem("markoo.canva") || "null");
    sessionStorage.removeItem("markoo.canva");
    if (!s || s.estado !== estado) throw new Error("O login do Canva não confere. Tente conectar de novo.");
    await canvaApi({ acao: "trocar", code, verifier: s.verifier, redirectUri: s.redirectUri });
    return true;
  },
  desconectar: () => canvaApi({ acao: "desconectar" }),
  async enviar(blob: Blob, titulo: string, largura: number, altura: number): Promise<{ designId: string; editUrl: string }> {
    const imagem = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(blob); });
    return canvaApi({ acao: "enviar", imagem, titulo, largura, altura }) as Promise<{ designId: string; editUrl: string }>;
  },
};

/* ---------------- window.claude ---------------- */

const capacidades: Record<string, unknown> = { db, sample, user, downloads, imagem, storage, canva: canvaCap };

(window as unknown as { claude: unknown }).claude = {
  async use(nome: string) {
    if (nome === "downloads") return downloads;
    if (!(nome in capacidades)) throw new Error(`"${nome}" ainda não está disponível no MARKOO.`);
    await pronto;
    return capacidades[nome];
  },
};
