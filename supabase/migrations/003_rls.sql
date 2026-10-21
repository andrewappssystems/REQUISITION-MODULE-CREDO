-- ============================================================
-- Migration 003: Row Level Security policies
-- Every table is locked down — users only see what their
-- role permits. No exceptions.
-- ============================================================

-- Enable RLS on every table
alter table profiles         enable row level security;
alter table estates          enable row level security;
alter table categories       enable row level security;
alter table payment_methods  enable row level security;
alter table requisitions     enable row level security;
alter table revenue_entries  enable row level security;
alter table audit_log        enable row level security;
alter table app_settings     enable row level security;

-- ── Helper: get the current user's role ──────────────────────
create or replace function current_user_role()
returns user_role language sql stable security definer as $$
  select role from profiles where id = auth.uid();
$$;

create or replace function is_manager()
returns boolean language sql stable security definer as $$
  select current_user_role() = 'manager';
$$;

create or replace function is_staff_or_above()
returns boolean language sql stable security definer as $$
  select current_user_role() in ('office_staff','manager');
$$;

-- ============================================================
-- profiles policies
-- ============================================================

-- Any authenticated user can read their own profile
create policy "profiles: read own"
  on profiles for select
  using (id = auth.uid());

-- Managers can read all profiles
create policy "profiles: managers read all"
  on profiles for select
  using (is_manager());

-- Users can update their own name only (not role)
create policy "profiles: update own name"
  on profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from profiles where id = auth.uid()));

-- Only managers can update roles or activate/deactivate users
create policy "profiles: managers update all"
  on profiles for update
  using (is_manager());

-- Insert handled by the handle_new_user trigger (security definer)
-- No direct insert policy needed for normal users

-- ============================================================
-- estates policies
-- ============================================================

-- All authenticated users can read active estates (for dropdowns)
create policy "estates: all read active"
  on estates for select
  using (auth.uid() is not null and active = true);

-- Managers and office staff can read all estates including inactive
create policy "estates: staff read all"
  on estates for select
  using (is_staff_or_above());

-- Only managers can create/update/delete estates
create policy "estates: managers insert"
  on estates for insert
  with check (is_manager());

create policy "estates: managers update"
  on estates for update
  using (is_manager());

create policy "estates: managers delete"
  on estates for delete
  using (is_manager());

-- ============================================================
-- categories + payment_methods policies
-- ============================================================

-- Everyone can read (needed for dropdowns)
create policy "categories: all read"
  on categories for select using (auth.uid() is not null);

create policy "payment_methods: all read"
  on payment_methods for select using (auth.uid() is not null);

-- Only managers can modify
create policy "categories: managers write"
  on categories for all using (is_manager());

create policy "payment_methods: managers write"
  on payment_methods for all using (is_manager());

-- ============================================================
-- requisitions policies
-- ============================================================

-- Field officers can only see their own non-deleted requests
create policy "req: field officers read own"
  on requisitions for select
  using (
    auth.uid() is not null
    and deleted = false
    and (
      current_user_role() in ('office_staff','manager')
      or requested_by = auth.uid()
    )
  );

-- Any authenticated user can insert (field officers submit)
create policy "req: all insert"
  on requisitions for insert
  with check (auth.uid() is not null);

-- Office staff and managers can update any non-deleted request
create policy "req: staff update"
  on requisitions for update
  using (
    deleted = false
    and (
      is_staff_or_above()
      -- field officers can only update their own pending requests
      or (requested_by = auth.uid() and status = 'Pending')
    )
  );

-- Only managers can soft-delete (via the function, not direct)
-- Direct delete is never allowed — use soft_delete_requisition()
create policy "req: no direct delete"
  on requisitions for delete
  using (false);

-- ============================================================
-- revenue_entries policies
-- ============================================================

-- Office staff and managers can read all revenue entries
create policy "revenue: staff read"
  on revenue_entries for select
  using (is_staff_or_above());

-- Office staff and managers can insert
create policy "revenue: staff insert"
  on revenue_entries for insert
  with check (is_staff_or_above());

-- Only managers can update or delete revenue entries
create policy "revenue: managers update"
  on revenue_entries for update
  using (is_manager());

create policy "revenue: managers delete"
  on revenue_entries for delete
  using (is_manager());

-- ============================================================
-- audit_log policies
-- ============================================================

-- Staff and managers can read audit logs
create policy "audit: staff read"
  on audit_log for select
  using (is_staff_or_above());

-- No one can insert/update/delete audit_log directly
-- Only the security definer functions can write to it
create policy "audit: no direct write"
  on audit_log for insert
  with check (false);

-- ============================================================
-- app_settings policies
-- ============================================================

-- Everyone reads settings (needed for priority lists etc.)
create policy "settings: all read"
  on app_settings for select using (auth.uid() is not null);

-- Only managers can change settings
create policy "settings: managers write"
  on app_settings for all using (is_manager());
