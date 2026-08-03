-- Create comments table for asset feedback
create table if not exists public.comments (
  comment_id uuid not null default gen_random_uuid() primary key,
  asset_id uuid not null references public.assets(asset_id) on delete cascade,
  project_id uuid not null references public.projects(project_id) on delete cascade,
  comment_by uuid not null references auth.users(id) on delete cascade,
  comment text not null,
  created_at timestamptz not null default now()
);

-- Add approved_by column to assets table
alter table public.assets add column if not exists approved_by uuid references auth.users(id) on delete set null;

-- Create indexes
create index if not exists idx_comments_asset_id on public.comments(asset_id);
create index if not exists idx_comments_project_id on public.comments(project_id);
create index if not exists idx_assets_approved_by on public.assets(approved_by);

-- Enable RLS
alter table public.comments enable row level security;

-- Policies for comments
create policy "Anyone can view comments"
  on public.comments for select
  using (true);

create policy "Authenticated users can insert comments"
  on public.comments for insert
  with check (auth.role() = 'authenticated');

create policy "Users can delete their own comments"
  on public.comments for delete
  using (comment_by = auth.uid());