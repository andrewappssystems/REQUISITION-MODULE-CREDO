import type { ReactNode } from 'react'
import { AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { fmtCurrency } from '@/lib/utils'
import { monthLabel } from '@/lib/arrearsMath'
import type { ArrearsColour } from '@/types'

export const ARREARS_PAGE_SIZE = 25

export function ArrearsError({ error }: { error: unknown }) {
  if (!error) return null
  const message = error instanceof Error ? error.message : String(error)
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      <AlertCircle size={16} className="mt-0.5 shrink-0"/>
      <span>{message}</span>
    </div>
  )
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="p-6 text-center text-sm text-gray-500">{children}</p>
}

export function Pagination({
  page, count, onChange,
}: {
  page: number
  count: number
  onChange: (page: number) => void
}) {
  const pageCount = Math.max(1, Math.ceil(count / ARREARS_PAGE_SIZE))
  if (count <= ARREARS_PAGE_SIZE) return null
  return (
    <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
      <Button variant="secondary" size="sm" onClick={() => onChange(page - 1)} disabled={page <= 1}>
        Previous
      </Button>
      <span className="text-sm text-gray-500">Page {page} of {pageCount}</span>
      <Button variant="secondary" size="sm" onClick={() => onChange(page + 1)} disabled={page >= pageCount}>
        Next
      </Button>
    </div>
  )
}

export function StatusColour({
  colour, label,
}: {
  colour: ArrearsColour | 'not_set'
  label?: string
}) {
  const styles: Record<ArrearsColour | 'not_set', string> = {
    red: 'border-red-200 bg-red-50 text-red-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    green: 'border-green-200 bg-green-50 text-green-800',
    blue: 'border-blue-200 bg-blue-50 text-blue-800',
    not_set: 'border-gray-300 bg-gray-100 text-gray-700',
  }
  const labels: Record<ArrearsColour | 'not_set', string> = {
    red: '3+ months behind',
    amber: '1–2 months behind',
    green: 'Up to date',
    blue: 'Paid ahead',
    not_set: 'Not set',
  }
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs ${styles[colour]}`}>
      {label ?? labels[colour]}
    </span>
  )
}

export function PaidTill({ date }: { date: string }) {
  return (
    <time dateTime={date} className="whitespace-nowrap">
      {monthLabel(date)}
    </time>
  )
}

export function todayString() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function Money({ value, className = '' }: { value: number; className?: string }) {
  return <span className={className}>{fmtCurrency(value)}</span>
}
