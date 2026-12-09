create or replace view public.v_requisitions
with (security_invoker = true)
as
select
  r.id,
  r.req_code,
  r.week_label,
  r.estate_id,
  e.name as estate_name,
  e.estate_code,
  r.category_id,
  r.category_name,
  r.description,
  r.reason,
  r.priority,
  r.quantity,
  r.unit_cost,
  r.subtotal,
  r.vendor_cost,
  r.markup,
  r.vendor_name,
  r.status,
  r.requested_by,
  r.requested_by_name,
  r.approved_by,
  p_approver.full_name as approved_by_name,
  r.approved_at,
  r.payment_method_id,
  r.payment_method_name,
  r.paid_at,
  r.notes,
  r.payment_notes,
  r.deleted,
  r.deleted_at,
  r.submitted_at,
  r.updated_at
from public.requisitions r
join public.estates e on e.id = r.estate_id
left join public.profiles p_approver on p_approver.id = r.approved_by
where r.deleted = false;

create or replace view public.v_spend_by_estate
with (security_invoker = true)
as
select
  e.id,
  e.name,
  count(r.id) as req_count,
  coalesce(sum(r.subtotal), 0) as total_spend
from public.estates e
left join public.requisitions r
  on r.estate_id = e.id and r.deleted = false
group by e.id, e.name
order by total_spend desc;

create or replace view public.v_spend_by_category
with (security_invoker = true)
as
select
  r.category_name,
  count(r.id) as req_count,
  coalesce(sum(r.subtotal), 0) as total_spend
from public.requisitions r
where r.deleted = false
  and r.category_name is not null
group by r.category_name
order by total_spend desc;

create or replace view public.v_monthly_spend
with (security_invoker = true)
as
select
  date_trunc('month', submitted_at) as month,
  count(*) as req_count,
  coalesce(sum(subtotal), 0) as total_spend
from public.requisitions
where deleted = false
group by 1
order by 1;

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
  select p.role::text
  into v_role
  from public.profiles p
  where p.id = auth.uid()
    and p.active = true;

  if v_role is null or v_role not in ('manager', 'office_staff', 'field_officer') then
    raise exception 'Dashboard KPIs are not available for this role.';
  end if;

  with visible_requisitions as (
    select r.*
    from public.requisitions r
    where r.deleted = false
      and (
        v_role in ('manager', 'office_staff')
        or r.requested_by = auth.uid()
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
          select count(distinct e.id)
          from public.estates e
          join visible_requisitions r on r.estate_id = e.id
          where e.active = true
        )
      end
  )
  into v_result
  from visible_requisitions;

  return v_result;
end;
$$;

revoke all on function public.get_dashboard_kpis() from public, anon, service_role;
grant execute on function public.get_dashboard_kpis() to authenticated;
