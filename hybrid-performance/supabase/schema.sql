-- HYBRID PERFORMANCE — esquema Supabase (PostgreSQL)
-- Execute no SQL Editor do seu projeto Supabase.
-- Armazena todos os registros do app como documentos JSON versionados por usuário,
-- protegidos por Row Level Security (cada usuário só enxerga as próprias linhas).

create table if not exists public.records (
  id          text        not null,
  user_id     uuid        not null references auth.users(id) on delete cascade default auth.uid(),
  tbl         text        not null,
  data        jsonb,
  deleted     boolean     not null default false,
  updated_at  bigint      not null,           -- epoch ms vindo do app (last-write-wins)
  server_updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id)
);
create index if not exists records_user_server_updated on public.records (user_id, server_updated_at);

alter table public.records enable row level security;

drop policy if exists "records_select_own" on public.records;
drop policy if exists "records_insert_own" on public.records;
drop policy if exists "records_update_own" on public.records;
drop policy if exists "records_delete_own" on public.records;
create policy "records_select_own" on public.records for select using (auth.uid() = user_id);
create policy "records_insert_own" on public.records for insert with check (auth.uid() = user_id);
create policy "records_update_own" on public.records for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "records_delete_own" on public.records for delete using (auth.uid() = user_id);

-- Atualiza server_updated_at a cada upsert (usado para o "pull" incremental)
create or replace function public.touch_server_updated_at() returns trigger language plpgsql as $$
begin new.server_updated_at = now(); return new; end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
for each row execute function public.touch_server_updated_at();

-- Armazenamento PRIVADO para fotos de evolução: bucket "photos", pasta = id do usuário
insert into storage.buckets (id, name, public) values ('photos', 'photos', false)
on conflict (id) do nothing;

drop policy if exists "photos_own_select" on storage.objects;
drop policy if exists "photos_own_insert" on storage.objects;
drop policy if exists "photos_own_update" on storage.objects;
drop policy if exists "photos_own_delete" on storage.objects;
create policy "photos_own_select" on storage.objects for select using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos_own_insert" on storage.objects for insert with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos_own_update" on storage.objects for update using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos_own_delete" on storage.objects for delete using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
