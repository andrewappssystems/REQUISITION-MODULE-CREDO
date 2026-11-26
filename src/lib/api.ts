// ============================================================
// API layer — all Supabase queries in one place
// The rest of the app only imports from here, never supabase directly
// ============================================================
import { supabase } from './supabase'
import { getWeekLabel, genReqCode } from './utils'
import type {
  Requisition, RequisitionInput, Estate, Category,
  PaymentMethod, RevenueInput, RevenueEntry,
  DashboardKPIs, ReportEstate, Profile, UserRole, AppAuditEvent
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

export async function getEstates(activeOnly = false): Promise<Estate[]> {
  let q = supabase.from('estates').select('*').order('name')
  if (activeOnly) q = q.eq('active', true)
  const { data, error } = await q
  if (error) throw error
  return data ?? []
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

export async function deleteRevenueEntry(id: string): Promise<void> {
  const { error } = await supabase
    .from('revenue_entries')
    .delete()
    .eq('id', id)
  if (error) throw error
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

export async function getPeriodReport(
  from: string,
  to: string
): Promise<ReportEstate[]> {
  const fromDate = new Date(`${from}T00:00:00`)
  const toExclusive = new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000)
  const fromTimestamp = fromDate.toISOString()
  const toExclusiveTimestamp = toExclusive.toISOString()

  const [requestsResult, revenueResult] = await Promise.all([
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
    supabase
      .from('revenue_entries')
      .select('estate_id, amount')
      .lte('period_from', to)
      .gte('period_to', from),
  ])

  if (requestsResult.error) throw requestsResult.error
  if (revenueResult.error) throw revenueResult.error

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

  for (const entry of revenueResult.data ?? []) {
    const group = grouped.get(entry.estate_id)
    if (group) group.rent_collected += Number(entry.amount)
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

export async function getAppAuditEvents(): Promise<AppAuditEvent[]> {
  const { data, error } = await supabase
    .from('app_audit_log')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return data ?? []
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
}): Promise<void> {
  const { error } = await supabase.functions.invoke('update-user', { body: payload })
  if (error) await throwEdgeFunctionError('update-user', error)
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
