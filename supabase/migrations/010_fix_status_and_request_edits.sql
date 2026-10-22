-- Avoid relying on current_user_role(), which may not be present in older
-- deployments. Resolve active roles directly so status changes and RLS agree.
create or replace function public.is_staff_or_above()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and active = true
      and role::text in ('office_staff', 'manager')
  );
$$;

create or replace function public.is_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and active = true
      and role::text = 'manager'
  );
$$;

create or replace function public.update_req_status(
  p_req_id uuid,
  p_new_status public.req_status,
  p_user_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old_status public.req_status;
  v_name text;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'The supplied user does not match the signed-in account.';
  end if;
  if not public.is_staff_or_above() then
    raise exception 'Only active office staff and managers can change request status.';
  end if;
  if p_new_status::text not in ('Pending', 'Paid', 'Rejected') then
    raise exception 'Status must be Pending, Paid, or Rejected.';
  end if;

  select status
    into v_old_status
    from public.requisitions
    where id = p_req_id and deleted = false
    for update;
  if not found then
    raise exception 'Request not found or has been deleted.';
  end if;

  select full_name
    into v_name
    from public.profiles
    where id = p_user_id;

  update public.requisitions
  set status = p_new_status,
      paid_at = case
        when p_new_status::text = 'Paid' then coalesce(paid_at, now())
        when v_old_status::text = 'Paid' then null
        else paid_at
      end
  where id = p_req_id;

  insert into public.audit_log (
    requisition_id, changed_by, changed_by_name, action, old_value, new_value, note
  )
  values (
    p_req_id, p_user_id, v_name, 'status_change',
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_new_status),
    p_note
  );
end;
$$;

grant execute on function public.update_req_status(uuid, public.req_status, uuid, text)
  to authenticated;
