// ============================================================
// API layer — all Supabase queries in one place
// The rest of the app only imports from here, never supabase directly
// ============================================================
import { supabase } from './supabase'
import { fmtCurrency, getWeekLabel, genReqCode } from './utils'
import {
  arrearsStatusTextForValues, calculateArrearsMath, monthDifference, monthLabel,
} from './arrearsMath'
import { isValidIsoDate } from './lumpSumRetirement'
import type {
  Requisition, RequisitionInput, Estate, Category,
  PaymentMethod, RevenueInput, RevenueEntry,
  DashboardKPIs, ReportEstate, Profile, UserRole,
  OccupancyEstateSummary, OccupancyMovement, OccupancyMovementEvent,
  OccupancyMovementMonth, OccupancyOnboardingInput,
  OccupancyOnboardingRecord, OccupancyPage, OccupancyTenancyHistoryRecord,
  OccupancyTenantEditInput,
  OccupancyUnit, OccupancyUnitFilters, OccupancyUnitInput,
  OnboardUnitInput, OnboardUnitsResult,
  OccupancyMoveInInput, SecurityDeposit, SecurityDepositInput,
  UnitRenovation, UnitRenovationInput, ArrearsColour, ArrearsFilters,
  ArrearsFollowup, ArrearsPage, ArrearsSummary, ArrearsTenant,
  ArrearsTenantDetail, AgentPerformanceEstate, ArrearsPdfData, ArrearsPdfTenant,
  ArrearsPdfFollowup,
  ArrearsOpeningBalanceRow,
  EstateCollectedByEstate, CollectionAgent, CollectionAgentInput, TenantPickerOption,
  PeriodSummaryRow, PeriodMarkupRequest,
  AppAuditEvent, AppAuditFilters, AppAuditLookups, AppAuditPage,
  EstateDeactivationPreview, InactiveEstateSummary,
  EstateLocationRow, EstateLocationsPage,
} from '@/types'

// ── Auth ─────────────────────────────────────────────────────

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) throw error
}

export async function getSession() {
  const { data } = await supabase.auth.getSession()
  return data.session
}

export async function getCurrentProfile(): Promise<Profile | null> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()
  if (error) throw error
  return data
}

// ── Estates ───────────────────────────────────────────────────

export async function getEstates(activeOnly = true): Promise<Estate[]> {
  let q = supabase.from('estates').select('*').order('name')
  if (activeOnly) q = q.eq('active', true)
  const { data, error } = await q
  if (error) throw error
  return data ?? []
}

export async function getEstateLocationsPage(
  search: string,
  missingOnly: boolean,
  page: number,
): Promise<EstateLocationsPage> {
  const { data, error } = await supabase.rpc('get_estate_locations_page', {
    p_search: search || null,
    p_missing_only: missingOnly,
    p_page: page,
  })
  if (error) throw error
  return data as EstateLocationsPage
}

export async function saveEstateLocation(
  estateId: string,
  mapUrl: string,
  directions: string,
): Promise<void> {
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError) throw userError
  if (!user) throw new Error('You must be signed in to save estate locations.')

  const { error } = await supabase.from('estate_locations').upsert({
    estate_id: estateId,
    map_url: mapUrl.trim() || null,
    directions: directions.trim() || null,
    updated_by: user.id,
  }, { onConflict: 'estate_id' })
  if (error) throw error
}

export async function getEstateDeactivationPreview(estateId: string): Promise<EstateDeactivationPreview> {
  const { data, error } = await supabase.rpc('estate_deactivation_preview', {
    p_estate_id: estateId,
  })
  if (error) throw error
  if (!data) throw new Error('The estate deactivation preview was not returned.')
  return {
    occupied_tenants: Number(data.occupied_tenants),
    tenants_owing: Number(data.tenants_owing),
    total_arrears: Number(data.total_arrears),
    pending_requests: Number(data.pending_requests),
  }
}

export async function deactivateEstate(
  estateId: string,
  reason: string,
  confirmName: string,
): Promise<void> {
  const { error } = await supabase.rpc('deactivate_estate', {
    p_estate_id: estateId,
    p_reason: reason,
    p_confirm_name: confirmName,
  })
  if (error) throw error
}

export async function reactivateEstate(estateId: string): Promise<void> {
  const { error } = await supabase.rpc('reactivate_estate', {
    p_estate_id: estateId,
  })
  if (error) throw error
}

export async function getInactiveEstatesSummary(): Promise<InactiveEstateSummary[]> {
  const { data, error } = await supabase.rpc('inactive_estates_summary')
  if (error) throw error
  return (data ?? []).map((row: InactiveEstateSummary) => ({
    ...row,
    units: Number(row.units),
    occupied_tenants: Number(row.occupied_tenants),
    tenants_owing: Number(row.tenants_owing),
    total_arrears: Number(row.total_arrears),
  }))
}

export async function createEstate(payload: Partial<Estate>): Promise<Estate> {
  const { data, error } = await supabase
    .from('estates').insert(payload).select().single()
  if (error) throw error
  return data
}

export async function updateEstate(id: string, payload: Partial<Estate>): Promise<Estate> {
  const { data, error } = await supabase
    .from('estates').update(payload).eq('id', id).select().single()
  if (error) throw error
  return data
}

// ── Categories & Payment Methods ──────────────────────────────

export async function getCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories').select('*').eq('active', true).order('sort_order')
  if (error) throw error
  return data ?? []
}

export async function getPaymentMethods(): Promise<PaymentMethod[]> {
  const { data, error } = await supabase
    .from('payment_methods').select('*').eq('active', true).order('sort_order')
  if (error) throw error
  return data ?? []
}

// ── Requisitions ──────────────────────────────────────────────

export async function getRequisitions(filters?: {
  estate_id?: string
  status?: string
  from?: string
  to?: string
  search?: string
}): Promise<Requisition[]> {
  let q = supabase
    .from('v_requisitions')
    .select('*')
    .order('submitted_at', { ascending: false })

  if (filters?.estate_id) q = q.eq('estate_id', filters.estate_id)
  if (filters?.status)    q = q.eq('status', filters.status)
  if (filters?.from)      q = q.gte('submitted_at', filters.from)
  if (filters?.to)        q = q.lte('submitted_at', filters.to + 'T23:59:59')
  if (filters?.search)    q = q.ilike('description', `%${filters.search}%`)

  const { data, error } = await q
  if (error) throw error
  return data ?? []
}

export async function createRequisition(
  input: RequisitionInput,
  userId: string,
  userFullName: string
): Promise<Requisition> {
  // Get current count for REQ code
  const { count } = await supabase
    .from('requisitions')
    .select('*', { count: 'exact', head: true })

  const reqCode   = genReqCode(count ?? 0)
  const weekLabel = getWeekLabel(new Date())

  const payload = {
    req_code:            reqCode,
    week_label:          weekLabel,
    estate_id:           input.estate_id,
    category_id:         input.category_id,
    category_name:       input.category_name,
    description:         input.description,
    reason:              input.reason || null,
    priority:            input.priority,
    quantity:            input.quantity,
    unit_cost:           input.unit_cost,
    vendor_cost:         input.vendor_cost,
    vendor_name:         input.vendor_name || null,
    status:              'Pending',
    requested_by:        userId,
    requested_by_name:   userFullName,
    payment_method_id:   input.payment_method_id,
    payment_method_name: input.payment_method_name || null,
    notes:               input.notes || null,
    payment_notes:       input.payment_notes || null,
  }

  const { data, error } = await supabase
    .from('requisitions').insert(payload).select().single()
  if (error) throw error
  return data
}

export async function updateRequisitionStatus(
  reqId: string,
  newStatus: string,
  userId: string,
  note?: string
): Promise<void> {
  const { error } = await supabase.rpc('update_req_status', {
    p_req_id:     reqId,
    p_new_status: newStatus,
    p_user_id:    userId,
    p_note:       note ?? null,
  })
  if (error) throw error
}

export async function updateRequisition(
  id: string,
  payload: Partial<Requisition>
): Promise<Requisition> {
  const { data, error } = await supabase
    .from('requisitions').update(payload).eq('id', id).select().single()
  if (error) throw error
  return data
}

export async function softDeleteRequisition(
  reqId: string,
  userId: string,
  note?: string
): Promise<void> {
  const { error } = await supabase.rpc('soft_delete_requisition', {
    p_req_id:  reqId,
    p_user_id: userId,
    p_note:    note ?? null,
  })
  if (error) throw error
}

