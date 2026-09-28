-- =========================================================================
-- MIGRATION: Update project_tasks status check constraint
-- Supports: Pending, In Progress, Submitted, Revise, Approved, On Hold
-- Replaces 'Completed' with 'Submitted', 'Revise', and 'Approved'
-- =========================================================================

-- 1. Drop existing status check constraint if present
ALTER TABLE public.project_tasks DROP CONSTRAINT IF EXISTS project_tasks_status_check;

-- 2. Add enhanced check constraint with new workflow statuses
ALTER TABLE public.project_tasks ADD CONSTRAINT project_tasks_status_check 
  CHECK (status in ('Pending', 'In Progress', 'Submitted', 'Revise', 'Approved', 'Completed', 'On Hold', 'Revision'));

-- 3. Update legacy 'Completed' tasks to 'Submitted'
UPDATE public.project_tasks
SET status = 'Submitted'
WHERE status = 'Completed';
