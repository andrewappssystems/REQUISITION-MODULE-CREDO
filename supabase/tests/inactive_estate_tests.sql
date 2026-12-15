-- Run after migration 028 as a Supabase SQL Editor administrator.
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
  values ('Inactive estate test ' || current_setting('test.fixture_token'), 'Residential')
  returning id
)
select set_config('test.estate_id', id::text, true) from new_estate;

with new_unit as (
  insert into public.units (estate_id, unit_label)
  values (current_setting('test.estate_id')::uuid, 'Test unit')
  returning id
)
select set_config('test.unit_id', id::text, true) from new_unit;

with new_tenant as (
  insert into public.tenants (full_name)
  values ('Inactive estate tenant ' || current_setting('test.fixture_token'))
  returning id
)
select set_config('test.tenant_id', id::text, true) from new_tenant;

with new_tenant as (
  insert into public.tenants (full_name)
  values ('Tenant without tenancy ' || current_setting('test.fixture_token'))
  returning id
)
select set_config('test.orphan_tenant_id', id::text, true) from new_tenant;

with new_tenancy as (
  insert into public.tenancies (
    unit_id, tenant_id, monthly_rent, move_in_date
  )
  values (
    current_setting('test.unit_id')::uuid,
    current_setting('test.tenant_id')::uuid,
    1000,
    date '2026-01-01'
  )
  returning id
)
select set_config('test.tenancy_id', id::text, true) from new_tenancy;

insert into public.arrears_opening (tenancy_id, as_of, amount)
values (current_setting('test.tenancy_id')::uuid, date '2026-12-31', 5000);
insert into public.rent_charges (tenancy_id, due_date, amount)
values (current_setting('test.tenancy_id')::uuid, current_date, 1000);
insert into public.rent_payments (tenancy_id, amount, paid_on, entered_by)
values (current_setting('test.tenancy_id')::uuid, 100, current_date, auth.uid());
insert into public.arrears_followups (tenancy_id, followed_up_on, by_name, note, created_by)
values (
  current_setting('test.tenancy_id')::uuid,
  current_date,
  'Test manager',
  'Inactive estate visibility test',
  auth.uid()
);
insert into public.estate_enforcement (estate_id, agent_name)
values (current_setting('test.estate_id')::uuid, 'Test agent');
insert into public.security_deposits (estate_id, estate_name, deposit_amount)
values (current_setting('test.estate_id')::uuid, 'Test estate', 1000);
insert into public.unit_renovations (estate_id, estate_name, unit_label)
values (current_setting('test.estate_id')::uuid, 'Test estate', 'Test unit');
insert into public.security_deposits (estate_id, estate_name, deposit_amount)
values (null, 'Unlinked deposit', 100);
insert into public.unit_renovations (estate_id, estate_name, unit_label)
values (null, 'Unlinked renovation', 'Unlinked');
insert into public.requisitions (
  req_code, estate_id, category_name, description, requested_by, requested_by_name, unit_cost
)
values (
  'INACTIVE-' || left(current_setting('test.fixture_token'), 12),
  current_setting('test.estate_id')::uuid,
  'Inactive estate test category',
  'Inactive estate visibility test',
  auth.uid(),
  'Test manager',
  500
);
reset role;
insert into public.revenue_entries (estate_id, period_from, period_to, amount, entered_by)
values (
  current_setting('test.estate_id')::uuid,
  current_date,
  current_date,
  1000,
  current_setting('test.manager_id')::uuid
);
set local role authenticated;

select set_config('test.kpis_before', public.get_dashboard_kpis()::text, true);

do $$
declare
  v_preview json;
  v_blocked boolean := false;
  v_rejected boolean;
  v_finance_id uuid;
