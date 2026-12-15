create table public.collection_agents (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  phone text,
  notes text,
  active boolean not null default true,
  profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.collection_agents enable row level security;
grant select, insert, update, delete on public.collection_agents to authenticated;
create policy "collection agents: arrears access"
  on public.collection_agents for all
  using (public.can_view_arrears())
  with check (public.can_view_arrears());

alter table public.estate_enforcement
  add column agent_id uuid references public.collection_agents(id),
  add column assigned_at timestamptz,
  add column assigned_by uuid references public.profiles(id);

insert into public.collection_agents (name)
select distinct btrim(enforcement.agent_name)
from public.estate_enforcement enforcement
where nullif(btrim(enforcement.agent_name), '') is not null
on conflict (name) do nothing;

update public.estate_enforcement enforcement
set agent_id = agent.id
from public.collection_agents agent
where nullif(btrim(enforcement.agent_name), '') = agent.name;

update public.estate_enforcement
set assigned_at = coalesce(updated_at, now());

alter table public.estate_enforcement
  alter column assigned_at set default now(),
  alter column assigned_at set not null;

create index estate_enforcement_agent_id_idx
  on public.estate_enforcement(agent_id);

create trigger app_audit_collection_agents
  after insert or update or delete on public.collection_agents
  for each row execute function public.capture_app_audit();

create or replace function public.prevent_assigned_agent_deactivation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.active and not new.active and exists (
    select 1
    from public.estate_enforcement enforcement
    where enforcement.agent_id = old.id
  ) then
    raise exception 'Unassign all estates before deactivating this agent.';
  end if;
  return new;
end;
$$;

create trigger collection_agents_prevent_assigned_deactivation
  before update of active on public.collection_agents
  for each row execute function public.prevent_assigned_agent_deactivation();

create or replace function public.bulk_assign_estates(
  p_agent_id uuid,
  p_estate_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent_active boolean;
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance can assign collection agents.';
  end if;

  select agent.active
  into v_agent_active
  from public.collection_agents agent
  where agent.id = p_agent_id
  for update;

  if not found or not v_agent_active then
    raise exception 'Choose an active collection agent.';
  end if;

  if coalesce(cardinality(p_estate_ids), 0) = 0 then
    return;
  end if;

  if exists (
    select 1
    from unnest(p_estate_ids) selected(estate_id)
    left join public.estates estate on estate.id = selected.estate_id
    where estate.id is null or estate.active is distinct from true
  ) then
    raise exception 'Only active estates can be assigned.';
  end if;

  insert into public.estate_enforcement (
    estate_id, agent_id, assigned_at, assigned_by
  )
  select distinct selected.estate_id, p_agent_id, now(), auth.uid()
  from unnest(p_estate_ids) selected(estate_id)
  on conflict (estate_id) do update
    set agent_id = excluded.agent_id,
        assigned_at = excluded.assigned_at,
        assigned_by = excluded.assigned_by
    where public.estate_enforcement.agent_id is distinct from excluded.agent_id;
end;
$$;

create or replace function public.unassign_estates(p_estate_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance can unassign collection agents.';
  end if;

  if coalesce(cardinality(p_estate_ids), 0) = 0 then
    return;
  end if;

  delete from public.estate_enforcement enforcement
  where enforcement.estate_id = any(p_estate_ids)
    and enforcement.agent_id is not null;
end;
$$;

revoke all on function public.bulk_assign_estates(uuid, uuid[])
  from public, anon, service_role;
revoke all on function public.unassign_estates(uuid[])
  from public, anon, service_role;
grant execute on function public.bulk_assign_estates(uuid, uuid[])
  to authenticated;
grant execute on function public.unassign_estates(uuid[])
  to authenticated;

create or replace view public.v_estate_arrears
with (security_invoker = true)
as
select
  estate.id as estate_id,
  estate.name as estate_name,
  count(arrears.tenancy_id)::bigint as tenant_count,
  count(arrears.tenancy_id) filter (where arrears.balance > 0)::bigint as tenants_in_arrears,
  coalesce(sum(greatest(arrears.balance, 0)), 0)::numeric as total_positive_balance,
  agent.name as agent_name,
  enforcement.agent_id
from public.estates estate
left join public.v_tenancy_arrears arrears
  on arrears.estate_id = estate.id
  and arrears.status <> 'not_set'
left join public.estate_enforcement enforcement
  on enforcement.estate_id = estate.id
left join public.collection_agents agent
  on agent.id = enforcement.agent_id
where public.can_view_arrears()
group by estate.id, estate.name, agent.name, enforcement.agent_id;

create or replace function public.agent_performance(
  p_from date,
  p_to date
)
returns table (
  estate_id uuid,
  estate_name text,
  agent_id uuid,
  agent_name text,
  units_total bigint,
  occupied_units bigint,
  rent_roll numeric,
  collected numeric,
  collected_pct numeric,
  tenants_total bigint,
  tenants_owing bigint,
  arrears_outstanding numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_view_arrears() then
    raise exception 'Only managers and finance can view agent performance.';
  end if;

  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'The performance period must have a valid start and end date.';
  end if;

  return query
  with unit_counts as (
    select
      unit.estate_id,
      count(*)::bigint as units_total,
      count(distinct unit.id) filter (where tenancy.id is not null) as occupied_units
    from public.units unit
    left join public.tenancies tenancy
      on tenancy.unit_id = unit.id
      and (tenancy.move_in_date is null or tenancy.move_in_date <= p_to)
      and (tenancy.move_out_date is null or tenancy.move_out_date > p_to)
    where unit.active = true
    group by unit.estate_id
  ),
  tenancy_roll as (
    select
      unit.estate_id,
      count(*)::bigint as tenants_total,
      coalesce(sum(tenancy.monthly_rent), 0)::numeric as rent_roll
    from public.tenancies tenancy
    join public.units unit on unit.id = tenancy.unit_id
    where (tenancy.move_in_date is null or tenancy.move_in_date <= p_to)
      and (tenancy.move_out_date is null or tenancy.move_out_date > p_to)
    group by unit.estate_id
  ),
  arrears as (
    select
      tenancy_arrears.estate_id,
      count(*) filter (
        where tenancy_arrears.status <> 'not_set'
          and tenancy_arrears.balance > 0
      )::bigint as tenants_owing,
      coalesce(sum(greatest(tenancy_arrears.balance, 0)) filter (
        where tenancy_arrears.status <> 'not_set'
      ), 0)::numeric as arrears_outstanding
    from public.tenancy_arrears(p_to) tenancy_arrears
    group by tenancy_arrears.estate_id
  ),
  collected_by_estate as (
    select collected.estate_id, collected.collected_amount
    from public.estate_collected_by_estate(p_from, p_to) collected
  )
  select
    estate.id,
    estate.name,
    enforcement.agent_id,
    agent.name,
    coalesce(unit_counts.units_total, 0),
    coalesce(unit_counts.occupied_units, 0),
    coalesce(tenancy_roll.rent_roll, 0)::numeric,
    coalesce(collected_by_estate.collected_amount, 0)::numeric,
    case
      when coalesce(tenancy_roll.rent_roll, 0) = 0 then 0::numeric
      else round(
        coalesce(collected_by_estate.collected_amount, 0)
        / tenancy_roll.rent_roll * 100,
        2
      )
    end,
    coalesce(tenancy_roll.tenants_total, 0),
    coalesce(arrears.tenants_owing, 0),
    coalesce(arrears.arrears_outstanding, 0)::numeric
  from public.estates estate
  left join public.estate_enforcement enforcement
    on enforcement.estate_id = estate.id
  left join public.collection_agents agent
    on agent.id = enforcement.agent_id
  left join unit_counts on unit_counts.estate_id = estate.id
  left join tenancy_roll on tenancy_roll.estate_id = estate.id
  left join collected_by_estate on collected_by_estate.estate_id = estate.id
  left join arrears on arrears.estate_id = estate.id
  where estate.active = true
  order by agent.name nulls last, estate.name;
end;
$$;

revoke all on function public.agent_performance(date, date)
  from public, anon, service_role;
grant execute on function public.agent_performance(date, date)
  to authenticated;