export async function getRequisitionHistory(reqId: string) {
  const { data, error } = await supabase
    .from('audit_log')
    .select('*')
    .eq('requisition_id', reqId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return data ?? []
}

// ── Revenue ───────────────────────────────────────────────────

export async function getRevenueEntries(estateId?: string): Promise<RevenueEntry[]> {
  let q = supabase
    .from('revenue_entries')
    .select('*, estates(name)')
    .order('period_from', { ascending: false })
  if (estateId) q = q.eq('estate_id', estateId)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []).map((r: any) => ({
    ...r,
    estate_name: r.estates?.name ?? ''
  }))
}

export async function getLumpSumEndDate(): Promise<string> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', 'lump_sum_end_date')
    .maybeSingle()
  if (error) throw error
  if (!data) return '2027-01-01'
  if (typeof data.value !== 'string'
      || (data.value !== '' && !isValidIsoDate(data.value))) {
    throw new Error('The lump-sum retirement date setting is invalid.')
  }
  return data.value
}

export async function setLumpSumEndDate(value: string): Promise<void> {
  if (value !== '' && !isValidIsoDate(value)) {
    throw new Error('Choose a valid retirement date or Never retire.')
  }
  const { error } = await supabase
    .from('app_settings')
    .upsert({ key: 'lump_sum_end_date', value }, { onConflict: 'key' })
  if (error) throw error
}

export async function createRevenueEntry(
  input: RevenueInput,
  userId: string
): Promise<RevenueEntry> {
  const { data, error } = await supabase
    .from('revenue_entries')
    .insert({ ...input, entered_by: userId })
    .select()
    .single()
  if (error) throw error
  return data
}

export async function updateRevenueEntry(
  id: string,
  input: RevenueInput
): Promise<RevenueEntry> {
  const { data, error } = await supabase
    .from('revenue_entries')
    .update(input)
    .eq('id', id)
    .select()
    .single()
  if (error) throw error
  return data
}

// ── Occupancy ─────────────────────────────────────────────────

const OCCUPANCY_PAGE_SIZE = 25

function occupancyPageRange(page: number, pageSize = OCCUPANCY_PAGE_SIZE) {
  const safePage = Math.max(1, page)
  return {
    from: (safePage - 1) * pageSize,
    to: safePage * pageSize - 1,
  }
}

function occupancySearchValue(value: string) {
  return `"%${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}%"`
}

export async function getOccupancyOverview(): Promise<OccupancyEstateSummary[]> {
  const { data, error } = await supabase
    .from('v_occupancy_by_estate')
    .select('*')
    .order('estate_name')
  if (error) throw error
  return data ?? []
}

export async function getOccupancyMovement(from: string, to: string): Promise<OccupancyMovement> {
  const { data, error } = await supabase.rpc('occupancy_movement', {
    p_from: from,
    p_to: to,
  })
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Occupancy movement returned no results.')
  return {
    new_tenants: Number(row.new_tenants),
    vacated: Number(row.vacated),
    net_change: Number(row.net_change),
  }
}

type ApiRelation<T> = T | T[]

type OccupancyMovementUnit = {
  id: string
  unit_label: string
  estate: ApiRelation<{ name: string }>
}

type OccupancyMovementTenancyRow = {
  id: string
  unit_id: string
  move_in_date: string | null
  move_out_date: string | null
  monthly_rent: number | string
  unit: ApiRelation<OccupancyMovementUnit>
  tenant: ApiRelation<{ full_name: string }>
}

function firstRelation<T>(relation: ApiRelation<T> | null | undefined, label: string): T {
  const value = Array.isArray(relation) ? relation[0] : relation
  if (!value) throw new Error(`Occupancy movement row is missing its ${label} relation.`)
  return value
}

function mapOccupancyMovementEvents(
  rows: OccupancyMovementTenancyRow[],
  dateField: 'move_in_date' | 'move_out_date',
): OccupancyMovementEvent[] {
  return rows.map(row => {
    const eventDate = row[dateField]
    if (!eventDate) throw new Error(`Occupancy movement row is missing ${dateField}.`)
    const unit = firstRelation(row.unit, 'unit')
    const estate = firstRelation(unit.estate, 'estate')
    const tenant = firstRelation(row.tenant, 'tenant')
    return {
      tenancy_id: row.id,
      unit_id: row.unit_id,
      event_date: eventDate,
      estate_name: estate.name,
      unit_label: unit.unit_label,
      tenant_name: tenant.full_name,
      monthly_rent: Number(row.monthly_rent),
    }
  })
}

export async function getOccupancyMovementEvents(
  from: string,
  to: string,
): Promise<{ movedIn: OccupancyMovementEvent[]; movedOut: OccupancyMovementEvent[] }> {
  const selection = `
    id, unit_id, move_in_date, move_out_date, monthly_rent,
    unit:units!inner(id, unit_label, estate:estates!inner(name)),
    tenant:tenants!inner(full_name)
  `
  const [moveIns, moveOuts] = await Promise.all([
    supabase
      .from('tenancies')
      .select(selection)
      .gte('move_in_date', from)
      .lte('move_in_date', to)
      .order('move_in_date')
      .order('id'),
    supabase
      .from('tenancies')
      .select(selection)
      .gte('move_out_date', from)
      .lte('move_out_date', to)
      .order('move_out_date')
      .order('id'),
  ])
  if (moveIns.error) throw moveIns.error
  if (moveOuts.error) throw moveOuts.error

  return {
    movedIn: mapOccupancyMovementEvents(
      (moveIns.data ?? []) as OccupancyMovementTenancyRow[],
      'move_in_date',
    ),
    movedOut: mapOccupancyMovementEvents(
      (moveOuts.data ?? []) as OccupancyMovementTenancyRow[],
      'move_out_date',
    ),
  }
}

export async function getOccupiedUnitsAtDate(date: string): Promise<number> {
  const { count, error } = await supabase
    .from('tenancies')
    .select('id', { count: 'exact', head: true })
    .or([
      'and(move_in_date.is.null,move_out_date.is.null)',
      `and(move_in_date.is.null,move_out_date.gt.${date})`,
      `and(move_in_date.lte.${date},move_out_date.is.null)`,
      `and(move_in_date.lte.${date},move_out_date.gt.${date})`,
    ].join(','))
  if (error) throw error
  return count ?? 0
}

export async function getOccupancyMovementMonths(
  from: string,
  to: string,
): Promise<OccupancyMovementMonth[]> {
  const { data, error } = await supabase.rpc('occupancy_movement_monthly', {
    p_from: from,
    p_to: to,
  })
  if (error) throw error
  return (data ?? []).map((row: {
    month_start: string
    new_tenants: number
    vacated: number
  }) => ({
    month: row.month_start.slice(0, 7),
    new_tenants: Number(row.new_tenants),
    vacated: Number(row.vacated),
  }))
}

export async function getOccupancyUnitsPage(
  filters: OccupancyUnitFilters
): Promise<OccupancyPage<OccupancyUnit>> {
  const { from, to } = occupancyPageRange(filters.page, filters.pageSize)
  let query = supabase
    .from('v_occupancy_unit_roll')
    .select('*', { count: 'exact' })
    .order('estate_name')
    .order('unit_label')
    .range(from, to)

  if (filters.estateId) query = query.eq('estate_id', filters.estateId)
  if (filters.unitId) query = query.eq('unit_id', filters.unitId)
  if (filters.status === 'occupied') query = query.not('tenancy_id', 'is', null)
  if (filters.status === 'vacant') query = query.is('tenancy_id', null)
  if (filters.search?.trim()) {
    const value = occupancySearchValue(filters.search.trim())
    query = query.or([
      `tenant_name.ilike.${value}`,
      `phone.ilike.${value}`,
      `unit_label.ilike.${value}`,
      `estate_name.ilike.${value}`,
    ].join(','))
  }

  const { data, error, count } = await query
  if (error) throw error
  return { rows: data ?? [], count: count ?? 0 }
}

export async function getVacantOccupancyUnitsPage(
  estateId: string | undefined,
  page: number,
  pageSize = OCCUPANCY_PAGE_SIZE
): Promise<OccupancyPage<OccupancyUnit>> {
  const { from, to } = occupancyPageRange(page, pageSize)
  let query = supabase
    .from('v_occupancy_unit_roll')
    .select('*', { count: 'exact' })
    .is('tenancy_id', null)
    .order('estate_name')
    .order('unit_label')
    .range(from, to)
  if (estateId) query = query.eq('estate_id', estateId)
  const { data, error, count } = await query
  if (error) throw error
  return { rows: data ?? [], count: count ?? 0 }
}

