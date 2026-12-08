create or replace view public.v_occupancy_unit_roll
with (security_invoker = true)
as
select
  u.id as unit_id,
  u.estate_id,
  e.name as estate_name,
  u.unit_label,
  u.description,
  u.listed_rent,
  u.active,
  t.id as tenancy_id,
  tenant.id as tenant_id,
  tenant.full_name as tenant_name,
  tenant.phone,
  tenant.phone_alt,
  tenant.notes as tenant_notes,
  t.monthly_rent,
  t.rent_due_day,
  t.move_in_date,
  t.handover_form_status,
  t.initial_feedback,
  t.followup_feedback,
  t.notes as tenancy_notes
from public.units u
join public.estates e on e.id = u.estate_id
left join public.tenancies t
  on t.unit_id = u.id and t.move_out_date is null
left join public.tenants tenant on tenant.id = t.tenant_id
where u.active = true;

grant select on public.v_occupancy_unit_roll to authenticated;

create or replace function public.move_in_occupancy_tenant(
  p_unit_id uuid,
  p_full_name text,
  p_phone text,
  p_phone_alt text,
  p_monthly_rent numeric,
  p_move_in_date date,
  p_rent_due_day smallint
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_tenant_id uuid;
  v_tenancy_id uuid;
  v_phone text := nullif(btrim(p_phone), '');
begin
  if not public.can_edit_occupancy() then
    raise exception 'Only managers and occupancy managers can move in tenants.';
  end if;
  if nullif(btrim(p_full_name), '') is null then
    raise exception 'Tenant name is required.';
  end if;
  if p_move_in_date is null then
    raise exception 'Move-in date is required.';
  end if;
  if not exists (
    select 1
    from public.units
    where id = p_unit_id and active = true
  ) then
    raise exception 'The selected unit is not available.';
  end if;

  select id
    into v_tenant_id
    from public.tenants
    where (
      v_phone is not null
      and (phone = v_phone or phone_alt = v_phone)
    ) or (
      v_phone is null
      and lower(full_name) = lower(btrim(p_full_name))
    )
    order by created_at
    limit 1
    for update;

  if v_tenant_id is null then
    insert into public.tenants (full_name, phone, phone_alt)
    values (
      btrim(p_full_name),
      v_phone,
      nullif(btrim(p_phone_alt), '')
    )
    returning id into v_tenant_id;
  else
    update public.tenants
    set full_name = btrim(p_full_name),
        phone = coalesce(v_phone, phone),
        phone_alt = coalesce(nullif(btrim(p_phone_alt), ''), phone_alt)
    where id = v_tenant_id;
  end if;

  insert into public.tenancies (
    unit_id, tenant_id, monthly_rent, move_in_date, rent_due_day
  )
  values (
    p_unit_id, v_tenant_id, p_monthly_rent, p_move_in_date, p_rent_due_day
  )
  returning id into v_tenancy_id;

  return v_tenancy_id;
end;
$$;

create or replace function public.update_occupancy_tenant(
  p_tenancy_id uuid,
  p_tenant_id uuid,
  p_full_name text,
  p_phone text,
  p_phone_alt text,
  p_tenant_notes text,
  p_monthly_rent numeric,
  p_rent_due_day smallint
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.can_edit_occupancy() then
    raise exception 'Only managers and occupancy managers can edit tenant details.';
  end if;
  if nullif(btrim(p_full_name), '') is null then
    raise exception 'Tenant name is required.';
  end if;

  update public.tenants
  set full_name = btrim(p_full_name),
      phone = nullif(btrim(p_phone), ''),
      phone_alt = nullif(btrim(p_phone_alt), ''),
      notes = nullif(btrim(p_tenant_notes), '')
  where id = p_tenant_id;
  if not found then
    raise exception 'Tenant not found or not editable.';
  end if;

  update public.tenancies
  set monthly_rent = p_monthly_rent,
      rent_due_day = p_rent_due_day
  where id = p_tenancy_id
    and tenant_id = p_tenant_id
    and move_out_date is null;
  if not found then
    raise exception 'Open tenancy not found or not editable.';
  end if;
end;
$$;

revoke all on function public.move_in_occupancy_tenant(
  uuid, text, text, text, numeric, date, smallint
) from public, anon, service_role;
revoke all on function public.update_occupancy_tenant(
  uuid, uuid, text, text, text, text, numeric, smallint
) from public, anon, service_role;
grant execute on function public.move_in_occupancy_tenant(
  uuid, text, text, text, numeric, date, smallint
) to authenticated;
grant execute on function public.update_occupancy_tenant(
  uuid, uuid, text, text, text, text, numeric, smallint
) to authenticated;
