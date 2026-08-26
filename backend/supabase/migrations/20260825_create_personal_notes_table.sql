-- =========================================================================
-- MIGRATION: Single Unified Personal Notes Table (user_personal_notes)
-- Purpose: Clean, unified single-table store for all personal Kanban cards,
--          columns, checklists, sticky notes, and scratchpad memo.
-- =========================================================================

-- 1. Drop the separate sub-tables (Combining into ONLY ONE table)
drop table if exists public.personal_note_checklists cascade;
drop table if exists public.personal_note_cards cascade;
drop table if exists public.personal_note_columns cascade;
drop table if exists public.personal_sticky_notes cascade;
drop table if exists public.personal_scratchpad_memos cascade;

-- 2. Create the single unified user_personal_notes table
create table if not exists public.user_personal_notes (
  user_id uuid not null primary key references auth.users(id) on delete cascade,
  board_data jsonb not null default '{
    "columns": [],
    "cards": {},
    "stickyNotes": []
  }'::jsonb,
  scratchpad_memo text default '📝 Quick scratchpad for brainstorming, links, color codes, and daily creative thoughts...',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. High-performance Index
create index if not exists idx_user_personal_notes_user_id on public.user_personal_notes(user_id);

-- 4. Enable Row Level Security (RLS) - Private to each authenticated user
alter table public.user_personal_notes enable row level security;

drop policy if exists "Users manage own personal notes" on public.user_personal_notes;
create policy "Users manage own personal notes"
on public.user_personal_notes for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- 5. Auto-update timestamp function and trigger
create or replace function public.handle_updated_at_timestamp()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_user_personal_notes_updated_at on public.user_personal_notes;
create trigger set_user_personal_notes_updated_at
before update on public.user_personal_notes
for each row
execute function public.handle_updated_at_timestamp();
