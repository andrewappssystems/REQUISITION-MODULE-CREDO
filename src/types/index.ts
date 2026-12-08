// ============================================================
// All TypeScript types — mirrors the database schema exactly
// ============================================================

export type UserRole = 'field_officer' | 'office_staff' | 'manager' | 'finance' | 'occupancy_manager'
export type ReqStatus = 'Pending' | 'Paid' | 'Rejected'
export type ReqPriority = 'High' | 'Medium' | 'Low'
export type PropertyType = 'Residential' | 'Commercial' | 'Industrial' | 'Mixed Use'

export interface Profile {
  id: string
  full_name: string
  email: string
  role: UserRole
  active: boolean
  created_at: string
  updated_at: string
}

export interface Estate {
  id: string
  estate_code: string | null
  name: string
  location: string | null
  property_type: PropertyType
  active: boolean
  notes: string | null
  created_at: string
  updated_at: string
}

export interface Category {
  id: number
  name: string
  sort_order: number
  active: boolean
}

export interface PaymentMethod {
  id: number
  name: string
  sort_order: number
  active: boolean
}

export interface Requisition {
  id: string
  req_code: string
  week_label: string | null
  estate_id: string
  estate_name?: string
  category_id: number | null
  category_name: string | null
  description: string
  reason: string | null
  priority: ReqPriority
  quantity: number
  unit_cost: number
  subtotal: number
  vendor_cost: number
  markup: number
  vendor_name: string | null
  status: ReqStatus
  requested_by: string | null
  requested_by_name: string | null
  approved_by: string | null
  approved_by_name?: string | null
  approved_at: string | null
  payment_method_id: number | null
  payment_method_name: string | null
  paid_at: string | null
  notes: string | null
  payment_notes: string | null
  deleted: boolean
  submitted_at: string
  updated_at: string
}

export interface RevenueEntry {
  id: string
  estate_id: string
  estate_name?: string
  period_from: string
  period_to: string
  amount: number
  notes: string | null
  entered_by: string | null
  entered_at: string
}

export interface AuditLog {
  id: string
  requisition_id: string
  changed_by: string | null
  changed_by_name: string | null
  action: string
  old_value: Record<string, unknown> | null
  new_value: Record<string, unknown> | null
  note: string | null
  created_at: string
}

export interface AppAuditEvent {
  id: number
  actor_id: string | null
  actor_name: string
  action: 'INSERT' | 'UPDATE' | 'DELETE'
  entity_table: string
  entity_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  created_at: string
}

// ── Form input types ─────────────────────────────────────────

export interface RequisitionInput {
  estate_id: string
  category_id: number | null
  category_name: string
  description: string
  reason: string
  priority: ReqPriority
  quantity: number
  unit_cost: number
  vendor_cost: number
  vendor_name: string
  requested_by_name: string
  payment_method_id: number | null
  payment_method_name: string
  notes: string
  payment_notes: string
}

export interface RevenueInput {
  estate_id: string
  period_from: string
  period_to: string
  amount: number
  notes: string
}

// ── Dashboard types ──────────────────────────────────────────

export interface DashboardKPIs {
  total: number
  pending: number
  paid: number
  rejected: number
  total_spend: number
  active_estates: number
}

export interface SpendByEstate {
  id: string
  name: string
  req_count: number
  total_spend: number
}

export interface SpendByCategory {
  category_name: string
  req_count: number
  total_spend: number
}

// ── Report types ─────────────────────────────────────────────

export interface ReportEstate {
  estate_id: string
  estate_name: string
  rent_collected: number
  req_count: number
  estate_total: number
  requests: Requisition[]
}
