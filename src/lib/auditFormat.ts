import type { AppAuditEvent, AppAuditLookups } from '@/types'

export const AUDIT_AREAS = [
  { table: 'estates', label: 'Property', plural: 'properties' },
  { table: 'units', label: 'Unit', plural: 'units' },
  { table: 'tenants', label: 'Tenant', plural: 'tenants' },
  { table: 'tenancies', label: 'Tenancy', plural: 'tenancies' },
  { table: 'security_deposits', label: 'Security deposit', plural: 'security deposits' },
  { table: 'unit_renovations', label: 'Unit renovation', plural: 'unit renovations' },
  { table: 'rent_payments', label: 'Rent payment', plural: 'rent payments' },
  { table: 'rent_charges', label: 'Rent charge', plural: 'rent charges' },
  { table: 'arrears_opening', label: 'Opening balance', plural: 'opening balances' },
  { table: 'arrears_followups', label: 'Follow-up', plural: 'follow-ups' },
  { table: 'estate_enforcement', label: 'Collection agent', plural: 'collection agent assignments' },
  { table: 'collection_agents', label: 'Collection agent', plural: 'collection agents' },
  { table: 'requisitions', label: 'Request', plural: 'requests' },
  { table: 'revenue_entries', label: 'Rent collected', plural: 'rent collection entries' },
  { table: 'profiles', label: 'User', plural: 'users' },
  { table: 'categories', label: 'Category', plural: 'categories' },
  { table: 'payment_methods', label: 'Payment method', plural: 'payment methods' },
  { table: 'app_settings', label: 'Setting', plural: 'settings' },
] as const

const FIELD_LABELS: Record<string, string> = {
  active: 'Active',
  amount: 'Amount',
  amount_deducted: 'Amount deducted',
  balance: 'Balance',
  balance_to_refund: 'Balance to refund',
  as_of: 'As of',
  approved_by: 'Approved by',
  approved_at: 'Approved on',
  agent_id: 'Collection agent',
  assigned_at: 'Assigned on',
  assigned_by: 'Assigned by',
  changed_by: 'Changed by',
  by_name: 'Followed up by',
  comment: 'Comment',
  contact: 'Contact',
  created_by: 'Created by',
  date_refunded: 'Date refunded',
  deleted: 'Deleted',
  deleted_by: 'Deleted by',
  deactivated_at: 'Deactivated on',
  deactivated_by: 'Deactivated by',
  deactivation_reason: 'Deactivation reason',
  description: 'Description',
  deposit_amount: 'Deposit amount',
  due_date: 'Due date',
  effective_date: 'Effective date',
  email: 'Email',
  entered_by: 'Entered by',
  estate_name: 'Property',
  followed_up_on: 'Follow-up date',
  full_name: 'Name',
  handover_form_status: 'Handover form status',
  listed_rent: 'Asking rent',
  method: 'Payment method',
  monthly_rent: 'Monthly rent',
  move_in_date: 'Move-in date',
  move_out_date: 'Move-out date',
  name: 'Name',
  notes: 'Notes',
  note: 'Note',
  paid_at: 'Paid on',
  paid_on: 'Paid on',
  paid_till_date: 'Paid till',
  paid_till_text: 'Paid till',
  payment_notes: 'Payment notes',
  pending_months_text: 'Pending months',
  period_from: 'Period from',
  period_to: 'Period to',
  phone: 'Phone',
  phone_alt: 'Alternate phone',
  priority: 'Priority',
  promise_amount: 'Promised amount',
  promise_date: 'Promise date',
  property_type: 'Property type',
  quantity: 'Quantity',
  rent_due_day: 'Rent due day',
  reference: 'Reference',
  reason: 'Reason',
  req_code: 'Request number',
  requested_by: 'Requested by',
  role: 'Role',
  size: 'Size',
  source: 'Source',
  status: 'Status',
  submitted_at: 'Submitted on',
  tenant_name: 'Tenant',
  unit_label: 'Unit',
  unit_cost: 'Unit cost',
  value: 'Value',
  vendor_cost: 'Vendor cost',
  vendor_name: 'Vendor',
  week_label: 'Week',
}

const HIDDEN_FIELDS = new Set([
  'id', 'created_at', 'updated_at', 'entered_at', 'unit_key',
])

const MONEY_FIELDS = new Set([
  'amount', 'amount_deducted', 'balance', 'balance_to_refund', 'deposit_amount',
  'listed_rent', 'monthly_rent', 'opening_amount', 'promise_amount',
  'subtotal', 'unit_cost', 'vendor_cost', 'markup', 'charges_total',
  'payments_total', 'rent_collected_logged', 'tenant_payments_total',
  'difference',
])

