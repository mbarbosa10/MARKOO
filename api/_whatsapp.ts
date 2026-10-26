// Lógica do WhatsApp sem dependência de rede: identifica quem mandou, transforma o áudio em briefing
// e salva o plano na conta da pessoa. As dependências (baixar áudio, transcrever, IA, banco, resposta)
// entram por parâmetro, para o webhook usar os serviços reais e os testes usarem simulações.
import { createHmac, timingSafeEqual } from "node:crypto";

export type Mensagem = { id: string; de: string; tipo: string; audioId?: string; texto?: string };
export type Briefing = Record<string, string>;
export type Membro = { user_id: string; nome: string; whatsapp: string | null };

export type Dependencias = {
  membros(): Promise<Membro[]>;
  jaProcessada(id: string): Promise<boolean>;
  marcarProcessada(id: string, dados: Record<string, unknown>): Promise<void>;
  baixarAudio(audioId: string): Promise<{ bytes: ArrayBuffer; tipo: string }>;
  transcrever(audio: { bytes: ArrayBuffer; tipo: string }): Promise<string>;
  extrairBriefing(fala: string): Promise<{ briefing: Briefing; faltando: string[]; resumo: string }>;
  salvarDoc(caminho: string, dados: Record<string, unknown>): Promise<void>;
  responder(para: string, texto: string): Promise<void>;
  agora(): string;
  novoId(): string;
};

// Campos do briefing que a página usa (mesmas chaves de CAMPOS em public/index.html).
export const CAMPOS_BRIEFING = [
  "cliente", "segmento", "descricao", "produto", "regiao", "destinos", "objetivoNegocio", "resultado",
  "publico", "acao", "materiais", "historico", "restricoes", "mensuracao", "orcamentoValor", "orcamentoTipo", "inicio", "fim",
] as const;

