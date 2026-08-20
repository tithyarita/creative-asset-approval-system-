-- =========================================================================
-- MIGRATION: Fix audit_logs trigger function
-- Handles NEW/OLD variable checks safely based on trigger operations (tg_op)
-- to avoid errors like: record "old" has no field "user_id" / record "new" is not assigned yet
-- =========================================================================

create or replace function public.create_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_user_role text;
  v_user_name text;
  v_action public.audit_action;
  v_resource_name text;
  v_record_id uuid;
  v_description text;
  v_old_data jsonb := null;
  v_new_data jsonb := null;
begin
  -- Get the current authenticated user ID (always the logged-in user performing the delete/update)
  v_user_id := auth.uid();

  -- Bypass logging for background system / service role events
  if v_user_id is null then
    if tg_op = 'DELETE' then
      return old;
    else
      return new;
    end if;
  end if;

  -- Look up user role and name from public.users using auth.uid()
  select u.role, u.name into v_user_role, v_user_name
  from public.users u
  where u.user_id = v_user_id;

  -- Default values if not found
  if v_user_role is null then
    v_user_role := 'User';
  end if;
  if v_user_name is null then
    v_user_name := 'Guest';
  end if;

  -- Capture before/after values in old_data and new_data
  if tg_op = 'INSERT' then
    v_new_data := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_old_data := to_jsonb(old);
    v_new_data := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_old_data := to_jsonb(old);
  end if;

  -- Safely extract record_id based on table name and operation (avoiding NEW/OLD scope errors)
  if tg_op = 'DELETE' then
    if tg_table_name = 'projects' then
      v_record_id := old.project_id;
    elsif tg_table_name = 'assets' then
      v_record_id := old.asset_id;
    elsif tg_table_name = 'comments' then
      v_record_id := old.comment_id;
    elsif tg_table_name = 'asset_versions' then
      v_record_id := old.version_id;
    elsif tg_table_name = 'users' then
      v_record_id := old.user_id;
    elsif tg_table_name = 'project_tasks' then
      v_record_id := old.task_id;
    elsif tg_table_name = 'task_assignments' then
      v_record_id := old.assignment_id;
    else
      v_record_id := null;
    end if;
  else
    if tg_table_name = 'projects' then
      v_record_id := new.project_id;
    elsif tg_table_name = 'assets' then
      v_record_id := new.asset_id;
    elsif tg_table_name = 'comments' then
      v_record_id := new.comment_id;
    elsif tg_table_name = 'asset_versions' then
      v_record_id := new.version_id;
    elsif tg_table_name = 'users' then
      v_record_id := new.user_id;
    elsif tg_table_name = 'project_tasks' then
      v_record_id := new.task_id;
    elsif tg_table_name = 'task_assignments' then
      v_record_id := new.assignment_id;
    else
      v_record_id := null;
    end if;
  end if;

  -- Determine action and build description based on TG_OP and table name
  if tg_table_name = 'projects' then
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_resource_name := new.project_name;
      v_description := 'Created project ' || new.project_name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_resource_name := new.project_name;
      
      -- Skip logging if no relevant columns changed to avoid noise
      if old.status is not distinct from new.status and
         old.projects_file is not distinct from new.projects_file and
         old.creative_lead_id is not distinct from new.creative_lead_id and
         old.designer_name is not distinct from new.designer_name and
         old.manager_lead_name is not distinct from new.manager_lead_name then
        return new;
      end if;

      if old.status is distinct from new.status and new.status = 'Approved' then
        v_action := 'APPROVE';
        v_description := 'Approved project ' || new.project_name || ' by ' || v_user_name;
      else
        v_action := 'UPDATE';
        v_description := 'Updated project ' || new.project_name;

        -- Check assignments and append to description
        declare
          v_assignments text := '';
        begin
          if (old.creative_lead_id is null and new.creative_lead_id is not null) or 
             (old.creative_lead_id is distinct from new.creative_lead_id and new.creative_lead_id is not null) then
            declare
              v_lead_name text;
            begin
              select name into v_lead_name from public.users where user_id = new.creative_lead_id;
              if v_lead_name is not null then
                v_assignments := v_assignments || ' and assigned Creative Lead ' || v_lead_name;
              end if;
            end;
          end if;

          if (old.designer_name is null and new.designer_name is not null) or 
             (old.designer_name is distinct from new.designer_name and new.designer_name is not null) then
            v_assignments := v_assignments || ' and assigned Designer ' || new.designer_name;
          end if;

          if (old.manager_lead_name is null and new.manager_lead_name is not null) or 
             (old.manager_lead_name is distinct from new.manager_lead_name and new.manager_lead_name is not null) then
            v_assignments := v_assignments || ' and assigned Account Service ' || new.manager_lead_name;
          end if;

          if v_assignments <> '' then
            v_description := v_description || v_assignments;
          end if;
        end;

        v_description := v_description || ' by ' || v_user_name;
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.project_name;
      v_description := 'Deleted project ' || old.project_name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'assets' then
    if tg_op = 'INSERT' then
      v_action := 'UPLOAD';
      v_resource_name := new.asset_name;
      v_description := 'Uploaded asset ' || new.asset_name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_resource_name := new.asset_name;
      if old.status is distinct from new.status then
        if new.status = 'Approved' then
          v_action := 'APPROVE';
          v_description := 'Approved asset ' || new.asset_name || ' by ' || v_user_name;
        elsif new.status = 'Revision' then
          v_action := 'REJECT';
          v_description := 'Requested revision for asset ' || new.asset_name || ' by ' || v_user_name;
        else
          v_action := 'UPDATE';
          v_description := 'Updated asset ' || new.asset_name || ' status to ' || new.status || ' by ' || v_user_name;
        end if;
      else
        v_action := 'UPDATE';
        v_description := 'Updated asset ' || new.asset_name || ' by ' || v_user_name;
      end if;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.asset_name;
      v_description := 'Deleted asset ' || old.asset_name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'asset_versions' then
    if tg_op = 'INSERT' then
      v_action := 'UPLOAD';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = new.asset_id;
      v_description := 'Uploaded new version for asset ' || coalesce(v_resource_name, 'unknown') || ' by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      select a.asset_name into v_resource_name
      from public.assets a
      where a.asset_id = old.asset_id;
      v_description := 'Deleted version of asset ' || coalesce(v_resource_name, 'unknown') || ' by ' || v_user_name;
    else
      if tg_op = 'DELETE' then
        return old;
      else
        return new;
      end if;
    end if;

  elsif tg_table_name = 'comments' then
    declare
      v_comm_text text;
    begin
      if tg_op = 'INSERT' then
        v_comm_text := new.comment;
      else
        v_comm_text := old.comment;
      end if;
      
      if length(v_comm_text) > 80 then
        v_comm_text := substring(v_comm_text from 1 for 80) || '...';
      end if;

      if tg_op = 'INSERT' then
        v_action := 'COMMENT';
        if new.asset_id is not null then
          select a.asset_name into v_resource_name
          from public.assets a
          where a.asset_id = new.asset_id;
          
          if new.comment like '[Client Feedback%' then
            v_description := 'Logged client feedback on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          else
            v_description := 'Added comment on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          end if;
        else
          select p.project_name into v_resource_name
          from public.projects p
          where p.project_id = new.project_id;
          
          if new.comment like '[Client Feedback%' then
            v_description := 'Logged client feedback on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          else
            v_description := 'Added comment on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
          end if;
        end if;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        if old.asset_id is not null then
          select a.asset_name into v_resource_name
          from public.assets a
          where a.asset_id = old.asset_id;
          v_description := 'Deleted comment on asset ' || coalesce(v_resource_name, 'unknown asset') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
        else
          select p.project_name into v_resource_name
          from public.projects p
          where p.project_id = old.project_id;
          v_description := 'Deleted comment on project ' || coalesce(v_resource_name, 'unknown project') || ' by ' || v_user_name || ': "' || v_comm_text || '"';
        end if;
      else
        if tg_op = 'DELETE' then
          return old;
        else
          return new;
        end if;
      end if;
    end;

  elsif tg_table_name = 'users' then
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_resource_name := new.name;
      v_description := 'Created user ' || new.name || ' by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_action := 'UPDATE';
      v_resource_name := new.name;
      v_description := 'Updated user ' || new.name || ' by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_resource_name := old.name;
      v_description := 'Deleted user ' || old.name || ' by ' || v_user_name;
    end if;

  elsif tg_table_name = 'project_tasks' then
    declare
      v_proj_name text;
    begin
      select project_name into v_proj_name 
      from public.projects 
      where project_id = case when tg_op = 'DELETE' then old.project_id else new.project_id end;
      
      v_resource_name := case when tg_op = 'DELETE' then old.task_name else new.task_name end;
      
      if tg_op = 'INSERT' then
        v_action := 'CREATE';
        v_description := 'Created task "' || new.task_name || '" for project ' || v_proj_name || ' by ' || v_user_name;
      elsif tg_op = 'UPDATE' then
        v_action := 'UPDATE';
        if old.status is distinct from new.status then
          v_description := 'Updated task "' || new.task_name || '" status to ' || new.status || ' for project ' || v_proj_name || ' by ' || v_user_name;
        else
          v_description := 'Updated task "' || new.task_name || '" for project ' || v_proj_name || ' by ' || v_user_name;
        end if;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        v_description := 'Deleted task "' || old.task_name || '" from project ' || v_proj_name || ' by ' || v_user_name;
      end if;
    end;

  elsif tg_table_name = 'task_assignments' then
    declare
      v_task_id uuid;
      v_designer_id uuid;
      v_task_name text;
      v_designer_name text;
      v_proj_id uuid;
      v_proj_name text;
    begin
      v_task_id := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
      v_designer_id := case when tg_op = 'DELETE' then old.designer_id else new.designer_id end;
      
      select task_name, project_id into v_task_name, v_proj_id from public.project_tasks where task_id = v_task_id;
      select name into v_designer_name from public.users where user_id = v_designer_id;
      select project_name into v_proj_name from public.projects where project_id = v_proj_id;
      
      v_resource_name := coalesce(v_task_name, 'unknown task');
      
      if tg_op = 'INSERT' then
        v_action := 'CREATE';
        v_description := 'Assigned task "' || coalesce(v_task_name, 'unknown task') || '" to designer ' || coalesce(v_designer_name, 'unknown designer') || ' by ' || v_user_name;
      elsif tg_op = 'DELETE' then
        v_action := 'DELETE';
        v_description := 'Unassigned task "' || coalesce(v_task_name, 'unknown task') || '" from designer ' || coalesce(v_designer_name, 'unknown designer') || ' by ' || v_user_name;
      end if;
    end;

  else
    -- For any other table, use generic values
    if tg_op = 'INSERT' then
      v_action := 'CREATE';
      v_description := 'Created ' || tg_table_name || ' record by ' || v_user_name;
    elsif tg_op = 'UPDATE' then
      v_action := 'UPDATE';
      v_description := 'Updated ' || tg_table_name || ' record by ' || v_user_name;
    elsif tg_op = 'DELETE' then
      v_action := 'DELETE';
      v_description := 'Deleted ' || tg_table_name || ' record by ' || v_user_name;
    end if;
    v_resource_name := null;
  end if;

  -- Insert EXACTLY ONE audit log entry.
  insert into public.audit_logs (
    user_id, user_name, user_role,
    action, table_name, record_id, resource_name, description,
    old_data, new_data, created_at
  ) values (
    v_user_id,
    v_user_name,
    v_user_role,
    v_action,
    tg_table_name,
    v_record_id,
    v_resource_name,
    v_description,
    v_old_data,
    v_new_data,
    now()
  );

  if tg_op = 'DELETE' then
    return old;
  else
    return new;
  end if;
end;
$$;
