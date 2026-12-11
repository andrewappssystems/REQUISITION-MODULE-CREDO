-- Run after all migrations through 019 in the Supabase SQL Editor.
-- Requires one active profile for each tested role.
begin;

do $$
begin
  if not exists (
    select 1 from public.profiles where role::text = 'manager' and active
  ) then
    raise exception 'Create an active manager profile before running this test.';
  end if;
  if not exists (
    select 1 from public.profiles where role::text = 'occupancy_manager' and active
  ) then
    raise exception 'Create an active occupancy_manager profile before running this test.';
  end if;
  if not exists (
    select 1 from public.profiles where role::text = 'finance' and active
  ) then
    raise exception 'Create an active finance profile before running this test.';
  end if;
  if not exists (
    select 1 from public.profiles where role::text = 'office_staff' and active
  ) then
    raise exception 'Create an active office_staff profile before running this test.';
  end if;
  if not exists (
    select 1 from public.profiles where role::text = 'field_officer' and active
  ) then
    raise exception 'Create an active field_officer profile before running this test.';
  end if;
end;
$$;

select set_config(
  'test.manager_id',
  (select id::text from public.profiles where role::text = 'manager' and active order by id limit 1),
  true
);
select set_config(
  'test.occupancy_manager_id',
  (select id::text from public.profiles where role::text = 'occupancy_manager' and active order by id limit 1),
  true
);
select set_config(
  'test.finance_id',
  (select id::text from public.profiles where role::text = 'finance' and active order by id limit 1),
  true
);
select set_config(
  'test.office_staff_id',
  (select id::text from public.profiles where role::text = 'office_staff' and active order by id limit 1),
  true
);
select set_config(
  'test.field_officer_id',
  (select id::text from public.profiles where role::text = 'field_officer' and active order by id limit 1),
  true
);
select set_config('test.fixture_token', gen_random_uuid()::text, true);
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', current_setting('test.manager_id'), true);
set local role authenticated;

with new_estate as (
  insert into public.estates (name, property_type)
  values (
    'SQL smoke ' || current_setting('test.fixture_token'),
    'Residential'::public.property_type
  )
  returning id
)
select set_config('test.estate_id', id::text, true) from new_estate;

with new_unit as (
  insert into public.units (estate_id, unit_label)
  values (
    current_setting('test.estate_id')::uuid,
    'SQL smoke ' || current_setting('test.fixture_token')
  )
  returning id
)
select set_config('test.unit_id', id::text, true) from new_unit;

with new_tenant as (
  insert into public.tenants (full_name)
  values ('SQL smoke ' || current_setting('test.fixture_token'))
  returning id
)
select set_config('test.tenant_id', id::text, true) from new_tenant;

with new_tenancy as (
  insert into public.tenancies (
    unit_id, tenant_id, monthly_rent, move_in_date, rent_due_day
  )
  values (
    current_setting('test.unit_id')::uuid,
    current_setting('test.tenant_id')::uuid,
    500,
    date '2027-01-15',
    31
  )
  returning id
)
select set_config('test.tenancy_id', id::text, true) from new_tenancy;

insert into public.rent_payments (tenancy_id, amount, paid_on, entered_by)
values (
  current_setting('test.tenancy_id')::uuid,
  100,
  date '2026-12-15',
  auth.uid()
);

select public.generate_rent_charges(date '2027-03-31') as inserted_charges;
do $$
begin
  if (
    select count(*)
    from public.rent_charges
    where tenancy_id = current_setting('test.tenancy_id')::uuid
  ) <> 3 then
    raise exception 'FAIL: expected three monthly charges, including February month-end.';
  end if;
  if public.generate_rent_charges(date '2027-03-31') <> 0 then
    raise exception 'FAIL: rent charge generation was not idempotent.';
  end if;
end;
$$;

-- Manager should see the fixture tenancy and its payment-derived balance.
select tenancy_id, tenant_name, payments_total, balance, status_colour
from public.v_tenancy_arrears
where tenancy_id = current_setting('test.tenancy_id')::uuid;
do $$
begin
  if not exists (
    select 1
    from public.v_tenancy_arrears
    where tenancy_id = current_setting('test.tenancy_id')::uuid
      and payments_total = 100
  ) then
    raise exception 'FAIL: manager cannot see the fixture tenancy and payment.';
  end if;
end;
$$;

-- Opening balance edits must continue to include only payments after as_of.
insert into public.rent_payments (tenancy_id, amount, paid_on, entered_by)
values (
  current_setting('test.tenancy_id')::uuid,
  200,
  date '2027-02-15',
  auth.uid()
);

insert into public.arrears_opening (
  tenancy_id, as_of, amount, pending_months_text, paid_till_text
)
values (
  current_setting('test.tenancy_id')::uuid,
  date '2026-12-31',
  1000,
  'Two months',
  '31 December 2026'
);

do $$
begin
  if not exists (
    select 1
    from public.v_tenancy_arrears
    where tenancy_id = current_setting('test.tenancy_id')::uuid
      and opening_amount = 1000
      and payments_total = 200
      and charges_total = 1500
      and balance = 2300
  ) then
    raise exception 'FAIL: opening, rent charges and post-as-of payments were not combined correctly.';
  end if;
