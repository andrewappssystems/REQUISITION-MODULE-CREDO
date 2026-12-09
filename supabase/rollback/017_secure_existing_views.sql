-- WARNING: This rollback restores owner-executed views and a global KPI RPC.
-- Applying it reintroduces the access-control exposure fixed by migration 017.

create or replace view public.v_requisitions as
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

create or replace view public.v_spend_by_estate as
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

create or replace view public.v_spend_by_category as
select
  r.category_name,
  count(r.id) as req_count,
  coalesce(sum(r.subtotal), 0) as total_spend
from public.requisitions r
where r.deleted = false
  and r.category_name is not null
group by r.category_name
order by total_spend desc;

create or replace view public.v_monthly_spend as
select
  date_trunc('month', submitted_at) as month,
  count(*) as req_count,
  coalesce(sum(subtotal), 0) as total_spend
from public.requisitions
where deleted = false
group by 1
order by 1;

alter view public.v_requisitions reset (security_invoker);
alter view public.v_spend_by_estate reset (security_invoker);
alter view public.v_spend_by_category reset (security_invoker);
alter view public.v_monthly_spend reset (security_invoker);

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

grant execute on function public.get_dashboard_kpis() to public;
