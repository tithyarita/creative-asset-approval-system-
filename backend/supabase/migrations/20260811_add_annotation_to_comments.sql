-- Add annotation column to comments table to store percentage coordinates
alter table public.comments 
add column if not exists annotation jsonb default null;
