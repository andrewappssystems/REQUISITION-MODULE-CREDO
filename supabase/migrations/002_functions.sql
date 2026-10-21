-- ============================================================
-- Migration 002: Helper functions and triggers
-- ============================================================

-- ── Auto-update updated_at on any row change ─────────────────
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger trg_profiles_updated_at
  before update on profiles
  for each row execute function set_updated_at();

create trigger trg_estates_updated_at
  before update on estates
  for each row execute function set_updated_at();

create trigger trg_requisitions_updated_at
  before update on requisitions
  for each row execute function set_updated_at();

-- ── Auto-create profile row when a new auth user signs up ────
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    raise exception 'Cannot create a user profile without an email address.';
  end if;

  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', 'New User'),
    new.email,
    'field_officer'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ── Generate REQ code ────────────────────────────────────────
-- Called from the app before insert; also usable from SQL.
-- Format: REQ-{YEAR}-W{WEEK}-{SEQ padded to 3}
create or replace function generate_req_code()
returns text language plpgsql as $$
declare
  v_year  int;
  v_week  int;
  v_count int;
begin
  v_year  := extract(year  from now());
  v_week  := extract(week  from now());
  select count(*) + 1 into v_count from requisitions;
  return format('REQ-%s-W%s-%s', v_year, v_week, lpad(v_count::text, 3, '0'));
end;
$$;

-- ── Soft delete a requisition ────────────────────────────────
create or replace function soft_delete_requisition(
  p_req_id  uuid,
  p_user_id uuid,
  p_note    text default null
)
returns void language plpgsql security definer as $$
declare
  v_name text;
begin
  select full_name into v_name from profiles where id = p_user_id;

  update requisitions
  set deleted    = true,
      deleted_at = now(),
      deleted_by = p_user_id
  where id = p_req_id;

  insert into audit_log (requisition_id, changed_by, changed_by_name, action, note)
  values (p_req_id, p_user_id, v_name, 'deleted', p_note);
end;
$$;

-- ── Update requisition status + write audit log ──────────────
create or replace function update_req_status(
  p_req_id    uuid,
  p_new_status req_status,
  p_user_id   uuid,
  p_note      text default null
)
returns void language plpgsql security definer as $$
declare
  v_old_status req_status;
  v_name       text;
begin
  select status   into v_old_status from requisitions where id = p_req_id;
  select full_name into v_name       from profiles     where id = p_user_id;

  update requisitions
  set status      = p_new_status,
      approved_by = case when p_new_status in ('Approved','Paid')
                         then p_user_id else approved_by end,
      approved_at = case when p_new_status = 'Approved' and approved_at is null
                         then now() else approved_at end,
      paid_at     = case when p_new_status = 'Paid' and paid_at is null
                         then now() else paid_at end
  where id = p_req_id;

  insert into audit_log (
    requisition_id, changed_by, changed_by_name,
    action, old_value, new_value, note
  ) values (
    p_req_id, p_user_id, v_name,
    'status_change',
    jsonb_build_object('status', v_old_status),
    jsonb_build_object('status', p_new_status),
    p_note
  );
end;
$$;

-- ── Get revenue for estate in a period (used by report view) ─
create or replace function get_estate_revenue(
  p_estate_id uuid,
  p_from      date,
  p_to        date
)
returns numeric language sql stable as $$
  select coalesce(sum(amount), 0)
  from   revenue_entries
  where  estate_id   = p_estate_id
  and    period_from <= p_to
  and    period_to   >= p_from;
$$;

-- ── Dashboard KPIs (single fast query) ───────────────────────
create or replace function get_dashboard_kpis()
returns json language sql stable security definer as $$
  select json_build_object(
    'total',          count(*),
    'pending',        count(*) filter (where status = 'Pending'),
    'approved',       count(*) filter (where status = 'Approved'),
    'paid',           count(*) filter (where status = 'Paid'),
    'carried_forward',count(*) filter (where status = 'Carried Forward'),
    'rejected',       count(*) filter (where status = 'Rejected'),
    'total_spend',    coalesce(sum(subtotal), 0),
    'active_estates', (select count(*) from estates where active = true)
  )
  from requisitions
  where deleted = false;
$$;

-- ── Report: requests grouped by estate for a date range ──────
create or replace function get_period_report(
  p_from timestamptz,
  p_to   timestamptz
)
returns table (
  estate_id    uuid,
  estate_name  text,
  rent_collected numeric,
  req_count    bigint,
  estate_total numeric,
  requests     json
) language sql stable security definer as $$
  select
    e.id,
    e.name,
    get_estate_revenue(e.id, p_from::date, p_to::date),
    count(r.id),
    coalesce(sum(r.subtotal), 0),
    json_agg(
      json_build_object(
        'id',             r.id,
        'req_code',       r.req_code,
        'category_name',  r.category_name,
        'description',    r.description,
        'reason',         r.reason,
        'priority',       r.priority,
        'quantity',       r.quantity,
        'unit_cost',      r.unit_cost,
        'subtotal',       r.subtotal,
        'vendor_cost',    r.vendor_cost,
        'markup',         r.markup,
        'vendor_name',    r.vendor_name,
        'status',         r.status,
        'notes',          r.notes,
        'payment_notes',  r.payment_notes,
        'submitted_at',   r.submitted_at
      ) order by r.submitted_at
    )
  from estates e
  join requisitions r on r.estate_id = e.id
  where r.deleted = false
  and   r.submitted_at >= p_from
  and   r.submitted_at <  p_to + interval '1 day'
  group by e.id, e.name
  order by e.name;
$$;
