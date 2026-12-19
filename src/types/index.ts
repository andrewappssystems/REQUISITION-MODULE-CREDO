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
  must_change_password: boolean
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
  deactivated_at: string | null
  deactivated_by: string | null
  deactivation_reason: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface EstateLocationRow {
  estate_id: string
  estate_name: string
  area: string | null
  map_url: string | null
  directions: string | null
  updated_at: string | null
  updated_by_name: string | null
}

export interface EstateLocationsPage {
  rows: EstateLocationRow[]
  total: number
  pinned: number
  active_count: number
}

export interface EstateDeactivationPreview {
  occupied_tenants: number
  tenants_owing: number
  total_arrears: number
  pending_requests: number
}

export interface InactiveEstateSummary {
  estate_id: string
  estate_name: string
  units: number
  occupied_tenants: number
  tenants_owing: number
  total_arrears: number
  deactivated_at: string | null
  deactivated_by_name: string | null
  deactivation_reason: string | null
}

export interface OccupancyEstateSummary {
  estate_id: string
  estate_name: string
  total_units: number
  occupied_units: number
  vacant_units: number
  occupancy_rate: number
  vacancy_rate: number
}

export interface OccupancyMovement {
  new_tenants: number
  vacated: number
  net_change: number
}

export interface OccupancyMovementEvent {
  tenancy_id: string
  unit_id: string
  event_date: string
  estate_name: string
  unit_label: string
  tenant_name: string
  monthly_rent: number
}

export interface OccupancyMovementMonth {
  month: string
  new_tenants: number
  vacated: number
}

export interface OccupancyUnit {
  unit_id: string
  estate_id: string
  estate_name: string
  unit_label: string
  description: string | null
  listed_rent: number | null
  active: boolean
  tenancy_id: string | null
  tenant_id: string | null
  tenant_name: string | null
  phone: string | null
  phone_alt: string | null
  tenant_notes: string | null
  monthly_rent: number | null
  rent_due_day: number | null
  move_in_date?: string | null
  handover_form_status: string | null
  initial_feedback: string | null
  followup_feedback: string | null
  tenancy_notes: string | null
}

export interface OccupancyTenancyHistoryRecord {
  tenancy_id: string
  estate_name: string
  unit_label: string
  tenant_name: string
  phone: string | null
  monthly_rent: number
  rent_due_day: number
  move_in_date: string | null
  move_out_date: string
}

export interface OccupancyPage<T> {
  rows: T[]
  count: number
}

export type ArrearsColour = 'red' | 'amber' | 'green' | 'blue'

export interface ArrearsTenant {
  estate_id: string
  estate_name: string
  unit_id: string
  unit_label: string
  tenancy_id: string
  tenant_id: string
  tenant_name: string
  phone: string | null
  monthly_rent: number
  rent_due_day: number
  is_vacated: boolean
  opening_amount: number
  opening_as_of: string | null
  charges_total: number
  payments_total: number
  balance: number
  months_behind: number
  latest_due_date: string
  paid_till: string
  status_colour: ArrearsColour
  opening_paid_till_date: string | null
  opening_set: boolean
  latest_due_month: string
  paid_till_month: string
  partial_for_month: string
  partial_paid_amount: number
  partial_advance_amount: number
  ahead_months: number
  move_in_date: string | null
  status: ArrearsColour | 'not_set'
}

export interface ArrearsPdfFollowup {
  followed_up_on: string
  note: string | null
  promise_date: string | null
  promise_amount: number | null
}

export interface ArrearsPdfTenant extends ArrearsTenant {
  rent_cycle_note: string | null
  latest_followup: ArrearsPdfFollowup | null
}

export interface ArrearsPdfEstate {
  estate_id: string
  estate_name: string
  agent_id: string | null
  agent_name: string | null
  tenants: ArrearsPdfTenant[]
}

export interface ArrearsPdfData {
  estates: ArrearsPdfEstate[]
}

