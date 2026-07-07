alter table if exists public.users enable row level security;

drop policy if exists "authenticated users can read public users" on public.users;
create policy "public can read public users"
on public.users
for select
to anon, authenticated
using (true);

drop policy if exists "authenticated users can insert public users" on public.users;
create policy "authenticated users can insert public users"
on public.users
for insert
to authenticated
with check (true);

drop policy if exists "authenticated users can update public users" on public.users;
create policy "authenticated users can update public users"
on public.users
for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated users can delete public users" on public.users;
create policy "authenticated users can delete public users"
on public.users
for delete
to authenticated
using (true);