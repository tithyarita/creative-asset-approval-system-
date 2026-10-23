-- =========================================================================
-- MIGRATION: Enable Realtime on Core Tables
-- Enables PostgreSQL logical replication on:
-- 1. public.comments
-- 2. public.asset_versions
-- 3. public.project_tasks
-- 4. public.system_settings
-- 5. public.user_personal_notes
-- 6. public.users
-- =========================================================================

-- 1. Ensure supabase_realtime publication exists
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- 2. Set REPLICA IDENTITY FULL to ensure entire rows are emitted on updates/deletes
alter table if exists public.comments replica identity full;
alter table if exists public.asset_versions replica identity full;
alter table if exists public.project_tasks replica identity full;
alter table if exists public.system_settings replica identity full;
alter table if exists public.user_personal_notes replica identity full;
alter table if exists public.users replica identity full;

-- 3. Idempotently add each table to supabase_realtime publication
do $$
begin
  -- 1) comments
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'comments') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comments') then
    alter publication supabase_realtime add table public.comments;
  end if;

  -- 2) asset_versions
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'asset_versions') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'asset_versions') then
    alter publication supabase_realtime add table public.asset_versions;
  end if;

  -- 3) project_tasks
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'project_tasks') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'project_tasks') then
    alter publication supabase_realtime add table public.project_tasks;
  end if;

  -- 4) system_settings
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'system_settings') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'system_settings') then
    alter publication supabase_realtime add table public.system_settings;
  end if;

  -- 5) user_personal_notes
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'user_personal_notes') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_personal_notes') then
    alter publication supabase_realtime add table public.user_personal_notes;
  end if;

  -- 6) users
  if exists (select 1 from pg_tables where schemaname = 'public' and tablename = 'users') and
     not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'users') then
    alter publication supabase_realtime add table public.users;
  end if;
end $$;
