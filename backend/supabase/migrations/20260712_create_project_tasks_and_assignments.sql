-- =========================================================================
-- MIGRATION: Create project_tasks and task_assignments tables
-- Enables Creative Leads to assign multiple designers to many tasks
-- within a single project (many-to-many relationship)
-- =========================================================================

-- 1. Create project_tasks table
create table if not exists public.project_tasks (
  task_id uuid not null default gen_random_uuid() primary key,
  project_id uuid not null references public.projects(project_id) on delete cascade,
  task_name text not null,
  description text,
  status text not null default 'Pending' check (status in ('Pending', 'In Progress', 'Completed', 'On Hold')),
  due_date timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Create task_assignments junction table (many-to-many: tasks <-> designers)
create table if not exists public.task_assignments (
  assignment_id uuid not null default gen_random_uuid() primary key,
  task_id uuid not null references public.project_tasks(task_id) on delete cascade,
  designer_id uuid not null references auth.users(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique(task_id, designer_id)
);

-- 3. Create indexes for performance
create index if not exists idx_project_tasks_project_id on public.project_tasks(project_id);
create index if not exists idx_project_tasks_status on public.project_tasks(status);
create index if not exists idx_task_assignments_task_id on public.task_assignments(task_id);
create index if not exists idx_task_assignments_designer_id on public.task_assignments(designer_id);

-- 4. Enable RLS
alter table if exists public.project_tasks enable row level security;
alter table if exists public.task_assignments enable row level security;

-- 5. RLS policies for project_tasks
drop policy if exists "authenticated can read project_tasks" on public.project_tasks;
create policy "authenticated can read project_tasks"
on public.project_tasks for select
to authenticated
using (true);

drop policy if exists "authenticated can insert project_tasks" on public.project_tasks;
create policy "authenticated can insert project_tasks"
on public.project_tasks for insert
to authenticated
with check (true);

drop policy if exists "authenticated can update project_tasks" on public.project_tasks;
create policy "authenticated can update project_tasks"
on public.project_tasks for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can delete project_tasks" on public.project_tasks;
create policy "authenticated can delete project_tasks"
on public.project_tasks for delete
to authenticated
using (true);

-- 6. RLS policies for task_assignments
drop policy if exists "authenticated can read task_assignments" on public.task_assignments;
create policy "authenticated can read task_assignments"
on public.task_assignments for select
to authenticated
using (true);

drop policy if exists "authenticated can insert task_assignments" on public.task_assignments;
create policy "authenticated can insert task_assignments"
on public.task_assignments for insert
to authenticated
with check (true);

drop policy if exists "authenticated can update task_assignments" on public.task_assignments;
create policy "authenticated can update task_assignments"
on public.task_assignments for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated can delete task_assignments" on public.task_assignments;
create policy "authenticated can delete task_assignments"
on public.task_assignments for delete
to authenticated
using (true);

-- 7. Add trigger to auto-update updated_at on project_tasks
create or replace function public.update_project_tasks_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists project_tasks_updated_at_trigger on public.project_tasks;
create trigger project_tasks_updated_at_trigger
before update on public.project_tasks
for each row
execute function public.update_project_tasks_updated_at();