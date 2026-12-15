alter table public.estates
  add column deactivated_at timestamptz,
  add column deactivated_by uuid references public.profiles(id) on delete set null,
  add column deactivation_reason text;

create or replace function public.estate_is_visible(p_estate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_estate_id is null or exists (
    select 1
    from public.estates estate
    where estate.id = p_estate_id
      and estate.active = true
  );
$$;

create or replace function public.tenant_is_visible(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1
    from public.tenancies tenancy
    where tenancy.tenant_id = p_tenant_id
  ) or exists (
    select 1
    from public.tenancies tenancy
    join public.units unit on unit.id = tenancy.unit_id
    where tenancy.tenant_id = p_tenant_id
      and public.estate_is_visible(unit.estate_id)
  );
$$;

revoke all on function public.estate_is_visible(uuid)
  from public, anon, service_role;
revoke all on function public.tenant_is_visible(uuid)
  from public, anon, service_role;
grant execute on function public.estate_is_visible(uuid) to authenticated;
grant execute on function public.tenant_is_visible(uuid) to authenticated;

drop policy if exists "estates: staff read all" on public.estates;
drop policy if exists "estates: managers read all" on public.estates;
create policy "estates: managers read all"
  on public.estates for select
  using (public.is_manager());

create policy "hide inactive estates"
  on public.units as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create policy "hide inactive estates"
  on public.tenancies as restrictive for select to authenticated
  using (
    exists (
      select 1
      from public.units unit
      where unit.id = tenancies.unit_id
        and public.estate_is_visible(unit.estate_id)
    )
  );

create policy "hide inactive estates"
  on public.tenants as restrictive for select to authenticated
  using (public.tenant_is_visible(id));

create policy "hide inactive estates"
  on public.rent_charges as restrictive for select to authenticated
  using (
    exists (
      select 1
      from public.tenancies tenancy
      join public.units unit on unit.id = tenancy.unit_id
      where tenancy.id = rent_charges.tenancy_id
        and public.estate_is_visible(unit.estate_id)
    )
  );

create policy "hide inactive estates"
  on public.rent_payments as restrictive for select to authenticated
  using (
    exists (
      select 1
      from public.tenancies tenancy
      join public.units unit on unit.id = tenancy.unit_id
      where tenancy.id = rent_payments.tenancy_id
        and public.estate_is_visible(unit.estate_id)
    )
  );

create policy "hide inactive estates"
  on public.arrears_opening as restrictive for select to authenticated
  using (
    exists (
      select 1
      from public.tenancies tenancy
      join public.units unit on unit.id = tenancy.unit_id
      where tenancy.id = arrears_opening.tenancy_id
        and public.estate_is_visible(unit.estate_id)
    )
  );

create policy "hide inactive estates"
  on public.arrears_followups as restrictive for select to authenticated
  using (
    exists (
      select 1
      from public.tenancies tenancy
      join public.units unit on unit.id = tenancy.unit_id
      where tenancy.id = arrears_followups.tenancy_id
        and public.estate_is_visible(unit.estate_id)
    )
  );

create policy "hide inactive estates"
  on public.estate_enforcement as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create policy "hide inactive estates"
  on public.security_deposits as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create policy "hide inactive estates"
  on public.unit_renovations as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create policy "hide inactive estates"
  on public.requisitions as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create policy "hide inactive estates"
  on public.revenue_entries as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create or replace function public.guard_estate_deactivation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.active and not new.active
     and pg_catalog.current_setting('app.deactivating', true) is distinct from 'on' then
    raise exception 'Use Deactivate so the reason is recorded.';
  end if;
  return new;
end;
$$;

create trigger estates_guard_deactivation
  before update of active on public.estates
  for each row execute function public.guard_estate_deactivation();

revoke all on function public.guard_estate_deactivation()
  from public, anon, service_role;

create or replace function public.estate_deactivation_preview(p_estate_id uuid)
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result json;
begin
  if not public.is_manager() then
    raise exception 'Only managers can preview estate deactivation.';
  end if;

  if not exists (
    select 1
    from public.estates estate
    where estate.id = p_estate_id
      and estate.active = true
  ) then
    raise exception 'Active estate not found.';
  end if;

  select json_build_object(
    'occupied_tenants', coalesce(occupancy.occupied_tenants, 0),
    'tenants_owing', coalesce(arrears.tenants_owing, 0),
    'total_arrears', coalesce(arrears.total_arrears, 0),
    'pending_requests', coalesce(requests.pending_requests, 0)
  )
  into v_result
  from (select 1) singleton
  left join lateral (
    select count(distinct tenancy.tenant_id)::bigint as occupied_tenants
    from public.tenancies tenancy
    join public.units unit on unit.id = tenancy.unit_id
    where unit.estate_id = p_estate_id
      and unit.active = true
      and tenancy.move_out_date is null
  ) occupancy on true
  left join lateral (
    select
      count(distinct arrears.tenant_id) filter (
        where arrears.status <> 'not_set' and arrears.balance > 0
      )::bigint as tenants_owing,
      coalesce(sum(greatest(arrears.balance, 0)) filter (
        where arrears.status <> 'not_set'
      ), 0)::numeric as total_arrears
    from public.tenancy_arrears(current_date) arrears
    where arrears.estate_id = p_estate_id
  ) arrears on true
  left join lateral (
    select count(*)::bigint as pending_requests
    from public.requisitions requisition
    where requisition.estate_id = p_estate_id
      and requisition.deleted = false
      and requisition.status::text = 'Pending'
  ) requests on true;

  return v_result;
end;
$$;

create or replace function public.deactivate_estate(
  p_estate_id uuid,
  p_reason text,
  p_confirm_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estate_name text;
begin
  if not public.is_manager() then
    raise exception 'Only managers can deactivate estates.';
  end if;

  if length(btrim(coalesce(p_reason, ''))) < 10 then
    raise exception 'The deactivation reason must be at least 10 characters.';
  end if;

  select estate.name
  into v_estate_name
  from public.estates estate
  where estate.id = p_estate_id
    and estate.active = true
  for update;

  if not found then
    raise exception 'Active estate not found.';
  end if;

  if lower(btrim(coalesce(p_confirm_name, ''))) <> lower(btrim(v_estate_name)) then
    raise exception 'Type the estate name exactly to confirm deactivation.';
  end if;

  perform pg_catalog.set_config('app.deactivating', 'on', true);

  update public.estates
  set active = false,
      deactivated_at = now(),
      deactivated_by = auth.uid(),
      deactivation_reason = btrim(p_reason)
  where id = p_estate_id
    and active = true;

  if not found then
    raise exception 'Active estate not found.';
  end if;
  perform pg_catalog.set_config('app.deactivating', 'off', true);
end;
$$;

create or replace function public.reactivate_estate(p_estate_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can reactivate estates.';
  end if;

  update public.estates
  set active = true,
      deactivated_at = null,
      deactivated_by = null,
      deactivation_reason = null
  where id = p_estate_id
    and active = false;

  if not found then
    raise exception 'Inactive estate not found.';
  end if;
end;
$$;

create or replace function public.inactive_estates_summary()
returns table (
  estate_id uuid,
  estate_name text,
  units bigint,
  occupied_tenants bigint,
  tenants_owing bigint,
  total_arrears numeric,
  deactivated_at timestamptz,
  deactivated_by_name text,
  deactivation_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_manager() then
    raise exception 'Only managers can view inactive estates.';
  end if;

  return query
  with unit_counts as (
    select unit.estate_id, count(*)::bigint as units
    from public.units unit
    group by unit.estate_id
  ),
  occupancy as (
    select unit.estate_id, count(distinct tenancy.tenant_id)::bigint as occupied_tenants
    from public.tenancies tenancy
    join public.units unit on unit.id = tenancy.unit_id
    where unit.active = true
      and tenancy.move_out_date is null
    group by unit.estate_id
  ),
  arrears as (
    select
      arrears.estate_id,
      count(distinct arrears.tenant_id) filter (
        where arrears.status <> 'not_set' and arrears.balance > 0
      )::bigint as tenants_owing,
      coalesce(sum(greatest(arrears.balance, 0)) filter (
        where arrears.status <> 'not_set'
      ), 0)::numeric as total_arrears
    from public.tenancy_arrears(current_date) arrears
    group by arrears.estate_id
  )
  select
    estate.id,
    estate.name,
    coalesce(unit_counts.units, 0),
    coalesce(occupancy.occupied_tenants, 0),
    coalesce(arrears.tenants_owing, 0),
    coalesce(arrears.total_arrears, 0)::numeric,
    estate.deactivated_at,
    profile.full_name,
    estate.deactivation_reason
  from public.estates estate
  left join unit_counts on unit_counts.estate_id = estate.id
  left join occupancy on occupancy.estate_id = estate.id
  left join arrears on arrears.estate_id = estate.id
  left join public.profiles profile on profile.id = estate.deactivated_by
  where estate.active = false
  order by estate.deactivated_at desc nulls last, estate.name;
end;
$$;

revoke all on function public.estate_deactivation_preview(uuid)
  from public, anon, service_role;
revoke all on function public.deactivate_estate(uuid, text, text)
  from public, anon, service_role;
revoke all on function public.reactivate_estate(uuid)
  from public, anon, service_role;
revoke all on function public.inactive_estates_summary()
  from public, anon, service_role;
grant execute on function public.estate_deactivation_preview(uuid)
  to authenticated;
grant execute on function public.deactivate_estate(uuid, text, text)
  to authenticated;
grant execute on function public.reactivate_estate(uuid)
  to authenticated;
grant execute on function public.inactive_estates_summary()
  to authenticated;

create or replace function public.set_opening_paid_till(
  p_tenancy_id uuid,
  p_paid_till date
)
returns public.arrears_opening
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opening public.arrears_opening%rowtype;
  v_months_owed integer;
  v_monthly_rent numeric;
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance users can set the opening paid-till month.';
  end if;
  if p_tenancy_id is null or p_paid_till is null then
    raise exception 'A tenancy and paid-till date are required.';
  end if;
  if p_paid_till < date '2024-01-01' or p_paid_till > date '2028-12-31' then
    raise exception 'The paid-till date must be between January 2024 and December 2028.';
  end if;

  select tenancy.monthly_rent
  into v_monthly_rent
  from public.tenancies tenancy
  join public.units unit on unit.id = tenancy.unit_id
  join public.estates estate on estate.id = unit.estate_id
  where tenancy.id = p_tenancy_id
    and estate.active = true
  for update of estate;

  if not found then
    raise exception 'Active tenancy not found.';
  end if;

  v_months_owed :=
    (2026 - extract(year from p_paid_till)::integer) * 12
    + (12 - extract(month from p_paid_till)::integer);

  insert into public.arrears_opening (
    tenancy_id, as_of, amount, paid_till_month
  )
  values (
    p_tenancy_id,
    date '2026-12-31',
    v_months_owed * v_monthly_rent,
    date_trunc('month', p_paid_till::timestamp)::date
  )
  on conflict (tenancy_id) do update
  set as_of = excluded.as_of,
      amount = excluded.amount,
      paid_till_month = excluded.paid_till_month
  returning * into v_opening;

  return v_opening;
end;
$$;

create or replace function public.generate_rent_charges(
  p_as_of date default current_date
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted bigint;
begin
  if auth.role() is not null and not public.can_view_arrears() then
    raise exception 'Only managers and finance users can generate rent charges.';
  end if;
  if p_as_of is null then
    raise exception 'The as-of date cannot be null.';
  end if;

  insert into public.rent_charges (tenancy_id, due_date, amount)
  select
    tenancy.id,
    due_dates.due_date,
    tenancy.monthly_rent
  from public.tenancies tenancy
  join public.units unit on unit.id = tenancy.unit_id
  join public.estates estate
    on estate.id = unit.estate_id
    and estate.active = true
  cross join lateral pg_catalog.generate_series(
    pg_catalog.date_trunc('month', public.arrears_charge_start()::timestamp),
    pg_catalog.date_trunc('month', p_as_of::timestamp),
    interval '1 month'
  ) as months(month_start)
  cross join lateral (
    select pg_catalog.make_date(
      extract(year from months.month_start)::integer,
      extract(month from months.month_start)::integer,
      least(
        tenancy.rent_due_day,
        extract(
          day from (
            pg_catalog.date_trunc('month', months.month_start)
            + interval '1 month - 1 day'
          )
        )::integer
      )
    ) as due_date
  ) as due_dates
  where due_dates.due_date >= public.arrears_charge_start()
    and (tenancy.move_in_date is null or due_dates.due_date >= tenancy.move_in_date)
    and due_dates.due_date <= p_as_of
    and (tenancy.move_out_date is null or due_dates.due_date <= tenancy.move_out_date)
  on conflict (tenancy_id, due_date) where amount >= 0 do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

create or replace function public.record_rent_payment(
  p_tenancy_id uuid,
  p_amount numeric,
  p_paid_on date,
  p_method text,
  p_reference text,
  p_notes text
)
returns setof public.v_tenancy_arrears
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_move_in_date date;
  v_opening_exists boolean;
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance users can record rent payments.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be greater than zero.';
  end if;
  if p_tenancy_id is null or p_paid_on is null then
    raise exception 'A tenancy and paid-on date are required.';
  end if;

  select tenancy.move_in_date, opening.tenancy_id is not null
  into v_move_in_date, v_opening_exists
  from public.tenancies tenancy
  join public.units unit on unit.id = tenancy.unit_id
  join public.estates estate on estate.id = unit.estate_id
  left join public.arrears_opening opening on opening.tenancy_id = tenancy.id
  where tenancy.id = p_tenancy_id
    and estate.active = true
  for update of estate;

  if not found then
    raise exception 'Active tenancy not found.';
  end if;
  if not v_opening_exists
     and (v_move_in_date is null or v_move_in_date < date '2027-01-01') then
    raise exception 'Set this tenant''s paid-till month first';
  end if;

  insert into public.rent_payments (
    tenancy_id, amount, paid_on, method, reference, notes, entered_by
  )
  values (
    p_tenancy_id, p_amount, p_paid_on, p_method, p_reference, p_notes, auth.uid()
  );

  return query
  select arrears.*
  from public.v_tenancy_arrears arrears
  where arrears.tenancy_id = p_tenancy_id;
end;
$$;

create or replace function public.unassign_estates(p_estate_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance can unassign collection agents.';
  end if;
  if coalesce(cardinality(p_estate_ids), 0) = 0 then
    return;
  end if;

  delete from public.estate_enforcement enforcement
  using public.estates estate
  where enforcement.estate_id = any(p_estate_ids)
    and enforcement.estate_id = estate.id
    and estate.active = true
    and enforcement.agent_id is not null;
end;
$$;

create or replace function public.soft_delete_requisition(
  p_req_id uuid,
  p_user_id uuid,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'The supplied user does not match the signed-in account.';
  end if;
  if not public.is_manager() then
    raise exception 'Only managers can delete requests.';
  end if;

  perform 1
  from public.requisitions requisition
  join public.estates estate
    on estate.id = requisition.estate_id
    and estate.active = true
  where requisition.id = p_req_id
    and requisition.deleted = false
  for update of requisition, estate;
  if not found then
    raise exception 'Request not found, inactive, or already deleted.';
  end if;

  select profile.full_name
  into v_name
  from public.profiles profile
  where profile.id = p_user_id;

  update public.requisitions
  set deleted = true,
      deleted_at = now(),
      deleted_by = p_user_id
  where id = p_req_id;

  insert into public.audit_log (
    requisition_id, changed_by, changed_by_name, action, note
  )
  values (p_req_id, p_user_id, v_name, 'deleted', p_note);
end;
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

  select requisition.status
  into v_old_status
  from public.requisitions requisition
  join public.estates estate
    on estate.id = requisition.estate_id
    and estate.active = true
  where requisition.id = p_req_id
    and requisition.deleted = false
  for update of requisition, estate;
  if not found then
    raise exception 'Request not found, inactive, or has been deleted.';
  end if;

  select profile.full_name
  into v_name
  from public.profiles profile
  where profile.id = p_user_id;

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
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_result json;
begin
  if not public.can_use_requisitions() then
    raise exception 'Not allowed.';
  end if;

  select profile.role::text
  into v_role
  from public.profiles profile
  where profile.id = auth.uid()
    and profile.active = true;

  if v_role is null or v_role not in ('manager', 'office_staff', 'field_officer') then
    raise exception 'Dashboard KPIs are not available for this role.';
  end if;

  with visible_requisitions as (
    select requisition.*
    from public.requisitions requisition
    join public.estates estate
      on estate.id = requisition.estate_id
      and estate.active = true
    where requisition.deleted = false
      and (
        v_role in ('manager', 'office_staff')
        or requisition.requested_by = auth.uid()
      )
  )
  select json_build_object(
    'total', count(*),
    'pending', count(*) filter (where status::text = 'Pending'),
    'paid', count(*) filter (where status::text = 'Paid'),
    'rejected', count(*) filter (where status::text = 'Rejected'),
    'total_spend', coalesce(sum(subtotal), 0),
    'active_estates',
      case
        when v_role in ('manager', 'office_staff') then (
          select count(*) from public.estates where active = true
        )
        else (
          select count(distinct estate.id)
          from public.estates estate
          join visible_requisitions requisition
            on requisition.estate_id = estate.id
          where estate.active = true
        )
      end
  )
  into v_result
  from visible_requisitions;

  return v_result;
end;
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
    estate.id,
    estate.name,
    public.get_estate_revenue(estate.id, p_from::date, p_to::date),
    count(requisition.id),
    coalesce(sum(requisition.subtotal), 0),
    json_agg(
      json_build_object(
        'id', requisition.id,
        'req_code', requisition.req_code,
        'category_name', requisition.category_name,
        'description', requisition.description,
        'reason', requisition.reason,
        'priority', requisition.priority,
        'quantity', requisition.quantity,
        'unit_cost', requisition.unit_cost,
        'subtotal', requisition.subtotal,
        'vendor_cost', requisition.vendor_cost,
        'markup', requisition.markup,
        'vendor_name', requisition.vendor_name,
        'status', requisition.status,
        'notes', requisition.notes,
        'payment_notes', requisition.payment_notes,
        'submitted_at', requisition.submitted_at
      ) order by requisition.submitted_at
    )
  from public.estates estate
  join public.requisitions requisition on requisition.estate_id = estate.id
  where estate.active = true
    and requisition.deleted = false
    and requisition.status::text = 'Pending'
    and public.is_staff_or_above()
    and requisition.submitted_at >= p_from
    and requisition.submitted_at < p_to + interval '1 day'
  group by estate.id, estate.name
  order by estate.name;
$$;

create or replace view public.v_spend_by_estate
as
select
  estate.id,
  estate.name,
  count(requisition.id) as req_count,
  coalesce(sum(requisition.subtotal), 0) as total_spend
from public.estates estate
left join public.requisitions requisition
  on requisition.estate_id = estate.id
  and requisition.deleted = false
where estate.active = true
  and public.can_use_requisitions()
group by estate.id, estate.name
order by total_spend desc;

create or replace view public.v_spend_by_category
as
select
  requisition.category_name,
  count(requisition.id) as req_count,
  coalesce(sum(requisition.subtotal), 0) as total_spend
from public.requisitions requisition
join public.estates estate
  on estate.id = requisition.estate_id
  and estate.active = true
where requisition.deleted = false
  and requisition.category_name is not null
  and public.can_use_requisitions()
group by requisition.category_name
order by total_spend desc;

create or replace view public.v_monthly_spend
as
select
  date_trunc('month', requisition.submitted_at) as month,
  count(*) as req_count,
  coalesce(sum(requisition.subtotal), 0) as total_spend
from public.requisitions requisition
join public.estates estate
  on estate.id = requisition.estate_id
  and estate.active = true
where requisition.deleted = false
  and public.can_use_requisitions()
group by 1
order by 1;

create or replace view public.v_estate_arrears
with (security_invoker = true)
as
select
  estate.id as estate_id,
  estate.name as estate_name,
  count(arrears.tenancy_id)::bigint as tenant_count,
  count(arrears.tenancy_id) filter (where arrears.balance > 0)::bigint as tenants_in_arrears,
  coalesce(sum(greatest(arrears.balance, 0)), 0)::numeric as total_positive_balance,
  agent.name as agent_name,
  enforcement.agent_id
from public.estates estate
left join public.v_tenancy_arrears arrears
  on arrears.estate_id = estate.id
  and arrears.status <> 'not_set'
left join public.estate_enforcement enforcement
  on enforcement.estate_id = estate.id
left join public.collection_agents agent
  on agent.id = enforcement.agent_id
where estate.active = true
  and public.can_view_arrears()
group by estate.id, estate.name, agent.name, enforcement.agent_id;

revoke all on function public.generate_rent_charges(date)
  from public, anon;
grant execute on function public.generate_rent_charges(date) to authenticated;
revoke all on function public.set_opening_paid_till(uuid, date)
  from public, anon, service_role;
grant execute on function public.set_opening_paid_till(uuid, date) to authenticated;
revoke all on function public.record_rent_payment(uuid, numeric, date, text, text, text)
  from public, anon, service_role;
grant execute on function public.record_rent_payment(uuid, numeric, date, text, text, text)
  to authenticated;
revoke all on function public.unassign_estates(uuid[])
  from public, anon, service_role;
grant execute on function public.unassign_estates(uuid[]) to authenticated;
revoke all on function public.soft_delete_requisition(uuid, uuid, text)
  from public, anon;
grant execute on function public.soft_delete_requisition(uuid, uuid, text)
  to authenticated;
revoke all on function public.update_req_status(uuid, public.req_status, uuid, text)
  from public, anon;
grant execute on function public.update_req_status(uuid, public.req_status, uuid, text)
  to authenticated;
revoke all on function public.get_dashboard_kpis()
  from public, anon;
grant execute on function public.get_dashboard_kpis() to authenticated;
revoke all on function public.get_period_report(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.get_period_report(timestamptz, timestamptz)
  to authenticated;

