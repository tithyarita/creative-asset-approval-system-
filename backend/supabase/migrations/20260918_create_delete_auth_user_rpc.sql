-- Allow administrators to delete an auth user through a controlled RPC.
-- The public.users profile is removed by the existing auth-user delete trigger.
create or replace function public.delete_auth_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if target_user_id is null then
    raise exception 'Target user id is required';
  end if;

  if target_user_id = auth.uid() then
    raise exception 'Administrators cannot delete their own account';
  end if;

  if not exists (
    select 1
    from public.users
    where user_id = auth.uid()
      and role = 'Admin'
  ) then
    raise exception 'Only administrators can delete users';
  end if;

  delete from auth.users
  where id = target_user_id;

  if not found then
    raise exception 'User not found';
  end if;
end;
$$;

revoke all on function public.delete_auth_user(uuid) from public, anon;
grant execute on function public.delete_auth_user(uuid) to authenticated;