export async function createOccupancyUnit(input: OccupancyUnitInput): Promise<void> {
  const { error } = await supabase.from('units').insert(input)
  if (error) throw occupancyUnitWriteError(error)
}

export async function getEstateUnitKeys(estateId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('units')
    .select('unit_key')
    .eq('estate_id', estateId)
  if (error) throw error
  return (data ?? []).map(row => row.unit_key)
}

export async function onboardUnits(
  estateId: string,
  rows: OnboardUnitInput[]
): Promise<OnboardUnitsResult> {
  const { data, error } = await supabase.rpc('onboard_units', {
    p_estate_id: estateId,
    p_rows: rows,
  })
  if (error) throw error
  if (typeof data !== 'object' || data === null || !('ok' in data)) {
    throw new Error('The unit onboarding response was invalid.')
  }
  if (data.ok === true && 'rows_created' in data) {
    return { ok: true, rows_created: Number(data.rows_created) }
  }
  if (data.ok === false && 'errors' in data && Array.isArray(data.errors)) {
    return {
      ok: false,
      errors: data.errors.map((row: { row: number; messages: string[] }) => ({
        row: Number(row.row),
        messages: row.messages.map(String),
      })),
    }
  }
  throw new Error('The unit onboarding response was invalid.')
}

export async function updateOccupancyUnit(
  id: string,
  input: Partial<Pick<OccupancyUnitInput, 'unit_label' | 'description' | 'listed_rent'>>
): Promise<void> {
  const { error } = await supabase.from('units').update(input).eq('id', id)
  if (error) throw occupancyUnitWriteError(error)
}

function occupancyUnitWriteError(error: { code: string; message: string; details: string }) {
  if (
    error.code === '23505'
    && `${error.message} ${error.details}`.includes('units_estate_id_unit_key_key')
  ) {
    return new Error('A unit with this label already exists in this estate. Choose a different label.')
  }
  return error
}

export async function moveInOccupancyTenant(input: OccupancyMoveInInput): Promise<string> {
  const { data, error } = await supabase.rpc('move_in_occupancy_tenant', {
    p_unit_id: input.unit_id,
    p_full_name: input.full_name,
    p_phone: input.phone,
    p_phone_alt: input.phone_alt,
    p_monthly_rent: input.monthly_rent,
    p_move_in_date: input.move_in_date,
    p_rent_due_day: input.rent_due_day,
  })
  if (error) throw error
  if (!data) throw new Error('The tenancy could not be created.')
  return data
}

export async function updateOccupancyTenant(input: OccupancyTenantEditInput): Promise<void> {
  const { error } = await supabase.rpc('update_occupancy_tenant', {
    p_tenancy_id: input.tenancy_id,
    p_tenant_id: input.tenant_id,
    p_full_name: input.full_name,
    p_phone: input.phone,
    p_phone_alt: input.phone_alt,
    p_tenant_notes: input.tenant_notes,
    p_monthly_rent: input.monthly_rent,
    p_rent_due_day: input.rent_due_day,
  })
  if (error) throw error
}

export async function recordOccupancyMoveOut(id: string, date: string): Promise<void> {
  const { data, error } = await supabase
    .from('tenancies')
    .update({ move_out_date: date })
    .eq('id', id)
    .is('move_out_date', null)
    .select('id')
    .single()
  if (error) throw error
  if (!data) throw new Error('The open tenancy could not be found.')
}

export async function getOccupancyTenancyHistoryPage(
  page: number,
  pageSize = OCCUPANCY_PAGE_SIZE
): Promise<OccupancyPage<OccupancyTenancyHistoryRecord>> {
  const { from, to } = occupancyPageRange(page, pageSize)
  const { data, error, count } = await supabase
    .from('tenancies')
    .select(`
      id, move_in_date, move_out_date, monthly_rent, rent_due_day,
      unit:units!inner(unit_label, estate:estates!inner(name)),
      tenant:tenants!inner(full_name, phone)
    `, { count: 'exact' })
    .not('move_out_date', 'is', null)
    .order('move_out_date', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to)
  if (error) throw error

  const rows: OccupancyTenancyHistoryRecord[] = (data ?? []).map((row: any) => ({
    tenancy_id: row.id,
    estate_name: row.unit.estate.name,
    unit_label: row.unit.unit_label,
    tenant_name: row.tenant.full_name,
    phone: row.tenant.phone,
    monthly_rent: Number(row.monthly_rent),
    rent_due_day: row.rent_due_day,
    move_in_date: row.move_in_date,
    move_out_date: row.move_out_date,
  }))
  return { rows, count: count ?? 0 }
}

export async function updateOccupancyMoveOutDate(id: string, date: string): Promise<void> {
  const { data, error } = await supabase
    .from('tenancies')
    .update({ move_out_date: date })
    .eq('id', id)
    .not('move_out_date', 'is', null)
    .select('id')
    .single()
  if (error) throw error
  if (!data) throw new Error('The former tenancy could not be found.')
}

export async function getOccupancyOnboardingPage(
  page: number,
  pageSize = OCCUPANCY_PAGE_SIZE
): Promise<OccupancyPage<OccupancyOnboardingRecord>> {
  const { from, to } = occupancyPageRange(page, pageSize)
  const { data, error, count } = await supabase
    .from('tenancies')
    .select(`
      id, move_in_date, monthly_rent, rent_due_day,
      handover_form_status, initial_feedback, followup_feedback,
      unit:units!inner(id, unit_label, estate_id, estate:estates!inner(name)),
      tenant:tenants!inner(id, full_name)
    `, { count: 'exact' })
    .not('move_in_date', 'is', null)
    .order('move_in_date', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to)
  if (error) throw error

  const rows: OccupancyOnboardingRecord[] = (data ?? []).map((row: any) => ({
    tenancy_id: row.id,
    estate_id: row.unit.estate_id,
    estate_name: row.unit.estate.name,
    unit_id: row.unit.id,
    unit_label: row.unit.unit_label,
    tenant_id: row.tenant.id,
    tenant_name: row.tenant.full_name,
    move_in_date: row.move_in_date,
    monthly_rent: row.monthly_rent,
    rent_due_day: row.rent_due_day,
    handover_form_status: row.handover_form_status,
    initial_feedback: row.initial_feedback,
    followup_feedback: row.followup_feedback,
  }))
  return { rows, count: count ?? 0 }
}

export async function updateOccupancyOnboarding(input: OccupancyOnboardingInput): Promise<void> {
  const { error } = await supabase
    .from('tenancies')
    .update({
      handover_form_status: input.handover_form_status,
      initial_feedback: input.initial_feedback,
      followup_feedback: input.followup_feedback,
    })
    .eq('id', input.tenancy_id)
  if (error) throw error
}

