-- Enable RLS on projects, assets, and asset_versions tables
alter table if exists public.projects enable row level security;
alter table if exists public.assets enable row level security;
alter table if exists public.asset_versions enable row level security;

-- ===== PROJECTS POLICIES =====
drop policy if exists "authenticated users can read projects" on public.projects;
create policy "authenticated users can read projects"
on public.projects
for select
to authenticated
using (true);

drop policy if exists "authenticated users can insert projects" on public.projects;
create policy "authenticated users can insert projects"
on public.projects
for insert
to authenticated
with check (true);

drop policy if exists "authenticated users can update projects" on public.projects;
create policy "authenticated users can update projects"
on public.projects
for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated users can delete projects" on public.projects;
create policy "authenticated users can delete projects"
on public.projects
for delete
to authenticated
using (true);

-- ===== ASSETS POLICIES =====
drop policy if exists "authenticated users can read assets" on public.assets;
create policy "authenticated users can read assets"
on public.assets
for select
to authenticated
using (true);

drop policy if exists "authenticated users can insert assets" on public.assets;
create policy "authenticated users can insert assets"
on public.assets
for insert
to authenticated
with check (true);

drop policy if exists "authenticated users can update assets" on public.assets;
create policy "authenticated users can update assets"
on public.assets
for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated users can delete assets" on public.assets;
create policy "authenticated users can delete assets"
on public.assets
for delete
to authenticated
using (true);

-- ===== ASSET VERSIONS POLICIES =====
drop policy if exists "authenticated users can read asset_versions" on public.asset_versions;
create policy "authenticated users can read asset_versions"
on public.asset_versions
for select
to authenticated
using (true);

drop policy if exists "authenticated users can insert asset_versions" on public.asset_versions;
create policy "authenticated users can insert asset_versions"
on public.asset_versions
for insert
to authenticated
with check (true);

drop policy if exists "authenticated users can update asset_versions" on public.asset_versions;
create policy "authenticated users can update asset_versions"
on public.asset_versions
for update
to authenticated
using (true)
with check (true);

drop policy if exists "authenticated users can delete asset_versions" on public.asset_versions;
create policy "authenticated users can delete asset_versions"
on public.asset_versions
for delete
to authenticated
using (true);