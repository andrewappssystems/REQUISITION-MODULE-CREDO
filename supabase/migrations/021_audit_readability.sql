alter table public.app_audit_log
  add column if not exists entity_label text,
  add column if not exists estate_name text;

create index if not exists app_audit_log_entity_created_at_idx
  on public.app_audit_log(entity_table, created_at desc);
create index if not exists app_audit_log_created_at_idx
  on public.app_audit_log(created_at desc);

create or replace function public.capture_app_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_row jsonb;
  v_actor_id uuid := auth.uid();
  v_actor_name text;
  v_entity_id text;
  v_entity_label text;
  v_estate_name text;
  v_unit_label text;
  v_tenant_name text;
  v_req_code text;
  v_action text := tg_op;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new);
    v_row := v_new;
  elsif tg_op = 'UPDATE' then
    v_old := to_jsonb(old);
    v_new := to_jsonb(new);
    v_row := v_new;
    if v_old = v_new then
      return new;
    end if;
  else
    v_old := to_jsonb(old);
    v_row := v_old;
  end if;

  v_entity_id := coalesce(
    v_row->>'id',
    v_row->>'key',
    v_row->>'tenancy_id',
    v_row->>'estate_id'
  );

  case tg_table_name
    when 'estates' then
      v_entity_label := v_row->>'name';
      v_estate_name := v_row->>'name';
    when 'units' then
      select e.name into v_estate_name
      from public.estates e
      where e.id = nullif(v_row->>'estate_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(' - ', v_estate_name, v_row->>'unit_label'), '');
    when 'tenants' then
      v_entity_label := v_row->>'full_name';
    when 'tenancies' then
      select e.name, u.unit_label, tenant.full_name
        into v_estate_name, v_unit_label, v_tenant_name
      from public.units u
      left join public.estates e on e.id = u.estate_id
      left join public.tenants tenant on tenant.id = nullif(v_row->>'tenant_id', '')::uuid
      where u.id = nullif(v_row->>'unit_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_unit_label, v_tenant_name
      ), '');
    when 'rent_payments' then
      select e.name, u.unit_label, tenant.full_name
        into v_estate_name, v_unit_label, v_tenant_name
      from public.tenancies t
      join public.units u on u.id = t.unit_id
      left join public.estates e on e.id = u.estate_id
      left join public.tenants tenant on tenant.id = t.tenant_id
      where t.id = nullif(v_row->>'tenancy_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_unit_label, v_tenant_name
      ), '');
    when 'rent_charges' then
      select e.name, u.unit_label, tenant.full_name
        into v_estate_name, v_unit_label, v_tenant_name
      from public.tenancies t
      join public.units u on u.id = t.unit_id
      left join public.estates e on e.id = u.estate_id
      left join public.tenants tenant on tenant.id = t.tenant_id
      where t.id = nullif(v_row->>'tenancy_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_unit_label, v_tenant_name
      ), '');
    when 'arrears_opening' then
      select e.name, u.unit_label, tenant.full_name
        into v_estate_name, v_unit_label, v_tenant_name
      from public.tenancies t
      join public.units u on u.id = t.unit_id
      left join public.estates e on e.id = u.estate_id
      left join public.tenants tenant on tenant.id = t.tenant_id
      where t.id = nullif(v_row->>'tenancy_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_unit_label, v_tenant_name
      ), '');
    when 'arrears_followups' then
      select e.name, u.unit_label, tenant.full_name
        into v_estate_name, v_unit_label, v_tenant_name
      from public.tenancies t
      join public.units u on u.id = t.unit_id
      left join public.estates e on e.id = u.estate_id
      left join public.tenants tenant on tenant.id = t.tenant_id
      where t.id = nullif(v_row->>'tenancy_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_unit_label, v_tenant_name
      ), '');
    when 'requisitions' then
      v_req_code := v_row->>'req_code';
      select e.name into v_estate_name
      from public.estates e
      where e.id = nullif(v_row->>'estate_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(' - ', v_req_code, v_estate_name), '');
    when 'revenue_entries' then
      select e.name into v_estate_name
      from public.estates e
      where e.id = nullif(v_row->>'estate_id', '')::uuid;
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ',
        v_estate_name,
        case
          when v_row->>'period_from' is not null and v_row->>'period_to' is not null
            then pg_catalog.to_char((v_row->>'period_from')::date, 'DD Mon YYYY')
              || ' to ' || pg_catalog.to_char((v_row->>'period_to')::date, 'DD Mon YYYY')
          else null
        end
      ), '');
    when 'profiles' then
      v_entity_label := v_row->>'full_name';
    when 'categories' then
      v_entity_label := v_row->>'name';
    when 'payment_methods' then
      v_entity_label := v_row->>'name';
    when 'security_deposits' then
      v_estate_name := v_row->>'estate_name';
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_row->>'unit_label'
      ), '');
    when 'unit_renovations' then
      v_estate_name := v_row->>'estate_name';
      v_entity_label := nullif(pg_catalog.concat_ws(
        ' - ', v_estate_name, v_row->>'unit_label'
      ), '');
    when 'app_settings' then
      v_entity_label := v_row->>'key';
    when 'estate_enforcement' then
      select e.name into v_estate_name
      from public.estates e
      where e.id = nullif(v_row->>'estate_id', '')::uuid;
      v_entity_label := v_estate_name;
    else
      v_entity_label := coalesce(
        v_row->>'name',
        v_row->>'full_name',
        v_row->>'req_code',
        v_row->>'key'
      );
  end case;

  select p.full_name into v_actor_name
  from public.profiles p
  where p.id = v_actor_id;

  insert into public.app_audit_log (
    actor_id, actor_name, action, entity_table, entity_id, entity_label,
    estate_name, old_data, new_data
  )
  values (
    v_actor_id, coalesce(v_actor_name, 'System'), v_action, tg_table_name,
    v_entity_id, v_entity_label, v_estate_name, v_old, v_new
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

update public.app_audit_log as audit
set entity_id = coalesce(
  audit.entity_id,
  audit.new_data->>'tenancy_id',
  audit.old_data->>'tenancy_id',
  audit.new_data->>'estate_id',
  audit.old_data->>'estate_id'
)
where audit.entity_id is null
  and audit.entity_table in ('arrears_opening', 'estate_enforcement');

with current_records as (
  select 'estates'::text as entity_table, e.id::text as entity_id,
    e.name as entity_label, e.name as estate_name
  from public.estates e
  union all
  select 'units', u.id::text, pg_catalog.concat_ws(' - ', e.name, u.unit_label), e.name
  from public.units u join public.estates e on e.id = u.estate_id
  union all
  select 'tenants', t.id::text, t.full_name, null::text
  from public.tenants t
  union all
  select 'tenancies', t.id::text,
    pg_catalog.concat_ws(' - ', e.name, u.unit_label, tenant.full_name), e.name
  from public.tenancies t
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  union all
  select 'rent_payments', p.id::text,
    pg_catalog.concat_ws(' - ', e.name, u.unit_label, tenant.full_name), e.name
  from public.rent_payments p
  join public.tenancies t on t.id = p.tenancy_id
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  union all
  select 'rent_charges', c.id::text,
    pg_catalog.concat_ws(' - ', e.name, u.unit_label, tenant.full_name), e.name
  from public.rent_charges c
  join public.tenancies t on t.id = c.tenancy_id
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  union all
  select 'arrears_opening', t.id::text,
    pg_catalog.concat_ws(' - ', e.name, u.unit_label, tenant.full_name), e.name
  from public.arrears_opening opening
  join public.tenancies t on t.id = opening.tenancy_id
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  union all
  select 'arrears_followups', f.id::text,
    pg_catalog.concat_ws(' - ', e.name, u.unit_label, tenant.full_name), e.name
  from public.arrears_followups f
  join public.tenancies t on t.id = f.tenancy_id
  join public.units u on u.id = t.unit_id
  join public.estates e on e.id = u.estate_id
  join public.tenants tenant on tenant.id = t.tenant_id
  union all
  select 'requisitions', r.id::text,
    pg_catalog.concat_ws(' - ', r.req_code, e.name), e.name
  from public.requisitions r join public.estates e on e.id = r.estate_id
  union all
  select 'revenue_entries', r.id::text,
    pg_catalog.concat_ws(' - ', e.name,
      pg_catalog.to_char(r.period_from, 'DD Mon YYYY') || ' to ' ||
      pg_catalog.to_char(r.period_to, 'DD Mon YYYY')), e.name
  from public.revenue_entries r join public.estates e on e.id = r.estate_id
  union all
  select 'profiles', p.id::text, p.full_name, null::text
  from public.profiles p
  union all
  select 'categories', c.id::text, c.name, null::text
  from public.categories c
  union all
  select 'payment_methods', m.id::text, m.name, null::text
  from public.payment_methods m
  union all
  select 'security_deposits', d.id::text,
    pg_catalog.concat_ws(' - ', nullif(d.estate_name, ''), nullif(d.unit_label, '')),
    d.estate_name
  from public.security_deposits d
  union all
  select 'unit_renovations', r.id::text,
    pg_catalog.concat_ws(' - ', nullif(r.estate_name, ''), nullif(r.unit_label, '')),
    r.estate_name
  from public.unit_renovations r
  union all
  select 'app_settings', s.key, s.key, null::text
  from public.app_settings s
  union all
  select 'estate_enforcement', e.id::text, e.name, e.name
  from public.estate_enforcement enforcement
  join public.estates e on e.id = enforcement.estate_id
)
update public.app_audit_log as audit
set entity_label = coalesce(audit.entity_label, current_records.entity_label),
    estate_name = coalesce(audit.estate_name, current_records.estate_name)
from current_records
where audit.entity_table = current_records.entity_table
  and audit.entity_id = current_records.entity_id
  and (audit.entity_label is null or audit.estate_name is null);