export async function getSecurityDepositsPage(filters: {
  page: number
  pageSize?: number
  estateId?: string
  status?: string
}): Promise<OccupancyPage<SecurityDeposit>> {
  const { from, to } = occupancyPageRange(filters.page, filters.pageSize)
  let query = supabase
    .from('security_deposits')
    .select('*, estate:estates(name)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (filters.estateId) query = query.eq('estate_id', filters.estateId)
  if (filters.status) query = query.eq('status', filters.status)
  const { data, error, count } = await query
  if (error) throw error

  const rows: SecurityDeposit[] = (data ?? []).map((row: any) => ({
    ...row,
    estate_name: row.estate_name ?? row.estate?.name ?? null,
  }))
  return { rows, count: count ?? 0 }
}

export async function getSecurityDepositStatuses(): Promise<string[]> {
  const { data, error } = await supabase
    .from('security_deposits')
    .select('status')
    .not('status', 'is', null)
    .order('status')
  if (error) throw error
  return [...new Set((data ?? []).map((row: { status: string | null }) => row.status).filter(
    (status): status is string => !!status
  ))]
}

export async function createSecurityDeposit(input: SecurityDepositInput): Promise<void> {
  const { error } = await supabase
    .from('security_deposits')
    .insert({ ...input, source: 'manual' })
  if (error) throw error
}

export async function updateSecurityDeposit(
  id: string,
  input: SecurityDepositInput
): Promise<void> {
  const { error } = await supabase.from('security_deposits').update(input).eq('id', id)
  if (error) throw error
}

export async function getUnitRenovationsPage(page: number, pageSize = OCCUPANCY_PAGE_SIZE) {
  const { from, to } = occupancyPageRange(page, pageSize)
  const { data, error, count } = await supabase
    .from('unit_renovations')
    .select('*, estate:estates(name)', { count: 'exact' })
    .order('effective_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .range(from, to)
  if (error) throw error

  const rows: UnitRenovation[] = (data ?? []).map((row: any) => ({
    ...row,
    estate_name: row.estate_name ?? row.estate?.name ?? null,
  }))
  return { rows, count: count ?? 0 }
}

export async function createUnitRenovation(input: UnitRenovationInput): Promise<void> {
  const { error } = await supabase
    .from('unit_renovations')
    .insert({ ...input, source: 'manual' })
  if (error) throw error
}

export async function updateUnitRenovation(
  id: string,
  input: UnitRenovationInput
): Promise<void> {
  const { error } = await supabase.from('unit_renovations').update(input).eq('id', id)
  if (error) throw error
}

// ── Arrears ───────────────────────────────────────────────────

export async function generateRentCharges(): Promise<number> {
  const { data, error } = await supabase.rpc('generate_rent_charges')
  if (error) throw error
  return Number(data ?? 0)
}

export async function getArrearsPage(filters: ArrearsFilters): Promise<ArrearsPage<ArrearsTenant>> {
  const pageSize = filters.pageSize ?? 25
  let query = supabase
    .from('v_tenancy_arrears')
    .select('*', { count: 'exact' })

  if (filters.colour === 'green' || filters.colour === 'blue') {
    query = query.eq('status', filters.colour)
  } else if (filters.includePaidAhead || filters.includeNotSet) {
    const allowedStatuses = ['balance.gt.0']
    if (filters.includePaidAhead) allowedStatuses.push('status.eq.blue')
    if (filters.includeNotSet) allowedStatuses.push('status.eq.not_set')
    query = query.or(allowedStatuses.join(','))
  } else {
    query = query.gt('balance', 0)
  }
  if (!filters.includeNotSet) query = query.neq('status', 'not_set')
  if (filters.showVacated) query = query.or('is_vacated.eq.false,and(is_vacated.eq.true,balance.gt.0)')
  else query = query.eq('is_vacated', false)
  if (filters.estateId) query = query.eq('estate_id', filters.estateId)
  if (filters.colour === 'red' || filters.colour === 'amber') {
    query = query.eq('status', filters.colour)
  }
  if (filters.search) {
    const search = filters.search.replace(/[\\,%()"]/g, '\\$&')
    query = query.or([
      `tenant_name.ilike.%${search}%`,
      `phone.ilike.%${search}%`,
      `unit_label.ilike.%${search}%`,
      `estate_name.ilike.%${search}%`,
    ].join(','))
  }

  const from = (filters.page - 1) * pageSize
  const { data, count, error } = await query
    .order('estate_name')
    .order('unit_label')
    .range(from, from + pageSize - 1)
  if (error) throw error
  return { rows: (data ?? []) as ArrearsTenant[], count: count ?? 0 }
}

export async function getArrearsPdfAgents(): Promise<CollectionAgent[]> {
  const { data, error } = await supabase
    .from('collection_agents')
    .select('*')
    .eq('active', true)
    .order('name')
  if (error) throw error
  return (data ?? []) as CollectionAgent[]
}

export async function getArrearsPdfData(): Promise<ArrearsPdfData> {
  const [estatesResult, enforcementResult] = await Promise.all([
    supabase.from('estates').select('id, name').eq('active', true).order('name'),
    supabase.from('estate_enforcement')
      .select('estate_id, agent_id, agent:collection_agents(name)'),
  ])
  if (estatesResult.error) throw estatesResult.error
  if (enforcementResult.error) throw enforcementResult.error

  const arrearsRows: ArrearsTenant[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from('v_tenancy_arrears')
      .select('*')
      .gt('balance', 0)
      .neq('status', 'not_set')
      .order('estate_name')
      .order('unit_label')
      .order('tenancy_id')
      .range(offset, offset + 999)
    if (error) throw error
    const pageRows = (data ?? []) as ArrearsTenant[]
    arrearsRows.push(...pageRows)
    if (pageRows.length < 1000) break
  }

  const notesByTenancy = new Map<string, string | null>()
  const latestFollowupByTenancy = new Map<string, ArrearsPdfFollowup>()
  const tenancyIds = arrearsRows.map(row => row.tenancy_id)
  for (let offset = 0; offset < tenancyIds.length; offset += 100) {
    const ids = tenancyIds.slice(offset, offset + 100)
    const notesResult = await supabase.from('tenancies').select('id, notes').in('id', ids)
    if (notesResult.error) throw notesResult.error
    for (const row of notesResult.data ?? []) notesByTenancy.set(row.id, row.notes)

    for (let followupOffset = 0; ; followupOffset += 1000) {
      const { data, error } = await supabase.from('arrears_followups')
        .select('tenancy_id, followed_up_on, note, promise_date, promise_amount, created_at')
        .in('tenancy_id', ids)
        .order('followed_up_on', { ascending: false })
        .order('created_at', { ascending: false })
        .range(followupOffset, followupOffset + 999)
      if (error) throw error
      const followups = data ?? []
      for (const row of followups) {
        if (latestFollowupByTenancy.has(row.tenancy_id)) continue
        latestFollowupByTenancy.set(row.tenancy_id, {
          followed_up_on: row.followed_up_on,
          note: row.note,
          promise_date: row.promise_date,
          promise_amount: row.promise_amount === null ? null : Number(row.promise_amount),
        })
      }
      if (followups.length < 1000 || ids.every(id => latestFollowupByTenancy.has(id))) break
    }
  }

  const agentsByEstate = new Map((enforcementResult.data ?? []).map(row => {
    const agent = Array.isArray(row.agent) ? row.agent[0] : row.agent
    return [row.estate_id, {
      agent_id: row.agent_id,
      agent_name: agent?.name ?? null,
    }] as const
  }))
  const tenantsByEstate = new Map<string, ArrearsPdfTenant[]>()
  for (const row of arrearsRows) {
    const tenants = tenantsByEstate.get(row.estate_id) ?? []
    tenants.push({
      ...row,
      rent_cycle_note: notesByTenancy.get(row.tenancy_id) ?? null,
      latest_followup: latestFollowupByTenancy.get(row.tenancy_id) ?? null,
    })
    tenantsByEstate.set(row.estate_id, tenants)
  }

  return {
    estates: (estatesResult.data ?? []).map(estate => ({
      estate_id: estate.id,
      estate_name: estate.name,
      agent_id: agentsByEstate.get(estate.id)?.agent_id ?? null,
      agent_name: agentsByEstate.get(estate.id)?.agent_name ?? null,
      tenants: tenantsByEstate.get(estate.id) ?? [],
    })),
  }
}

export async function getArrearsEstateSubtotals(filters: ArrearsFilters): Promise<Array<{
  estate_id: string
  estate_name: string
  subtotal: number
  tenant_count: number
}>> {
  const { data, error } = await supabase.rpc('arrears_estate_subtotals_v2', {
    p_search: filters.search?.replace(/[\\%_]/g, '\\$&') || null,
    p_estate_id: filters.estateId || null,
    p_colour: filters.colour || null,
    p_show_vacated: !!filters.showVacated,
    p_include_paid_ahead: !!filters.includePaidAhead,
    p_include_not_set: !!filters.includeNotSet,
  })
  if (error) throw error
  return (data ?? []).map((row: {
    estate_id: string
    estate_name: string
    subtotal: number
    tenant_count: number
  }) => ({
    ...row,
    subtotal: Number(row.subtotal),
    tenant_count: Number(row.tenant_count),
  }))
}

export async function getArrearsSummary(): Promise<ArrearsSummary> {
  const { data, error } = await supabase
    .from('v_tenancy_arrears')
    .select('balance, months_behind')
    .gt('balance', 0)
    .eq('is_vacated', false)
    .neq('status', 'not_set')
  if (error) throw error
  const rows = data ?? []
  return {
    outstanding: rows.reduce((total, row) => total + Number(row.balance), 0),
    tenantsInArrears: rows.length,
    tenantsThreeMonthsBehind: rows.filter(row => Number(row.months_behind) >= 3).length,
  }
}

export async function getArrearsTenantDetail(tenancyId: string): Promise<ArrearsTenantDetail> {
  const { data: tenant, error: tenantError } = await supabase
    .from('v_tenancy_arrears')
    .select('*')
    .eq('tenancy_id', tenancyId)
    .single()
  if (tenantError) throw tenantError

  const [chargesResult, paymentsResult, followupsResult] = await Promise.all([
    supabase.from('rent_charges')
      .select('id, due_date, amount, note')
      .eq('tenancy_id', tenancyId)
      .order('due_date'),
    supabase.from('rent_payments')
      .select('id, paid_on, entered_at, amount, method, reference, notes')
      .eq('tenancy_id', tenancyId)
      .order('paid_on'),
    supabase.from('arrears_followups')
      .select('id, tenancy_id, followed_up_on, by_name, note, promise_date, promise_amount')
      .eq('tenancy_id', tenancyId)
      .order('followed_up_on', { ascending: false }),
  ])
  if (chargesResult.error) throw chargesResult.error
  if (paymentsResult.error) throw paymentsResult.error
  if (followupsResult.error) throw followupsResult.error

  const { data: opening, error: openingError } = await supabase
    .from('arrears_opening')
    .select('set_at')
    .eq('tenancy_id', tenancyId)
    .maybeSingle()
  if (openingError) throw openingError

  const openingAmount = Number(tenant.opening_amount ?? 0)
  const openingDate = tenant.opening_as_of as string | null
  const events: Array<{
    id: string
    date: string
    kind: 'opening' | 'charge' | 'payment'
    description: string
    amount: number
    note: string | null
    deletable: boolean
  }> = []

  if (openingDate) {
    const openingMonths = tenant.opening_paid_till_date
      ? monthDifference(tenant.opening_paid_till_date, '2026-12-01')
      : 0
    events.push({
      id: `opening-${tenancyId}`,
      date: openingDate,
      kind: 'opening',
      description: tenant.opening_paid_till_date
        ? `Paid till ${monthLabel(tenant.opening_paid_till_date)} at the start: ${
          openingMonths >= 0
            ? `${openingMonths} months owed`
            : `paid ahead ${-openingMonths} months`
        }, ${fmtCurrency(openingAmount)}`
        : 'Opening balance',
      amount: openingAmount,
      note: null,
      deletable: false,
    })
  }
  for (const charge of chargesResult.data ?? []) {
    if (openingDate && charge.due_date <= openingDate) continue
    events.push({
      id: charge.id,
      date: charge.due_date,
      kind: 'charge',
      description: Number(charge.amount) < 0 ? 'Adjustment' : 'Rent charge',
      amount: Number(charge.amount),
      note: charge.note,
      deletable: Number(charge.amount) < 0,
    })
  }
  for (const payment of paymentsResult.data ?? []) {
    if (
      opening?.set_at &&
      Date.parse(payment.entered_at) < Date.parse(opening.set_at)
    ) continue
    events.push({
      id: payment.id,
      date: payment.paid_on,
      kind: 'payment',
      description: `Payment${payment.method ? ` — ${payment.method}` : ''}`,
      amount: -Number(payment.amount),
      note: payment.reference || payment.notes,
      deletable: false,
    })
  }
  events.sort((a, b) =>
    (a.kind === 'opening' ? -1 : b.kind === 'opening' ? 1 : a.date.localeCompare(b.date)) ||
    a.kind.localeCompare(b.kind)
  )

  let balance = 0
  let latestDueMonth = '2026-12-01'
  const ledger = events.map(event => {
    balance += event.amount
    if (event.kind === 'charge' && event.date.slice(0, 7) > latestDueMonth.slice(0, 7)) {
      latestDueMonth = `${event.date.slice(0, 7)}-01`
    }
    const calculation = calculateArrearsMath({
      balance,
      monthly_rent: Number(tenant.monthly_rent),
      latest_due_month: latestDueMonth,
      opening_set: Boolean(tenant.opening_set),
      move_in_date: tenant.move_in_date ?? undefined,
      current_status: tenant.status,
    })
    const statusText = arrearsStatusTextForValues(
      calculation.status,
      calculation.months_behind,
      Number(tenant.monthly_rent),
      calculation.paid_till_month,
      calculation.partial_paid_amount,
      calculation.partial_advance_amount,
      calculation.ahead_months
    )
    return { ...event, balance, status: calculation.status, status_text: statusText }
  })

  return {
    ledger,
    followups: (followupsResult.data ?? []).map(row => ({
      ...row,
      estate_id: '',
      estate_name: '',
      unit_label: '',
      tenant_name: '',
    })) as ArrearsFollowup[],
  }
}

export async function getArrearsFollowups(filters: {
  estateId?: string
  from?: string
  to?: string
  promisesDue?: boolean
} = {}): Promise<ArrearsFollowup[]> {
  let query = supabase
    .from('arrears_followups')
    .select(`
      id, tenancy_id, followed_up_on, by_name, note, promise_date, promise_amount,
      tenancies!inner(
        units!inner(unit_label, estate_id, estates!inner(id, name)),
        tenants!inner(full_name)
      )
    `)
    .order('followed_up_on', { ascending: false })
    .limit(250)

  if (filters.estateId) query = query.eq('tenancies.units.estate_id', filters.estateId)
  if (filters.from) query = query.gte('followed_up_on', filters.from)
  if (filters.to) query = query.lte('followed_up_on', filters.to)
  if (filters.promisesDue) {
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    query = query.not('promise_date', 'is', null).lte('promise_date', today)
  }

  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row: any) => ({
    id: row.id,
    tenancy_id: row.tenancy_id,
    followed_up_on: row.followed_up_on,
    by_name: row.by_name,
    note: row.note,
    promise_date: row.promise_date,
    promise_amount: row.promise_amount === null ? null : Number(row.promise_amount),
    estate_id: row.tenancies.units.estate_id,
    estate_name: row.tenancies.units.estates.name,
    unit_label: row.tenancies.units.unit_label,
    tenant_name: row.tenancies.tenants.full_name,
  })) as ArrearsFollowup[]
}

export async function getArrearsTenancyOptions(): Promise<ArrearsTenant[]> {
  const { data, error } = await supabase
    .from('v_tenancy_arrears')
    .select('*')
    .gt('balance', 0)
    .eq('is_vacated', false)
    .neq('status', 'not_set')
    .order('tenant_name')
    .limit(1000)
  if (error) throw error
  return (data ?? []) as ArrearsTenant[]
}

export async function getTenantPickerOpenOptions(): Promise<{
  estates: Array<{ id: string; name: string }>
  tenants: TenantPickerOption[]
}> {
  const rows: ArrearsTenant[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('v_tenancy_arrears')
      .select('*')
      .eq('is_vacated', false)
      .order('estate_name')
      .order('unit_label')
      .range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...((data ?? []) as ArrearsTenant[]))
    if (!data || data.length < pageSize) break
  }

  const tenants = rows.map(row => ({
    ...row,
    monthly_rent: Number(row.monthly_rent),
    balance: Number(row.balance),
  })) satisfies TenantPickerOption[]

  const estates = Array.from(new Map(
    tenants.map(tenant => [tenant.estate_id, { id: tenant.estate_id, name: tenant.estate_name }])
  ).values()).sort((a, b) => a.name.localeCompare(b.name))

  return { estates, tenants }
}

export async function getTenantPickerVacatedOptions(estateId: string): Promise<TenantPickerOption[]> {
  const rows: ArrearsTenant[] = []
  const pageSize = 1000
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from('v_tenancy_arrears')
      .select('*')
      .eq('estate_id', estateId)
      .eq('is_vacated', true)
      .gt('balance', 0)
      .order('unit_label')
      .order('tenant_name')
      .order('tenancy_id')
      .range(from, from + pageSize - 1)
    if (error) throw error
    rows.push(...((data ?? []) as ArrearsTenant[]))
    if (!data || data.length < pageSize) break
  }
  return rows.map(row => ({
    ...row,
    estate_id: row.estate_id,
    estate_name: row.estate_name,
    unit_id: row.unit_id,
    unit_label: row.unit_label,
    tenancy_id: row.tenancy_id,
    tenant_id: row.tenant_id,
    tenant_name: row.tenant_name,
    phone: row.phone,
    monthly_rent: Number(row.monthly_rent),
    rent_due_day: Number(row.rent_due_day),
    is_vacated: true,
    balance: Number(row.balance),
    opening_set: row.opening_set,
    opening_amount: Number(row.opening_amount),
    months_behind: Number(row.months_behind),
    latest_due_month: row.latest_due_month,
    paid_till_month: row.paid_till_month,
    paid_till: row.paid_till,
    partial_paid_amount: Number(row.partial_paid_amount),
    partial_advance_amount: Number(row.partial_advance_amount),
    ahead_months: Number(row.ahead_months),
    partial_for_month: row.partial_for_month,
    status_colour: row.status_colour,
    status: row.status,
  }))
}