export interface TenantPickerOption {
  estate_id: string
  estate_name: string
  unit_id: string
  unit_label: string
  tenancy_id: string
  tenant_id: string
  tenant_name: string
  phone: string | null
  monthly_rent: number
  rent_due_day: number
  is_vacated: boolean
  balance?: number
  opening_as_of?: string | null
  charges_total?: number
  payments_total?: number
  opening_set?: boolean
  opening_amount?: number
  months_behind?: number
  latest_due_date?: string
  latest_due_month?: string
  paid_till_month?: string
  paid_till?: string
  partial_paid_amount?: number
  partial_advance_amount?: number
  ahead_months?: number
  partial_for_month?: string
  status_colour?: ArrearsColour
  status?: ArrearsColour | 'not_set'
  opening_paid_till_date?: string | null
  move_in_date?: string | null
}

export interface ArrearsOpeningBalanceRow {
  estate_id: string
  estate_name: string
  unit_id: string
  unit_label: string
  tenancy_id: string
  tenant_id: string
  tenant_name: string
  monthly_rent: number
  opening_amount: number
  opening_set: boolean
  opening_paid_till_date: string | null
  status: ArrearsColour | 'not_set'
  balance: number
  months_behind: number
  latest_due_month: string
  partial_paid_amount: number
  partial_advance_amount: number
  ahead_months: number
  partial_for_month: string
}

export interface ArrearsFilters {
  page: number
  pageSize?: number
  search?: string
  estateId?: string
  colour?: ArrearsColour | ''
  showVacated?: boolean
  includePaidAhead?: boolean
  includeNotSet?: boolean
}

export interface ArrearsPage<T> {
  rows: T[]
  count: number
}

export interface ArrearsSummary {
  outstanding: number
  tenantsInArrears: number
  tenantsThreeMonthsBehind: number
}

export interface ArrearsFollowup {
  id: string
  tenancy_id: string
  followed_up_on: string
  by_name: string | null
  note: string | null
  promise_date: string | null
  promise_amount: number | null
  estate_id: string
  estate_name: string
  unit_label: string
  tenant_name: string
}

export interface ArrearsLedgerEntry {
  id: string
  date: string
  kind: 'opening' | 'charge' | 'payment'
  description: string
  amount: number
  balance: number
  status: ArrearsColour | 'not_set'
  status_text: string
  note: string | null
  deletable: boolean
}

export interface ArrearsTenantDetail {
  ledger: ArrearsLedgerEntry[]
  followups: ArrearsFollowup[]
}

export interface AgentPerformanceEstate {
  estate_id: string
  estate_name: string
  agent_id: string | null
  agent_name: string | null
  units_total: number
  occupied_units: number
  rent_roll: number
  collected: number
  collected_pct: number
  tenants_total: number
  tenants_owing: number
  arrears_outstanding: number
}

export interface CollectionAgent {
  id: string
  name: string
  phone: string | null
  notes: string | null
  active: boolean
  profile_id: string | null
  created_at: string
}

export interface CollectionAgentInput {
  name: string
  phone: string | null
}

export interface EstateCollectedByEstate {
  estate_id: string
  estate_name: string
  lump_sum_amount: number
  tenant_payment_amount: number
  collected_amount: number
}

export type OccupancyStatusFilter = 'all' | 'occupied' | 'vacant'

export interface OccupancyUnitFilters {
  page: number
  pageSize?: number
  estateId?: string
  unitId?: string
  status?: OccupancyStatusFilter
  search?: string
}

export interface OccupancyUnitInput {
  estate_id: string
  unit_label: string
  description: string | null
  listed_rent: number | null
}

export interface OnboardUnitInput {
  unit_label: string
  monthly_rent: number
  tenant_name: string | null
  phone: string | null
  move_in_date: string | null
  amount_owed: number | null
  paid_till_month: string | null
}

export interface OnboardUnitsRowError {
  row: number
  messages: string[]
}

