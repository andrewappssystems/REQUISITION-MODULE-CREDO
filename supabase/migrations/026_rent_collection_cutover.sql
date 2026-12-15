create or replace function public.estate_collected(
  p_estate uuid,
  p_from date,
  p_to date
)
returns table (
  lump_sum_amount numeric,
  tenant_payment_amount numeric,
  collected_amount numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_end_date date;
  v_lump_sum_amount numeric := 0;
  v_tenant_payment_amount numeric := 0;
begin
  if auth.uid() is null
     or not exists (
       select 1 from public.profiles profile
       where profile.id = auth.uid() and profile.active = true
     )
     or not (public.is_staff_or_above() or public.is_finance()) then
    raise exception 'You are not allowed to view rent collection totals.';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The collection period must have a valid start and end date.';
  end if;

  if not exists (
    select 1 from public.estates estate
    where estate.id = p_estate and estate.active = true
  ) then
    return;
  end if;

  select case
    when setting.key is null then date '2027-01-01'
    when setting.value #>> '{}' = '' then null
    else (setting.value #>> '{}')::date
  end
  into v_end_date
  from (select 1) as singleton
  left join public.app_settings setting
    on setting.key = 'lump_sum_end_date';

  if v_end_date is null or p_from < v_end_date then
    select coalesce(sum(revenue.amount), 0)
    into v_lump_sum_amount
    from public.revenue_entries revenue
    where revenue.estate_id = p_estate
      and revenue.period_from <= case
        when v_end_date is null then p_to
        else least(p_to, v_end_date - 1)
      end
      and revenue.period_to >= p_from;
  end if;

  if v_end_date is not null and p_to >= v_end_date then
    select coalesce(sum(payment.amount), 0)
    into v_tenant_payment_amount
    from public.rent_payments payment
    join public.tenancies tenancy on tenancy.id = payment.tenancy_id
    join public.units unit on unit.id = tenancy.unit_id
    where unit.estate_id = p_estate
      and payment.paid_on between greatest(p_from, v_end_date) and p_to;
  end if;

  return query
  select
    v_lump_sum_amount::numeric,
    v_tenant_payment_amount::numeric,
    (v_lump_sum_amount + v_tenant_payment_amount)::numeric;
end;
$$;

create or replace function public.estate_collected_by_estate(
  p_from date,
  p_to date
)
returns table (
  estate_id uuid,
  lump_sum_amount numeric,
  tenant_payment_amount numeric,
  collected_amount numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
     or not exists (
       select 1 from public.profiles profile
       where profile.id = auth.uid() and profile.active = true
     )
     or not (public.is_staff_or_above() or public.is_finance()) then
    raise exception 'You are not allowed to view rent collection totals.';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The collection period must have a valid start and end date.';
  end if;

  return query
  select
    estate.id,
    collected.lump_sum_amount,
    collected.tenant_payment_amount,
    collected.collected_amount
  from public.estates estate
  cross join lateral public.estate_collected(estate.id, p_from, p_to) collected
  where estate.active = true
  order by estate.name;
end;
$$;

revoke all on function public.estate_collected(uuid, date, date)
  from public, anon, service_role;
revoke all on function public.estate_collected_by_estate(date, date)
  from public, anon, service_role;
grant execute on function public.estate_collected(uuid, date, date)
  to authenticated;
grant execute on function public.estate_collected_by_estate(date, date)
  to authenticated;

create or replace function public.can_write_lump_sum_entries()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_end_date date;
begin
  if auth.uid() is null
     or not exists (
       select 1 from public.profiles profile
       where profile.id = auth.uid() and profile.active = true
     )
     or not (public.is_staff_or_above() or public.is_finance()) then
    return false;
  end if;

  select case
    when setting.key is null then date '2027-01-01'
    when setting.value #>> '{}' = '' then null
    else (setting.value #>> '{}')::date
  end
  into v_end_date
  from (select 1) as singleton
  left join public.app_settings setting
    on setting.key = 'lump_sum_end_date';

  return v_end_date is null
    or pg_catalog.timezone('Africa/Kampala', now())::date < v_end_date;
end;
$$;

revoke all on function public.can_write_lump_sum_entries()
  from public, anon, service_role;
grant execute on function public.can_write_lump_sum_entries()
  to authenticated;

create or replace function public.get_estate_revenue(
  p_estate_id uuid,
  p_from date,
  p_to date
)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select collected.collected_amount
    from public.estate_collected(p_estate_id, p_from, p_to) collected
  ), 0)::numeric;
$$;

revoke all on function public.get_estate_revenue(uuid, date, date)
  from public, anon, service_role;
grant execute on function public.get_estate_revenue(uuid, date, date)
  to authenticated;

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
  select
    collected.estate_id,
    collected.tenant_payment_amount,
    collected.lump_sum_amount,
    (collected.tenant_payment_amount - collected.lump_sum_amount)::numeric
  from public.estate_collected_by_estate(p_from, p_to) collected;
$$;

revoke all on function public.estate_payment_totals(date, date)
  from public, anon, service_role;
grant execute on function public.estate_payment_totals(date, date)
  to authenticated;

drop policy if exists "revenue: staff insert" on public.revenue_entries;
drop policy if exists "revenue: finance insert" on public.revenue_entries;
drop policy if exists "revenue: managers update" on public.revenue_entries;
drop policy if exists "revenue: finance update" on public.revenue_entries;

create policy "revenue: staff insert"
  on public.revenue_entries for insert
  with check (public.can_write_lump_sum_entries() and public.is_staff_or_above());

create policy "revenue: finance insert"
  on public.revenue_entries for insert
  with check (
    public.can_write_lump_sum_entries()
    and public.is_finance()
    and entered_by = auth.uid()
  );

create policy "revenue: managers update"
  on public.revenue_entries for update
  using (public.can_write_lump_sum_entries() and public.is_manager())
  with check (public.can_write_lump_sum_entries() and public.is_manager());

create policy "revenue: finance update"
  on public.revenue_entries for update
  using (public.can_write_lump_sum_entries() and public.is_finance())
  with check (public.can_write_lump_sum_entries() and public.is_finance());

drop policy if exists "revenue: managers delete" on public.revenue_entries;
drop policy if exists "revenue: finance delete" on public.revenue_entries;
