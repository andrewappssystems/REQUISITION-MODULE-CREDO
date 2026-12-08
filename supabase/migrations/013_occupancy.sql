create or replace function public.is_occupancy_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and active = true
      and role::text = 'occupancy_manager'
  );
$$;

create or replace function public.can_view_occupancy()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_manager() or public.is_occupancy_manager();
$$;

create or replace function public.can_edit_occupancy()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_view_occupancy();
$$;

create or replace function public.can_view_arrears()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_manager() or public.is_finance();
$$;

create or replace function public.can_read_tenant_roll()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    public.is_manager()
    or public.is_occupancy_manager()
    or public.is_finance();
$$;

revoke all on function public.is_occupancy_manager() from public, anon, service_role;
revoke all on function public.can_view_occupancy() from public, anon, service_role;
revoke all on function public.can_edit_occupancy() from public, anon, service_role;
revoke all on function public.can_view_arrears() from public, anon, service_role;
revoke all on function public.can_read_tenant_roll() from public, anon, service_role;
grant execute on function public.is_occupancy_manager() to authenticated;
grant execute on function public.can_view_occupancy() to authenticated;
grant execute on function public.can_edit_occupancy() to authenticated;
grant execute on function public.can_view_arrears() to authenticated;
grant execute on function public.can_read_tenant_roll() to authenticated;

create table public.units (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid not null references public.estates(id),
  unit_label text not null,
  unit_key text not null,
  description text,
  listed_rent numeric(14,2),
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (estate_id, unit_key)
);

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  phone_alt text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenancies (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id),
  tenant_id uuid not null references public.tenants(id),
  monthly_rent numeric(14,2) not null,
  move_in_date date,
  move_out_date date,
  rent_due_day smallint not null default 1 check (rent_due_day between 1 and 31),
  handover_form_status text,
  initial_feedback text,
  followup_feedback text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    move_out_date is null
    or move_in_date is null
    or move_out_date >= move_in_date
  )
);

create unique index tenancies_one_open_per_unit_idx
  on public.tenancies(unit_id)
  where move_out_date is null;
create index tenancies_unit_id_idx on public.tenancies(unit_id);
create index tenancies_tenant_id_idx on public.tenancies(tenant_id);
create index tenants_full_name_lower_idx on public.tenants(lower(full_name));
create index tenants_full_name_trgm_idx
  on public.tenants using gin (full_name gin_trgm_ops);
create index tenants_phone_trgm_idx
  on public.tenants using gin (phone gin_trgm_ops);

