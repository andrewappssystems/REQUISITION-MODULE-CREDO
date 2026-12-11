create or replace function public.occupancy_movement_monthly(p_from date, p_to date)
returns table (month_start date, new_tenants bigint, vacated bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    months.month_start::date,
    count(t.id) filter (
      where t.move_in_date >= months.month_start::date
        and t.move_in_date < (months.month_start + interval '1 month')::date
    )::bigint,
    count(t.id) filter (
      where t.move_out_date >= months.month_start::date
        and t.move_out_date < (months.month_start + interval '1 month')::date
    )::bigint
  from generate_series(
    date_trunc('month', p_from::timestamp),
    date_trunc('month', p_to::timestamp),
    interval '1 month'
  ) as months(month_start)
  left join public.tenancies t
    on (
      t.move_in_date >= months.month_start::date
      and t.move_in_date < (months.month_start + interval '1 month')::date
    ) or (
      t.move_out_date >= months.month_start::date
      and t.move_out_date < (months.month_start + interval '1 month')::date
    )
  where public.can_view_occupancy()
  group by months.month_start
  order by months.month_start;
$$;

revoke all on function public.occupancy_movement_monthly(date, date)
  from public, anon, service_role;
grant execute on function public.occupancy_movement_monthly(date, date) to authenticated;