const KEY_FIELDS: Record<string, string[]> = {
  estates: ['name', 'location', 'property_type', 'active', 'deactivated_at', 'deactivated_by', 'deactivation_reason'],
  units: ['unit_label', 'listed_rent', 'active'],
  tenants: ['full_name', 'phone'],
  tenancies: ['monthly_rent', 'move_in_date', 'rent_due_day'],
  rent_payments: ['amount', 'paid_on', 'method', 'reference'],
  rent_charges: ['amount', 'due_date', 'note'],
  arrears_opening: ['amount', 'pending_months_text', 'paid_till_text'],
  arrears_followups: ['followed_up_on', 'note', 'promise_date', 'promise_amount'],
  estate_enforcement: ['agent_id', 'assigned_at', 'assigned_by'],
  collection_agents: ['name', 'phone', 'active'],
  requisitions: ['req_code', 'description', 'subtotal', 'status'],
  revenue_entries: ['amount', 'period_from', 'period_to'],
  profiles: ['full_name', 'role', 'active'],
  security_deposits: ['estate_name', 'unit_label', 'tenant_name', 'deposit_amount'],
  unit_renovations: ['estate_name', 'unit_label', 'effective_date', 'status'],
}

const ROLE_LABELS: Record<string, string> = {
  field_officer: 'Field officer',
  office_staff: 'Office staff',
  manager: 'Manager',
  finance: 'Finance',
  occupancy_manager: 'Occupancy manager',
}

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/ig

const LOOKUP_FIELDS = new Set([
  'estate_id', 'unit_id', 'tenant_id', 'tenancy_id', 'category_id',
  'payment_method_id', 'requested_by', 'approved_by', 'entered_by',
  'created_by', 'deleted_by', 'changed_by', 'agent_id', 'assigned_by',
  'deactivated_by',
])

export interface AuditChange {
  key: string
  label: string
  oldValue: string
  newValue: string
}

export interface FormattedAuditEvent {
  event: AppAuditEvent
  area: string
  where: string
  actor: string
  action: 'Created' | 'Changed' | 'Deleted'
  sentence: string
  changes: AuditChange[]
}

export interface AuditDisplayGroup {
  events: FormattedAuditEvent[]
  event: AppAuditEvent
  area: string
  where: string
  actor: string
  action: 'Created' | 'Changed' | 'Deleted'
  sentence: string
}

export function auditAreaLabel(table: string) {
  return AUDIT_AREAS.find(area => area.table === table)?.label
    ?? table.replace(/_/g, ' ').replace(/\b\w/g, char => char.toUpperCase())
}

export function auditPluralLabel(table: string) {
  return AUDIT_AREAS.find(area => area.table === table)?.plural
    ?? `${auditAreaLabel(table).toLocaleLowerCase()} records`
}

export function formatAuditDate(value: string) {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed)
}

export function formatAuditDateTime(value: string) {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return value
  const date = formatAuditDate(value)
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(parsed)
  return `${date}, ${time} EAT`
}

export function auditActorName(event: AppAuditEvent) {
  return event.actor_id === null
    ? 'System (data import or automated task)'
    : event.actor_name || 'Unknown user'
}

function isHiddenField(key: string) {
  return HIDDEN_FIELDS.has(key) || key.endsWith('_id')
}

function fieldLabel(key: string) {
  return FIELD_LABELS[key] ?? key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase())
}

function foreignLabel(
  key: string,
  value: unknown,
  event: AppAuditEvent,
  lookups: AppAuditLookups,
) {
  const resolved = lookups.byField[key]?.[String(value)]
  if (resolved) return resolved
  if (event.entity_label && !isUuid(event.entity_label)) return event.entity_label
  return '(record unavailable)'
}

function isUuid(value: string) {
  UUID_PATTERN.lastIndex = 0
  return UUID_PATTERN.test(value)
}

export function formatAuditValue(
  key: string,
  value: unknown,
  event: AppAuditEvent,
  lookups: AppAuditLookups,
) {
  if (value === null || value === undefined || value === '') return '(empty)'
  if (key.endsWith('_id') || LOOKUP_FIELDS.has(key)) return foreignLabel(key, value, event, lookups)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (key === 'role') return ROLE_LABELS[String(value)] ?? String(value)
  if (MONEY_FIELDS.has(key)) {
    const amount = Number(value)
    if (Number.isFinite(amount)) {
      return `UGX ${new Intl.NumberFormat('en-UG', { maximumFractionDigits: 2 }).format(amount)}`
    }
  }
  if (/(?:_date|_on|_at)$/.test(key) || key === 'as_of' || key === 'period_from' || key === 'period_to') {
    const parsed = new Date(String(value))
    if (!Number.isNaN(parsed.getTime())) return formatAuditDate(String(value))
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value).replace(UUID_PATTERN, '(record unavailable)')
    } catch {
      return '[details unavailable]'
    }
  }
  const text = String(value)
  if (isUuid(text)) return foreignLabel(key, value, event, lookups)
  return text.replace(UUID_PATTERN, '(record unavailable)')
}

