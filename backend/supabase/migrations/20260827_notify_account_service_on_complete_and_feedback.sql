-- =========================================================================
-- MIGRATION: Notify Account Service on Project Completion and Feedback
-- Ensures all users with 'Account Service' / 'Service' roles receive:
-- 1. Project Completed notifications (ready for client sign-off & handover).
-- 2. Project & Asset Feedback / Comment notifications.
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
  v_actor_name text;
  v_actor_role text;
begin
  if tg_table_name = 'projects' then
    -- Check if creative_lead_id was assigned or updated
    if (tg_op = 'INSERT' and new.creative_lead_id is not null) or
       (tg_op = 'UPDATE' and coalesce(old.creative_lead_id, '00000000-0000-0000-0000-000000000000'::uuid) is distinct from coalesce(new.creative_lead_id, '00000000-0000-0000-0000-000000000000'::uuid) and new.creative_lead_id is not null) then
      
      -- Get assigner or creator name if available
      select name, role into v_actor_name, v_actor_role
      from public.users
      where user_id = new.created_by;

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
        'You have been assigned as Creative Lead for project "' || new.project_name || '"' || case when v_actor_name is not null then ' by ' || v_actor_name else '' end || '.',
        'project_assigned'
      );
    end if;

    -- Check if project is marked as Completed or Approved
    if tg_op = 'UPDATE' and old.status is distinct from new.status and (new.status = 'Completed' or new.status = 'Approved') then
      declare
        v_designer_rec record;
        v_service_rec record;
      begin
        -- 1. Notify Designers assigned to tasks in this project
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
            case when new.status = 'Completed' then 'Project Completed' else 'Project Approved' end,
            'The project "' || new.project_name || '" has been completed and marked ready for delivery.',
            'project_completed'
          );
        end loop;

        -- 2. Notify ALL Account Service users so they can perform client sign-off and delivery
        for v_service_rec in (
          select user_id
          from public.users
          where role in ('Account Service', 'Service', 'Account Service Group')
        ) loop
          insert into public.notifications (
            user_id,
            project_id,
            title,
            message,
            type
          ) values (
            v_service_rec.user_id,
            new.project_id,
            'Project Completed & Ready for Delivery',
            'Project "' || new.project_name || '" has been completed and is ready for client review and sign-off.',
            'project_completed'
          );
        end loop;
      end;
    end if;
    return new;

  elsif tg_table_name = 'task_assignments' then
    if tg_op = 'INSERT' then
      select pt.project_id, pt.task_name, p.project_name, u.name
      into v_project_id, v_task_name, v_project_name, v_actor_name
      from public.project_tasks pt
      left join public.projects p on p.project_id = pt.project_id
      left join public.users u on u.user_id = p.creative_lead_id
      where pt.task_id = new.task_id;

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
        'You have been assigned to task "' || coalesce(v_task_name, 'Task') || '" in project "' || coalesce(v_project_name, 'Project') || '"' || case when v_actor_name is not null then ' by Creative Lead ' || v_actor_name else '' end || '.',
        'task_assigned'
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
        v_service_rec record;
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
              'New Review Comment',
              coalesce(v_commenter_name, 'A team member') || ' (' || coalesce(v_commenter_role, 'Reviewer') || ') posted review feedback on "' || coalesce(v_asset_name, 'your asset') || '": "' || substring(new.comment from 1 for 100) || '".',
              'comment_added'
            );
          end if;
        end if;

        -- Notify creative lead if commenter is not the creative lead
        if v_creative_lead_id is not null and v_creative_lead_id is distinct from new.comment_by then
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
            'New Project Feedback',
            coalesce(v_commenter_name, 'Team member') || ' (' || coalesce(v_commenter_role, 'Reviewer') || ') commented on ' || case when v_asset_name is not null then 'asset "' || v_asset_name || '" in ' else '' end || '"' || coalesce(v_project_name, 'Project') || '": "' || substring(new.comment from 1 for 100) || '".',
            'comment_added'
          );
        end if;

        -- Notify ALL Account Service users if they are not the commenter
        for v_service_rec in (
          select user_id
          from public.users
          where role in ('Account Service', 'Service', 'Account Service Group')
            and user_id is distinct from new.comment_by
        ) loop
          insert into public.notifications (
            user_id,
            project_id,
            asset_id,
            title,
            message,
            type
          ) values (
            v_service_rec.user_id,
            new.project_id,
            new.asset_id,
            'New Project Feedback',
            coalesce(v_commenter_name, 'Team member') || ' (' || coalesce(v_commenter_role, 'Reviewer') || ') posted feedback on ' || case when v_asset_name is not null then 'asset "' || v_asset_name || '" in ' else '' end || '"' || coalesce(v_project_name, 'Project') || '": "' || substring(new.comment from 1 for 100) || '".',
            'comment_added'
          );
        end loop;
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
        select creative_lead_id, project_name into v_creative_lead_id, v_project_name
        from public.projects
        where project_id = new.project_id;

        select name into v_uploader_name
        from public.users
        where user_id = new.uploaded_by;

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
            'New Asset Deliverable',
            coalesce(v_uploader_name, 'Designer') || ' uploaded new deliverable "' || new.asset_name || '" to project "' || coalesce(v_project_name, 'Project') || '" for your review.',
            'asset_uploaded'
          );
        end if;
      end;
    elsif tg_op = 'UPDATE' then
      if old.status is distinct from new.status then
        declare
          v_approver_name text;
          v_approver_role text;
        begin
          if new.approved_by is not null then
            select name, role into v_approver_name, v_approver_role
            from public.users
            where user_id = new.approved_by;
          end if;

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
              'Your asset "' || new.asset_name || '" was approved' || case when v_approver_name is not null then ' by ' || v_approver_name || ' (' || coalesce(v_approver_role, 'Creative Lead') || ')' else '' end || '.',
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
              'Revision requested on your asset "' || new.asset_name || '"' || case when v_approver_name is not null then ' by ' || v_approver_name || ' (' || coalesce(v_approver_role, 'Creative Lead') || ')' else '' end || '.',
              'revision_requested'
            );
          end if;
        end;
      end if;
    end if;
    return new;
  end if;

  return null;
end;
$$;