end;
$$;

update public.arrears_opening
set amount = 1500
where tenancy_id = current_setting('test.tenancy_id')::uuid;

do $$
begin
  if not exists (
    select 1
    from public.v_tenancy_arrears
    where tenancy_id = current_setting('test.tenancy_id')::uuid
      and opening_amount = 1500
      and payments_total = 200
      and balance = 2800
  ) then
    raise exception 'FAIL: changing the opening amount discarded payments after as_of.';
  end if;

  if (
    select count(*)
    from public.app_audit_log
    where entity_table = 'arrears_opening'
      and coalesce(new_data->>'tenancy_id', old_data->>'tenancy_id')
        = current_setting('test.tenancy_id')
      and action in ('INSERT', 'UPDATE')
  ) < 2 then
    raise exception 'FAIL: arrears_opening audit trigger did not log its insert and update.';
  end if;
end;
$$;

-- Occupancy managers can read the tenant roll, but no arrears tables or views.
select set_config(
  'request.jwt.claim.sub',
  current_setting('test.occupancy_manager_id'),
  true
);
do $$
begin
  if exists (
    select 1 from public.rent_payments
    where tenancy_id = current_setting('test.tenancy_id')::uuid
  ) or exists (
    select 1 from public.v_tenancy_arrears
    where tenancy_id = current_setting('test.tenancy_id')::uuid
  ) then
    raise exception 'FAIL: occupancy_manager can see arrears data.';
  end if;
end;
$$;
select
  (select count(*) from public.rent_payments) as visible_payments,
  (select count(*) from public.v_tenancy_arrears) as visible_tenancy_arrears;

-- Finance can read the tenant roll but cannot create or edit tenancies.
select set_config(
  'request.jwt.claim.sub',
  current_setting('test.finance_id'),
  true
);
do $$
begin
  if not exists (
    select 1
    from public.tenancies
    where id = current_setting('test.tenancy_id')::uuid
  ) then
    raise exception 'FAIL: finance cannot read the tenant roll.';
  end if;

  begin
    insert into public.tenancies (
      unit_id, tenant_id, monthly_rent, move_in_date, move_out_date
    )
    values (
      current_setting('test.unit_id')::uuid,
      current_setting('test.tenant_id')::uuid,
      1,
      current_date,
      current_date
    );
  exception
    when insufficient_privilege then
      raise notice 'PASS: finance cannot insert tenancies.';
      return;
  end;

  raise exception 'FAIL: finance inserted a tenancy.';
end;
$$;

-- Office staff must have no arrears rows or writes.
select set_config(
  'request.jwt.claim.sub',
  current_setting('test.office_staff_id'),
  true
);
do $$
begin
  if exists (select 1 from public.units)
    or exists (select 1 from public.tenants)
    or exists (select 1 from public.tenancies)
    or exists (select 1 from public.security_deposits)
    or exists (select 1 from public.unit_renovations)
    or exists (select 1 from public.arrears_opening)
    or exists (select 1 from public.rent_charges)
    or exists (select 1 from public.rent_payments)
    or exists (select 1 from public.arrears_followups)
    or exists (select 1 from public.estate_enforcement)
  then
    raise exception 'FAIL: office_staff can see arrears data.';
  end if;

  begin
    insert into public.rent_payments (
      tenancy_id, amount, paid_on, entered_by
    )
    values (
      current_setting('test.tenancy_id')::uuid,
      1,
      current_date,
      auth.uid()
    );
  exception
    when insufficient_privilege then
      raise notice 'PASS: office_staff cannot write arrears data.';
      return;
  end;

  raise exception 'FAIL: office_staff inserted an arrears payment.';
end;
$$;

-- Field officers must see no rows in either module.
select set_config(
  'request.jwt.claim.sub',
  current_setting('test.field_officer_id'),
  true
);
do $$
begin
  if exists (select 1 from public.units)
    or exists (select 1 from public.tenants)
    or exists (select 1 from public.tenancies)
    or exists (select 1 from public.security_deposits)
    or exists (select 1 from public.unit_renovations)
    or exists (select 1 from public.arrears_opening)
    or exists (select 1 from public.rent_charges)
    or exists (select 1 from public.rent_payments)
    or exists (select 1 from public.arrears_followups)
    or exists (select 1 from public.estate_enforcement)
    or exists (select 1 from public.v_tenancy_arrears)
    or exists (select 1 from public.v_estate_arrears)
  then
    raise exception 'FAIL: field_officer can see occupancy or arrears data.';
  end if;

  begin
    insert into public.rent_payments (
      tenancy_id, amount, paid_on, entered_by
    )
    values (
      current_setting('test.tenancy_id')::uuid,
      1,
      current_date,
      auth.uid()
    );
  exception
    when insufficient_privilege then
      raise notice 'PASS: field_officer cannot write arrears data.';
      return;
  end;

  raise exception 'FAIL: field_officer inserted an arrears payment.';
end;
$$;
select
  (select count(*) from public.units) as visible_units,
  (select count(*) from public.tenancies) as visible_tenancies,
  (select count(*) from public.rent_payments) as visible_payments,
  (select count(*) from public.v_tenancy_arrears) as visible_tenancy_arrears;

rollback;
