alter table public.arrears_opening
  add column paid_till_month date,
  add column set_at timestamptz not null
    default timestamptz '2000-01-01 00:00:00+00';

alter table public.arrears_opening
  alter column set_at set default now();

alter table public.arrears_opening disable trigger arrears_opening_updated_at;
alter table public.arrears_opening disable trigger app_audit_arrears_opening;
update public.arrears_opening opening
set paid_till_month = (
  date '2026-12-01'
  - round(opening.amount / tenancy.monthly_rent)::integer * interval '1 month'
)::date
from public.tenancies tenancy
where tenancy.id = opening.tenancy_id
  and tenancy.monthly_rent > 0;
alter table public.arrears_opening enable trigger arrears_opening_updated_at;
alter table public.arrears_opening enable trigger app_audit_arrears_opening;

alter table public.arrears_opening
  add constraint arrears_opening_paid_till_month_first_day
  check (paid_till_month is null or extract(day from paid_till_month) = 1);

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
  where tenancy.id = p_tenancy_id;

  if not found then
    raise exception 'Tenancy not found.';
  end if;

  v_months_owed :=
    (2026 - extract(year from p_paid_till)::integer) * 12
    + (12 - extract(month from p_paid_till)::integer);

  insert into public.arrears_opening (
    tenancy_id,
    as_of,
    amount,
    paid_till_month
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

revoke all on function public.set_opening_paid_till(uuid, date)
  from public, anon, service_role;
grant execute on function public.set_opening_paid_till(uuid, date)
  to authenticated;

create or replace function public.tenancy_arrears(
  p_as_of date default current_date
)
returns table (
  estate_id uuid,
  estate_name text,
  unit_id uuid,
  unit_label text,
  tenancy_id uuid,
  tenant_id uuid,
  tenant_name text,
  phone text,
  monthly_rent numeric(14,2),
  rent_due_day smallint,
  is_vacated boolean,
  opening_amount numeric(14,2),
  opening_as_of date,
  charges_total numeric,
  payments_total numeric,
  balance numeric,
  months_behind numeric,
  latest_due_date date,
  paid_till date,
  status_colour text,
  opening_paid_till_date date,
  opening_set boolean,
  latest_due_month date,
  paid_till_month date,
  partial_paid_amount numeric,
  partial_advance_amount numeric,
  ahead_months numeric,
  partial_for_month date,
  status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with charge_totals as (
    select charge.tenancy_id, sum(charge.amount) as charges_total
    from public.rent_charges charge
    where charge.due_date <= p_as_of
    group by charge.tenancy_id
  ),
  latest_charges as (
    select charge.tenancy_id, max(charge.due_date) as latest_due_date
    from public.rent_charges charge
    where charge.due_date <= p_as_of
    group by charge.tenancy_id
  ),
  payment_totals as (
    select payment.tenancy_id, sum(payment.amount) as payments_total
    from public.rent_payments payment
    left join public.arrears_opening opening
      on opening.tenancy_id = payment.tenancy_id
    where payment.entered_at >= coalesce(
      opening.set_at,
      '-infinity'::timestamptz
    )
    group by payment.tenancy_id
  ),
  base as (
    select
      unit.estate_id,
      estate.name as estate_name,
      unit.id as unit_id,
      unit.unit_label,
      tenancy.id as tenancy_id,
      tenant.id as tenant_id,
      tenant.full_name as tenant_name,
      tenant.phone,
      tenancy.monthly_rent,
      tenancy.rent_due_day,
      (tenancy.move_out_date is not null) as is_vacated,
      tenancy.move_in_date,
      coalesce(opening.amount, 0)::numeric(14,2) as opening_amount,
      opening.as_of as opening_as_of,
      (opening.tenancy_id is not null) as opening_set,
      opening.paid_till_month as opening_paid_till_date,
      coalesce(charges.charges_total, 0)::numeric as charges_total,
      coalesce(payments.payments_total, 0)::numeric as payments_total,
      coalesce(
        latest.latest_due_date,
        pg_catalog.make_date(2026, 12, tenancy.rent_due_day::integer)
      ) as latest_due_date,
      greatest(
        date '2026-12-01',
        date_trunc('month', p_as_of::timestamp)::date
      ) as latest_due_month
    from public.tenancies tenancy
    join public.units unit on unit.id = tenancy.unit_id
    join public.estates estate on estate.id = unit.estate_id
    join public.tenants tenant on tenant.id = tenancy.tenant_id
    left join public.arrears_opening opening
      on opening.tenancy_id = tenancy.id
    left join charge_totals charges on charges.tenancy_id = tenancy.id
    left join payment_totals payments on payments.tenancy_id = tenancy.id
    left join latest_charges latest on latest.tenancy_id = tenancy.id
    where public.can_view_arrears()
  ),
  balances as (
    select
      base.*,
      (base.opening_amount + base.charges_total - base.payments_total) as balance,
      case
        when base.monthly_rent = 0 then 0::numeric
        else ceil(
          (base.opening_amount + base.charges_total - base.payments_total)
          / base.monthly_rent
        )
      end as months_behind
    from base
  ),
  calculated as (
    select
      balances.*,
      (
        balances.latest_due_month
        - (balances.months_behind::double precision * interval '1 month')
      )::date as calculated_paid_till_month,
      case
        when balances.monthly_rent = 0 then 0::numeric
        else greatest(-balances.months_behind, 0)
      end as ahead_months
    from balances
  )
  select
    calculated.estate_id,
    calculated.estate_name,
    calculated.unit_id,
    calculated.unit_label,
    calculated.tenancy_id,
    calculated.tenant_id,
    calculated.tenant_name,
    calculated.phone,
    calculated.monthly_rent,
    calculated.rent_due_day,
    calculated.is_vacated,
    calculated.opening_amount,
    calculated.opening_as_of,
    calculated.charges_total,
    calculated.payments_total,
    calculated.balance,
    calculated.months_behind,
    calculated.latest_due_date,
    calculated.calculated_paid_till_month,
    case
      when not calculated.opening_set
        and (calculated.move_in_date is null or calculated.move_in_date < date '2027-01-01')
        then 'green'
      when calculated.months_behind >= 3 then 'red'
      when calculated.months_behind between 1 and 2 then 'amber'
      when calculated.balance = 0 then 'green'
      when calculated.balance < 0 then 'blue'
      else 'amber'
    end,
    calculated.opening_paid_till_date,
    calculated.opening_set,
    calculated.latest_due_month,
    calculated.calculated_paid_till_month,
    case
      when calculated.balance > 0 then
        calculated.months_behind * calculated.monthly_rent - calculated.balance
      else 0::numeric
    end,
    case
      when calculated.balance < 0 then
        (-calculated.balance) - (-calculated.months_behind) * calculated.monthly_rent
      else 0::numeric
    end,
    calculated.ahead_months,
    (calculated.calculated_paid_till_month + interval '1 month')::date,
    case
      when not calculated.opening_set
        and (calculated.move_in_date is null or calculated.move_in_date < date '2027-01-01')
        then 'not_set'
      when calculated.months_behind >= 3 then 'red'
      when calculated.months_behind between 1 and 2 then 'amber'
      when calculated.balance = 0 then 'green'
      when calculated.balance < 0 then 'blue'
      else 'amber'
    end
  from calculated
  where not calculated.is_vacated or calculated.balance <> 0;
$$;

revoke all on function public.tenancy_arrears(date)
  from public, anon, service_role;
grant execute on function public.tenancy_arrears(date) to authenticated;

create or replace view public.v_tenancy_arrears
with (security_invoker = true)
as
select
  arrears.estate_id,
  arrears.estate_name,
  arrears.unit_id,
  arrears.unit_label,
  arrears.tenancy_id,
  arrears.tenant_id,
  arrears.tenant_name,
  arrears.phone,
  arrears.monthly_rent::numeric(14,2) as monthly_rent,
  arrears.rent_due_day,
  arrears.is_vacated,
  arrears.opening_amount::numeric(14,2) as opening_amount,
  arrears.opening_as_of,
  arrears.charges_total,
  arrears.payments_total,
  arrears.balance,
  arrears.months_behind,
  arrears.latest_due_date,
  arrears.paid_till,
  arrears.status_colour,
  arrears.opening_paid_till_date,
  arrears.opening_set,
  arrears.latest_due_month,
  arrears.paid_till_month,
  arrears.partial_paid_amount,
  arrears.partial_advance_amount,
  arrears.ahead_months,
  arrears.partial_for_month,
  arrears.status
from public.tenancy_arrears(current_date) arrears;

create or replace view public.v_estate_arrears
with (security_invoker = true)
as
select
  estate.id as estate_id,
  estate.name as estate_name,
  count(arrears.tenancy_id)::bigint as tenant_count,
  count(arrears.tenancy_id) filter (where arrears.balance > 0)::bigint as tenants_in_arrears,
  coalesce(sum(greatest(arrears.balance, 0)), 0)::numeric as total_positive_balance,
  enforcement.agent_name
from public.estates estate
left join public.v_tenancy_arrears arrears
  on arrears.estate_id = estate.id
  and arrears.status <> 'not_set'
left join public.estate_enforcement enforcement
  on enforcement.estate_id = estate.id
where public.can_view_arrears()
group by estate.id, estate.name, enforcement.agent_name;

create or replace function public.estate_payment_totals(p_from date, p_to date)
returns table (
  estate_id uuid,
  tenant_payments_total numeric,
  rent_collected_logged numeric,
  difference numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with tenant_payments as (
    select unit.estate_id, sum(payment.amount) as total
    from public.rent_payments payment
    join public.tenancies tenancy on tenancy.id = payment.tenancy_id
    join public.units unit on unit.id = tenancy.unit_id
    join public.v_tenancy_arrears arrears
      on arrears.tenancy_id = tenancy.id
      and arrears.status <> 'not_set'
    where payment.paid_on between p_from and p_to
    group by unit.estate_id
  ),
  logged_revenue as (
    select revenue.estate_id, sum(revenue.amount) as total
    from public.revenue_entries revenue
    where revenue.period_from <= p_to
      and revenue.period_to >= p_from
    group by revenue.estate_id
  )
  select
    estate.id,
    coalesce(tenant_payments.total, 0)::numeric,
    coalesce(logged_revenue.total, 0)::numeric,
    (
      coalesce(tenant_payments.total, 0) - coalesce(logged_revenue.total, 0)
    )::numeric
  from public.estates estate
  left join tenant_payments on tenant_payments.estate_id = estate.id
  left join logged_revenue on logged_revenue.estate_id = estate.id
  where public.can_view_arrears();
$$;

revoke all on function public.estate_payment_totals(date, date)
  from public, anon, service_role;
grant execute on function public.estate_payment_totals(date, date)
  to authenticated;

create or replace function public.arrears_estate_subtotals(
  p_search text default null,
  p_estate_id uuid default null,
  p_colour text default null,
  p_show_vacated boolean default false
)
returns table (
  estate_id uuid,
  estate_name text,
  subtotal numeric,
  tenant_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    arrears.estate_id,
    max(arrears.estate_name),
    sum(arrears.balance)::numeric,
    count(*)::bigint
  from public.v_tenancy_arrears arrears
  where public.can_view_arrears()
    and arrears.status <> 'not_set'
    and (not arrears.is_vacated or (p_show_vacated and arrears.balance > 0))
    and (p_estate_id is null or arrears.estate_id = p_estate_id)
    and (p_colour is null or arrears.status_colour = p_colour)
    and (p_colour in ('green', 'blue') or arrears.balance > 0)
    and (
      p_search is null
      or arrears.tenant_name ilike '%' || p_search || '%' escape E'\\'
      or coalesce(arrears.phone, '') ilike '%' || p_search || '%' escape E'\\'
      or arrears.unit_label ilike '%' || p_search || '%' escape E'\\'
      or arrears.estate_name ilike '%' || p_search || '%' escape E'\\'
    )
  group by arrears.estate_id;
$$;

revoke all on function public.arrears_estate_subtotals(text, uuid, text, boolean)
  from public, anon, service_role;
grant execute on function public.arrears_estate_subtotals(text, uuid, text, boolean)
  to authenticated;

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
  left join public.arrears_opening opening
    on opening.tenancy_id = tenancy.id
  where tenancy.id = p_tenancy_id;

  if not found then
    raise exception 'Tenancy not found.';
  end if;

  if not v_opening_exists
     and (v_move_in_date is null or v_move_in_date < date '2027-01-01') then
    raise exception 'Set this tenant''s paid-till month first';
  end if;

  insert into public.rent_payments (
    tenancy_id,
    amount,
    paid_on,
    method,
    reference,
    notes,
    entered_by
  )
  values (
    p_tenancy_id,
    p_amount,
    p_paid_on,
    p_method,
    p_reference,
    p_notes,
    auth.uid()
  );

  return query
  select
    arrears.estate_id,
    arrears.estate_name,
    arrears.unit_id,
    arrears.unit_label,
    arrears.tenancy_id,
    arrears.tenant_id,
    arrears.tenant_name,
    arrears.phone,
    arrears.monthly_rent::numeric(14,2),
    arrears.rent_due_day,
    arrears.is_vacated,
    arrears.opening_amount::numeric(14,2),
    arrears.opening_as_of,
    arrears.charges_total,
    arrears.payments_total,
    arrears.balance,
    arrears.months_behind,
    arrears.latest_due_date,
    arrears.paid_till,
    arrears.status_colour,
    arrears.opening_paid_till_date,
    arrears.opening_set,
    arrears.latest_due_month,
    arrears.paid_till_month,
    arrears.partial_paid_amount,
    arrears.partial_advance_amount,
    arrears.ahead_months,
    arrears.partial_for_month,
    arrears.status
  from public.tenancy_arrears(current_date) arrears
  where arrears.tenancy_id = p_tenancy_id;
end;
$$;

revoke all on function public.record_rent_payment(uuid, numeric, date, text, text, text)
  from public, anon, service_role;
grant execute on function public.record_rent_payment(uuid, numeric, date, text, text, text)
  to authenticated;
