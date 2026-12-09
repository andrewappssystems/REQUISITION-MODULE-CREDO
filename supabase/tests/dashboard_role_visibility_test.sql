-- Run before migration 017 as a Supabase SQL Editor administrator.
-- This reports visible row counts under authenticated field_officer and
-- occupancy_manager JWTs; it does not modify persistent application data.
begin;

do $$
begin
  if not exists (
    select 1 from public.profiles
    where role::text = 'field_officer' and active
  ) then
    raise exception 'Create an active field_officer profile before running this test.';
  end if;
  if not exists (
    select 1 from public.profiles
    where role::text = 'occupancy_manager' and active
  ) then
    raise exception 'Create an active occupancy_manager profile before running this test.';
  end if;
end;
$$;

select set_config(
  'test.field_officer_id',
  (select id::text from public.profiles
   where role::text = 'field_officer' and active order by id limit 1),
  true
);
select set_config(
  'test.occupancy_manager_id',
  (select id::text from public.profiles
   where role::text = 'occupancy_manager' and active order by id limit 1),
  true
);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('test.field_officer_id'), true);
set local role authenticated;

select
  'field_officer' as tested_role,
  'v_requisitions' as resource,
  count(*) as visible_rows,
  count(*) filter (
    where to_jsonb(r)->>'requested_by'
      is distinct from current_setting('test.field_officer_id')
  ) as rows_not_owned_by_user
from public.v_requisitions r;

select
  'field_officer' as tested_role,
  'v_spend_by_estate' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_spend_by_estate;

select
  'field_officer' as tested_role,
  'v_spend_by_category' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_spend_by_category;

select
  'field_officer' as tested_role,
  'v_monthly_spend' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_monthly_spend;

select 'field_officer' as tested_role, dashboard.*
from public.get_dashboard_kpis() as dashboard;

reset role;
select set_config('request.jwt.claim.sub', current_setting('test.occupancy_manager_id'), true);
set local role authenticated;

select
  'occupancy_manager' as tested_role,
  'v_requisitions' as resource,
  count(*) as visible_rows,
  count(*) filter (
    where to_jsonb(r)->>'requested_by'
      is distinct from current_setting('test.occupancy_manager_id')
  ) as rows_not_owned_by_user
from public.v_requisitions r;

select
  'occupancy_manager' as tested_role,
  'v_spend_by_estate' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_spend_by_estate;

select
  'occupancy_manager' as tested_role,
  'v_spend_by_category' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_spend_by_category;

select
  'occupancy_manager' as tested_role,
  'v_monthly_spend' as resource,
  count(*) as visible_rows,
  coalesce(sum(req_count), 0) as visible_request_count,
  coalesce(sum(total_spend), 0) as visible_total_spend
from public.v_monthly_spend;

select 'occupancy_manager' as tested_role, dashboard.*
from public.get_dashboard_kpis() as dashboard;

rollback;
