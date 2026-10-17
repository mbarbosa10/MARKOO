// Ponte do MARKOO com o Meta Ads: recebe a ação (mesmos nomes do conector ADS) e a executa na Graph API
// com o token que o próprio usuário conectou. Tudo o que cria nasce PAUSADO; publicar é uma ação à parte.
import { clienteDoUsuario, usuarioDoPedido } from "./_auth.js";
import { ErroMeta, graph } from "./_meta.js";

type Args = Record<string, any>;
type Ferramenta = (a: Args, token: string) => Promise<unknown>;

const json = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);
const https = (u?: string) => (u && !/^https?:\/\//i.test(u) ? `https://${u}` : u);
const act = (id: string) => `act_${String(id).replace(/^act_/, "")}`;
const limite = (a: Args, padrao = 50) => Math.min(Number(a.limit) || padrao, 500);
const pagina = (r: Record<string, any>) => ({ next_cursor: r.paging?.next ? (r.paging.cursors?.after ?? null) : null });
const MSG_CTA: Record<string, string> = { WHATSAPP_MESSAGE: "https://api.whatsapp.com/send", MESSAGE_PAGE: "https://m.me/" };

function copiar(de: Args, campos: Record<string, string>) {
  const out: Args = {};
  for (const [origem, destino] of Object.entries(campos)) if (de[origem] !== undefined) out[destino] = de[origem];
  return out;
}

const ferramentas: Record<string, Ferramenta> = {
  async ads_get_ad_accounts(a, t) {
    const r = await graph("me/adaccounts", t, {
      params: { fields: "account_id,name,account_status,currency,funding_source,min_daily_budget,business{id,name}", limit: limite(a), after: a.cursor },
    });
    return {
      ad_accounts: (r.data || []).map((x: any) => ({
        ad_account_id: String(x.account_id),
        ad_account_name: x.name,
        business_id: x.business?.id ?? "",
        business_name: x.business?.name ?? "",
        is_ads_mcp_enabled: true,
        is_queryable: true,
        currency: x.currency,
        account_status: x.account_status === 1 ? "ACTIVE" : String(x.account_status),
        has_payment_method: !!x.funding_source,
        min_daily_budget_cents: x.min_daily_budget,
      })),
      ...pagina(r),
    };
  },

  async ads_get_ad_account_pages(a, t) {
    const r = await graph(`${act(a.ad_account_id)}/promote_pages`, t, { params: { fields: "id,name", limit: limite(a), after: a.cursor } });
    return { pages: (r.data || []).map((x: any) => ({ page_id: String(x.id), page_name: x.name, leadgen_tos_accepted: false })), ...pagina(r) };
  },

  async ads_get_ig_accounts(a, t) {
    const r = await graph(`${act(a.ad_account_id)}/instagram_accounts`, t, { params: { fields: "id,username,profile_pic", limit: limite(a, 25), after: a.cursor } });
    return {
      ig_accounts: (r.data || []).map((x: any) => ({ id: String(x.id), username: x.username, profile_picture_url: x.profile_pic })),
      ...pagina(r),
    };
  },

  async ads_get_ig_media(a, t) {
    const r = await graph(`${a.ig_account_id}/media`, t, {
      params: { fields: "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,like_count,comments_count", limit: limite(a, 25), after: a.cursor },
    });
    return { ig_media: (r.data || []).map((x: any) => ({ ...x, media_url: x.media_url || x.thumbnail_url })), ...pagina(r) };
  },

  async ads_get_ad_images(a, t) {
    const hashes = a.hashes as string[] | undefined;
    const r = await graph(`${act(a.ad_account_id)}/adimages`, t, {
      params: hashes?.length
        ? { hashes, fields: (a.fields || ["hash", "name", "url_128", "width", "height", "status", "url"]).join(",") }
        : { fields: "hash,name", limit: limite(a, 25), after: a.cursor },
    });
    return { ad_images: r.data || [], ...pagina(r) };
  },

  async ads_get_ad_videos(a, t) {
    const ids = a.video_ids as string[] | undefined;
    const campos = (a.fields || ["id", "title", "picture", "status", "length", "permalink_url"]).join(",");
    if (ids?.length) {
      const r = await graph("", t, { params: { ids: ids.join(","), fields: campos } });
      return { ad_videos: Object.values(r).map((x: any) => ({ ...x, status: x.status?.video_status ?? x.status })) };
    }
    const r = await graph(`${act(a.ad_account_id)}/advideos`, t, { params: { fields: "id,title", limit: limite(a, 25), after: a.cursor } });
    return { ad_videos: r.data || [], ...pagina(r) };
  },

  async ads_get_ad_entities(a, t) {
    const nivel: string = a.level === "ad_set" ? "adset" : a.level || "campaign";
    if (a.object_state === "draft") return rascunho(a, t);
    if (a.object_ids?.length) {
      const campos = (a.fields?.length ? a.fields : ["id", "name"]).filter((f: string) => !/^(amount_spent|impressions|reach|clicks|ctr|cpc|cpm|spend)$/.test(f)).join(",");
      const r = await graph("", t, { params: { ids: a.object_ids.join(","), fields: campos || "id,name" } });
      return { ad_entities: Object.values(r) };
    }
    const rota = { campaign: "campaigns", adset: "adsets", ad: "ads" }[nivel as "campaign"] ?? "campaigns";
    const campos = (a.fields?.length ? a.fields : ["id", "name"]).filter((f: string) => ["id", "name", "targeting", "effective_status", "status", "objective", "daily_budget", "lifetime_budget"].includes(f));
    const r = await graph(`${act(a.ad_account_id)}/${rota}`, t, { params: { fields: campos.join(",") || "id,name", limit: limite(a), after: a.cursor } });
    return { ad_entities: r.data || [], pagination: pagina(r) };
  },

  async ads_create_campaign(a, t) {
    const p: Args = {
      name: a.campaign_name,
      objective: a.objective,
      buying_type: a.buying_type || "AUCTION",
      special_ad_categories: a.special_ad_categories ?? "[]",
      status: "PAUSED",
      ...copiar(a, {
        campaign_daily_budget: "daily_budget",
        campaign_lifetime_budget: "lifetime_budget",
        campaign_bid_strategy: "bid_strategy",
        campaign_spend_cap: "spend_cap",
        campaign_start_time: "start_time",
        campaign_stop_time: "stop_time",
        special_ad_category_country: "special_ad_category_country",
        promoted_object: "promoted_object",
        adlabels: "adlabels",
      }),
    };
    if (p.daily_budget === undefined && p.lifetime_budget === undefined) p.is_adset_budget_sharing_enabled = false;
    const r = await graph(`${act(a.ad_account_id)}/campaigns`, t, { method: "POST", params: p });
    return { campaign_id: r.id, id: r.id, status: "PAUSED" };
  },

  async ads_create_ad_set(a, t) {
    const alvo = json(a.targeting) as Args;
    if (alvo.targeting_automation === undefined) alvo.targeting_automation = { advantage_audience: 1 };
    const p: Args = {
      name: a.ad_set_name,
      campaign_id: a.campaign_id,
      billing_event: a.billing_event,
      optimization_goal: a.optimization_goal,
      targeting: alvo,
      status: "PAUSED",
      ...copiar(a, {
        daily_budget: "daily_budget",
        lifetime_budget: "lifetime_budget",
        bid_amount: "bid_amount",
        bid_strategy: "bid_strategy",
        bid_constraints: "bid_constraints",
        start_time: "start_time",
        end_time: "end_time",
        destination_type: "destination_type",
        promoted_object: "promoted_object",
        attribution_spec: "attribution_spec",
        is_dynamic_creative: "is_dynamic_creative",
        dsa_beneficiary: "dsa_beneficiary",
        dsa_payor: "dsa_payor",
        frequency_control_specs: "frequency_control_specs",
        adset_schedule: "adset_schedule",
        pacing_type: "pacing_type",
      }),
    };
    const r = await graph(`${act(a.ad_account_id)}/adsets`, t, { method: "POST", params: p });
    return { ad_set_id: r.id, id: r.id, status: "PAUSED" };
  },

  async ads_create_creative(a, t) {
    for (const k of ["cards", "multi_media", "placement_customizations", "placement_videos", "product_set_id", "facebook_partnership_ad", "instagram_partnership_ad"]) {
      if (a[k]) throw new ErroMeta("tool_error", JSON.stringify({ error_user_msg: "este formato de criativo ainda não é suportado no MARKOO." }));
    }
    const cta = a.call_to_action_type as string | undefined;
    const link = https(a.link_url) ?? (cta ? MSG_CTA[cta] : undefined);
    const botao = cta && cta !== "NO_BUTTON" ? { type: cta, ...(link ? { value: { link } } : {}) } : undefined;
    const criativo: Args = { name: a.name };
    if (a.object_story_id) criativo.object_story_id = a.object_story_id;
    else if (a.video_id) {
      criativo.object_story_spec = {
        page_id: a.page_id,
        video_data: {
          video_id: a.video_id,
          image_hash: a.image_hash,
          image_url: a.image_url,
          message: a.message,
          title: a.headline,
          link_description: a.description,
          call_to_action: botao ?? (link ? { type: "LEARN_MORE", value: { link } } : undefined),
        },
      };
    } else {
      criativo.object_story_spec = {
        page_id: a.page_id,
        link_data: { link, message: a.message, name: a.headline, description: a.description, image_hash: a.image_hash, picture: a.image_url, call_to_action: botao, caption: a.display_link },
      };
    }
    if (a.instagram_user_id) criativo.instagram_user_id = a.instagram_user_id;
    if (a.degrees_of_freedom_spec) criativo.degrees_of_freedom_spec = json(a.degrees_of_freedom_spec);
    const r = await graph(`${act(a.ad_account_id)}/adcreatives`, t, { method: "POST", params: limpar(criativo) });
    return { creative_id: r.id, id: r.id };
  },

  async ads_create_ad(a, t) {
    const c = a.creative ? (json(a.creative) as Args) : undefined;
    if (!c) throw new ErroMeta("tool_error", JSON.stringify({ error_user_msg: "o anúncio precisa de um criativo." }));
    const r = await graph(`${act(a.ad_account_id)}/ads`, t, { method: "POST", params: { name: a.ad_name, adset_id: a.ad_set_id, creative: c, status: "PAUSED", tracking_specs: a.tracking_specs ? json(a.tracking_specs) : undefined } });
    return { ad_id: r.id, id: r.id, status: "PAUSED" };
  },

  async ads_creative_upload_media(a, t) {
    if (a.upload_source !== "URL") throw new ErroMeta("tool_error", JSON.stringify({ error_user_msg: "envio de arquivo do computador não é suportado; use um link público." }));
    if (a.media_type === "VIDEO") {
      const r = await graph(`${act(a.ad_account_id)}/advideos`, t, { method: "POST", params: { file_url: a.media_url, title: a.name } });
      return { result_kind: "URL_VIDEO", video_id: r.id, id: r.id, status: "processing" };
    }
    const arquivo = await fetch(a.media_url);
    if (!arquivo.ok) throw new ErroMeta("tool_error", JSON.stringify({ error_user_msg: "não consegui baixar a imagem do link." }));
    const bytes = Buffer.from(await arquivo.arrayBuffer()).toString("base64");
    const r = await graph(`${act(a.ad_account_id)}/adimages`, t, { method: "POST", params: { bytes, name: a.name } });
    const img = Object.values(r.images || {})[0] as any;
    return { result_kind: "URL_IMAGE", hash: img?.hash, url: img?.url };
  },

  async ads_activate_entity(a, t) {
    const ids: string[] = a.object_ids?.length ? a.object_ids : [a.entity_id];
    const publicados: string[] = [];
    // Pai primeiro: campanha, depois conjuntos e anúncios, para nenhum filho ficar ativo sob pai pausado.
    for (const id of [a.entity_id, ...ids.filter((x) => x !== a.entity_id)]) {
      await graph(id, t, { method: "POST", params: { status: "ACTIVE" } });
      publicados.push(id);
    }
    return { status: "ACTIVE", publicados };
  },

  async ads_update_entity(a, t) {
    const r = await graph(a.entity_id, t, { method: "POST", params: json(a.fields) as Args });
    return { success: !!r.success, is_draft: false, entity_id: a.entity_id };
  },
};

function limpar(o: Args): Args {
  const out: Args = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === "") continue;
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? limpar(v) : v;
  }
  return out;
}

