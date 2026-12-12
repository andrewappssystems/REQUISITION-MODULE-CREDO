-- ============================================================================
-- 016_security_hardening.sql   (rename to the next unused migration number)
--
-- BEFORE RUNNING: save the current definitions so you can roll back:
--   select schemaname, tablename, policyname, cmd, qual, with_check from pg_policies where schemaname='public' order by 2,3;
--   select proname, pg_get_functiondef(oid) from pg_proc where pronamespace='public'::regnamespace;
--   select viewname, definition from pg_views where schemaname='public';
-- Copy the results into a file. Run this in the Supabase SQL editor.
-- ============================================================================

-- 0. Helper functions -------------------------------------------------------
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active = true);
$$;

-- Roles that use the requisition side of the app (not finance, not occupancy manager)
create or replace function public.can_use_requisitions()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and active = true
      and role::text in ('field_officer', 'office_staff', 'manager')
  );
$$;

-- 1. Users cannot change their own role, active flag or email ---------------
create or replace function public.guard_profile_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_manager() then
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.active is distinct from old.active
       or new.email is distinct from old.email then
      raise exception 'You cannot change your own role, status or email.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_changes();

-- 2. Deactivated users lose access to shared lookups and requisitions -------
drop policy if exists "estates: all read active" on public.estates;
create policy "estates: all read active" on public.estates
  for select using (public.is_active_user() and active = true);

drop policy if exists "categories: all read" on public.categories;
create policy "categories: all read" on public.categories
  for select using (public.is_active_user());

drop policy if exists "payment_methods: all read" on public.payment_methods;
create policy "payment_methods: all read" on public.payment_methods
  for select using (public.is_active_user());

drop policy if exists "settings: all read" on public.app_settings;
create policy "settings: all read" on public.app_settings
  for select using (public.is_active_user());

drop policy if exists "req: field officers read own" on public.requisitions;
create policy "req: field officers read own" on public.requisitions
  for select using (
    public.can_use_requisitions() and deleted = false
    and (public.is_staff_or_above() or requested_by = auth.uid())
  );

drop policy if exists "req: all insert" on public.requisitions;
create policy "req: all insert" on public.requisitions
  for insert with check (public.can_use_requisitions() and requested_by = auth.uid());

drop policy if exists "req: staff update" on public.requisitions;
create policy "req: staff update" on public.requisitions
  for update
  using (
    deleted = false and (
      public.is_staff_or_above()
      or (requested_by = auth.uid() and status = 'Pending' and public.can_use_requisitions())
    )
  )
  with check (
    deleted = false and (
      public.is_staff_or_above()
      or (requested_by = auth.uid() and status = 'Pending' and public.can_use_requisitions())
    )
  );

-- 3. Field officers cannot touch protected columns on their own requests ----
create or replace function public.guard_requisition_changes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.is_staff_or_above() then
    if (new.status, new.paid_at, new.approved_by, new.approved_at, new.requested_by,
        new.requested_by_name, new.deleted, new.deleted_at, new.deleted_by, new.req_code, new.submitted_at)
       is distinct from
       (old.status, old.paid_at, old.approved_by, old.approved_at, old.requested_by,
        old.requested_by_name, old.deleted, old.deleted_at, old.deleted_by, old.req_code, old.submitted_at) then
      raise exception 'You can only edit the details of your own pending request.';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists requisitions_guard on public.requisitions;
create trigger requisitions_guard before update on public.requisitions
  for each row execute function public.guard_requisition_changes();

-- 4. Deleting a request: managers only, with an audit entry -----------------
create or replace function public.soft_delete_requisition(
  p_req_id uuid, p_user_id uuid, p_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'The supplied user does not match the signed-in account.';
  end if;
  if not public.is_manager() then
    raise exception 'Only managers can delete requests.';
  end if;
  perform 1 from public.requisitions where id = p_req_id and deleted = false for update;
  if not found then
    raise exception 'Request not found or already deleted.';
  end if;
  select full_name into v_name from public.profiles where id = p_user_id;
  update public.requisitions
     set deleted = true, deleted_at = now(), deleted_by = p_user_id
   where id = p_req_id;
  insert into public.audit_log (requisition_id, changed_by, changed_by_name, action, note)
  values (p_req_id, p_user_id, v_name, 'deleted', p_note);
end;
$$;

-- 5. Dashboard: only requisition roles, never the public ---------------------
create or replace function public.get_dashboard_kpis()
returns json language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_use_requisitions() then
    raise exception 'Not allowed.';
  end if;
  return (
    select json_build_object(
      'total', count(*),
      'pending', count(*) filter (where status::text = 'Pending'),
      'paid', count(*) filter (where status::text = 'Paid'),
      'rejected', count(*) filter (where status::text = 'Rejected'),
      'total_spend', coalesce(sum(subtotal), 0),
      'active_estates', (select count(*) from public.estates where active = true)
    )
    from public.requisitions
    where deleted = false
  );
end;
$$;

-- the aggregate views keep the same columns; they now return nothing to other roles
create or replace view public.v_spend_by_estate as
select e.id, e.name, count(r.id) as req_count, coalesce(sum(r.subtotal), 0) as total_spend
from public.estates e
left join public.requisitions r on r.estate_id = e.id and r.deleted = false
where public.can_use_requisitions()
group by e.id, e.name
order by total_spend desc;

create or replace view public.v_spend_by_category as
select r.category_name, count(r.id) as req_count, coalesce(sum(r.subtotal), 0) as total_spend
from public.requisitions r
where r.deleted = false and r.category_name is not null and public.can_use_requisitions()
group by r.category_name
order by total_spend desc;

create or replace view public.v_monthly_spend as
select date_trunc('month', submitted_at) as month, count(*) as req_count, coalesce(sum(subtotal), 0) as total_spend
from public.requisitions
where deleted = false and public.can_use_requisitions()
group by 1
order by 1;

-- the request list view now obeys row level security of the caller
alter view public.v_requisitions set (security_invoker = true);

-- 6. Remove all public (not signed in) access --------------------------------
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon, public;
grant execute on all functions in schema public to authenticated, service_role;

-- 7. VERIFY: every table should show only the policies you expect -----------
-- select tablename, policyname, cmd from pg_policies where schemaname='public' order by 1,2;
-- If an old, more permissive policy with a different name still exists, drop it.
