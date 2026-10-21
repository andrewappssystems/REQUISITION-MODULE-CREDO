-- Requests remain pending until payment or rejection.
update public.requisitions
set status = 'Pending',
    approved_by = null,
    approved_at = null
where status::text in ('Approved', 'Carried Forward');

alter table public.requisitions
  add constraint requisitions_status_workflow_check
  check (status::text in ('Pending', 'Paid', 'Rejected'));

create or replace function public.set_new_requisition_pending()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.status := 'Pending';
  new.paid_at := null;
  new.approved_by := null;
  new.approved_at := null;
  return new;
end;
$$;

create trigger requisitions_start_pending
  before insert on public.requisitions
  for each row execute function public.set_new_requisition_pending();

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
    raise exception 'Only office staff and managers can change request status.';
  end if;
  if p_new_status::text not in ('Pending', 'Paid', 'Rejected') then
    raise exception 'Status must be Pending, Paid, or Rejected.';
  end if;

  select status into v_old_status
  from public.requisitions
  where id = p_req_id and deleted = false;
  if not found then
    raise exception 'Request not found.';
  end if;

  select full_name into v_name from public.profiles where id = p_user_id;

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

create or replace function public.get_dashboard_kpis()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object(
    'total', count(*),
    'pending', count(*) filter (where status::text = 'Pending'),
    'paid', count(*) filter (where status::text = 'Paid'),
    'rejected', count(*) filter (where status::text = 'Rejected'),
    'total_spend', coalesce(sum(subtotal), 0),
    'active_estates', (select count(*) from public.estates where active = true)
  )
  from public.requisitions
  where deleted = false;
$$;

create or replace function public.get_period_report(
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  estate_id uuid,
  estate_name text,
  rent_collected numeric,
  req_count bigint,
  estate_total numeric,
  requests json
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    e.id,
    e.name,
    public.get_estate_revenue(e.id, p_from::date, p_to::date),
    count(r.id),
    coalesce(sum(r.subtotal), 0),
    json_agg(
      json_build_object(
        'id', r.id,
        'req_code', r.req_code,
        'category_name', r.category_name,
        'description', r.description,
        'reason', r.reason,
        'priority', r.priority,
        'quantity', r.quantity,
        'unit_cost', r.unit_cost,
        'subtotal', r.subtotal,
        'vendor_cost', r.vendor_cost,
        'markup', r.markup,
        'vendor_name', r.vendor_name,
        'status', r.status,
        'notes', r.notes,
        'payment_notes', r.payment_notes,
        'submitted_at', r.submitted_at
      ) order by r.submitted_at
    )
  from public.estates e
  join public.requisitions r on r.estate_id = e.id
  where r.deleted = false
    and r.status::text = 'Pending'
    and public.is_staff_or_above()
    and r.submitted_at >= p_from
    and r.submitted_at < p_to + interval '1 day'
  group by e.id, e.name
  order by e.name;
$$;

create table public.app_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null default 'System',
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  entity_table text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create index app_audit_log_created_at_idx on public.app_audit_log(created_at desc);
create index app_audit_log_entity_idx on public.app_audit_log(entity_table, entity_id);

alter table public.app_audit_log enable row level security;
grant select on public.app_audit_log to authenticated;
grant all on public.app_audit_log to service_role;

create policy "app audit: managers read"
  on public.app_audit_log for select
  using (public.is_manager());

create or replace function public.capture_app_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_entity_id text;
  v_action text := tg_op;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_entity_id := coalesce(v_new->>'id', v_new->>'key');
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_entity_id := coalesce(v_new->>'id', v_new->>'key');
    if v_old = v_new then
      return new;
    end if;
  else
    v_old := to_jsonb(old);
    v_entity_id := coalesce(v_old->>'id', v_old->>'key');
  end if;

  select full_name into v_actor_name
  from public.profiles
  where id = v_actor_id;

  insert into public.app_audit_log (
    actor_id, actor_name, action, entity_table, entity_id, old_data, new_data
  )
  values (
    v_actor_id, coalesce(v_actor_name, 'System'), v_action,
    tg_table_name, v_entity_id, v_old, v_new
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array[
    'profiles', 'estates', 'categories', 'payment_methods',
    'requisitions', 'revenue_entries', 'app_settings'
  ] loop
    execute format(
      'create trigger app_audit_%I after insert or update or delete on public.%I for each row execute function public.capture_app_audit()',
      v_table, v_table
    );
  end loop;
end;
$$;
