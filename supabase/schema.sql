-- Banco do MARKOO: uma tabela de documentos com caminhos no estilo da página
-- (ex.: "planos/abc", "empresas/x/cronogramas/y"). Rode uma vez no SQL Editor do Supabase.

create table if not exists public.docs (
  path       text primary key,
  parent     text not null,
  data       jsonb not null,
  updated_at timestamptz not null default now()
);

create index if not exists docs_parent_idx on public.docs (parent);

-- Só quem fez login (contas criadas por você no Supabase) lê e escreve.
alter table public.docs enable row level security;

drop policy if exists "agencia le" on public.docs;
create policy "agencia le" on public.docs for select to authenticated using (true);

drop policy if exists "agencia escreve" on public.docs;
create policy "agencia escreve" on public.docs for insert to authenticated with check (true);

drop policy if exists "agencia altera" on public.docs;
create policy "agencia altera" on public.docs for update to authenticated using (true) with check (true);

drop policy if exists "agencia apaga" on public.docs;
create policy "agencia apaga" on public.docs for delete to authenticated using (true);

-- Atualização em tempo real entre gestores.
alter table public.docs replica identity full;
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null;
end $$;