// O que o conector chama de "rascunho" aqui são os objetos criados pausados: devolve a campanha e tudo o que está sob ela.
async function rascunho(a: Args, t: string) {
  const objetos: Args[] = [];
  for (const id of a.object_ids || []) {
    const n = await graph(id, t, { params: { fields: "id,name,effective_status,status" } });
    objetos.push({ ad_object_id: n.id, name: n.name, effective_status: n.effective_status, status: n.status });
    for (const rota of ["adsets", "ads"]) {
      const f = await graph(`${id}/${rota}`, t, { params: { fields: "id,name,effective_status", limit: 200 } }).catch(() => ({ data: [] as any[] }));
      for (const x of f.data || []) objetos.push({ ad_object_id: x.id, name: x.name, effective_status: x.effective_status });
    }
  }
  return { ad_drafts: objetos };
}

export async function POST(request: Request): Promise<Response> {
  const usuario = await usuarioDoPedido(request);
  const supabase = clienteDoUsuario(request);
  if (!usuario || !supabase) return Response.json({ error: { code: "needs_reauth", message: "Faça login de novo." } }, { status: 401 });

  let corpo: { tool?: unknown; args?: unknown };
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ error: { code: "tool_error", message: "Pedido inválido." } }, { status: 400 });
  }
  const nome = typeof corpo.tool === "string" ? corpo.tool : "";
  const acao = ferramentas[nome];
  if (!acao) return Response.json({ error: { code: "not_in_manifest", message: `Ação desconhecida: ${nome}` } }, { status: 400 });

  const { data } = await supabase.from("meta_conexoes").select("token").eq("user_id", usuario.id).maybeSingle();
  if (!data?.token) return Response.json({ error: { code: "server_not_connected", message: "Meta Ads não conectado." } }, { status: 409 });

  try {
    const payload = await acao((corpo.args ?? {}) as Args, data.token);
    return Response.json({ payload }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ErroMeta) return Response.json({ error: { code: e.code, message: e.message } }, { status: e.code === "needs_reauth" ? 401 : 502 });
    console.error(e);
    return Response.json({ error: { code: "upstream_error", message: "Falha ao falar com o Meta." } }, { status: 502 });
  }
}