function sameValue(left: unknown, right: unknown) {
  if (left === right) return true
  if (left === undefined || right === undefined) return false
  return JSON.stringify(left) === JSON.stringify(right)
}

function dataChanges(event: AppAuditEvent, lookups: AppAuditLookups): AuditChange[] {
  const oldData = event.old_data ?? {}
  const newData = event.new_data ?? {}
  const keys = [...new Set([...Object.keys(oldData), ...Object.keys(newData)])]
    .filter(key => !isHiddenField(key))
  const labelFor = (key: string) => event.entity_table === 'tenancies' && key === 'notes'
    ? 'Rent-cycle note'
    : fieldLabel(key)
  if (event.action === 'UPDATE') {
    return keys.filter(key => !sameValue(oldData[key], newData[key])).map(key => ({
      key,
      label: labelFor(key),
      oldValue: formatAuditValue(key, oldData[key], event, lookups),
      newValue: formatAuditValue(key, newData[key], event, lookups),
    }))
  }
  if (event.action === 'INSERT') {
    return keys.filter(key => newData[key] !== undefined).map(key => ({
      key,
      label: labelFor(key),
      oldValue: '(empty)',
      newValue: formatAuditValue(key, newData[key], event, lookups),
    }))
  }
  return keys.filter(key => oldData[key] !== undefined).map(key => ({
    key,
    label: labelFor(key),
    oldValue: formatAuditValue(key, oldData[key], event, lookups),
    newValue: '(removed)',
  }))
}

function rowTarget(event: AppAuditEvent, row: Record<string, unknown>, lookups: AppAuditLookups) {
  const label = event.entity_label
  if (label && !isUuid(label)) return label
  const key = event.entity_table === 'tenants' || event.entity_table === 'profiles'
    ? 'full_name'
    : event.entity_table === 'estates' || event.entity_table === 'categories'
      || event.entity_table === 'payment_methods' || event.entity_table === 'collection_agents'
      ? 'name'
      : event.entity_table === 'units' || event.entity_table === 'security_deposits' || event.entity_table === 'unit_renovations'
        ? 'unit_label'
        : event.entity_table === 'requisitions'
          ? 'req_code'
          : event.entity_table === 'app_settings'
            ? 'key'
            : ''
  const ownValue = key ? row[key] : undefined
  if (ownValue !== undefined && ownValue !== null && ownValue !== '') return String(ownValue)
  const tenancyId = row.tenancy_id
  if (tenancyId !== undefined) return lookups.byField.tenancy_id?.[String(tenancyId)] ?? 'Unlabelled record'
  return 'Unlabelled record'
}

function lookupLabel(key: string, value: unknown, event: AppAuditEvent, lookups: AppAuditLookups) {
  if (value === null || value === undefined || value === '') return ''
  return formatAuditValue(key, value, event, lookups)
}

function tenancySubject(value: unknown, event: AppAuditEvent, lookups: AppAuditLookups) {
  if (value === null || value === undefined || value === '') return event.entity_label ?? '(tenant unavailable)'
  const parts = lookups.tenancyParts[String(value)]
  if (!parts) return lookups.byField.tenancy_id?.[String(value)] ?? '(tenant unavailable)'
  const unit = [parts.estateName, parts.unitLabel].filter(Boolean).join(' - ')
  return parts.tenantName ? `${parts.tenantName}${unit ? ` (${unit})` : ''}` : unit || '(tenant unavailable)'
}