begin
  v_preview := public.estate_deactivation_preview(current_setting('test.estate_id')::uuid);
  if (v_preview->>'occupied_tenants')::integer <> 1
     or (v_preview->>'tenants_owing')::integer <> 1
     or (v_preview->>'total_arrears')::numeric <= 0
     or (v_preview->>'pending_requests')::integer <> 1 then
    raise exception 'FAIL: deactivation preview did not include all expected counts.';
  end if;

  begin
    update public.estates
    set active = false
    where id = current_setting('test.estate_id')::uuid;
  exception
    when others then
      if sqlerrm <> 'Use Deactivate so the reason is recorded.' then
        raise;
      end if;
      v_blocked := true;
  end;
  if not v_blocked then
    raise exception 'FAIL: direct estate deactivation bypassed the reason guard.';
  end if;

  v_rejected := false;
  begin
    perform public.deactivate_estate(
      current_setting('test.estate_id')::uuid,
      'Too short',
      (select name from public.estates where id = current_setting('test.estate_id')::uuid)
    );
  exception
    when others then
      if sqlerrm <> 'The deactivation reason must be at least 10 characters.' then
        raise;
      end if;
      v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'FAIL: a short deactivation reason was accepted.';
  end if;

  v_rejected := false;
  begin
    perform public.deactivate_estate(
      current_setting('test.estate_id')::uuid,
      'Valid test reason',
      'Not the estate name'
    );
  exception
    when others then
      if sqlerrm <> 'Type the estate name exactly to confirm deactivation.' then
        raise;
      end if;
      v_rejected := true;
  end;
  if not v_rejected then
    raise exception 'FAIL: a wrong estate-name confirmation was accepted.';
  end if;

  perform public.deactivate_estate(
    current_setting('test.estate_id')::uuid,
    'Test reason for inactive property',
    (select name from public.estates where id = current_setting('test.estate_id')::uuid)
  );

  select profile.id
  into v_finance_id
  from public.profiles profile
  where profile.role::text = 'finance'
    and profile.active = true
  order by profile.id
  limit 1;
  if v_finance_id is not null then
    perform pg_catalog.set_config('request.jwt.claim.sub', v_finance_id::text, true);
    v_rejected := false;
    begin
      perform public.inactive_estates_summary();
    exception
      when others then
        if sqlerrm <> 'Only managers can view inactive estates.' then
          raise;
        end if;
        v_rejected := true;
    end;
    if not v_rejected then
      raise exception 'FAIL: a non-manager could read the inactive-estate summary.';
    end if;
    perform pg_catalog.set_config(
      'request.jwt.claim.sub',
      current_setting('test.manager_id'),
      true
    );
  end if;
end;
$$;

do $$
declare
  v_estate_id uuid := current_setting('test.estate_id')::uuid;
  v_tenancy_id uuid := current_setting('test.tenancy_id')::uuid;
  v_tenant_id uuid := current_setting('test.tenant_id')::uuid;
  v_kpis_before json := current_setting('test.kpis_before')::json;
  v_kpis_after json;