export async function createArrearsFollowup(input: {
  tenancy_id: string
  followed_up_on: string
  by_name: string
  note: string
  promise_date: string | null
  promise_amount: number | null
  created_by: string | null
}): Promise<void> {
  const { error } = await supabase.from('arrears_followups').insert({
    ...input,
    by_name: input.by_name.trim(),
    note: input.note.trim(),
  })
  if (error) throw error
}

export async function createRentPayment(input: {
  tenancy_id: string
  amount: number
  paid_on: string
  method: string | null
  reference: string | null
  notes: string | null
}): Promise<ArrearsTenant> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Payment amount must be greater than zero.')
  }
  const { data, error } = await supabase.rpc('record_rent_payment', {
    p_tenancy_id: input.tenancy_id,
    p_amount: input.amount,
    p_paid_on: input.paid_on,
    p_method: input.method,
    p_reference: input.reference,
    p_notes: input.notes,
  })
  if (error) throw error
  const tenant = (data as ArrearsTenant[] | null)?.[0]
  if (!tenant) throw new Error('The updated tenant balance was not returned.')
  return tenant
}

export async function createArrearsAdjustment(input: {
  tenancy_id: string
  due_date: string
  amount: number
  note: string
}): Promise<void> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Adjustment amount must be greater than zero.')
  }
  if (!input.note.trim()) throw new Error('A note is required for an adjustment.')
  const { error } = await supabase.from('rent_charges').insert({
    tenancy_id: input.tenancy_id,
    due_date: input.due_date,
    amount: -input.amount,
    note: input.note.trim(),
  })
  if (error) throw error
}

