-- =========================================================================
-- MIGRATION: Create notifications table and assignment/comment/asset triggers
-- Enables real-time alerts for creative leads when assigned projects,
-- designers when assigned tasks, designers when their assets receive comments,
-- designers when assets are approved, and designers when projects are completed.
-- =========================================================================

-- Safe enablement of Supabase Realtime for notifications
do $$
begin
  begin
    alter publication supabase_realtime add table public.notifications;
  exception when others then
    null;
  end;
end;
$$;

-- Drop triggers if they exist
drop trigger if exists projects_notification_trigger on public.projects;
drop trigger if exists task_assignments_notification_trigger on public.task_assignments;
drop trigger if exists comments_notification_trigger on public.comments;
drop trigger if exists assets_notification_trigger on public.assets;
drop function if exists public.create_assignment_notification() cascade;

-- 1. Create notifications table
create table if not exists public.notifications (
  notification_id uuid not null default gen_random_uuid() primary key,
  user_id uuid not null references public.users(user_id) on delete cascade,
  project_id uuid references public.projects(project_id) on delete cascade,
  asset_id uuid references public.assets(asset_id) on delete cascade,
  title text not null,
  message text not null,
  type text not null check (
    type in (
      'asset_uploaded',
      'asset_updated',
      'asset_approved',
      'asset_rejected',
      'comment_added',
      'revision_requested',
      'project_assigned',
      'deadline_reminder',
      'project_completed'
    )
  ),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Create indexes for performance
create index if not exists idx_notifications_user_id on public.notifications(user_id);
create index if not exists idx_notifications_is_read on public.notifications(is_read);
create index if not exists idx_notifications_created_at on public.notifications(created_at);

-- 3. Enable RLS
alter table if exists public.notifications enable row level security;

-- 4. RLS policies
drop policy if exists "users can read own notifications" on public.notifications;
create policy "users can read own notifications"
on public.notifications for select
to authenticated
using (user_id = auth.uid());

drop policy if exists "users can update own notifications" on public.notifications;
create policy "users can update own notifications"
on public.notifications for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

drop policy if exists "authenticated can insert notifications" on public.notifications;
create policy "authenticated can insert notifications"
on public.notifications for insert
to authenticated
with check (true);

-- =========================================================================
-- 5. FUNCTION: create_assignment_notification()
-- Fired automatically to generate notifications on assignments, comments,
-- asset status updates, and project completion.
-- =========================================================================
create or replace function public.create_assignment_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task_name text;
  v_project_id uuid;
  v_project_name text;
begin
  if tg_table_name = 'projects' then
    -- Check if creative_lead_id was assigned or updated
    if (tg_op = 'INSERT' and new.creative_lead_id is not null) or
       (tg_op = 'UPDATE' and coalesce(old.creative_lead_id, '00000000-0000-0000-0000-000000000000'::uuid) is distinct from coalesce(new.creative_lead_id, '00000000-0000-0000-0000-000000000000'::uuid) and new.creative_lead_id is not null) then
      
      insert into public.notifications (
        user_id,
        project_id,
        title,
        message,
        type
      ) values (
        new.creative_lead_id,
        new.project_id,
        'Project Assigned',
        'You have been assigned as Creative Lead for project "' || new.project_name || '".',
        'project_assigned'
      );
    end if;

    -- Check if project is marked as Completed
    if tg_op = 'UPDATE' and old.status is distinct from new.status and new.status = 'Completed' then
      declare
        v_designer_rec record;
      begin
        for v_designer_rec in (
          select distinct ta.designer_id
          from public.task_assignments ta
          join public.project_tasks pt on pt.task_id = ta.task_id
          where pt.project_id = new.project_id
        ) loop
          insert into public.notifications (
            user_id,
            project_id,
            title,
            message,
            type
          ) values (
            v_designer_rec.designer_id,
            new.project_id,
            'Project Completed',
            'The project "' || new.project_name || '" has been completed.',
            'project_completed'
          );
        end loop;
      end;
    end if;
    return new;

  elsif tg_table_name = 'task_assignments' then
    if tg_op = 'INSERT' then
      -- Get task details
      select project_id, task_name into v_project_id, v_task_name
      from public.project_tasks
      where task_id = new.task_id;

      -- Get project details
      select project_name into v_project_name
      from public.projects
      where project_id = v_project_id;

      insert into public.notifications (
        user_id,
        project_id,
        title,
        message,
        type
      ) values (
        new.designer_id,
        v_project_id,
        'Task Assigned',
        'You have been assigned to task "' || coalesce(v_task_name, 'unknown task') || '" in project "' || coalesce(v_project_name, 'unknown project') || '".',
        'project_assigned'
      );
    end if;
    return new;

  elsif tg_table_name = 'comments' then
    if tg_op = 'INSERT' then
      declare
        v_uploader_id uuid;
        v_asset_name text;
        v_commenter_name text;
        v_commenter_role text;
        v_creative_lead_id uuid;
      begin
        -- Get commenter name and role
        select name, role into v_commenter_name, v_commenter_role
        from public.users
        where user_id = new.comment_by;

        -- Get project details (creative lead and project name)
        select creative_lead_id, project_name into v_creative_lead_id, v_project_name
        from public.projects
        where project_id = new.project_id;

        -- If comment is on an asset, get asset details for notifying uploader
        if new.asset_id is not null then
          select uploaded_by, asset_name into v_uploader_id, v_asset_name
          from public.assets
          where asset_id = new.asset_id;

          -- Notify designer (uploader) if they are not the author of the comment
          if v_uploader_id is not null and v_uploader_id is distinct from new.comment_by then
            insert into public.notifications (
              user_id,
              project_id,
              asset_id,
              title,
              message,
              type
            ) values (
              v_uploader_id,
              new.project_id,
              new.asset_id,
              'New Comment',
              coalesce(v_commenter_name, 'Someone') || ' commented on your asset "' || coalesce(v_asset_name, 'unknown') || '".',
              'comment_added'
            );
          end if;
        end if;

        -- Notify creative lead if the commenter is a service role and is not the creative lead themselves
        if v_creative_lead_id is not null 
           and v_creative_lead_id is distinct from new.comment_by 
           and v_commenter_role in ('Account Service', 'Service', 'Client Reviewer') then
          
          if new.asset_id is not null then
            insert into public.notifications (
              user_id,
              project_id,
              asset_id,
              title,
              message,
              type
            ) values (
              v_creative_lead_id,
              new.project_id,
              new.asset_id,
              'New Comment',
              coalesce(v_commenter_name, 'Someone') || ' commented on asset "' || coalesce(v_asset_name, 'unknown') || '" in project "' || coalesce(v_project_name, 'unknown') || '".',
              'comment_added'
            );
          else
            insert into public.notifications (
              user_id,
              project_id,
              title,
              message,
              type
            ) values (
              v_creative_lead_id,
              new.project_id,
              'New Project Comment',
              coalesce(v_commenter_name, 'Someone') || ' commented on project "' || coalesce(v_project_name, 'unknown') || '".',
              'comment_added'
            );
          end if;
        end if;
      end;
    end if;
    return new;

  elsif tg_table_name = 'assets' then
    if tg_op = 'INSERT' then
      declare
        v_creative_lead_id uuid;
        v_project_name text;
        v_uploader_name text;
      begin
        -- Get project details (creative lead and project name)
        select creative_lead_id, project_name into v_creative_lead_id, v_project_name
        from public.projects
        where project_id = new.project_id;

        -- Get uploader (designer) name
        select name into v_uploader_name
        from public.users
        where user_id = new.uploaded_by;

        -- Notify creative lead if they are assigned and not the uploader
        if v_creative_lead_id is not null and v_creative_lead_id is distinct from new.uploaded_by then
          insert into public.notifications (
            user_id,
            project_id,
            asset_id,
            title,
            message,
            type
          ) values (
            v_creative_lead_id,
            new.project_id,
            new.asset_id,
            'Asset Uploaded',
            coalesce(v_uploader_name, 'A designer') || ' uploaded a new asset "' || new.asset_name || '" to project "' || coalesce(v_project_name, 'unknown') || '".',
            'asset_uploaded'
          );
        end if;
      end;
    elsif tg_op = 'UPDATE' then
      -- If the asset status changes
      if old.status is distinct from new.status then
        if new.status = 'Approved' then
          insert into public.notifications (
            user_id,
            project_id,
            asset_id,
            title,
            message,
            type
          ) values (
            new.uploaded_by,
            new.project_id,
            new.asset_id,
            'Asset Approved',
            'Your asset "' || new.asset_name || '" has been approved.',
            'asset_approved'
          );
        elsif new.status = 'Revision' then
          insert into public.notifications (
            user_id,
            project_id,
            asset_id,
            title,
            message,
            type
          ) values (
            new.uploaded_by,
            new.project_id,
            new.asset_id,
            'Revision Requested',
            'Revision has been requested for your asset "' || new.asset_name || '".',
            'revision_requested'
          );
        end if;
      end if;
    end if;
    return new;
  end if;

  return null;
end;
$$;

-- 6. Create Database Triggers
create trigger projects_notification_trigger
after insert or update
on public.projects
for each row
execute function public.create_assignment_notification();

create trigger task_assignments_notification_trigger
after insert
on public.task_assignments
for each row
execute function public.create_assignment_notification();

create trigger comments_notification_trigger
after insert
on public.comments
for each row
execute function public.create_assignment_notification();

drop trigger if exists assets_notification_trigger on public.assets;
create trigger assets_notification_trigger
after insert or update
on public.assets
for each row
execute function public.create_assignment_notification();