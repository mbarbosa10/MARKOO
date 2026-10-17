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

-- Conexão de cada usuário com o Meta Ads (token do Facebook Login). Só o próprio usuário lê e altera.
create table if not exists public.meta_conexoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  meta_user_id text not null,
  meta_nome text,
  token text not null,
  expira_em timestamptz,
  atualizado_em timestamptz not null default now()
);
alter table public.meta_conexoes enable row level security;
create policy "meta propria: ver" on public.meta_conexoes for select to authenticated using (user_id = (select auth.uid()));
create policy "meta propria: criar" on public.meta_conexoes for insert to authenticated with check (user_id = (select auth.uid()));
create policy "meta propria: alterar" on public.meta_conexoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "meta propria: apagar" on public.meta_conexoes for delete to authenticated using (user_id = (select auth.uid()));
