create table public.estate_locations (
  estate_id uuid primary key references public.estates(id) on delete cascade,
  map_url text,
  directions text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  constraint estate_locations_map_url_length_check
    check (map_url is null or char_length(map_url) <= 2048),
  constraint estate_locations_map_url_google_maps_check
    check (
      map_url is null
      or map_url ~* '^https://((www\.)?google\.[a-z]{2,}(\.[a-z]{2,})?/maps([/?#]|$)|maps\.google\.[a-z]{2,}(\.[a-z]{2,})?/|maps\.app\.goo\.gl/|goo\.gl/maps/)'
    ),
  constraint estate_locations_directions_length_check
    check (directions is null or char_length(directions) <= 2000)
);

create trigger estate_locations_updated_at
  before update on public.estate_locations
  for each row execute function public.set_updated_at();

alter table public.estate_locations enable row level security;

revoke all on table public.estate_locations from public, anon;
grant select, insert, update, delete on public.estate_locations to authenticated;

create policy "estate locations: tenant roll read"
  on public.estate_locations for select to authenticated
  using (public.can_read_tenant_roll());

create policy "estate locations: occupancy insert"
  on public.estate_locations for insert to authenticated
  with check (public.can_edit_occupancy());

create policy "estate locations: occupancy update"
  on public.estate_locations for update to authenticated
  using (public.can_edit_occupancy())
  with check (public.can_edit_occupancy());

create policy "estate locations: occupancy delete"
  on public.estate_locations for delete to authenticated
  using (public.can_edit_occupancy());

create policy "hide inactive estates"
  on public.estate_locations as restrictive for select to authenticated
  using (public.estate_is_visible(estate_id));

create or replace function public.get_estate_locations_page(
  p_search text default null,
  p_missing_only boolean default false,
  p_page integer default 1
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.can_read_tenant_roll() then
    raise exception 'You are not allowed to view estate locations.';
  end if;
  if p_page is null or p_page < 1 then
    raise exception 'Page must be a positive number.';
  end if;

  with active_estates as (
    select
      estate.id as estate_id,
      estate.name as estate_name,
      estate.location as area,
      location.map_url,
      location.directions,
      location.updated_at,
      profile.full_name as updated_by_name
    from public.estates estate
    left join public.estate_locations location on location.estate_id = estate.id
    left join public.profiles profile on profile.id = location.updated_by
    where estate.active = true
      and public.estate_is_visible(estate.id)
  ),
  filtered_estates as (
    select *
    from active_estates
    where (
      nullif(pg_catalog.btrim(p_search), '') is null
      or pg_catalog.strpos(pg_catalog.lower(estate_name), pg_catalog.lower(pg_catalog.btrim(p_search))) > 0
      or pg_catalog.strpos(pg_catalog.lower(coalesce(directions, '')), pg_catalog.lower(pg_catalog.btrim(p_search))) > 0
    )
      and (not coalesce(p_missing_only, false) or map_url is null)
  ),
  page_rows as (
    select *
    from filtered_estates
    order by estate_name, estate_id
    limit 25
    offset ((p_page - 1) * 25)
  )
  select pg_catalog.jsonb_build_object(
    'rows',
    coalesce(
      (select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(page_rows) order by page_rows.estate_name, page_rows.estate_id)
       from page_rows),
      '[]'::jsonb
    ),
    'total', (select count(*) from filtered_estates),
    'pinned', (select count(*) from active_estates where map_url is not null),
    'active_count', (select count(*) from active_estates)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_estate_locations_page(text, boolean, integer)
  from public, anon, service_role;
grant execute on function public.get_estate_locations_page(text, boolean, integer)
  to authenticated;

create or replace function public.label_estate_location_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb;
  v_estate_id uuid;
begin
  if tg_op = 'DELETE' then
    v_row := to_jsonb(old);
  else
    v_row := to_jsonb(new);
  end if;
  v_estate_id := nullif(v_row->>'estate_id', '')::uuid;

  update public.app_audit_log audit
  set entity_label = estate.name,
      estate_name = estate.name
  from public.estates estate
  where estate.id = v_estate_id
    and audit.entity_table = 'estate_locations'
    and audit.entity_id = v_estate_id::text
    and audit.actor_id is not distinct from auth.uid()
    and audit.action = tg_op
    and audit.created_at >= transaction_timestamp()
    and (
      (tg_op = 'DELETE' and audit.old_data = v_row)
      or (tg_op <> 'DELETE' and audit.new_data = v_row)
    );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.label_estate_location_audit()
  from public, anon, service_role;

create trigger app_audit_estate_locations
  after insert or update or delete on public.estate_locations
  for each row execute function public.capture_app_audit();

create trigger estate_locations_audit_label
  after insert or update or delete on public.estate_locations
  for each row execute function public.label_estate_location_audit();
