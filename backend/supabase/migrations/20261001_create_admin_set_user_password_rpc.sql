-- =========================================================================
-- MIGRATION: Allow administrators to set / reset user passwords via RPC
-- =========================================================================

create extension if not exists pgcrypto with schema extensions;

create or replace function public.admin_set_user_password(target_user_id uuid, new_password text)
returns void
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
begin
  if target_user_id is null then
    raise exception 'Target user id is required';
  end if;

  if length(coalesce(new_password, '')) < 6 then
    raise exception 'Password must be at least 6 characters';
  end if;

  -- Verify that the caller is an active Admin
  if not exists (
    select 1
    from public.users
    where user_id = auth.uid()
      and role = 'Admin'
      and active = true
  ) then
    raise exception 'Only administrators can change user passwords';
  end if;

  -- Update encrypted_password in auth.users
  update auth.users
  set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = target_user_id;

  if not found then
    raise exception 'User not found in authentication system';
  end if;
end;
$$;

revoke all on function public.admin_set_user_password(uuid, text) from public, anon;
grant execute on function public.admin_set_user_password(uuid, text) to authenticated;
