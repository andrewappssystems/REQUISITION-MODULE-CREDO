import { type ClassValue, clsx } from 'clsx'

// Tailwind class merger (lightweight — no need for full clsx package)
export function cn(...inputs: ClassValue[]) {
  return inputs.filter(Boolean).join(' ')
}

// Format UGX currency
export function fmtCurrency(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—'
  return 'UGX ' + Number(n).toLocaleString('en-UG')
}

// Format date as "16 Aug 2026"
export function fmtDate(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric'
  })
}

// Format datetime as "16 Aug 2026, 14:30"
export function fmtDateTime(d: string | null | undefined): string {
  if (!d) return '—'
  return new Date(d).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  })
}

// Generate REQ code client-side (server function used on actual save)
export function genReqCode(count: number): string {
  const now  = new Date()
  const year = now.getFullYear()
  const week = getISOWeek(now)
  return `REQ-${year}-W${week}-${String(count + 1).padStart(3, '0')}`
}

export function getISOWeek(date: Date): number {
  const tmp = new Date(date.getTime())
  tmp.setHours(0, 0, 0, 0)
  tmp.setDate(tmp.getDate() + 3 - ((tmp.getDay() + 6) % 7))
  const week1 = new Date(tmp.getFullYear(), 0, 4)
  return 1 + Math.round(
    ((tmp.getTime() - week1.getTime()) / 86400000 -
     3 + ((week1.getDay() + 6) % 7)) / 7
  )
}

export function getWeekLabel(date: Date): string {
  const monday = new Date(date)
  const day    = monday.getDay()
  const diff   = day === 0 ? -6 : 1 - day
  monday.setDate(monday.getDate() + diff)
  return 'Week of ' + monday.toLocaleDateString('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric'
  })
}

// Status badge colour classes
export const STATUS_CLASSES: Record<string, string> = {
  'Pending':        'bg-amber-50  text-amber-800  border-amber-200',
  'Approved':       'bg-blue-50   text-blue-800   border-blue-200',
  'Paid':           'bg-green-50  text-green-800  border-green-200',
  'Carried Forward':'bg-gray-100  text-gray-700   border-gray-200',
  'Rejected':       'bg-red-50    text-red-800    border-red-200',
}

export const PRIORITY_CLASSES: Record<string, string> = {
  'High':   'text-red-700   font-semibold',
  'Medium': 'text-amber-700',
  'Low':    'text-green-700',
}
