-- Banco do MARKOO. Rode uma vez no SQL Editor do Supabase (já aplicado no projeto "markoo").
--
-- docs: documentos com caminhos no estilo da página ("planos/abc", "empresas/x/cronogramas/y").
-- membros: quem criou conta. O primeiro cadastro vira dono e entra aprovado; os seguintes
-- ficam aguardando a aprovação de um dono dentro do app. Só membros aprovados leem e escrevem.

create table if not exists public.docs (
  path       text primary key,
  parent     text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists docs_parent_idx on public.docs (parent);
alter table public.docs enable row level security;
alter table public.docs replica identity full;
alter publication supabase_realtime add table public.docs;

create table if not exists public.membros (
  id        bigint generated always as identity unique,
  user_id   uuid primary key references auth.users(id) on delete cascade,
  email     text not null,
  nome      text not null,
  whatsapp  text,
  papel     text not null default 'membro' check (papel in ('dono', 'membro')),
  aprovado  boolean not null default false,
  criado_em timestamptz not null default now()
);
alter table public.membros enable row level security;

create or replace function public.eh_membro() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros where user_id = auth.uid() and aprovado) $$;

create or replace function public.eh_dono() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.membros where user_id = auth.uid() and aprovado and papel = 'dono') $$;

revoke execute on function public.eh_membro() from public, anon;
revoke execute on function public.eh_dono() from public, anon;
grant execute on function public.eh_membro() to authenticated;
grant execute on function public.eh_dono() to authenticated;

create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare primeiro boolean;
begin
  perform pg_advisory_xact_lock(7001);
  primeiro := not exists (select 1 from public.membros);
  insert into public.membros (user_id, email, nome, whatsapp, papel, aprovado)
  values (new.id, coalesce(new.email, ''),
          coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1)),
          nullif(new.raw_user_meta_data ->> 'whatsapp', ''),
          case when primeiro then 'dono' else 'membro' end, primeiro);
  return new;
end $$;
revoke execute on function public.novo_usuario() from public, anon, authenticated;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

create policy "ver proprio ou dono ve todos" on public.membros for select to authenticated
  using (user_id = auth.uid() or public.eh_dono());
create policy "dono altera membros" on public.membros for update to authenticated
  using (public.eh_dono() and user_id <> auth.uid()) with check (public.eh_dono() and user_id <> auth.uid());

create policy "membro le" on public.docs for select to authenticated using (public.eh_membro());
create policy "membro escreve" on public.docs for insert to authenticated with check (public.eh_membro());
create policy "membro altera" on public.docs for update to authenticated using (public.eh_membro()) with check (public.eh_membro());
create policy "membro apaga" on public.docs for delete to authenticated using (public.eh_membro());

-- Imagens geradas com IA (Social Mídia → Imagens IA): arquivos no bucket privado "imagens", só para membros aprovados.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('imagens', 'imagens', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
create policy "imagens: membro le" on storage.objects for select to authenticated using (bucket_id = 'imagens' and public.eh_membro());
create policy "imagens: membro envia" on storage.objects for insert to authenticated with check (bucket_id = 'imagens' and public.eh_membro());
create policy "imagens: membro apaga" on storage.objects for delete to authenticated using (bucket_id = 'imagens' and public.eh_membro());

-- Canva de cada usuário (2026-12-02): tokens do login do Canva. Só o próprio usuário vê e altera a linha dele.
create table if not exists public.canva_contas (
  user_id       uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  access_token  text not null,
  refresh_token text not null,
  expira_em     timestamptz not null,
  escopo        text,
  atualizado_em timestamptz not null default now()
);
alter table public.canva_contas enable row level security;
create policy "canva: dono le" on public.canva_contas for select to authenticated using (user_id = auth.uid());
create policy "canva: dono cria" on public.canva_contas for insert to authenticated with check (user_id = auth.uid());
create policy "canva: dono altera" on public.canva_contas for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "canva: dono apaga" on public.canva_contas for delete to authenticated using (user_id = auth.uid());