export async function deleteArrearsAdjustment(id: string): Promise<void> {
  const { error } = await supabase
    .from('rent_charges')
    .delete()
    .eq('id', id)
    .lt('amount', 0)
  if (error) throw error
}

export async function getArrearsTenant(tenancyId: string): Promise<ArrearsTenant> {
  const { data, error } = await supabase
    .from('v_tenancy_arrears')
    .select('*')
    .eq('tenancy_id', tenancyId)
    .single()
  if (error) throw error
  return data as ArrearsTenant
}

export async function setOpeningPaidTill(
  tenancyId: string,
  paidTill: string
): Promise<ArrearsTenant> {
  const { error } = await supabase.rpc('set_opening_paid_till', {
    p_tenancy_id: tenancyId,
    p_paid_till: paidTill,
  })
  if (error) throw error
  return getArrearsTenant(tenancyId)
}

export async function getArrearsOpeningBalancePage(filters: {
  page: number
  pageSize?: number
  search?: string
  estateId?: string
  notSetOnly?: boolean
}): Promise<{
  rows: ArrearsOpeningBalanceRow[]
  count: number
  totalCount: number
  setCount: number
}> {
  const pageSize = filters.pageSize ?? 25
  const search = filters.search?.trim().replace(/[\\,%()"]/g, '\\$&')
  let query = supabase
    .from('v_tenancy_arrears')
    .select(`
      estate_id, estate_name, unit_id, unit_label, tenancy_id, tenant_id,
      tenant_name, monthly_rent, opening_amount, opening_set,
      opening_paid_till_date, status, balance, months_behind,
      latest_due_month, partial_paid_amount, partial_advance_amount,
      ahead_months, partial_for_month
    `, { count: 'exact' })
    .eq('is_vacated', false)

  if (filters.notSetOnly) query = query.eq('status', 'not_set')
  if (filters.estateId) query = query.eq('estate_id', filters.estateId)
  if (search) {
    query = query.or([
      `tenant_name.ilike.%${search}%`,
      `unit_label.ilike.%${search}%`,
      `estate_name.ilike.%${search}%`,
    ].join(','))
  }

  const from = (filters.page - 1) * pageSize
  const makeCountQuery = (setOnly: boolean) => {
    let countQuery = supabase
      .from('v_tenancy_arrears')
      .select('tenancy_id', { count: 'exact', head: true })
      .eq('is_vacated', false)
    if (setOnly) countQuery = countQuery.eq('opening_set', true)
    if (filters.estateId) countQuery = countQuery.eq('estate_id', filters.estateId)
    if (search) {
      countQuery = countQuery.or([
        `tenant_name.ilike.%${search}%`,
        `unit_label.ilike.%${search}%`,
        `estate_name.ilike.%${search}%`,
      ].join(','))
    }
    return countQuery
  }
  const [pageResult, totalResult, setResult] = await Promise.all([
    query.order('estate_name')
      .order('unit_label')
      .order('tenant_name')
      .range(from, from + pageSize - 1),
    makeCountQuery(false),
    makeCountQuery(true),
  ])
  if (pageResult.error) throw pageResult.error
  if (totalResult.error) throw totalResult.error
  if (setResult.error) throw setResult.error

  const rows = (pageResult.data ?? []).map(row => ({
    ...row,
    monthly_rent: Number(row.monthly_rent),
    opening_amount: Number(row.opening_amount),
    balance: Number(row.balance),
    months_behind: Number(row.months_behind),
    partial_paid_amount: Number(row.partial_paid_amount),
    partial_advance_amount: Number(row.partial_advance_amount),
    ahead_months: Number(row.ahead_months),
  })) satisfies ArrearsOpeningBalanceRow[]

  return {
    rows,
    count: pageResult.count ?? 0,
    totalCount: totalResult.count ?? 0,
    setCount: setResult.count ?? 0,
  }
}

export async function getCollectionAgents(includeInactive = true): Promise<CollectionAgent[]> {
  let query = supabase.from('collection_agents').select('*').order('name')
  if (!includeInactive) query = query.eq('active', true)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as CollectionAgent[]
}

export async function getCollectionAgentAssignmentCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('estate_enforcement')
    .select('agent_id')
    .not('agent_id', 'is', null)
  if (error) throw error
  return (data ?? []).reduce((counts, row) => {
    counts[row.agent_id] = (counts[row.agent_id] ?? 0) + 1
    return counts
  }, {} as Record<string, number>)
}

export async function createCollectionAgent(input: CollectionAgentInput): Promise<void> {
  const { error } = await supabase.from('collection_agents').insert({
    name: input.name.trim(),
    phone: input.phone?.trim() || null,
  })
  if (error) throw error
}

export async function updateCollectionAgent(id: string, input: CollectionAgentInput): Promise<void> {
  const { error } = await supabase.from('collection_agents').update({
    name: input.name.trim(),
    phone: input.phone?.trim() || null,
  }).eq('id', id)
  if (error) throw error
}

export async function setCollectionAgentActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from('collection_agents').update({ active }).eq('id', id)
  if (error) throw error
}

export async function bulkAssignEstates(agentId: string, estateIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('bulk_assign_estates', {
    p_agent_id: agentId,
    p_estate_ids: estateIds,
  })
  if (error) throw error
}

export async function unassignEstates(estateIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('unassign_estates', { p_estate_ids: estateIds })
  if (error) throw error
}

export async function getAgentPerformance(from: string, to: string): Promise<AgentPerformanceEstate[]> {
  const { data, error } = await supabase.rpc('agent_performance', {
    p_from: from,
    p_to: to,
  })
  if (error) throw error
  return (data ?? []).map((row: AgentPerformanceEstate) => ({
    ...row,
    units_total: Number(row.units_total),
    occupied_units: Number(row.occupied_units),
    rent_roll: Number(row.rent_roll),
    collected: Number(row.collected),
    collected_pct: Number(row.collected_pct),
    tenants_total: Number(row.tenants_total),
    tenants_owing: Number(row.tenants_owing),
    arrears_outstanding: Number(row.arrears_outstanding),
  }))
}

export async function getEstateCollectedByEstate(from: string, to: string): Promise<EstateCollectedByEstate[]> {
  const [totalsResult, estatesResult] = await Promise.all([
    supabase.rpc('estate_collected_by_estate', { p_from: from, p_to: to }),
    supabase.from('estates').select('id, name').eq('active', true),
  ])
  if (totalsResult.error) throw totalsResult.error
  if (estatesResult.error) throw estatesResult.error
  const nameById = new Map((estatesResult.data ?? []).map((row: { id: string; name: string }) =>
    [row.id, row.name]
  ))
  return (totalsResult.data ?? []).map((row: Omit<EstateCollectedByEstate, 'estate_name'>) => ({
    ...row,
    estate_name: nameById.get(row.estate_id) ?? row.estate_id,
    lump_sum_amount: Number(row.lump_sum_amount),
    tenant_payment_amount: Number(row.tenant_payment_amount),
    collected_amount: Number(row.collected_amount),
  })) as EstateCollectedByEstate[]
}

