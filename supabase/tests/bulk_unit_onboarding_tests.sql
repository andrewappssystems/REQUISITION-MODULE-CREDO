-- Run after migration 029 as a Supabase SQL Editor administrator.
-- Requires an active manager profile. All fixture data is rolled back.
begin;

do $$
begin
  if not exists (
    select 1 from public.profiles where role::text = 'manager' and active
  ) then
    raise exception 'Create an active manager profile before running this test.';
  end if;
end;
$$;

select set_config(
  'test.manager_id',
  (select id::text from public.profiles where role::text = 'manager' and active order by id limit 1),
  true
);
select set_config('test.fixture_token', gen_random_uuid()::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('test.manager_id'), true);
set local role authenticated;

with new_estate as (
  insert into public.estates (name, property_type)
  values ('Unit onboarding test ' || current_setting('test.fixture_token'), 'Residential')
  returning id
)
select set_config('test.estate_id', id::text, true) from new_estate;

do $$
declare
  v_result jsonb;
  v_before_count bigint;
  v_after_count bigint;
  v_amount numeric;
  v_paid_till date;
  v_future_opening_count bigint;
  v_tenant_count bigint;
begin
  v_result := public.onboard_units(
    current_setting('test.estate_id')::uuid,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'unit_label', 'A1',
        'monthly_rent', 800000,
        'tenant_name', 'Onboarding tenant amount ' || current_setting('test.fixture_token'),
        'phone', '+256 700 000 001',
        'move_in_date', '2026-10-01',
        'amount_owed', 1600000,
        'paid_till_month', '2026-10-01'
      ),
      pg_catalog.jsonb_build_object(
        'unit_label', 'A2',
        'monthly_rent', 650000,
        'tenant_name', 'Onboarding tenant month ' || current_setting('test.fixture_token'),
        'move_in_date', '2026-11-01',
        'paid_till_month', '2026-12-01'
      ),
      pg_catalog.jsonb_build_object(
        'unit_label', 'A3',
        'monthly_rent', 500000,
        'tenant_name', 'Onboarding tenant future ' || current_setting('test.fixture_token'),
        'move_in_date', '2027-01-01',
        'paid_till_month', '2026-12-01'
      ),
      pg_catalog.jsonb_build_object(
        'unit_label', 'A4',
        'monthly_rent', 400000
      )
    )
  );

  if v_result->>'ok' is distinct from 'true'
     or (v_result->>'rows_created')::integer <> 4 then
    raise exception 'FAIL: expected four onboarding rows to save, got %.', v_result;
  end if;

  select opening.amount, opening.paid_till_month
    into v_amount, v_paid_till
  from public.arrears_opening opening
  join public.tenancies tenancy on tenancy.id = opening.tenancy_id
  join public.tenants tenant on tenant.id = tenancy.tenant_id
  where tenant.full_name = 'Onboarding tenant amount ' || current_setting('test.fixture_token');
  if v_amount <> 1600000 or v_paid_till is not null then
    raise exception 'FAIL: the amount should win over the supplied month.';
  end if;

  select opening.amount, opening.paid_till_month
    into v_amount, v_paid_till
  from public.arrears_opening opening
  join public.tenancies tenancy on tenancy.id = opening.tenancy_id
  join public.tenants tenant on tenant.id = tenancy.tenant_id
  where tenant.full_name = 'Onboarding tenant month ' || current_setting('test.fixture_token');
  if v_amount <> 0 or v_paid_till <> date '2026-12-01' then
    raise exception 'FAIL: the paid-till month did not create its expected opening row.';
  end if;

  select count(*) into v_future_opening_count
  from public.tenancies tenancy
  join public.tenants tenant on tenant.id = tenancy.tenant_id
  left join public.arrears_opening opening on opening.tenancy_id = tenancy.id
  where tenant.full_name = 'Onboarding tenant future ' || current_setting('test.fixture_token')
    and opening.tenancy_id is not null;
  if v_future_opening_count <> 0 then
    raise exception 'FAIL: a 2027 move-in must not need an opening balance.';
  end if;

  select count(*) into v_tenant_count
  from public.tenancies tenancy
  join public.tenants tenant on tenant.id = tenancy.tenant_id
  where tenancy.move_out_date is null
    and tenant.full_name like ('Onboarding tenant %' || current_setting('test.fixture_token'));
  if v_tenant_count <> 3 then
    raise exception 'FAIL: expected three tenant rows, got %.', v_tenant_count;
  end if;

  select count(*) into v_before_count
  from public.units
  where estate_id = current_setting('test.estate_id')::uuid;

  v_result := public.onboard_units(
    current_setting('test.estate_id')::uuid,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('unit_label', 'B1', 'monthly_rent', 300000),
      pg_catalog.jsonb_build_object('unit_label', 'Unit B1', 'monthly_rent', 300000)
    )
  );

  select count(*) into v_after_count
  from public.units
  where estate_id = current_setting('test.estate_id')::uuid;
  if v_result->>'ok' is distinct from 'false'
     or pg_catalog.jsonb_array_length(v_result->'errors') = 0
     or v_after_count <> v_before_count then
    raise exception 'FAIL: duplicate normalized labels must return row errors and save nothing.';
  end if;

  v_result := public.onboard_units(
    current_setting('test.estate_id')::uuid,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('unit_label', 'House A1', 'monthly_rent', 300000)
    )
  );
  if v_result->>'ok' is distinct from 'false' then
    raise exception 'FAIL: an existing normalized unit label must be rejected.';
  end if;

  v_result := public.onboard_units(
    current_setting('test.estate_id')::uuid,
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('unit_label', 'C1', 'monthly_rent', 300000),
      pg_catalog.jsonb_build_object('unit_label', 'C2', 'monthly_rent', 300000, 'move_in_date', '2026-02-30')
    )
  );
  select count(*) into v_after_count
  from public.units
  where estate_id = current_setting('test.estate_id')::uuid;
  if v_result->>'ok' is distinct from 'false'
     or v_after_count <> v_before_count then
    raise exception 'FAIL: an invalid date must return errors and save no rows.';
  end if;
end;
$$;

rollback;