function specificSentence(
  event: AppAuditEvent,
  changes: AuditChange[],
  row: Record<string, unknown>,
  lookups: AppAuditLookups,
) {
  const oldData = event.old_data ?? {}
  const next = event.new_data ?? {}
  if (event.entity_table === 'tenancies' && event.action === 'UPDATE') {
    const movedOut = changes.find(change => change.key === 'move_out_date')
    if (movedOut && movedOut.newValue !== '(empty)') {
      const subject = tenancySubject(event.entity_id, event, lookups)
      return `Moved out ${subject} on ${movedOut.newValue}.`
    }
    const movedIn = changes.find(change => change.key === 'move_in_date')
    if (movedIn && movedIn.newValue !== '(empty)') {
      const subject = tenancySubject(event.entity_id, event, lookups)
      return `Moved in ${subject} on ${movedIn.newValue}.`
    }
  }
  if (event.entity_table === 'units' && event.action === 'UPDATE') {
    const rent = changes.find(change => change.key === 'listed_rent')
    if (rent) return `Changed Asking rent for ${rowTarget(event, row, lookups)} from ${rent.oldValue} to ${rent.newValue}.`
  }
  if (event.entity_table === 'rent_payments' && event.action === 'INSERT') {
    const amount = lookupLabel('amount', next.amount, event, lookups)
    const tenancy = tenancySubject(next.tenancy_id, event, lookups)
    const paidOn = lookupLabel('paid_on', next.paid_on, event, lookups)
    return `Recorded a rent payment of ${amount} from ${tenancy} dated ${paidOn}.`
  }
  if (event.entity_table === 'requisitions' && event.action === 'UPDATE') {
    const status = changes.find(change => change.key === 'status')
    if (status) {
      const requestCode = String(next.req_code ?? oldData.req_code ?? event.entity_label?.split(' - ')[0] ?? 'request')
      return `Changed request ${requestCode} status from ${status.oldValue} to ${status.newValue}.`
    }
  }
  if (event.entity_table === 'profiles' && event.action === 'UPDATE') {
    const role = changes.find(change => change.key === 'role')
    if (role) {
      const name = String(next.full_name ?? oldData.full_name ?? event.entity_label ?? 'User')
      return `Changed ${name}'s role from ${role.oldValue} to ${role.newValue}.`
    }
  }
  return null
}

export function formatAuditEvent(event: AppAuditEvent, lookups: AppAuditLookups): FormattedAuditEvent {
  const area = auditAreaLabel(event.entity_table)
  const row = event.new_data ?? event.old_data ?? {}
  const target = rowTarget(event, row, lookups)
  const estate = event.estate_name
  const whereTarget = estate && !target.includes(estate)
    ? `${estate} - ${target}`
    : target
  const where = whereTarget === 'Unlabelled record' ? area : `${area} · ${whereTarget}`
  const action = event.action === 'INSERT' ? 'Created' : event.action === 'UPDATE' ? 'Changed' : 'Deleted'
  const changes = dataChanges(event, lookups)
  const special = specificSentence(event, changes, row, lookups)
  let sentence = special ?? ''

  if (!sentence && event.action === 'INSERT') {
    const keys = KEY_FIELDS[event.entity_table] ?? changes.slice(0, 3).map(change => change.key)
    const summary = keys
      .map(key => changes.find(change => change.key === key))
      .filter((change): change is AuditChange => !!change)
      .slice(0, 3)
      .map(change => `${change.label}: ${change.newValue}`)
    sentence = `Created ${area.toLocaleLowerCase()} ${target}${summary.length ? ` (${summary.join('; ')})` : ''}.`
  } else if (!sentence && event.action === 'UPDATE') {
    const changedLabels = changes.map(change => change.label)
    sentence = changedLabels.length
      ? `Changed ${changedLabels.join(', ')} for ${target}.`
      : `Changed ${area.toLocaleLowerCase()} ${target}.`
  } else if (!sentence) {
    sentence = `Deleted ${area.toLocaleLowerCase()} ${target}.`
  }

  return {
    event,
    area,
    where,
    actor: auditActorName(event),
    action,
    sentence,
    changes,
  }
}

export function groupAuditEvents(
  events: AppAuditEvent[],
  lookups: AppAuditLookups,
  groupBulkEvents: boolean,
): AuditDisplayGroup[] {
  const formatted = events.map(event => formatAuditEvent(event, lookups))
  if (!groupBulkEvents) {
    return formatted.map(item => ({
      events: [item],
      event: item.event,
      area: item.area,
      where: item.where,
      actor: item.actor,
      action: item.action,
      sentence: item.sentence,
    }))
  }

  const groups: FormattedAuditEvent[][] = []
  for (const item of formatted) {
    const currentGroup = groups[groups.length - 1]
    const previous = currentGroup?.[currentGroup.length - 1]
    const withinWindow = previous
      ? Math.abs(new Date(previous.event.created_at).getTime() - new Date(item.event.created_at).getTime()) <= 120_000
      : false
    if (
      previous &&
      previous.event.actor_id === item.event.actor_id &&
      previous.event.entity_table === item.event.entity_table &&
      previous.event.action === item.event.action &&
      withinWindow
    ) {
      currentGroup.push(item)
    } else {
      groups.push([item])
    }
  }

  return groups.map(items => {
    const first = items[0]
    const actor = first.event.actor_id === null ? 'System' : first.actor
    const sentence = items.length > 1
      ? `${actor} ${first.action.toLocaleLowerCase()} ${items.length} ${auditPluralLabel(first.event.entity_table)}.`
      : first.sentence
    return {
      events: items,
      event: first.event,
      area: first.area,
      where: items.length > 1 ? `${first.area} · ${items.length} records` : first.where,
      actor: first.actor,
      action: first.action,
      sentence,
    }
  })
}
