-- MIGRATION: Fix task_assignments notification type from 'project_assigned' to 'task_assigned'
-- This ensures task assignment notifications are correctly typed as 'task_assigned' rather than 'project_assigned'.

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

        -- 2. Notify ALL Account Service users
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
        select name, role into v_commenter_name, v_commenter_role
        from public.users
        where user_id = new.comment_by;

        if new.asset_id is not null then
          select uploaded_by, asset_name, project_id
          into v_uploader_id, v_asset_name, v_project_id
          from public.assets
          where asset_id = new.asset_id;

          select project_name, creative_lead_id
          into v_project_name, v_creative_lead_id
          from public.projects
          where project_id = v_project_id;

          if v_uploader_id is not null and v_uploader_id <> new.comment_by then
            insert into public.notifications (
              user_id,
              project_id,
              asset_id,
              title,
              message,
              type
            ) values (
              v_uploader_id,
              v_project_id,
              new.asset_id,
              'New Review Feedback',
              coalesce(v_commenter_name, 'Reviewer') || ' commented on deliverable "' || coalesce(v_asset_name, 'Asset') || '".',
              'comment_added'
            );
          end if;

          if v_creative_lead_id is not null and v_creative_lead_id <> new.comment_by and v_creative_lead_id <> v_uploader_id then
            insert into public.notifications (
              user_id,
              project_id,
              asset_id,
              title,
              message,
              type
            ) values (
              v_creative_lead_id,
              v_project_id,
              new.asset_id,
              'Project Deliverable Comment',
              coalesce(v_commenter_name, 'Team member') || ' posted feedback on "' || coalesce(v_asset_name, 'Asset') || '".',
              'comment_added'
            );
          end if;
        elsif new.project_id is not null then
          select project_name, creative_lead_id
          into v_project_name, v_creative_lead_id
          from public.projects
          where project_id = new.project_id;

          if v_creative_lead_id is not null and v_creative_lead_id <> new.comment_by then
            insert into public.notifications (
              user_id,
              project_id,
              title,
              message,
              type
            ) values (
              v_creative_lead_id,
              new.project_id,
              'Project Discussion Update',
              coalesce(v_commenter_name, 'Team member') || ' posted in project "' || coalesce(v_project_name, 'Project') || '" discussion.',
              'comment_added'
            );
          end if;
        end if;
      end;
    end if;
    return new;
  end if;

  return new;
end;
$$;
