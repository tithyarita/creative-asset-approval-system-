-- =========================================================================
-- MIGRATION: Create notifications table
-- Enables real-time alerts for designers when they are assigned tasks, 
-- comments are added, assets are uploaded/approved/rejected, etc.
-- =========================================================================

-- 1. Create notifications table
create table if not exists public.notifications (
  notification_id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references public.users(user_id) on delete cascade,
  project_id uuid references public.projects(project_id) on delete cascade,
  asset_id uuid references public.assets(asset_id) on delete cascade,
  title text not null,
  message text not null,
  type text not null check (
    type in (
      'asset_uploaded',
      'asset_updated',
      'asset_approved',
      'asset_rejected',
      'comment_added',
      'revision_requested',
      'project_assigned',
      'deadline_reminder'
    )
  ),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Create indexes for performance
create index if not exists idx_notifications_user_id on public.notifications(user_id);
create index if not exists idx_notifications_is_read on public.notifications(is_read);
create index if not exists idx_notifications_created_at on public.notifications(created_at);

-- 3. Enable RLS
alter table if exists public.notifications enable row level security;

-- 4. RLS policies
drop policy if exists "users can read own notifications" on public.notifications;
create policy "users can read own notifications"
on public.notifications for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "users can update own notifications" on public.notifications;
create policy "users can update own notifications"
on public.notifications for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "authenticated can insert notifications" on public.notifications;
create policy "authenticated can insert notifications"
on public.notifications for insert
to authenticated
with check (true);