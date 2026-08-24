-- =========================================================================
-- MIGRATION: Auto-Clear Notifications Older Than 2 Weeks (14 Days)
-- =========================================================================

-- 1. Create cleanup function
create or replace function public.cleanup_old_notifications(days_retention integer default 14)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted_count integer := 0;
begin
  delete from public.notifications
  where created_at < (now() - (days_retention || ' days')::interval);
  
  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end;
$$;

-- 2. Statement-level trigger that automatically purges notifications older than 14 days on new inserts
create or replace function public.trigger_auto_cleanup_notifications()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Automatically prune notifications older than 14 days (2 weeks)
  delete from public.notifications
  where created_at < (now() - interval '14 days');
  return new;
end;
$$;

drop trigger if exists trg_auto_cleanup_notifications on public.notifications;
create trigger trg_auto_cleanup_notifications
  after insert on public.notifications
  for each statement
  execute function public.trigger_auto_cleanup_notifications();
