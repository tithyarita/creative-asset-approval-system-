-- =========================================================================
-- MIGRATION: Telegram Bot Notification Support & User Chat IDs
-- Allows team members to link their Telegram Chat ID and configures
-- system-wide Telegram bot settings for instant deliverable alerts.
-- =========================================================================

-- 1. Add telegram_chat_id to public.users table for direct message notifications
alter table if exists public.users 
add column if not exists telegram_chat_id text;

-- 2. Create system_settings table to store platform-wide configurations (e.g. Telegram Bot Token & Broadcast Channel)
create table if not exists public.system_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(user_id) on delete set null
);

-- 3. Enable RLS on system_settings
alter table if exists public.system_settings enable row level security;

-- 4. Policies for system_settings
drop policy if exists "All authenticated users can view system settings" on public.system_settings;
create policy "All authenticated users can view system settings"
on public.system_settings for select
to authenticated
using (true);

drop policy if exists "Admins can update system settings" on public.system_settings;
create policy "Admins can update system settings"
on public.system_settings for all
to authenticated
using (
  exists (
    select 1 from public.users
    where users.user_id = auth.uid()
    and users.role = 'Admin'
  )
)
with check (
  exists (
    select 1 from public.users
    where users.user_id = auth.uid()
    and users.role = 'Admin'
  )
);

-- Insert default telegram settings row if not exists
insert into public.system_settings (key, value)
values (
  'telegram_integration',
  jsonb_build_object(
    'enabled', true,
    'bot_token', '8877376213:AAG6aggmxW4fNpvyiJ5prawWrQBzRci8768',
    'default_chat_id', '',
    'notify_events', jsonb_build_object(
      'project_assigned', true,
      'task_assigned', true,
      'asset_uploaded', true,
      'revision_requested', true,
      'asset_approved', true,
      'comment_added', true,
      'project_completed', true
    )
  )
)
on conflict (key) do nothing;
