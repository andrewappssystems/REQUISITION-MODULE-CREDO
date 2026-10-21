-- ============================================================
-- CREDO REQUISITION SYSTEM — Supabase Schema
-- Migration 001: Core tables, enums, indexes
-- ============================================================

create extension if not exists "uuid-ossp";
create extension if not exists "pg_trgm";

-- ── Enums ────────────────────────────────────────────────────
create type user_role as enum ('field_officer','office_staff','manager');
create type req_status as enum ('Pending','Approved','Paid','Carried Forward','Rejected');
create type req_priority as enum ('High','Medium','Low');
create type property_type as enum ('Residential','Commercial','Industrial','Mixed Use');

-- ============================================================
-- profiles — extends auth.users
-- ============================================================
create table profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  full_name  text not null,
  email      text not null,
  role       user_role not null default 'field_officer',
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ============================================================
-- estates — replaces PROPERTIES sheet
-- ============================================================
create table estates (
  id            uuid primary key default uuid_generate_v4(),
  estate_code   text unique,
  name          text not null,
  location      text,
  property_type property_type not null default 'Residential',
  active        boolean not null default true,
  notes         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_estates_active on estates(active);
create index idx_estates_name   on estates using gin(name gin_trgm_ops);

-- ============================================================
-- categories — replaces SETTINGS col A
-- ============================================================
create table categories (
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0,
  active     boolean not null default true
);

-- ============================================================
-- payment_methods — replaces SETTINGS col G
-- ============================================================
create table payment_methods (
  id         serial primary key,
  name       text not null unique,
  sort_order int not null default 0,
  active     boolean not null default true
);

-- ============================================================
-- requisitions — replaces MASTER LOG
-- ============================================================
create table requisitions (
  id                  uuid primary key default uuid_generate_v4(),
  req_code            text unique not null,
  week_label          text,

  -- Location
  estate_id           uuid not null references estates(id),

  -- What
  category_id         int references categories(id),
  category_name       text,
  description         text not null,
  reason              text,
  priority            req_priority not null default 'Medium',

  -- Costs (subtotal and markup are generated — never stored manually)
  quantity            numeric(10,2) not null default 1,
  unit_cost           numeric(14,2) not null default 0,
  subtotal            numeric(14,2) generated always as (quantity * unit_cost) stored,
  vendor_cost         numeric(14,2) not null default 0,
  markup              numeric(14,2) generated always as (
                        case when vendor_cost > 0
                          then (quantity * unit_cost) - vendor_cost
                          else 0
                        end
                      ) stored,

  -- Vendor
  vendor_name         text,

  -- Workflow
  status              req_status not null default 'Pending',
  requested_by        uuid references profiles(id),
  requested_by_name   text,
  approved_by         uuid references profiles(id),
  approved_at         timestamptz,
  payment_method_id   int references payment_methods(id),
  payment_method_name text,
  paid_at             timestamptz,

  -- Notes
  notes               text,
  payment_notes       text,

  -- Soft delete
  deleted             boolean not null default false,
  deleted_at          timestamptz,
  deleted_by          uuid references profiles(id),

  -- Timestamps
  submitted_at        timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create index idx_req_estate      on requisitions(estate_id);
create index idx_req_status      on requisitions(status);
create index idx_req_submitted   on requisitions(submitted_at);
create index idx_req_deleted     on requisitions(deleted);
create index idx_req_date_range  on requisitions(submitted_at, deleted);
create index idx_req_estate_date on requisitions(estate_id, submitted_at);
create index idx_req_code        on requisitions(req_code);
create index idx_req_desc        on requisitions using gin(description gin_trgm_ops);

-- ============================================================
-- revenue_entries — replaces REVENUE sheet
-- ============================================================
create table revenue_entries (
  id          uuid primary key default uuid_generate_v4(),
  estate_id   uuid not null references estates(id),
  period_from date not null,
  period_to   date not null,
  amount      numeric(14,2) not null,
  notes       text,
  entered_by  uuid references profiles(id),
  entered_at  timestamptz not null default now(),
  constraint revenue_period_check check (period_to >= period_from)
);

create index idx_revenue_estate on revenue_entries(estate_id);
create index idx_revenue_period on revenue_entries(period_from, period_to);

-- ============================================================
-- audit_log — immutable change history
-- ============================================================
create table audit_log (
  id              uuid primary key default uuid_generate_v4(),
  requisition_id  uuid not null references requisitions(id),
  changed_by      uuid references profiles(id),
  changed_by_name text,
  action          text not null,
  old_value       jsonb,
  new_value       jsonb,
  note            text,
  created_at      timestamptz not null default now()
);

create index idx_audit_req  on audit_log(requisition_id);
create index idx_audit_time on audit_log(created_at);

-- ============================================================
-- app_settings — key/value config store
-- ============================================================
create table app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