// ── Dashboard ─────────────────────────────────────────────────

export async function getDashboardKPIs(): Promise<DashboardKPIs> {
  const { data, error } = await supabase.rpc('get_dashboard_kpis')
  if (error) throw error
  return data
}

export async function getSpendByEstate() {
  const { data, error } = await supabase
    .from('v_spend_by_estate').select('*').limit(20)
  if (error) throw error
  return data ?? []
}

export async function getSpendByCategory() {
  const { data, error } = await supabase
    .from('v_spend_by_category').select('*').limit(20)
  if (error) throw error
  return data ?? []
}

// ── Period report ─────────────────────────────────────────────

function getPeriodTimestampRange(from: string, to: string) {
  const fromDate = new Date(`${from}T00:00:00`)
  const toExclusive = new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000)
  return {
    fromTimestamp: fromDate.toISOString(),
    toExclusiveTimestamp: toExclusive.toISOString(),
  }
}

type PeriodRequestSummaryRow = {
  estate_id: string
  subtotal: number | string
  estate: ApiRelation<{ id: string; name: string }>
}

export async function getPeriodSummary(
  from: string,
  to: string,
  includeArrears: boolean,
): Promise<PeriodSummaryRow[]> {
  const { fromTimestamp, toExclusiveTimestamp } = getPeriodTimestampRange(from, to)
  const [requestsResult, collections] = await Promise.all([
    supabase
      .from('requisitions')
      .select('estate_id, subtotal, estate:estates!inner(id, name)')
      .eq('deleted', false)
      .eq('status', 'Pending')
      .gte('submitted_at', fromTimestamp)
      .lt('submitted_at', toExclusiveTimestamp),
    getEstateCollectedByEstate(from, to),
  ])
  if (requestsResult.error) throw requestsResult.error

  const grouped = new Map<string, PeriodSummaryRow>()
  const ensureEstate = (estateId: string, estateName: string) => {
    let row = grouped.get(estateId)
    if (!row) {
      row = {
        estate_id: estateId,
        estate_name: estateName,
        rent_collected: 0,
        requests_total: 0,
        balance: 0,
        ...(includeArrears ? { arrears_outstanding: 0 } : {}),
      }
      grouped.set(estateId, row)
    }
    return row
  }

  for (const row of (requestsResult.data ?? []) as PeriodRequestSummaryRow[]) {
    const estate = firstRelation(row.estate, 'request estate')
    ensureEstate(row.estate_id, estate.name).requests_total += Number(row.subtotal)
  }
  for (const row of collections) {
    if (row.collected_amount !== 0 || grouped.has(row.estate_id)) {
      ensureEstate(row.estate_id, row.estate_name).rent_collected = row.collected_amount
    }
  }

  if (includeArrears) {
    const { data, error } = await supabase
      .from('v_estate_arrears')
      .select('estate_id, total_positive_balance')
    if (error) throw error
    const arrearsByEstate = new Map((data ?? []).map((row: {
      estate_id: string
      total_positive_balance: number | string
    }) => [row.estate_id, Number(row.total_positive_balance)]))
    for (const row of grouped.values()) {
      row.arrears_outstanding = arrearsByEstate.get(row.estate_id) ?? 0
    }
  }

  return [...grouped.values()]
    .map(row => ({ ...row, balance: row.rent_collected - row.requests_total }))
    .sort((a, b) => a.estate_name.localeCompare(b.estate_name))
}

type PeriodMarkupQueryRow = {
  id: string
  req_code: string
  estate_id: string
  estate: ApiRelation<{ name: string }>
  category_name: string | null
  description: string
  vendor_name: string | null
  submitted_at: string
  status: string
  subtotal: number | string
  vendor_cost: number | string
  markup: number | string
}

export async function getPeriodMarkupRequests(
  from: string,
  to: string,
  includeRejected: boolean,
): Promise<PeriodMarkupRequest[]> {
  const { fromTimestamp, toExclusiveTimestamp } = getPeriodTimestampRange(from, to)
  const statuses = includeRejected ? ['Pending', 'Paid', 'Rejected'] : ['Pending', 'Paid']
  const { data, error } = await supabase
    .from('requisitions')
    .select(`
      id, req_code, estate_id, category_name, description, vendor_name,
      submitted_at, status, subtotal, vendor_cost, markup,
      estate:estates!inner(name)
    `)
    .eq('deleted', false)
    .in('status', statuses)
    .gte('submitted_at', fromTimestamp)
    .lt('submitted_at', toExclusiveTimestamp)
    .order('submitted_at')
  if (error) throw error

  return ((data ?? []) as PeriodMarkupQueryRow[]).map(row => ({
    id: row.id,
    req_code: row.req_code,
    estate_id: row.estate_id,
    estate_name: firstRelation(row.estate, 'request estate').name,
    category_name: row.category_name,
    description: row.description,
    vendor_name: row.vendor_name,
    submitted_at: row.submitted_at,
    status: row.status as PeriodMarkupRequest['status'],
    subtotal: Number(row.subtotal),
    vendor_cost: Number(row.vendor_cost),
    markup: Number(row.markup),
  }))
}

export async function getPeriodReport(
  from: string,
  to: string
): Promise<ReportEstate[]> {
  const { fromTimestamp, toExclusiveTimestamp } = getPeriodTimestampRange(from, to)

  const [requestsResult, collections] = await Promise.all([
    supabase
      .from('requisitions')
      .select(`
        id, req_code, category_name, description, reason, priority,
        quantity, unit_cost, subtotal, vendor_cost, markup, vendor_name,
        status, notes, payment_notes, submitted_at,
        estate_id, estates!inner(id, name)
      `)
      .eq('deleted', false)
      .eq('status', 'Pending')
      .gte('submitted_at', fromTimestamp)
      .lt('submitted_at', toExclusiveTimestamp)
      .order('submitted_at'),
    getEstateCollectedByEstate(from, to),
  ])

  if (requestsResult.error) throw requestsResult.error

  const grouped = new Map<string, ReportEstate>()
  for (const row of requestsResult.data ?? []) {
    const estate = row.estates as unknown as { id: string; name: string }
    let group = grouped.get(row.estate_id)
    if (!group) {
      group = {
        estate_id: estate.id,
        estate_name: estate.name,
        rent_collected: 0,
        req_count: 0,
        estate_total: 0,
        requests: [],
      }
      grouped.set(row.estate_id, group)
    }

    group.requests.push({
      ...row,
      estate_name: estate.name,
      week_label: null,
      category_id: null,
      requested_by: null,
      requested_by_name: null,
      approved_by: null,
      approved_by_name: null,
      approved_at: null,
      payment_method_id: null,
      payment_method_name: null,
      paid_at: null,
      deleted: false,
      updated_at: row.submitted_at,
    })
    group.req_count += 1
    group.estate_total += Number(row.subtotal)
  }

  for (const collection of collections) {
    if (collection.collected_amount === 0 && !grouped.has(collection.estate_id)) continue
    let group = grouped.get(collection.estate_id)
    if (!group) {
      group = {
        estate_id: collection.estate_id,
        estate_name: collection.estate_name,
        rent_collected: 0,
        req_count: 0,
        estate_total: 0,
        requests: [],
      }
      grouped.set(collection.estate_id, group)
    }
    group.rent_collected = collection.collected_amount
  }

  return [...grouped.values()]
}

// ── Profiles (admin) ──────────────────────────────────────────

export async function getProfiles(): Promise<Profile[]> {
  const { data, error } = await supabase
    .from('profiles').select('*').order('full_name')
  if (error) throw error
  return data ?? []
}

function appAuditDateRange(from: string, to: string) {
  const start = new Date(`${from}T00:00:00+03:00`)
  const end = new Date(`${to}T00:00:00+03:00`)
  end.setUTCDate(end.getUTCDate() + 1)
  return { start: start.toISOString(), end: end.toISOString() }
}

