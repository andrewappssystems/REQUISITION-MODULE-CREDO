create table public.arrears_opening (
  tenancy_id uuid primary key references public.tenancies(id),
  as_of date not null,
  amount numeric(14,2) not null default 0,
  pending_months_text text,
  paid_till_text text
);

create table public.rent_charges (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid references public.tenancies(id),
  due_date date not null,
  amount numeric(14,2) not null,
  note text,
  unique (tenancy_id, due_date)
);

create table public.rent_payments (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid references public.tenancies(id),
  amount numeric(14,2) not null check (amount > 0),
  paid_on date not null,
  method text,
  reference text,
  notes text,
  entered_by uuid references public.profiles(id),
  entered_at timestamptz not null default now()
);

create table public.arrears_followups (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid references public.tenancies(id),
  followed_up_on date not null,
  by_name text,
  note text,
  promise_date date,
  promise_amount numeric(14,2),
  source text not null default 'manual',
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.estate_enforcement (
  estate_id uuid primary key references public.estates(id),
  agent_name text,
  notes text,
  updated_at timestamptz not null default now()
);

create index rent_payments_tenancy_paid_on_idx
  on public.rent_payments(tenancy_id, paid_on);
create index arrears_followups_tenancy_followed_up_idx
  on public.arrears_followups(tenancy_id, followed_up_on desc);

create trigger estate_enforcement_updated_at
  before update on public.estate_enforcement
  for each row execute function public.set_updated_at();

alter table public.arrears_opening enable row level security;
alter table public.rent_charges enable row level security;
alter table public.rent_payments enable row level security;
alter table public.arrears_followups enable row level security;
alter table public.estate_enforcement enable row level security;

grant select, insert, update, delete
  on public.arrears_opening, public.rent_charges, public.rent_payments,
     public.arrears_followups, public.estate_enforcement
  to authenticated;

create policy "arrears opening: arrears access"
  on public.arrears_opening for all
  using (public.can_view_arrears())
  with check (public.can_view_arrears());

create policy "rent charges: arrears read"
  on public.rent_charges for select
  using (public.can_view_arrears());
create policy "rent charges: arrears insert"
  on public.rent_charges for insert
  with check (public.can_view_arrears());
create policy "rent charges: arrears update"
  on public.rent_charges for update
  using (public.can_view_arrears())
  with check (public.can_view_arrears());
create policy "rent charges: managers delete"
  on public.rent_charges for delete
  using (public.is_manager());

create policy "rent payments: arrears read"
  on public.rent_payments for select
  using (public.can_view_arrears());
create policy "rent payments: arrears insert"
  on public.rent_payments for insert
  with check (public.can_view_arrears());
create policy "rent payments: arrears update"
  on public.rent_payments for update
  using (public.can_view_arrears())
  with check (public.can_view_arrears());
create policy "rent payments: managers delete"
  on public.rent_payments for delete
  using (public.is_manager());

create policy "arrears followups: arrears access"
  on public.arrears_followups for all
  using (public.can_view_arrears())
  with check (public.can_view_arrears());
create policy "estate enforcement: arrears access"
  on public.estate_enforcement for all
  using (public.can_view_arrears())
  with check (public.can_view_arrears());

create or replace function public.arrears_charge_start()
returns date
language sql
immutable
set search_path = ''
as $$
  select date '2027-01-01';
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
    t.id,
    due_dates.due_date,
    t.monthly_rent
  from public.tenancies t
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
        t.rent_due_day,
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
    and (t.move_in_date is null or due_dates.due_date >= t.move_in_date)
    and due_dates.due_date <= p_as_of
    and (t.move_out_date is null or due_dates.due_date <= t.move_out_date)
  on conflict (tenancy_id, due_date) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

revoke all on function public.arrears_charge_start() from public, anon, service_role;
revoke all on function public.generate_rent_charges(date) from public, anon, service_role;
grant execute on function public.arrears_charge_start() to authenticated;
grant execute on function public.generate_rent_charges(date) to authenticated;

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_extension
    where extname = 'pg_cron'
  ) then
    if not exists (
      select 1
      from cron.job
      where jobname = 'generate-rent-charges-daily'
    ) then
      execute $schedule$
        select cron.schedule(
          'generate-rent-charges-daily',
          '0 22 * * *',
          'select public.generate_rent_charges(current_date);'
        )
      $schedule$;
    end if;
  end if;
end;
$$;

create or replace view public.v_tenancy_arrears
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

create or replace view public.v_estate_arrears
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
    select u.estate_id, sum(p.amount) as total
    from public.rent_payments p
    join public.tenancies t on t.id = p.tenancy_id
    join public.units u on u.id = t.unit_id
    where p.paid_on between p_from and p_to
    group by u.estate_id
  ),
  logged_revenue as (
    select r.estate_id, sum(r.amount) as total
    from public.revenue_entries r
    where r.period_from <= p_to
      and r.period_to >= p_from
    group by r.estate_id
  )
  select
    e.id,
    coalesce(tp.total, 0)::numeric,
    coalesce(lr.total, 0)::numeric,
    (coalesce(tp.total, 0) - coalesce(lr.total, 0))::numeric
  from public.estates e
  left join tenant_payments tp on tp.estate_id = e.id
  left join logged_revenue lr on lr.estate_id = e.id
  where public.can_view_arrears();
$$;

revoke all on function public.estate_payment_totals(date, date)
  from public, anon, service_role;
grant execute on function public.estate_payment_totals(date, date) to authenticated;

grant select on public.v_tenancy_arrears, public.v_estate_arrears to authenticated;

create trigger app_audit_arrears_opening
  after insert or update or delete on public.arrears_opening
  for each row execute function public.capture_app_audit();
create trigger app_audit_rent_charges
  after insert or update or delete on public.rent_charges
  for each row execute function public.capture_app_audit();
create trigger app_audit_rent_payments
  after insert or update or delete on public.rent_payments
  for each row execute function public.capture_app_audit();
create trigger app_audit_arrears_followups
  after insert or update or delete on public.arrears_followups
  for each row execute function public.capture_app_audit();
create trigger app_audit_estate_enforcement
  after insert or update or delete on public.estate_enforcement
  for each row execute function public.capture_app_audit();
