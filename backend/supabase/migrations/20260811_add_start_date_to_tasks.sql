-- Add start_date column to project_tasks table
ALTER TABLE public.project_tasks ADD COLUMN IF NOT EXISTS start_date timestamptz;
