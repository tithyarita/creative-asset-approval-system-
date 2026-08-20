-- =========================================================================
-- MIGRATION: Recreate audit_logs table and trigger system
-- =========================================================================

-- Fix project status check constraint to allow 'Planning' status
alter table if exists public.projects drop constraint if exists projects_status_check;
alter table if exists public.projects add constraint projects_status_check check (status in ('Planning', 'Pending', 'In Progress', 'Completed', 'On Hold', 'Approved', 'Rejected'));

-- Safe enablement of Supabase Realtime for audited tables
do $$
begin
  begin
    alter publication supabase_realtime add table public.projects;
  exception when others then null;
  end;
  begin
    alter publication supabase_realtime add table public.assets;
  exception when others then null;
  end;
  begin
    alter publication supabase_realtime add table public.audit_logs;
  exception when others then null;
  end;
  begin
    alter publication supabase_realtime add table public.task_assignments;
  exception when others then null;
  end;
end;
$$;

-- ── 1. Drop existing triggers to avoid duplicates ────────────────────────
DROP TRIGGER IF EXISTS projects_audit_trigger ON public.projects;
DROP TRIGGER IF EXISTS assets_audit_trigger ON public.assets;
DROP TRIGGER IF EXISTS comments_audit_trigger ON public.comments;
DROP TRIGGER IF EXISTS asset_versions_audit_trigger ON public.asset_versions;
DROP TRIGGER IF EXISTS users_audit_trigger ON public.users;
DROP TRIGGER IF EXISTS project_tasks_audit_trigger ON public.project_tasks;
DROP TRIGGER IF EXISTS task_assignments_audit_trigger ON public.task_assignments;

-- Drop function and table/enum cascades
DROP FUNCTION IF EXISTS public.create_audit_log() CASCADE;
DROP TABLE IF EXISTS public.audit_logs CASCADE;
DROP TYPE IF EXISTS public.audit_action CASCADE;

-- ── 2. Create ENUM type for audit actions ────────────────────────────────
CREATE TYPE public.audit_action AS ENUM (
 'LOGIN',
 'LOGOUT',
 'CREATE',
 'UPDATE',
 'DELETE',
 'COMMENT',
 'APPROVE',
 'REJECT',
 'UPLOAD'
);

-- ── 3. Create audit_logs table ──────────────────────────────────────────
CREATE TABLE public.audit_logs (
  audit_id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(user_id) on delete set null,
  user_name text,
  user_role text,
  action public.audit_action,
  table_name text,
  record_id uuid,
  resource_name text,
  description text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz default now()
);

-- Create indexes for performance
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs(action);
create index if not exists idx_audit_logs_table_name on public.audit_logs(table_name);
create index if not exists idx_audit_logs_user_id on public.audit_logs(user_id);

-- Enable Row Level Security
alter table if exists public.audit_logs enable row level security;

-- RLS policies
create policy "authenticated can read audit logs"
on public.audit_logs
for select
to authenticated
using (true);

create policy "authenticated can insert audit logs"
on public.audit_logs
for insert
to authenticated
with check (true);

-- =========================================================================
-- 4. FUNCTION: create_audit_log()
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
  v_user_name text;
  v_action public.audit_action;
  v_resource_name text;
  v_record_id uuid;
  v_description text;
  v_old_data jsonb := null;
  v_new_data jsonb := null;
