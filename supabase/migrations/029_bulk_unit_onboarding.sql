create or replace function public.set_opening_amount(
  p_tenancy_id uuid,
  p_amount numeric
)
returns public.arrears_opening
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opening public.arrears_opening%rowtype;
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance users can set the opening amount.';
  end if;
  if p_tenancy_id is null or p_amount is null then
    raise exception 'A tenancy and opening amount are required.';
  end if;
  if pg_catalog.abs(p_amount) > 999999999999.99 then
    raise exception 'The opening amount is outside the supported range.';
  end if;

  perform 1
  from public.tenancies tenancy
  join public.units unit on unit.id = tenancy.unit_id
  join public.estates estate on estate.id = unit.estate_id
  where tenancy.id = p_tenancy_id
    and estate.active = true
  for update of estate;

  if not found then
    raise exception 'Active tenancy not found.';
  end if;

  insert into public.arrears_opening (
    tenancy_id, as_of, amount
  )
  values (
    p_tenancy_id, date '2026-12-31', p_amount
  )
  on conflict (tenancy_id) do update
  set as_of = excluded.as_of,
      amount = excluded.amount,
      paid_till_month = null
  returning * into v_opening;

  return v_opening;
end;
$$;

revoke all on function public.set_opening_amount(uuid, numeric)
  from public, anon, service_role;
grant execute on function public.set_opening_amount(uuid, numeric)
  to authenticated;

