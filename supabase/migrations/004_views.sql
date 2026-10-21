-- ============================================================
-- Migration 004: Useful views for the frontend
-- ============================================================

-- ── Full requisition view (joins estate name, category name) ─
create or replace view v_requisitions as
select
  r.id,
  r.req_code,
  r.week_label,
  r.estate_id,
  e.name          as estate_name,
  e.estate_code,
  r.category_id,
  r.category_name,
  r.description,
  r.reason,
  r.priority,
  r.quantity,
  r.unit_cost,
  r.subtotal,
  r.vendor_cost,
  r.markup,
  r.vendor_name,
  r.status,
  r.requested_by,
  r.requested_by_name,
  r.approved_by,
  p_approver.full_name  as approved_by_name,
  r.approved_at,
  r.payment_method_id,
  r.payment_method_name,
  r.paid_at,
  r.notes,
  r.payment_notes,
  r.deleted,
  r.deleted_at,
  r.submitted_at,
  r.updated_at
from  requisitions r
join  estates      e          on e.id = r.estate_id
left  join profiles p_approver on p_approver.id = r.approved_by
where r.deleted = false;

-- ── Dashboard spend by estate ─────────────────────────────────
create or replace view v_spend_by_estate as
select
  e.id,
  e.name,
  count(r.id)        as req_count,
  coalesce(sum(r.subtotal), 0) as total_spend
from  estates e
left  join requisitions r on r.estate_id = e.id and r.deleted = false
group by e.id, e.name
order by total_spend desc;

-- ── Dashboard spend by category ──────────────────────────────
create or replace view v_spend_by_category as
select
  r.category_name,
  count(r.id)        as req_count,
  coalesce(sum(r.subtotal), 0) as total_spend
from  requisitions r
where r.deleted = false
  and r.category_name is not null
group by r.category_name
order by total_spend desc;

-- ── Monthly spend trend ───────────────────────────────────────
create or replace view v_monthly_spend as
select
  date_trunc('month', submitted_at) as month,
  count(*)                           as req_count,
  coalesce(sum(subtotal), 0)         as total_spend
from  requisitions
where deleted = false
group by 1
order by 1;
