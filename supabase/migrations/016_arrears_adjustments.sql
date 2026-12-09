alter table public.rent_charges
  drop constraint rent_charges_tenancy_id_due_date_key;

create unique index rent_charges_scheduled_due_date_key
  on public.rent_charges (tenancy_id, due_date)
  where amount >= 0;

alter table public.rent_charges
  add constraint rent_charges_adjustment_note_required
  check (amount >= 0 or nullif(btrim(note), '') is not null);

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
  on conflict (tenancy_id, due_date) where amount >= 0 do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted;
end;
$$;

drop policy "rent payments: arrears update" on public.rent_payments;

create policy "rent payments: managers update"
  on public.rent_payments for update
  using (public.is_manager())
  with check (public.is_manager());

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
    v.estate_id,
    max(v.estate_name),
    sum(v.balance)::numeric,
    count(*)::bigint
  from public.v_tenancy_arrears v
  where public.can_view_arrears()
    and (not v.is_vacated or (p_show_vacated and v.balance > 0))
    and (p_estate_id is null or v.estate_id = p_estate_id)
    and (p_colour is null or v.status_colour = p_colour)
    and (p_colour in ('green', 'blue') or v.balance > 0)
    and (
      p_search is null
      or v.tenant_name ilike '%' || p_search || '%' escape E'\\'
      or coalesce(v.phone, '') ilike '%' || p_search || '%' escape E'\\'
      or v.unit_label ilike '%' || p_search || '%' escape E'\\'
      or v.estate_name ilike '%' || p_search || '%' escape E'\\'
    )
  group by v.estate_id;
$$;

revoke all on function public.arrears_estate_subtotals(text, uuid, text, boolean)
  from public, anon, service_role;
grant execute on function public.arrears_estate_subtotals(text, uuid, text, boolean)
  to authenticated;