create table public.security_deposits (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid references public.estates(id),
  estate_name text,
  unit_label text,
  tenant_name text,
  contact text,
  deposit_amount numeric(14,2),
  amount_deducted numeric(14,2),
  balance_to_refund numeric(14,2),
  date_refunded date,
  status text,
  notes text,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.unit_renovations (
  id uuid primary key default gen_random_uuid(),
  estate_id uuid references public.estates(id),
  estate_name text,
  unit_label text,
  size text,
  effective_date date,
  status text not null default 'Needs renovation',
  comment text,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_unit_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.unit_key := lower(
    regexp_replace(
      regexp_replace(lower(new.unit_label), '\m(unit|hse|house|room)\M', '', 'g'),
      '[^a-z0-9]', '', 'g'
    )
  );
  return new;
end;
$$;

create trigger units_set_unit_key
  before insert or update on public.units
  for each row execute function public.set_unit_key();

create trigger units_updated_at
  before update on public.units
  for each row execute function public.set_updated_at();
create trigger tenants_updated_at
  before update on public.tenants
  for each row execute function public.set_updated_at();
create trigger tenancies_updated_at
  before update on public.tenancies
  for each row execute function public.set_updated_at();
create trigger security_deposits_updated_at
  before update on public.security_deposits
  for each row execute function public.set_updated_at();
create trigger unit_renovations_updated_at
  before update on public.unit_renovations
  for each row execute function public.set_updated_at();

alter table public.units enable row level security;
alter table public.tenants enable row level security;
alter table public.tenancies enable row level security;
alter table public.security_deposits enable row level security;
alter table public.unit_renovations enable row level security;

grant select, insert, update, delete
  on public.units, public.tenants, public.tenancies,
     public.security_deposits, public.unit_renovations
  to authenticated;

create policy "units: tenant roll read"
  on public.units for select
  using (public.can_read_tenant_roll());
create policy "units: occupancy insert"
  on public.units for insert
  with check (public.can_edit_occupancy());
create policy "units: occupancy update"
  on public.units for update
  using (public.can_edit_occupancy())
  with check (public.can_edit_occupancy());
create policy "units: occupancy delete"
  on public.units for delete
  using (public.can_edit_occupancy());

create policy "tenants: tenant roll read"
  on public.tenants for select
  using (public.can_read_tenant_roll());
create policy "tenants: occupancy insert"
  on public.tenants for insert
  with check (public.can_edit_occupancy());
create policy "tenants: occupancy update"
  on public.tenants for update
  using (public.can_edit_occupancy())
  with check (public.can_edit_occupancy());
create policy "tenants: occupancy delete"
  on public.tenants for delete
  using (public.can_edit_occupancy());

create policy "tenancies: tenant roll read"
  on public.tenancies for select
  using (public.can_read_tenant_roll());
create policy "tenancies: occupancy insert"
  on public.tenancies for insert
  with check (public.can_edit_occupancy());
create policy "tenancies: occupancy update"
  on public.tenancies for update
  using (public.can_edit_occupancy())
  with check (public.can_edit_occupancy());
create policy "tenancies: no direct delete"
  on public.tenancies for delete
  using (false);

create policy "security deposits: occupancy access"
  on public.security_deposits for all
  using (public.can_view_occupancy())
  with check (public.can_view_occupancy());
create policy "unit renovations: occupancy access"
  on public.unit_renovations for all
  using (public.can_view_occupancy())
  with check (public.can_view_occupancy());

create or replace view public.v_occupancy_by_estate
with (security_invoker = true)
as
select
  e.id as estate_id,
  e.name as estate_name,
  count(u.id)::bigint as total_units,
  count(u.id) filter (where t.id is not null)::bigint as occupied_units,
  count(u.id) filter (where t.id is null)::bigint as vacant_units,
  round(
    100.0 * count(u.id) filter (where t.id is not null) / nullif(count(u.id), 0),
    2
  ) as occupancy_rate,
  round(
    100.0 * count(u.id) filter (where t.id is null) / nullif(count(u.id), 0),
    2
  ) as vacancy_rate
from public.estates e
join public.units u on u.estate_id = e.id and u.active = true
left join public.tenancies t
  on t.unit_id = u.id and t.move_out_date is null
group by e.id, e.name;

create or replace function public.occupancy_movement(p_from date, p_to date)
returns table (new_tenants bigint, vacated bigint, net_change bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*) filter (where t.move_in_date between p_from and p_to)::bigint,
    count(*) filter (where t.move_out_date between p_from and p_to)::bigint,
    (
      count(*) filter (where t.move_in_date between p_from and p_to)
      - count(*) filter (where t.move_out_date between p_from and p_to)
    )::bigint
  from public.tenancies t
  where public.can_read_tenant_roll();
$$;

grant select on public.v_occupancy_by_estate to authenticated;
revoke all on function public.occupancy_movement(date, date)
  from public, anon, service_role;
grant execute on function public.occupancy_movement(date, date) to authenticated;

create trigger app_audit_units
  after insert or update or delete on public.units
  for each row execute function public.capture_app_audit();
create trigger app_audit_tenants
  after insert or update or delete on public.tenants
  for each row execute function public.capture_app_audit();
create trigger app_audit_tenancies
  after insert or update or delete on public.tenancies
  for each row execute function public.capture_app_audit();
create trigger app_audit_security_deposits
  after insert or update or delete on public.security_deposits
  for each row execute function public.capture_app_audit();
create trigger app_audit_unit_renovations
  after insert or update or delete on public.unit_renovations
  for each row execute function public.capture_app_audit();
