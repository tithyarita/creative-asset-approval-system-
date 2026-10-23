-- =========================================================================
-- MIGRATION: Automatic Storage Cleanup on Database Deletions
-- When a project, asset, asset_version, or user (avatar) is deleted from
-- the database, corresponding storage objects in Supabase Storage are
-- automatically removed via Storage API requests using pg_net.
-- Also ensures authenticated and anon users have proper DELETE permissions
-- on 'assets', 'projects', and 'avatars' buckets in storage.objects.
-- =========================================================================

-- 1. Enable pg_net extension for asynchronous HTTP requests from Postgres
create extension if not exists pg_net;

-- 2. Storage policies on storage.objects for app buckets
do $$
begin
  -- Authenticated SELECT
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Authenticated users can select storage objects'
  ) then
    create policy "Authenticated users can select storage objects"
    on storage.objects for select
    to authenticated
    using (bucket_id in ('assets', 'projects', 'avatars'));
  end if;

  -- Authenticated DELETE
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Authenticated users can delete storage objects'
  ) then
    create policy "Authenticated users can delete storage objects"
    on storage.objects for delete
    to authenticated
    using (bucket_id in ('assets', 'projects', 'avatars'));
  end if;

  -- Anon SELECT
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Anon users can select storage objects'
  ) then
    create policy "Anon users can select storage objects"
    on storage.objects for select
    to anon
    using (bucket_id in ('assets', 'projects', 'avatars'));
  end if;

  -- Anon DELETE
  if not exists (
    select 1 from pg_policies 
    where schemaname = 'storage' and tablename = 'objects' and policyname = 'Anon users can delete storage objects'
  ) then
    create policy "Anon users can delete storage objects"
    on storage.objects for delete
    to anon
    using (bucket_id in ('assets', 'projects', 'avatars'));
  end if;
end $$;

-- 3. Utility function to extract relative storage path from a URL or relative path
create or replace function public.extract_storage_path(url_or_path text, bucket_name text)
returns text
language plpgsql
immutable
as $$
declare
  clean_path text;
  marker text;
  idx int;
begin
  if url_or_path is null or trim(url_or_path) = '' then
    return null;
  end if;

  clean_path := trim(url_or_path);

  -- Remove query parameters
  if position('?' in clean_path) > 0 then
    clean_path := split_part(clean_path, '?', 1);
  end if;

  -- Marker 1: /storage/v1/object/public/<bucket>/
  marker := '/storage/v1/object/public/' || bucket_name || '/';
  idx := position(marker in clean_path);
  if idx > 0 then
    return substring(clean_path from idx + length(marker));
  end if;

  -- Marker 2: /storage/v1/object/sign/<bucket>/
  marker := '/storage/v1/object/sign/' || bucket_name || '/';
  idx := position(marker in clean_path);
  if idx > 0 then
    return substring(clean_path from idx + length(marker));
  end if;

  -- Marker 3: /storage/v1/object/<bucket>/
  marker := '/storage/v1/object/' || bucket_name || '/';
  idx := position(marker in clean_path);
  if idx > 0 then
    return substring(clean_path from idx + length(marker));
  end if;

  -- Marker 4: /<bucket>/
  marker := '/' || bucket_name || '/';
  idx := position(marker in clean_path);
  if idx > 0 then
    return substring(clean_path from idx + length(marker));
  end if;

  clean_path := ltrim(clean_path, '/');
  return clean_path;
end;
$$;

-- 4. Utility function to invoke Supabase Storage API DELETE via pg_net
create or replace function public.delete_storage_object_via_api(bucket_name text, raw_path text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  clean_path text;
  project_url text := 'https://nembfxarpwvzztepxnzf.supabase.co';
  api_key text := 'sb_publishable_370JxmABjKaRm5gLqnMjnw_wmdWZXZJ';
  config_val jsonb;
  delete_url text;
begin
  clean_path := public.extract_storage_path(raw_path, bucket_name);
  if clean_path is null or clean_path = '' then
    return;
  end if;

  -- Read storage configuration override from system_settings if configured
  begin
    select value into config_val
    from public.system_settings
    where key = 'supabase_storage_config';

    if config_val is not null then
      if config_val->>'service_role_key' is not null and trim(config_val->>'service_role_key') <> '' then
        api_key := trim(config_val->>'service_role_key');
      elsif config_val->>'anon_key' is not null and trim(config_val->>'anon_key') <> '' then
        api_key := trim(config_val->>'anon_key');
      end if;

      if config_val->>'project_url' is not null and trim(config_val->>'project_url') <> '' then
        project_url := rtrim(config_val->>'project_url', '/');
      end if;
    end if;
  exception when others then
    -- Fallback to default credentials
  end;

  delete_url := project_url || '/storage/v1/object/' || bucket_name || '/' || clean_path;

  -- Execute asynchronous HTTP DELETE
  begin
    perform net.http_delete(
      url := delete_url,
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || api_key,
        'apikey', api_key,
        'Content-Type', 'application/json'
      )
    );
  exception when others then
    raise notice 'delete_storage_object_via_api notice: %', sqlerrm;
  end;
