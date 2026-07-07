create or replace function public.sync_auth_user_to_public_users()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  display_name text;
begin
  display_name := coalesce(
    nullif(new.raw_user_meta_data->>'display_name', ''),
    nullif(new.raw_user_meta_data->>'full_name', ''),
    nullif(trim(concat_ws(' ', new.raw_user_meta_data->>'first_name', new.raw_user_meta_data->>'last_name')), ''),
    split_part(new.email, '@', 1)
  );

  if tg_op = 'INSERT' then
    insert into public.users (
      user_id,
      name,
      email,
      role,
      created_at,
      last_sign_in_at,
      updated_at,
      avatar_url,
      active
    )
    values (
      new.id,
      display_name,
      new.email,
      'User',
      coalesce(new.created_at, now()),
      new.last_sign_in_at,
      coalesce(new.updated_at, now()),
      coalesce(new.raw_user_meta_data->>'avatar_url', null),
      true
    )
    on conflict (user_id) do update
      set name = excluded.name,
          email = excluded.email,
          last_sign_in_at = excluded.last_sign_in_at,
          updated_at = now(),
          avatar_url = excluded.avatar_url,
          active = excluded.active;

    return new;
  elsif tg_op = 'UPDATE' then
    update public.users
    set
      name = display_name,
      email = new.email,
      last_sign_in_at = new.last_sign_in_at,
      updated_at = now(),
      avatar_url = coalesce(new.raw_user_meta_data->>'avatar_url', avatar_url),
      active = true
    where user_id = new.id;

    return new;
  elsif tg_op = 'DELETE' then
    delete from public.users
    where user_id = old.id;

    return old;
  end if;

  return null;
end;
$$;

insert into public.users (
  user_id,
  name,
  email,
  role,
  created_at,
  last_sign_in_at,
  updated_at,
  avatar_url,
  active
)
select
  au.id,
  coalesce(
    nullif(au.raw_user_meta_data->>'display_name', ''),
    nullif(au.raw_user_meta_data->>'full_name', ''),
    nullif(trim(concat_ws(' ', au.raw_user_meta_data->>'first_name', au.raw_user_meta_data->>'last_name')), ''),
    split_part(au.email, '@', 1)
  ),
  au.email,
  'User',
  coalesce(au.created_at, now()),
  au.last_sign_in_at,
  coalesce(au.updated_at, now()),
  coalesce(au.raw_user_meta_data->>'avatar_url', null),
  true
from auth.users au
where not exists (
  select 1
  from public.users pu
  where pu.user_id = au.id
);

drop trigger if exists on_auth_user_created on auth.users;
drop trigger if exists on_auth_user_updated on auth.users;
drop trigger if exists on_auth_user_deleted on auth.users;

create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.sync_auth_user_to_public_users();

create trigger on_auth_user_updated
after update on auth.users
for each row execute procedure public.sync_auth_user_to_public_users();

create trigger on_auth_user_deleted
after delete on auth.users
for each row execute procedure public.sync_auth_user_to_public_users();