create or replace function public.onboard_units(
  p_estate_id uuid,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_validated_rows jsonb := '[]'::jsonb;
  v_errors jsonb := '[]'::jsonb;
  v_row_errors text[];
  v_seen_keys text[] := array[]::text[];
  v_row_index integer;
  v_row_count integer;
  v_unit_label text;
  v_unit_key text;
  v_rent_text text;
  v_rent numeric;
  v_tenant_name text;
  v_phone text;
  v_move_in_text text;
  v_move_in_date date;
  v_paid_till_text text;
  v_paid_till_month date;
  v_amount_text text;
  v_amount numeric;
  v_unit_id uuid;
  v_tenant_id uuid;
  v_tenancy_id uuid;
  v_current_row integer := 0;
  v_constraint_name text;
begin
  if not (
    public.is_manager()
    or public.is_occupancy_manager()
    or public.is_finance()
  ) then
    raise exception 'Only managers, finance users and occupancy managers can onboard units.';
  end if;
  if p_estate_id is null then
    raise exception 'An estate is required.';
  end if;
  perform 1
  from public.estates estate
  where estate.id = p_estate_id
    and estate.active = true
  for update;
  if not found then
    raise exception 'The selected active property was not found.';
  end if;

  if pg_catalog.jsonb_typeof(p_rows) is distinct from 'array' then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'errors', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('row', 0, 'messages', pg_catalog.jsonb_build_array('Rows must be provided as a list.'))
      )
    );
  end if;

  v_row_count := pg_catalog.jsonb_array_length(p_rows);
  if v_row_count < 1 or v_row_count > 300 then
    return pg_catalog.jsonb_build_object(
      'ok', false,
      'errors', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('row', 0, 'messages', pg_catalog.jsonb_build_array('Add between 1 and 300 rows per save.'))
      )
    );
  end if;

  for v_row, v_row_index in
    select item.value, item.ordinality::integer
    from pg_catalog.jsonb_array_elements(p_rows) with ordinality as item(value, ordinality)
  loop
    v_row_errors := array[]::text[];
    v_unit_label := nullif(pg_catalog.btrim(v_row->>'unit_label'), '');
    v_rent_text := nullif(pg_catalog.btrim(v_row->>'monthly_rent'), '');
    v_tenant_name := nullif(pg_catalog.btrim(v_row->>'tenant_name'), '');
    v_phone := nullif(pg_catalog.btrim(v_row->>'phone'), '');
    v_move_in_text := nullif(pg_catalog.btrim(v_row->>'move_in_date'), '');
    v_paid_till_text := nullif(pg_catalog.btrim(v_row->>'paid_till_month'), '');
    v_amount_text := nullif(pg_catalog.btrim(v_row->>'amount_owed'), '');
    v_rent := null;
    v_move_in_date := null;
    v_paid_till_month := null;
    v_amount := null;

    if pg_catalog.jsonb_typeof(v_row) is distinct from 'object' then
      v_row_errors := array_append(v_row_errors, 'Each row must be an object.');
    end if;
    if v_unit_label is null then
      v_row_errors := array_append(v_row_errors, 'Unit is required.');
      v_unit_key := null;
    else
      v_unit_key := pg_catalog.regexp_replace(
        pg_catalog.regexp_replace(
          pg_catalog.lower(v_unit_label),
          '\m(unit|hse|house|room)\M',
          '',
          'g'
        ),
        '[^a-z0-9]',
        '',
        'g'
      );
      if v_unit_key = '' then
        v_row_errors := array_append(v_row_errors, 'Unit label must contain letters or numbers after normalization.');
      elsif pg_catalog.array_position(v_seen_keys, v_unit_key) is not null then
        v_row_errors := array_append(v_row_errors, 'This unit duplicates another row after unit-label normalization.');
      else
        v_seen_keys := pg_catalog.array_append(v_seen_keys, v_unit_key);
        if exists (
          select 1
          from public.units unit
          where unit.estate_id = p_estate_id
            and unit.unit_key = v_unit_key
        ) then
          v_row_errors := array_append(v_row_errors, 'A unit with this label already exists in this property.');
        end if;
      end if;
    end if;

    if v_rent_text is null or v_rent_text !~ '^[0-9]+(\.[0-9]{1,2})?$' then
      v_row_errors := array_append(v_row_errors, 'Monthly rent is required and must be a positive amount with up to two decimals.');
    else
      v_rent := v_rent_text::numeric;
      if v_rent <= 0 or v_rent > 999999999999.99 then
        v_row_errors := array_append(v_row_errors, 'Monthly rent must be greater than zero and within the supported range.');
      end if;
    end if;

    if v_tenant_name is not null and v_rent is null then
      v_row_errors := array_append(v_row_errors, 'Monthly rent is required when a tenant is entered.');
    end if;
    if v_tenant_name is not null and pg_catalog.length(v_tenant_name) > 200 then
      v_row_errors := array_append(v_row_errors, 'Tenant name must be 200 characters or fewer.');
    end if;

    if v_tenant_name is not null and v_phone is not null then
      if v_phone !~ '^\+?[0-9][0-9 ()-]*$'
         or pg_catalog.length(pg_catalog.regexp_replace(v_phone, '[^0-9]', '', 'g')) not between 7 and 15 then
        v_row_errors := array_append(v_row_errors, 'Enter a valid phone number.');
      end if;
    end if;

    if v_move_in_text is not null then
      if v_move_in_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        v_row_errors := array_append(v_row_errors, 'Move-in date must use YYYY-MM-DD.');
      else
        begin
          v_move_in_date := v_move_in_text::date;
        exception
          when invalid_datetime_format or datetime_field_overflow then
            v_row_errors := array_append(v_row_errors, 'Move-in date is not a valid calendar date.');
        end;
      end if;
    end if;

    if v_amount_text is not null or v_paid_till_text is not null then
      if not public.can_view_arrears() then
        v_row_errors := array_append(v_row_errors, 'You are not allowed to set opening arrears data.');
      end if;
      if v_tenant_name is null then
        v_row_errors := array_append(v_row_errors, 'Opening arrears data can only be set for a tenant.');
      end if;
    end if;

    if v_amount_text is not null then
      if v_amount_text !~ '^-?[0-9]+(\.[0-9]{1,2})?$' then
        v_row_errors := array_append(v_row_errors, 'Amount owed must be a valid amount with up to two decimals.');
      else
        v_amount := v_amount_text::numeric;
        if pg_catalog.abs(v_amount) > 999999999999.99 then
          v_row_errors := array_append(v_row_errors, 'Amount owed is outside the supported range.');
        end if;
      end if;
    elsif v_paid_till_text is not null then
      if v_paid_till_text ~ '^[0-9]{4}-[0-9]{2}$' then
        v_paid_till_text := v_paid_till_text || '-01';
      end if;
      if v_paid_till_text !~ '^[0-9]{4}-[0-9]{2}-01$' then
        v_row_errors := array_append(v_row_errors, 'Paid-till month must be the first day of a month.');
      else
        begin
          v_paid_till_month := v_paid_till_text::date;
          if v_paid_till_month < date '2024-01-01'
             or v_paid_till_month > date '2028-12-01' then
            v_row_errors := array_append(v_row_errors, 'Paid-till month must be between January 2024 and December 2028.');
          end if;
        exception
          when invalid_datetime_format or datetime_field_overflow then
            v_row_errors := array_append(v_row_errors, 'Paid-till month is not a valid calendar month.');
        end;
      end if;
    end if;

    if pg_catalog.cardinality(v_row_errors) > 0 then
      v_errors := v_errors || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'row', v_row_index,
          'messages', pg_catalog.to_jsonb(v_row_errors)
        )
      );
    end if;

    v_validated_rows := v_validated_rows || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'unit_label', v_unit_label,
        'monthly_rent', v_rent,
        'tenant_name', v_tenant_name,
        'phone', case when v_tenant_name is null then null else v_phone end,
        'move_in_date', v_move_in_date,
        'paid_till_month', v_paid_till_month,
        'amount_owed', v_amount
      )
    );
  end loop;

  if pg_catalog.jsonb_array_length(v_errors) > 0 then
    return pg_catalog.jsonb_build_object('ok', false, 'errors', v_errors);
  end if;

  begin
    for v_row, v_current_row in
      select item.value, item.ordinality::integer
      from pg_catalog.jsonb_array_elements(v_validated_rows) with ordinality as item(value, ordinality)
    loop
      insert into public.units (estate_id, unit_label, listed_rent)
      values (
        p_estate_id,
        v_row->>'unit_label',
        case
          when nullif(pg_catalog.btrim(v_row->>'tenant_name'), '') is null
            then (v_row->>'monthly_rent')::numeric
          else null
        end
      )
      returning id into v_unit_id;

      if nullif(pg_catalog.btrim(v_row->>'tenant_name'), '') is not null then
        insert into public.tenants (full_name, phone)
        values (
          pg_catalog.btrim(v_row->>'tenant_name'),
          nullif(pg_catalog.btrim(v_row->>'phone'), '')
        )
        returning id into v_tenant_id;

        insert into public.tenancies (
          unit_id, tenant_id, monthly_rent, move_in_date, rent_due_day
        )
        values (
          v_unit_id,
          v_tenant_id,
          (v_row->>'monthly_rent')::numeric,
          (v_row->>'move_in_date')::date,
          1
        )
        returning id into v_tenancy_id;

        if public.can_view_arrears()
           and ((v_row->>'move_in_date') is null
             or (v_row->>'move_in_date')::date < date '2027-01-01') then
          if v_row->>'amount_owed' is not null then
            perform public.set_opening_amount(
              v_tenancy_id,
              (v_row->>'amount_owed')::numeric
            );
          elsif v_row->>'paid_till_month' is not null then
            perform public.set_opening_paid_till(
              v_tenancy_id,
              (v_row->>'paid_till_month')::date
            );
          end if;
        end if;
      end if;
    end loop;
  exception
    when unique_violation then
      get stacked diagnostics v_constraint_name = constraint_name;
      if v_constraint_name = 'units_estate_id_unit_key_key' then
        return pg_catalog.jsonb_build_object(
          'ok', false,
          'errors', pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object(
              'row', v_current_row,
              'messages', pg_catalog.jsonb_build_array('A unit with this label was added by another user. No rows were saved.')
            )
          )
        );
      end if;
      return pg_catalog.jsonb_build_object(
        'ok', false,
        'errors', pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_current_row,
            'messages', pg_catalog.jsonb_build_array('A database uniqueness conflict occurred. No rows were saved.')
          )
        )
      );
  end;

  return pg_catalog.jsonb_build_object('ok', true, 'rows_created', v_row_count);
end;
$$;

revoke all on function public.onboard_units(uuid, jsonb)
  from public, anon, service_role;
grant execute on function public.onboard_units(uuid, jsonb)
  to authenticated;
