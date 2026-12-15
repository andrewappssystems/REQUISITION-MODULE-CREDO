create or replace function public.arrears_estate_subtotals_v2(
  p_search text default null,
  p_estate_id uuid default null,
  p_colour text default null,
  p_show_vacated boolean default false,
  p_include_paid_ahead boolean default false,
  p_include_not_set boolean default false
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
    and (p_estate_id is null or arrears.estate_id = p_estate_id)
    and (p_colour is null or arrears.status_colour = p_colour)
    and (not arrears.is_vacated or (p_show_vacated and arrears.balance > 0))
    and (
      (arrears.status = 'not_set' and p_include_not_set)
      or (arrears.status = 'blue' and (p_include_paid_ahead or p_colour = 'blue'))
      or (arrears.status = 'green' and p_colour = 'green')
      or (arrears.status in ('red', 'amber') and arrears.balance > 0)
    )
    and (
      p_search is null
      or arrears.tenant_name ilike '%' || p_search || '%' escape E'\\'
      or coalesce(arrears.phone, '') ilike '%' || p_search || '%' escape E'\\'
      or arrears.unit_label ilike '%' || p_search || '%' escape E'\\'
      or arrears.estate_name ilike '%' || p_search || '%' escape E'\\'
    )
  group by arrears.estate_id;
$$;

revoke all on function public.arrears_estate_subtotals_v2(text, uuid, text, boolean, boolean, boolean)
  from public, anon, service_role;
grant execute on function public.arrears_estate_subtotals_v2(text, uuid, text, boolean, boolean, boolean)
  to authenticated;