begin
  if not exists (
    select 1 from public.estates where id = v_estate_id and active = false
  ) then
    raise exception 'FAIL: managers should still see the inactive estate in Properties.';
  end if;

  if exists (select 1 from public.units where estate_id = v_estate_id)
     or exists (select 1 from public.tenancies where id = v_tenancy_id)
     or exists (select 1 from public.tenants where id = v_tenant_id)
     or exists (select 1 from public.rent_charges where tenancy_id = v_tenancy_id)
     or exists (select 1 from public.rent_payments where tenancy_id = v_tenancy_id)
     or exists (select 1 from public.arrears_opening where tenancy_id = v_tenancy_id)
     or exists (select 1 from public.arrears_followups where tenancy_id = v_tenancy_id)
     or exists (select 1 from public.estate_enforcement where estate_id = v_estate_id)
     or exists (select 1 from public.security_deposits where estate_id = v_estate_id)
     or exists (select 1 from public.unit_renovations where estate_id = v_estate_id)
     or exists (select 1 from public.requisitions where estate_id = v_estate_id)
     or exists (select 1 from public.revenue_entries where estate_id = v_estate_id)
     or exists (select 1 from public.v_tenancy_arrears where estate_id = v_estate_id)
     or exists (select 1 from public.v_estate_arrears where estate_id = v_estate_id)
     or exists (select 1 from public.v_requisitions where estate_id = v_estate_id)
     or exists (
       select 1 from public.estate_collected_by_estate(current_date, current_date)
       where estate_id = v_estate_id
     )
     or exists (
       select 1 from public.agent_performance(current_date, current_date)
       where estate_id = v_estate_id
     )
     or exists (
       select 1 from public.get_period_report(
         current_date::timestamptz,
         current_date::timestamptz
       )
       where estate_id = v_estate_id
     )
     or exists (
       select 1 from public.v_spend_by_estate
       where id = v_estate_id
     )
     or exists (
       select 1 from public.v_spend_by_category
       where category_name = 'Inactive estate test category'
     ) then
    raise exception 'FAIL: inactive estate data remained visible in a protected table, view, or report.';
  end if;

  v_kpis_after := public.get_dashboard_kpis();
  if (v_kpis_before->>'total')::bigint - (v_kpis_after->>'total')::bigint <> 1
     or (v_kpis_before->>'total_spend')::numeric
       - (v_kpis_after->>'total_spend')::numeric <> 500 then
    raise exception 'FAIL: dashboard totals still include the inactive property.';
  end if;

  if not exists (
    select 1 from public.tenants where id = current_setting('test.orphan_tenant_id')::uuid
  ) then
    raise exception 'FAIL: tenants without any tenancy should remain visible.';
  end if;

  if not exists (
    select 1
    from public.security_deposits
    where estate_id is null and estate_name = 'Unlinked deposit'
  ) or not exists (
    select 1
    from public.unit_renovations
    where estate_id is null and estate_name = 'Unlinked renovation'
  ) then
    raise exception 'FAIL: records with a null estate_id should remain visible.';
  end if;

  if not exists (
    select 1
    from public.inactive_estates_summary()
    where estate_id = v_estate_id
      and occupied_tenants = 1
      and tenants_owing = 1
      and total_arrears > 0
      and deactivation_reason = 'Test reason for inactive property'
  ) then
    raise exception 'FAIL: manager inactive-estate summary omitted the property or its retained data.';
  end if;

  if not exists (
    select 1
    from public.app_audit_log
    where entity_table = 'estates'
      and entity_id = v_estate_id::text
      and action = 'UPDATE'
      and new_data->>'active' = 'false'
      and new_data->>'deactivation_reason' = 'Test reason for inactive property'
  ) then
    raise exception 'FAIL: estate deactivation was not recorded in the Activity Log.';
  end if;

  perform public.reactivate_estate(v_estate_id);

  if not exists (select 1 from public.units where estate_id = v_estate_id)
     or not exists (select 1 from public.tenancies where id = v_tenancy_id)
     or not exists (select 1 from public.tenants where id = v_tenant_id)
     or not exists (select 1 from public.rent_payments where tenancy_id = v_tenancy_id)
     or not exists (select 1 from public.arrears_followups where tenancy_id = v_tenancy_id)
     or not exists (select 1 from public.requisitions where estate_id = v_estate_id)
     or not exists (select 1 from public.revenue_entries where estate_id = v_estate_id) then
    raise exception 'FAIL: reactivation did not restore estate data visibility.';
  end if;

  if exists (
    select 1 from public.estates
    where id = v_estate_id
      and (deactivated_at is not null or deactivated_by is not null or deactivation_reason is not null)
  ) then
    raise exception 'FAIL: reactivation did not clear deactivation metadata.';
  end if;

  if (public.get_dashboard_kpis()->>'total')::bigint
      <> (v_kpis_before->>'total')::bigint then
    raise exception 'FAIL: reactivation did not restore dashboard totals.';
  end if;
end;
$$;

rollback;
