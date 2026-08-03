-- =========================================================================
-- MIGRATION: Create audit_logs table
-- Schema: audit_id (uuid PK), user_id (uuid FK), user_role (varchar),
--          action (audit_action enum), table_name (varchar),
--          record_id (uuid), resource_name (text), description (text),
--          created_at (timestamptz)
-- =========================================================================

-- Create enum type for audit actions
do $$ begin
  create type audit_action as enum (
    'LOGIN', 'LOGOUT', 'create', 'update', 'delete', 'approve', 'reject', 'upload', 'comment'
  );
exception
  when duplicate_object then null;
end $$;

-- Create extension for uuid generation
create extension if not exists "uuid-ossp";

-- ── 1. Create audit_logs table ──────────────────────────────────────────
create table if not exists public.audit_logs (
  audit_id uuid not null default uuid_generate_v4() primary key,
  user_id uuid references auth.users(id) on delete set null,
  user_role varchar,
  action audit_action not null,
  table_name varchar not null,
  record_id uuid,
  resource_name text,
  description text not null,
  created_at timestamptz not null default timezone('Asia/Phnom_Penh', now())
);

-- Indexes for faster queries
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs(action);
create index if not exists idx_audit_logs_table_name on public.audit_logs(table_name);
create index if not exists idx_audit_logs_user_id on public.audit_logs(user_id);

-- Enable Row Level Security
alter table if exists public.audit_logs enable row level security;

-- RLS: Allow all authenticated users to read and insert audit logs
drop policy if exists "authenticated can read audit logs" on public.audit_logs;
create policy "authenticated can read audit logs"
on public.audit_logs
for select
to authenticated
using (true);

drop policy if exists "authenticated can insert audit logs" on public.audit_logs;
create policy "authenticated can insert audit logs"
on public.audit_logs
for insert
to authenticated
with check (true);

-- =========================================================================
-- 2. FUNCTION: create_audit_log()
-- Called by database triggers to automatically log INSERT/UPDATE/DELETE
-- =========================================================================
create or replace function public.create_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_user_role text;
  v_action audit_action;
  v_resource_name text;
  v_record_id uuid;
  v_description text;
begin
  -- Get the current authenticated user ID
  v_user_id := auth.uid();

  -- Look up user role from public.users
  select u.role into v_user_role
  from public.users u
  where u.user_id = v_user_id;

  -- Default role if not found
  if v_user_role is null then
    v_user_role := 'User';
  end if;

  -- Determine action and build description based on TG_OP and table
  if tg_table_name = 'projects' then
    if tg_op = 'INSERT' then
      v_action := 'create';
      v_resource_name := new.project_name;
      v_record_id := new.project_id;
      v_description := 'Created project "' || new.project_name || '"';
    elsif tg_op = 'UPDATE' then
      v_action := 'update';
      v_resource_name := new.project_name;
      v_record_id := new.project_id;

      -- Check if status changed to derive a more specific action
      if old.status is distinct from new.status then
        if new.status = 'Approved' then
          v_action := 'approve';
          v_description := 'Approved project "' || new.project_name || '"';
        else
          v_description := 'Updated project "' || new.project_name || '" status to ' || new.status;
        end if;
      else
        v_description := 'Updated project "' || new.project_name || '"';
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'delete';
      v_resource_name := old.project_name;
      v_record_id := old.project_id;
      v_description := 'Deleted project "' || old.project_name || '"';
    end if;

  elsif tg_table_name = 'assets' then
    if tg_op = 'INSERT' then
      v_action := 'upload';
      v_resource_name := new.asset_name;
      v_record_id := new.asset_id;
      v_description := 'Uploaded asset "' || new.asset_name || '"';
    elsif tg_op = 'UPDATE' then
      v_resource_name := new.asset_name;
      v_record_id := new.asset_id;

      -- Check if status changed
      if old.status is distinct from new.status then
        if new.status = 'Approved' then
          v_action := 'approve';
          v_description := 'Approved asset "' || new.asset_name || '"';
        elsif new.status = 'Revision' then
          v_action := 'reject';
          v_description := 'Requested revision for asset "' || new.asset_name || '"';
        else
          v_action := 'update';
          v_description := 'Updated asset "' || new.asset_name || '" status to ' || new.status;
        end if;
      else
        v_action := 'update';
        v_description := 'Updated asset "' || new.asset_name || '"';
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'delete';
      v_resource_name := old.asset_name;
      v_record_id := old.asset_id;
      v_description := 'Deleted asset "' || old.asset_name || '"';
    end if;

  elsif tg_table_name = 'asset_versions' then
    if tg_op = 'INSERT' then
      v_action := 'upload';
      -- Get asset name from parent asset
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = new.asset_id;
      v_record_id := new.asset_id;
      v_description := 'Uploaded new version for asset "' || coalesce(v_resource_name, 'unknown') || '"';
    elsif tg_op = 'DELETE' then
      v_action := 'delete';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = old.asset_id;
      v_record_id := old.asset_id;
      v_description := 'Deleted version of asset "' || coalesce(v_resource_name, 'unknown') || '"';
    else
      return null;
    end if;

  elsif tg_table_name = 'comments' then
    if tg_op = 'INSERT' then
      v_action := 'comment';
      -- Get asset name for the comment context
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = new.asset_id;
      v_record_id := new.asset_id;
      v_description := 'Commented on asset "' || coalesce(v_resource_name, 'unknown') || '"';
    elsif tg_op = 'DELETE' then
      v_action := 'comment';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = old.asset_id;
      v_record_id := old.asset_id;
      v_description := 'Deleted comment on asset "' || coalesce(v_resource_name, 'unknown') || '"';
    else
      return null;
    end if;

  else
    -- For any other table, use generic values
    if tg_op = 'INSERT' then
      v_action := 'create';
      v_description := 'Created ' || tg_table_name || ' record';
    elsif tg_op = 'UPDATE' then
      v_action := 'update';
      v_description := 'Updated ' || tg_table_name || ' record';
    elsif tg_op = 'DELETE' then
      v_action := 'delete';
      v_description := 'Deleted ' || tg_table_name || ' record';
    end if;
    v_resource_name := null;
    v_record_id := null;
  end if;

  -- Insert the audit log entry using the new schema columns
  insert into public.audit_logs (
    user_id, user_role,
    action, table_name, record_id, resource_name, description, created_at
  ) values (
    v_user_id,
    v_user_role,
    v_action,
    tg_table_name,
    v_record_id,
    v_resource_name,
    v_description,
    timezone('Asia/Phnom_Penh', now())
  );

  return null; -- For AFTER triggers, return value is ignored
end;
$$;


-- =========================================================================
-- 3. DATABASE TRIGGERS
-- Automatically log INSERT, UPDATE, DELETE on key tables
-- =========================================================================

-- Projects
drop trigger if exists projects_audit_trigger on public.projects;
create trigger projects_audit_trigger
after insert or update or delete
on public.projects
for each row
execute function public.create_audit_log();

-- Assets
drop trigger if exists assets_audit_trigger on public.assets;
create trigger assets_audit_trigger
after insert or update or delete
on public.assets
for each row
execute function public.create_audit_log();

-- Asset Versions
drop trigger if exists asset_versions_audit_trigger on public.asset_versions;
create trigger asset_versions_audit_trigger
after insert or delete
on public.asset_versions
for each row
execute function public.create_audit_log();

-- Comments
drop trigger if exists comments_audit_trigger on public.comments;
create trigger comments_audit_trigger
after insert or delete
on public.comments
for each row
execute function public.create_audit_log();
