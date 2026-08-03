-- Add creative_lead_id column to projects table
alter table if exists public.projects
add column if not exists creative_lead_id uuid references public.users(user_id) on delete set null;

-- Create index for faster lookups
create index if not exists idx_projects_creative_lead_id on public.projects(creative_lead_id);