/** Assinatura que a Meta manda em x-hub-signature-256 (HMAC-SHA256 do corpo com o segredo do app). */
export function assinaturaValida(corpo: string, cabecalho: string | null, segredo: string): boolean {
  if (!cabecalho?.startsWith("sha256=")) return false;
  const esperado = createHmac("sha256", segredo).update(corpo).digest("hex");
  const recebido = cabecalho.slice(7);
  const a = Buffer.from(esperado);
  const b = Buffer.from(recebido);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Chave para comparar telefones brasileiros: DDD + últimos 8 dígitos (ignora 55 e o nono dígito). */
export function chaveTelefone(numero: string | null | undefined): string {
  let d = (numero || "").replace(/\D/g, "");
  if (d.startsWith("55") && d.length > 11) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
  return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : d;
}

export function extrairMensagens(corpo: unknown): Mensagem[] {
  const saida: Mensagem[] = [];
  const entradas = (corpo as { entry?: unknown[] } | null)?.entry;
  if (!Array.isArray(entradas)) return saida;
  for (const entrada of entradas) {
    for (const mudanca of ((entrada as { changes?: unknown[] }).changes as unknown[]) || []) {
      const msgs = ((mudanca as { value?: { messages?: unknown[] } }).value?.messages as Record<string, unknown>[]) || [];
      for (const m of msgs) {
        const id = String(m.id || "");
        const de = String(m.from || "");
        if (!id || !de) continue;
        const tipo = String(m.type || "");
        const audio = m.audio as { id?: string } | undefined;
        const texto = m.text as { body?: string } | undefined;
        saida.push({ id, de, tipo, audioId: audio?.id, texto: texto?.body });
      }
    }
  }
  return saida;
}

const AJUDA =
  "Oi! Mande um *áudio* contando a campanha que você quer (cliente, o que vai anunciar, região, orçamento, para onde levar a pessoa e o objetivo). Eu monto o briefing no MARKOO para você revisar e gerar o plano. Nada é publicado sem a sua aprovação.";

const ROTULOS: Record<string, string> = {
  cliente: "cliente", produto: "produto ou serviço", regiao: "região", orcamentoValor: "orçamento", destinos: "destino (site, WhatsApp…)",
  objetivoNegocio: "objetivo", acao: "ação esperada", publico: "público", inicio: "data de início",
};

function resumoParaWhatsApp(nome: string, b: Briefing, faltando: string[], resumo: string): string {
  const linhas = [`Recebi, ${nome.split(" ")[0] || "tudo certo"}! Entendi assim:`, "", resumo.trim()];
  const dados = [
    b.cliente && `• Cliente: ${b.cliente}`, b.produto && `• Anúncio: ${b.produto}`, b.regiao && `• Região: ${b.regiao}`,
    b.orcamentoValor && `• Orçamento: R$ ${b.orcamentoValor} (${b.orcamentoTipo === "diario" ? "por dia" : b.orcamentoTipo === "total" ? "total" : "por mês"})`,
    b.destinos && `• Destino: ${b.destinos}`, b.objetivoNegocio && `• Objetivo: ${b.objetivoNegocio}`,
  ].filter(Boolean);
  if (dados.length) linhas.push("", ...(dados as string[]));
  if (faltando.length) linhas.push("", `Faltou você dizer: ${faltando.map((f) => ROTULOS[f] || f).join(", ")}. O MARKOO vai perguntar isso na revisão.`);
  linhas.push("", "Salvei como rascunho em *Planos salvos* no MARKOO. Abra por lá para revisar, gerar o plano e aprovar. Nada foi publicado.");
  return linhas.join("\n");
}

/** Trata uma mensagem recebida. Devolve o que aconteceu, para log e teste. */
export async function processarMensagem(m: Mensagem, d: Dependencias): Promise<string> {
  if (await d.jaProcessada(m.id)) return "repetida";
  await d.marcarProcessada(m.id, { de: m.de, tipo: m.tipo, em: d.agora() });

  const chave = chaveTelefone(m.de);
  const membro = (await d.membros()).find((x) => x.whatsapp && chaveTelefone(x.whatsapp) === chave);
  if (!membro) {
    await d.responder(m.de, "Não encontrei este número no MARKOO. Cadastre o seu WhatsApp na sua conta (e peça a aprovação ao dono) para criar campanhas por aqui.");
    return "numero_desconhecido";
  }

  let fala = "";
  if (m.tipo === "audio" && m.audioId) {
    await d.responder(m.de, "Recebi o áudio, estou ouvindo e montando o briefing. Já te respondo.");
    try {
      fala = (await d.transcrever(await d.baixarAudio(m.audioId))).trim();
    } catch (e) {
      console.error("transcricao", e);
      await d.responder(m.de, "Não consegui ouvir esse áudio. Pode mandar de novo, ou escrever a campanha em texto?");
      return "erro_transcricao";
    }
  } else if (m.tipo === "text" && (m.texto || "").trim().length >= 60) {
    fala = (m.texto || "").trim();
  } else {
    await d.responder(m.de, AJUDA);
    return "ajuda";
  }
  if (fala.length < 15) {
    await d.responder(m.de, "Não entendi nada nesse áudio. Pode gravar de novo contando a campanha?");
    return "audio_vazio";
  }

  let extraido: Awaited<ReturnType<Dependencias["extrairBriefing"]>>;
  try {
    extraido = await d.extrairBriefing(fala);
  } catch (e) {
    console.error("briefing", e);
    await d.responder(m.de, "Ouvi o áudio, mas o agente não conseguiu montar o briefing agora. Tente de novo em alguns minutos.");
    return "erro_agente";
  }

  const briefing: Briefing = {};
  for (const k of CAMPOS_BRIEFING) briefing[k] = String(extraido.briefing[k] ?? "").trim();
  briefing.orcamentoTipo = ["diario", "mensal", "total"].includes(briefing.orcamentoTipo) ? briefing.orcamentoTipo : "mensal";
  if (!briefing.cliente) briefing.cliente = "Cliente (áudio do WhatsApp)";

  const id = "p" + d.novoId();
  const agora = d.agora();
  await d.salvarDoc(`planos/${id}`, {
    id, titulo: briefing.cliente, cliente: briefing.cliente, criadoEm: agora, atualizadoEm: agora, criadoPor: membro.user_id,
    status: "rascunho", versaoAtual: 0, briefing, aprovacao: null, alvo: null,
    origem: "whatsapp", transcricao: fala, whatsappDe: m.de,
  });
  await d.salvarDoc(`planos/${id}/eventos/${d.novoId()}`, {
    acao: "briefing recebido por áudio no WhatsApp", detalhe: fala.slice(0, 500), em: agora, por: membro.user_id,
  });
  await d.responder(m.de, resumoParaWhatsApp(membro.nome, briefing, extraido.faltando, extraido.resumo));
  return "plano_salvo";
}
