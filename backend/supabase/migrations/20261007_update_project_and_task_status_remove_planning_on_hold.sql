-- =========================================================================
-- MIGRATION: Replace 'Planning' with 'Pending' and Remove 'On Hold' status
-- =========================================================================

-- 1. Migrate existing project statuses from 'Planning' and 'On Hold' to 'Pending'
UPDATE public.projects
SET status = 'Pending'
WHERE status IN ('Planning', 'On Hold');

-- 2. Migrate existing task statuses from 'Planning' and 'On Hold' to 'Pending'
UPDATE public.project_tasks
SET status = 'Pending'
WHERE status IN ('Planning', 'On Hold');

-- 3. Update public.projects check constraint
ALTER TABLE IF EXISTS public.projects DROP CONSTRAINT IF EXISTS projects_status_check;
ALTER TABLE IF EXISTS public.projects ADD CONSTRAINT projects_status_check 
  CHECK (status IN ('Pending', 'In Progress', 'Completed', 'Approved', 'Rejected'));

-- 4. Update public.project_tasks check constraint
ALTER TABLE IF EXISTS public.project_tasks DROP CONSTRAINT IF EXISTS project_tasks_status_check;
ALTER TABLE IF EXISTS public.project_tasks ADD CONSTRAINT project_tasks_status_check 
  CHECK (status IN ('Pending', 'In Progress', 'Submitted', 'Revise', 'Approved', 'Completed', 'Revision'));