end;
$$;

-- 5. Trigger for public.asset_versions (AFTER DELETE)
create or replace function public.on_asset_version_delete()
returns trigger
language plpgsql
security definer
as $$
begin
  if OLD.file_path is not null then
    perform public.delete_storage_object_via_api('assets', OLD.file_path);
  end if;
  return OLD;
end;
$$;

drop trigger if exists trg_asset_version_delete_storage on public.asset_versions;
create trigger trg_asset_version_delete_storage
  after delete on public.asset_versions
  for each row
  execute function public.on_asset_version_delete();

-- 6. Trigger for public.assets (AFTER DELETE)
create or replace function public.on_asset_delete()
returns trigger
language plpgsql
security definer
as $$
begin
  if OLD.file_path is not null then
    perform public.delete_storage_object_via_api('assets', OLD.file_path);
  end if;
  if OLD.cover_url is not null then
    perform public.delete_storage_object_via_api('assets', OLD.cover_url);
  end if;
  return OLD;
end;
$$;

drop trigger if exists trg_asset_delete_storage on public.assets;
create trigger trg_asset_delete_storage
  after delete on public.assets
  for each row
  execute function public.on_asset_delete();

-- 7. Trigger for public.users (AFTER DELETE) - User avatar removal
create or replace function public.on_user_delete()
returns trigger
language plpgsql
security definer
as $$
begin
  if OLD.avatar_url is not null then
    perform public.delete_storage_object_via_api('avatars', OLD.avatar_url);
  end if;
  return OLD;
end;
$$;

drop trigger if exists trg_user_delete_storage on public.users;
create trigger trg_user_delete_storage
  after delete on public.users
  for each row
  execute function public.on_user_delete();

-- 8. Trigger for public.projects (AFTER DELETE) - Project files and folder removal
create or replace function public.on_project_delete()
returns trigger
language plpgsql
security definer
as $$
declare
  obj_rec record;
  elem text;
begin
  -- 1. Scan storage.objects for all files in project folder project-${OLD.project_id}/
  for obj_rec in (
    select name from storage.objects
    where bucket_id = 'projects'
      and (name like 'project-' || OLD.project_id || '/%' or name like OLD.project_id || '/%')
  ) loop
    perform public.delete_storage_object_via_api('projects', obj_rec.name);
  end loop;

  -- 2. Also delete any files directly listed in projects_file
  if OLD.projects_file is not null and trim(OLD.projects_file) <> '' then
    begin
      for elem in select jsonb_array_elements_text(OLD.projects_file::jsonb)
      loop
        if elem is not null and trim(elem) <> '' then
          perform public.delete_storage_object_via_api('projects', elem);
        end if;
      end loop;
    exception when others then
      perform public.delete_storage_object_via_api('projects', OLD.projects_file);
    end;
  end if;

  -- 3. Also scan and delete any assets stored for this project in 'assets' bucket
  for obj_rec in (
    select name from storage.objects
    where bucket_id = 'assets'
      and (name like 'assets/' || OLD.project_id || '/%' or name like OLD.project_id || '/%')
  ) loop
    perform public.delete_storage_object_via_api('assets', obj_rec.name);
  end loop;

  return OLD;
end;
$$;

drop trigger if exists trg_project_delete_storage on public.projects;
create trigger trg_project_delete_storage
  after delete on public.projects
  for each row
  execute function public.on_project_delete();

-- 9. Insert default configuration entry in system_settings if not exists
insert into public.system_settings (key, value)
values (
  'supabase_storage_config',
  jsonb_build_object(
    'project_url', 'https://nembfxarpwvzztepxnzf.supabase.co',
    'anon_key', 'sb_publishable_370JxmABjKaRm5gLqnMjnw_wmdWZXZJ',
    'service_role_key', ''
  )
)
on conflict (key) do nothing;

-- 10. Helper function to clean up ALREADY orphaned project files/folders
-- (e.g. projects that were deleted before this trigger was added)
create or replace function public.cleanup_orphaned_project_storage()
returns table(deleted_file text)
language plpgsql
security definer
as $$
declare
  obj record;
  extracted_pid text;
begin
  set local storage.allow_delete_query = 'true';

  for obj in (
    select name from storage.objects where bucket_id = 'projects'
  ) loop
    -- Check if file matches project-<uuid>/...
    if obj.name ~ '^project-[0-9a-fA-F-]+/' then
      extracted_pid := substring(obj.name from '^project-([0-9a-fA-F-]+)/');
      if not exists (select 1 from public.projects where project_id::text = extracted_pid) then
        -- Project no longer exists in database! Delete from storage API and metadata
        perform public.delete_storage_object_via_api('projects', obj.name);
        delete from storage.objects where bucket_id = 'projects' and name = obj.name;
        deleted_file := obj.name;
        return next;
      end if;
    end if;
  end loop;
end;
$$;
