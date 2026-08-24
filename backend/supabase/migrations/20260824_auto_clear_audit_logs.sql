-- =========================================================================
-- MIGRATION: Auto-Clear Audit Logs Older Than 2 Weeks (14 Days)
-- =========================================================================

-- 1. Create cleanup function
create or replace function public.cleanup_old_audit_logs(days_retention integer default 14)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_count integer := 0;
begin
  delete from public.audit_logs
  where created_at < (now() - (days_retention || ' days')::interval);
  
  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end;
$$;

-- 2. Statement-level trigger that automatically purges logs older than 14 days on new inserts
create or replace function public.trigger_auto_cleanup_audit_logs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Automatically prune logs older than 14 days (2 weeks)
  delete from public.audit_logs
  where created_at < (now() - interval '14 days');
  return new;
end;
$$;

drop trigger if exists trg_auto_cleanup_audit_logs on public.audit_logs;
create trigger trg_auto_cleanup_audit_logs
  after insert on public.audit_logs
  for each statement
  execute function public.trigger_auto_cleanup_audit_logs();