begin
  -- Get the current authenticated user ID (always the logged-in user)
  v_user_id := auth.uid();

  -- Bypass logging for background system / service role events
  if v_user_id is null then
    if tg_op = 'DELETE' then
      return old;
    else
      return new;
    end if;
  end if;

  -- Look up user role and name from public.users using auth.uid()
  select u.role, u.name into v_user_role, v_user_name
  from public.users u
  where u.user_id = v_user_id;

  -- Default values if not found
  if v_user_role is null then
    v_user_role := 'User';
  end if;
  if v_user_name is null then
    v_user_name := 'Guest';
  end if;

  -- Capture before/after values in old_data and new_data
  if tg_op = 'INSERT' then
    v_new_data := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_old_data := to_jsonb(old);
    v_new_data := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_old_data := to_jsonb(old);
  end if;

  -- Detect primary keys correctly to fix "record new has no field id"
  if tg_table_name = 'projects' then
    v_record_id := coalesce(new.project_id, old.project_id);
  elsif tg_table_name = 'assets' then
    v_record_id := coalesce(new.asset_id, old.asset_id);
  elsif tg_table_name = 'comments' then
    v_record_id := coalesce(new.comment_id, old.comment_id);
  elsif tg_table_name = 'asset_versions' then
    v_record_id := coalesce(new.version_id, old.version_id);
  elsif tg_table_name = 'users' then
    v_record_id := coalesce(new.user_id, old.user_id);
  elsif tg_table_name = 'project_tasks' then
    v_record_id := coalesce(new.task_id, old.task_id);
  elsif tg_table_name = 'task_assignments' then
    v_record_id := coalesce(new.assignment_id, old.assignment_id);
  else
    v_record_id := null;
  end if;

  -- Determine action and build description based on TG_OP and table name
  if tg_table_name = 'projects' then
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_resource_name := new.project_name;
      v_description := 'Created project ' || new.project_name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_resource_name := new.project_name;
      
      -- Skip logging if no relevant columns changed to avoid noise (e.g. redundant status sync calls)
      if old.status is not distinct from new.status and
         old.projects_file is not distinct from new.projects_file and
         old.creative_lead_id is not distinct from new.creative_lead_id and
         old.designer_name is not distinct from new.designer_name and
         old.manager_lead_name is not distinct from new.manager_lead_name then
        return null;
      end if;

      if old.status is distinct from new.status and new.status = 'Approved' then
        v_action := 'APPROVE';
        v_description := 'Approved project ' || new.project_name || ' by ' || v_user_name;
      else
        v_action := 'UPDATE';
        v_description := 'Updated project ' || new.project_name;

        -- Check assignments and append to description
        declare
          v_assignments text := '';
        begin
          -- Creative Lead assignment
          if (old.creative_lead_id is null and new.creative_lead_id is not null) or 
             (old.creative_lead_id is distinct from new.creative_lead_id and new.creative_lead_id is not null) then
            declare
              v_lead_name text;
            begin
              select name into v_lead_name from public.users where user_id = new.creative_lead_id;
              if v_lead_name is not null then
                v_assignments := v_assignments || ' and assigned Creative Lead ' || v_lead_name;
              end if;
            end;
          end if;

          -- Designer assignment
          if (old.designer_name is null and new.designer_name is not null) or 
             (old.designer_name is distinct from new.designer_name and new.designer_name is not null) then
            v_assignments := v_assignments || ' and assigned Designer ' || new.designer_name;
          end if;

          -- Account Service (manager_lead_name) assignment
          if (old.manager_lead_name is null and new.manager_lead_name is not null) or 
             (old.manager_lead_name is distinct from new.manager_lead_name and new.manager_lead_name is not null) then
            v_assignments := v_assignments || ' and assigned Account Service ' || new.manager_lead_name;
          end if;

          if v_assignments <> '' then
            v_description := v_description || v_assignments;
          end if;
        end;

        v_description := v_description || ' by ' || v_user_name;
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.project_name;
      v_description := 'Deleted project ' || old.project_name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'assets' then
    if tg_op = 'INSERT' then
      v_action := 'UPLOAD';
      v_resource_name := new.asset_name;
      v_description := 'Uploaded asset ' || new.asset_name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_resource_name := new.asset_name;
      if old.status is distinct from new.status then
        if new.status = 'Approved' then
          v_action := 'APPROVE';
          v_description := 'Approved asset ' || new.asset_name || ' by ' || v_user_name;
        elsif new.status = 'Revision' then
          v_action := 'REJECT';
          v_description := 'Requested revision for asset ' || new.asset_name || ' by ' || v_user_name;
        else
          v_action := 'UPDATE';
          v_description := 'Updated asset ' || new.asset_name || ' status to ' || new.status || ' by ' || v_user_name;
        end if;
      else
        v_action := 'UPDATE';
        v_description := 'Updated asset ' || new.asset_name || ' by ' || v_user_name;
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.asset_name;
      v_description := 'Deleted asset ' || old.asset_name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'asset_versions' then
    if tg_op = 'INSERT' then
      v_action := 'UPLOAD';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = new.asset_id;
      v_description := 'Uploaded new version for asset ' || coalesce(v_resource_name, 'unknown') || ' by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = old.asset_id;
      v_description := 'Deleted version of asset ' || coalesce(v_resource_name, 'unknown') || ' by ' || v_user_name;
    else
      return null;
    end if;

  elsif tg_table_name = 'comments' then
    declare
      v_comm_text text;
    begin
      if tg_op = 'INSERT' then
        v_comm_text := new.comment;
      else
        v_comm_text := old.comment;
      end if;
      
      if length(v_comm_text) > 80 then
        v_comm_text := substring(v_comm_text from 1 for 80) || '...';
      end if;

      if tg_op = 'INSERT' then
        v_action := 'COMMENT';
        if new.asset_id is not null then
          select a.asset_name into v_resource_name
          from public.assets a
          where a.asset_id = new.asset_id;
          
          if new.comment like '[Client Feedback%' then
            v_description := 'Logged client feedback on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          else
            v_description := 'Added comment on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          end if;
        else
          select p.project_name into v_resource_name
          from public.projects p
          where p.project_id = new.project_id;
          
          if new.comment like '[Client Feedback%' then
            v_description := 'Logged client feedback on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          else
            v_description := 'Added comment on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          end if;
        end if;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        if old.asset_id is not null then
          select a.asset_name into v_resource_name
          from public.assets a
          where a.asset_id = old.asset_id;
          v_description := 'Deleted comment on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
        else
          select p.project_name into v_resource_name
          from public.projects p
          where p.project_id = old.project_id;
          v_description := 'Deleted comment on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
        end if;
      else
        return null;
      end if;
    end;

  elsif tg_table_name = 'users' then
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_resource_name := new.name;
      v_description := 'Created user ' || new.name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_action := 'UPDATE';
      v_resource_name := new.name;
      v_description := 'Updated user ' || new.name || ' by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.name;
      v_description := 'Deleted user ' || old.name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'project_tasks' then
    declare
      v_proj_name text;
    begin
      select project_name into v_proj_name 
      from public.projects 
      where project_id = coalesce(new.project_id, old.project_id);
      
      v_resource_name := coalesce(new.task_name, old.task_name);
      
      if tg_op = 'INSERT' then
        v_action := 'CREATE';
        v_description := 'Created task "' || new.task_name || '" for project ' || v_resource_name || ' by ' || v_user_name;
      elsif tg_op = 'UPDATE' then
        v_action := 'UPDATE';
        if old.status is distinct from new.status then
          v_description := 'Updated task "' || new.task_name || '" status to ' || new.status || ' for project ' || v_resource_name || ' by ' || v_user_name;
        else
          v_description := 'Updated task "' || new.task_name || '" for project ' || v_resource_name || ' by ' || v_user_name;
        end if;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        v_description := 'Deleted task "' || old.task_name || '" from project ' || v_resource_name || ' by ' || v_user_name;
      end if;
    end;

  elsif tg_table_name = 'task_assignments' then
    declare
      v_task_id uuid;
      v_designer_id uuid;
      v_task_name text;
      v_designer_name text;
      v_proj_id uuid;
      v_proj_name text;
    begin
      v_task_id := coalesce(new.task_id, old.task_id);
      v_designer_id := coalesce(new.designer_id, old.designer_id);
      
      select task_name, project_id into v_task_name, v_proj_id from public.project_tasks where task_id = v_task_id;
      select name into v_designer_name from public.users where user_id = v_designer_id;
      select project_name into v_proj_name from public.projects where project_id = v_proj_id;
      
      v_resource_name := coalesce(v_task_name, 'unknown task');
      
      if tg_op = 'INSERT' then
        v_action := 'CREATE';
        v_description := 'Assigned task "' || coalesce(v_task_name, 'unknown task') || '" to designer ' || coalesce(v_designer_name, 'unknown designer') || ' by ' || v_user_name;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        v_description := 'Unassigned task "' || coalesce(v_task_name, 'unknown task') || '" from designer ' || coalesce(v_designer_name, 'unknown designer') || ' by ' || v_user_name;
      end if;
    end;

  else
    -- For any other table, use generic values
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_description := 'Created ' || tg_table_name || ' record by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_action := 'UPDATE';
      v_description := 'Updated ' || tg_table_name || ' record by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_description := 'Deleted ' || tg_table_name || ' record by ' || v_user_name;
    end if;
    v_resource_name := null;
  end if;

  -- Insert EXACTLY ONE audit log entry.
  insert into public.audit_logs (
    user_id, user_name, user_role,
    action, table_name, record_id, resource_name, description,
    old_data, new_data, created_at
  ) values (
    v_user_id,
    v_user_name,
    v_user_role,
    v_action,
    tg_table_name,
    v_record_id,
    v_resource_name,
    v_description,
    v_old_data,
    v_new_data,
    now()
  );

  if tg_op = 'DELETE' then
    return old;
  else
    return new;
  end if;
end;
$$;


-- =========================================================================
-- 5. DATABASE TRIGGERS RECREATION
-- =========================================================================

-- Projects
create trigger projects_audit_trigger
after insert or update or delete
on public.projects
for each row
execute function public.create_audit_log();

-- Assets
create trigger assets_audit_trigger
after insert or update or delete
on public.assets
for each row
execute function public.create_audit_log();

-- Asset Versions
create trigger asset_versions_audit_trigger
after insert or delete
on public.asset_versions
for each row
execute function public.create_audit_log();

-- Comments
create trigger comments_audit_trigger
after insert or delete
on public.comments
for each row
execute function public.create_audit_log();

-- Users
create trigger users_audit_trigger
after insert or update or delete
on public.users
for each row
execute function public.create_audit_log();

-- Project Tasks
create trigger project_tasks_audit_trigger
after insert or update or delete
on public.project_tasks
for each row
execute function public.create_audit_log();

-- Task Assignments
create trigger task_assignments_audit_trigger
after insert or delete
on public.task_assignments
for each row
execute function public.create_audit_log();
