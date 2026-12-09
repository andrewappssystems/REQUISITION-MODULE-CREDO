drop view public.v_estate_arrears;
drop view public.v_tenancy_arrears;

create view public.v_tenancy_arrears
with (security_invoker = true)
as
with charge_totals as (
  select tenancy_id, sum(amount) as charges_total
  from public.rent_charges
  group by tenancy_id
),
latest_charges as (
  select tenancy_id, max(due_date) as latest_due_date
  from public.rent_charges
  group by tenancy_id
),
payment_totals as (
  select p.tenancy_id, sum(p.amount) as payments_total
  from public.rent_payments p
  left join public.arrears_opening o on o.tenancy_id = p.tenancy_id
  where o.as_of is null or p.paid_on > o.as_of
  group by p.tenancy_id
),
base as (
  select
    u.estate_id,
    e.name as estate_name,
    u.id as unit_id,
    u.unit_label,
    t.id as tenancy_id,
    tenant.id as tenant_id,
    tenant.full_name as tenant_name,
    tenant.phone,
    t.monthly_rent,
    t.rent_due_day,
    (t.move_out_date is not null) as is_vacated,
    coalesce(o.amount, 0)::numeric(14,2) as opening_amount,
    o.as_of as opening_as_of,
    coalesce(ct.charges_total, 0)::numeric as charges_total,
    coalesce(pt.payments_total, 0)::numeric as payments_total
  from public.tenancies t
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  left join public.arrears_opening o on o.tenancy_id = t.id
  left join charge_totals ct on ct.tenancy_id = t.id
  left join payment_totals pt on pt.tenancy_id = t.id
  where public.can_view_arrears()
),
calculated as (
  select
    base.*,
    (base.opening_amount + base.charges_total - base.payments_total) as balance,
    case
      when base.monthly_rent = 0 then 0::numeric
      else ceil(
        (base.opening_amount + base.charges_total - base.payments_total)
        / base.monthly_rent
      )
    end as months_behind,
    coalesce(
      lc.latest_due_date,
      pg_catalog.make_date(2026, 12, base.rent_due_day::integer)
    ) as latest_due_date
  from base
  left join latest_charges lc on lc.tenancy_id = base.tenancy_id
)
select
  estate_id,
  estate_name,
  unit_id,
  unit_label,
  tenancy_id,
  tenant_id,
  tenant_name,
  phone,
  monthly_rent,
  rent_due_day,
  is_vacated,
  opening_amount,
  opening_as_of,
  charges_total,
  payments_total,
  balance,
  months_behind,
  latest_due_date,
  (latest_due_date - (months_behind::double precision * interval '1 month'))::date as paid_till,
  case
    when months_behind >= 3 then 'red'
    when months_behind between 1 and 2 then 'amber'
    when months_behind = 0 then 'green'
    else 'blue'
  end as status_colour
from calculated
where not is_vacated or balance <> 0;

create view public.v_estate_arrears
with (security_invoker = true)
as
select
  e.id as estate_id,
  e.name as estate_name,
  count(v.tenancy_id)::bigint as tenant_count,
  count(v.tenancy_id) filter (where v.balance > 0)::bigint as tenants_in_arrears,
  coalesce(sum(greatest(v.balance, 0)), 0)::numeric as total_positive_balance,
  enforcement.agent_name
from public.estates e
left join public.v_tenancy_arrears v on v.estate_id = e.id
left join public.estate_enforcement enforcement on enforcement.estate_id = e.id
where public.can_view_arrears()
group by e.id, e.name, enforcement.agent_name;

grant select on public.v_tenancy_arrears, public.v_estate_arrears to authenticated;

alter table public.arrears_opening
  drop column paid_till_date;