export async function getAppAuditEvents(
  filters: AppAuditFilters,
  page = 1,
  pageSize = 50,
): Promise<AppAuditPage> {
  const { start, end } = appAuditDateRange(filters.from, filters.to)
  let query = supabase
    .from('app_audit_log')
    .select('*', { count: 'exact' })
    .gte('created_at', start)
    .lt('created_at', end)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
  if (filters.user === 'system') query = query.is('actor_id', null)
  else if (filters.user) query = query.eq('actor_id', filters.user)
  if (filters.area) query = query.eq('entity_table', filters.area)
  if (filters.action) query = query.eq('action', filters.action)
  if (filters.search.trim()) {
    const search = filters.search.trim().replace(/[\\,%()"_]/g, '\\$&')
    query = query.ilike('entity_label', `%${search}%`)
  }
  const from = (page - 1) * pageSize
  const { data, count, error } = await query.range(from, from + pageSize - 1)
  if (error) throw error
  return { rows: (data ?? []) as AppAuditEvent[], count: count ?? 0 }
}

export async function getAppAuditEventsForPdf(filters: AppAuditFilters): Promise<AppAuditPage> {
  const rows: AppAuditEvent[] = []
  let count = 0
  for (let page = 1; page <= 5; page += 1) {
    const result = await getAppAuditEvents(filters, page, 1000)
    if (page === 1) count = result.count
    rows.push(...result.rows)
    if (result.rows.length < 1000) break
  }
  return { rows, count }
}

async function loadAuditLookupBatches<T>(
  ids: string[],
  load: (batch: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let offset = 0; offset < ids.length; offset += 100) {
    const result = await load(ids.slice(offset, offset + 100))
    if (result.error) throw result.error
    rows.push(...(result.data ?? []))
  }
  return rows
}

export async function getAppAuditLookups(events: AppAuditEvent[]): Promise<AppAuditLookups> {
  const valuesFor = (field: string) => [...new Set(events.flatMap(event => [
    event.old_data?.[field],
    event.new_data?.[field],
  ]).filter((value): value is string | number => typeof value === 'string' || typeof value === 'number')
    .map(String).filter(Boolean))]

  const estateIds = valuesFor('estate_id')
  const unitIds = valuesFor('unit_id')
  const tenantIds = valuesFor('tenant_id')
  const tenancyIds = [...new Set([
    ...valuesFor('tenancy_id'),
    ...events.filter(event => event.entity_table === 'tenancies')
      .map(event => event.entity_id)
      .filter((id): id is string => !!id),
  ])]
  const categoryIds = valuesFor('category_id')
  const paymentMethodIds = valuesFor('payment_method_id')
  const agentIds = valuesFor('agent_id')
  const profileIds = [...new Set([
    ...valuesFor('requested_by'),
    ...valuesFor('approved_by'),
    ...valuesFor('entered_by'),
    ...valuesFor('created_by'),
    ...valuesFor('deleted_by'),
    ...valuesFor('changed_by'),
    ...valuesFor('assigned_by'),
    ...valuesFor('deactivated_by'),
  ])]

  const [estates, units, tenants, tenancies, categories, paymentMethods, agents, profiles] = await Promise.all([
    loadAuditLookupBatches(estateIds, batch =>
      supabase.from('estates').select('id, name').in('id', batch)),
    loadAuditLookupBatches(unitIds, batch =>
      supabase.from('units').select('id, unit_label, estate:estates(name)').in('id', batch)),
    loadAuditLookupBatches(tenantIds, batch =>
      supabase.from('tenants').select('id, full_name').in('id', batch)),
    loadAuditLookupBatches(tenancyIds, batch =>
      supabase.from('tenancies')
        .select('id, unit:units(unit_label, estate:estates(name)), tenant:tenants(full_name)')
        .in('id', batch)),
    loadAuditLookupBatches(categoryIds, batch =>
      supabase.from('categories').select('id, name').in('id', batch)),
    loadAuditLookupBatches(paymentMethodIds, batch =>
      supabase.from('payment_methods').select('id, name').in('id', batch)),
    loadAuditLookupBatches(agentIds, batch =>
      supabase.from('collection_agents').select('id, name').in('id', batch)),
    loadAuditLookupBatches(profileIds, batch =>
      supabase.from('profiles').select('id, full_name').in('id', batch)),
  ])

  type Relation<T> = T | T[] | null
  const firstMaybe = <T,>(relation: Relation<T> | undefined): T | undefined =>
    Array.isArray(relation) ? relation[0] : relation ?? undefined
  const asMap = (rows: Array<{ id: string | number; name?: string; full_name?: string }>) =>
    Object.fromEntries(rows.map(row => [String(row.id), row.name ?? row.full_name ?? '']))
  const estateRows = estates as Array<{ id: string; name: string }>
  const unitRows = units as Array<{
    id: string
    unit_label: string
    estate: Relation<{ name: string }>
  }>
  const tenantRows = tenants as Array<{ id: string; full_name: string }>
  const tenancyRows = tenancies as Array<{
    id: string
    unit: Relation<{ unit_label: string; estate: Relation<{ name: string }> }>
    tenant: Relation<{ full_name: string }>
  }>
  const tenancyParts: AppAuditLookups['tenancyParts'] = {}
  const tenancyLabels: Record<string, string> = {}
  for (const row of tenancyRows) {
    const unit = firstMaybe(row.unit)
    const estate = unit ? firstMaybe(unit.estate) : undefined
    const tenant = firstMaybe(row.tenant)
    const parts = {
      estateName: estate?.name ?? '',
      unitLabel: unit?.unit_label ?? '',
      tenantName: tenant?.full_name ?? '',
    }
    tenancyParts[row.id] = parts
    tenancyLabels[row.id] = [parts.estateName, parts.unitLabel, parts.tenantName].filter(Boolean).join(' - ')
  }
  const unitLabels = Object.fromEntries(unitRows.map(row => {
    const estate = firstMaybe(row.estate)
    return [row.id, [estate?.name, row.unit_label].filter(Boolean).join(' - ')]
  }))
  const profileMap = asMap(profiles as Array<{ id: string; full_name: string }>)
  const byField: AppAuditLookups['byField'] = {
    estate_id: asMap(estateRows),
    unit_id: unitLabels,
    tenant_id: Object.fromEntries(tenantRows.map(row => [row.id, row.full_name])),
    tenancy_id: tenancyLabels,
    category_id: asMap(categories as Array<{ id: number; name: string }>),
    payment_method_id: asMap(paymentMethods as Array<{ id: number; name: string }>),
    agent_id: asMap(agents as Array<{ id: string; name: string }>),
    requested_by: profileMap,
    approved_by: profileMap,
    entered_by: profileMap,
    created_by: profileMap,
    deleted_by: profileMap,
    changed_by: profileMap,
    assigned_by: profileMap,
    deactivated_by: profileMap,
  }
  return { byField, tenancyParts }
}

async function throwEdgeFunctionError(functionName: string, error: Error): Promise<never> {
  const response = 'context' in error ? error.context : null
  if (response instanceof Response) {
    const body = await response.clone().json().catch(() => null) as { error?: string; message?: string } | null
    if (body?.error || body?.message) throw new Error(body.error ?? body.message)
  }

  if (error.name === 'FunctionsFetchError') {
    const projectRef = new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]
    throw new Error(
      `The ${functionName} function could not be reached for Supabase project "${projectRef}". ` +
      `Check that it is deployed to this same project, then run: ` +
      `supabase functions deploy ${functionName} --project-ref ${projectRef}. ` +
      `Also check that the browser can reach ${import.meta.env.VITE_SUPABASE_URL}.`
    )
  }

  if (error.name === 'FunctionsRelayError') {
    throw new Error(
      `Supabase could not route the ${functionName} request. Confirm the function is deployed to project "${new URL(import.meta.env.VITE_SUPABASE_URL).hostname.split('.')[0]}".`
    )
  }

  throw error
}

export async function createUser(payload: {
  fullName: string
  email: string
  password: string
  role: UserRole
}): Promise<void> {
  const { error } = await supabase.functions.invoke('create-user', { body: payload })
  if (error) await throwEdgeFunctionError('create-user', error)
}

export async function updateUser(payload: {
  id: string
  fullName: string
  role: UserRole
  active: boolean
  newTemporaryPassword?: string
}): Promise<void> {
  const { error } = await supabase.functions.invoke('update-user', { body: payload })
  if (error) await throwEdgeFunctionError('update-user', error)
}

export async function deleteUser(payload: {
  id: string
  confirmEmail: string
}): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-user', { body: payload })
  if (error) await throwEdgeFunctionError('delete-user', error)
}

export async function updateProfile(
  id: string,
  payload: Partial<Profile>
): Promise<Profile> {
  const { data, error } = await supabase
    .from('profiles').update(payload).eq('id', id).select().single()
  if (error) throw error
  return data
}