export type OnboardUnitsResult =
  | { ok: true; rows_created: number }
  | { ok: false; errors: OnboardUnitsRowError[] }

export interface OccupancyMoveInInput {
  unit_id: string
  full_name: string
  phone: string | null
  phone_alt: string | null
  monthly_rent: number
  move_in_date: string
  rent_due_day: number
}

export interface OccupancyTenantEditInput {
  tenancy_id: string
  tenant_id: string
  full_name: string
  phone: string | null
  phone_alt: string | null
  tenant_notes: string | null
  monthly_rent: number
  rent_due_day: number
}

export interface OccupancyOnboardingRecord {
  tenancy_id: string
  estate_id: string
  estate_name: string
  unit_id: string
  unit_label: string
  tenant_id: string
  tenant_name: string
  move_in_date: string
  monthly_rent: number
  rent_due_day: number
  handover_form_status: string | null
  initial_feedback: string | null
  followup_feedback: string | null
}

export interface OccupancyOnboardingInput {
  tenancy_id: string
  handover_form_status: string | null
  initial_feedback: string | null
  followup_feedback: string | null
}

export interface SecurityDeposit {
  id: string
  estate_id: string | null
  estate_name: string | null
  unit_label: string | null
  tenant_name: string | null
  contact: string | null
  deposit_amount: number | null
  amount_deducted: number | null
  balance_to_refund: number | null
  date_refunded: string | null
  status: string | null
  notes: string | null
  source: string
  created_at: string
  updated_at: string
}

export interface SecurityDepositInput {
  estate_id: string | null
  estate_name: string | null
  unit_label: string | null
  tenant_name: string | null
  contact: string | null
  deposit_amount: number | null
  amount_deducted: number | null
  balance_to_refund: number | null
  date_refunded: string | null
  status: string | null
  notes: string | null
}

export interface UnitRenovation {
  id: string
  estate_id: string | null
  estate_name: string | null
  unit_label: string | null
  size: string | null
  effective_date: string | null
  status: 'Needs renovation' | 'In progress' | 'Ready' | 'Occupied'
  comment: string | null
  source: string
  created_at: string
  updated_at: string
}

export interface UnitRenovationInput {
  estate_id: string | null
  estate_name: string | null
  unit_label: string | null
  size: string | null
  effective_date: string | null
  status: UnitRenovation['status']
  comment: string | null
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
  entity_label: string | null
  estate_name: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  created_at: string
}

export interface AppAuditFilters {
  from: string
  to: string
  user: string
  area: string
  action: AppAuditEvent['action'] | ''
  search: string
}

export interface AppAuditPage {
  rows: AppAuditEvent[]
  count: number
}

export interface AppAuditLookups {
  byField: Record<string, Record<string, string>>
  tenancyParts: Record<string, {
    estateName: string
    unitLabel: string
    tenantName: string
  }>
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

export interface PeriodSummaryRow {
  estate_id: string
  estate_name: string
  rent_collected: number
  requests_total: number
  balance: number
  arrears_outstanding?: number
}

export interface PeriodMarkupRequest {
  id: string
  req_code: string
  estate_id: string
  estate_name: string
  category_name: string | null
  description: string
  vendor_name: string | null
  submitted_at: string
  status: ReqStatus
  subtotal: number
  vendor_cost: number
  markup: number
}

export interface MarkupAggregateRow {
  label: string
  charged: number
  vendor_cost: number
  markup: number
  markup_percent: number | null
  count: number
}

export interface MarkupMetrics {
  total_charged: number
  total_vendor_cost: number
  total_markup: number
  markup_percent: number | null
  margin_percent: number | null
  requests_without_vendor_cost: number
}

export interface PeriodMarkupAnalysis {
  metrics: MarkupMetrics
  by_estate: MarkupAggregateRow[]
  by_category: MarkupAggregateRow[]
  by_vendor: MarkupAggregateRow[]
  by_month: MarkupAggregateRow[]
  top_requests: PeriodMarkupRequest[]
}
