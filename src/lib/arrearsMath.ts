import type { ArrearsColour, ArrearsTenant } from '@/types'
import { fmtCurrency } from './utils'

export type ArrearsMathRow = Pick<
  ArrearsTenant,
  | 'balance'
  | 'monthly_rent'
  | 'latest_due_month'
  | 'opening_set'
> & {
  move_in_date?: ArrearsTenant['move_in_date']
  current_status?: ArrearsColour | 'not_set'
}

export function monthDifference(fromMonth: string, toMonth: string): number {
  const [fromYear, fromNumber] = fromMonth.slice(0, 7).split('-').map(Number)
  const [toYear, toNumber] = toMonth.slice(0, 7).split('-').map(Number)
  return (toYear - fromYear) * 12 + toNumber - fromNumber
}

export function monthsBehind(balance: number, monthlyRent: number): number {
  return monthlyRent === 0 ? 0 : Math.ceil(balance / monthlyRent)
}

export function paidTillMonth(latestDueMonth: string, behind: number): string {
  const [year, month] = latestDueMonth.slice(0, 7).split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1 - behind, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`
}

export function partialPaidAmount(balance: number, behind: number, monthlyRent: number): number {
  return balance > 0 ? behind * monthlyRent - balance : 0
}

export function partialAdvanceAmount(balance: number, behind: number, monthlyRent: number): number {
  return balance < 0 ? -balance - (-behind) * monthlyRent : 0
}

export function aheadMonths(behind: number): number {
  return Math.max(-behind, 0)
}

export function arrearsStatus(row: ArrearsMathRow): ArrearsColour | 'not_set' {
  if (!row.opening_set) {
    if (row.move_in_date !== undefined) {
      if (!row.move_in_date || row.move_in_date < '2027-01-01') return 'not_set'
    } else if (!row.current_status || row.current_status === 'not_set') {
      return 'not_set'
    }
  }
  const behind = monthsBehind(row.balance, row.monthly_rent)
  if (behind >= 3) return 'red'
  if (behind === 1 || behind === 2) return 'amber'
  if (row.balance === 0) return 'green'
  if (row.balance < 0) return 'blue'
  return 'amber'
}

export function requiredAmountFor(
  targetPaidTillMonth: string,
  row: Pick<ArrearsTenant, 'balance' | 'latest_due_month' | 'monthly_rent'>
): number {
  return row.balance -
    monthDifference(targetPaidTillMonth, row.latest_due_month) * row.monthly_rent
}

export function monthLabel(value: string): string {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, 1))
    .toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

export function nextMonth(value: string): string {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  const date = new Date(Date.UTC(year, month, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`
}

export function arrearsStatusTextForValues(
  status: ArrearsColour | 'not_set',
  behind: number,
  monthlyRent: number,
  paidTill: string,
  partialPaid: number,
  partialAdvance: number,
  ahead: number
): string {
  if (status === 'not_set') return 'Not set'
  if (partialPaid > 0) {
    return `Partial for ${monthLabel(nextMonth(paidTill))}: ${fmtCurrency(partialPaid)} of ${fmtCurrency(monthlyRent)} paid`
  }
  if (status === 'red' || status === 'amber') {
    return `Owes ${behind} month${behind === 1 ? '' : 's'}`
  }
  if (status === 'green') return 'Up to date'
  if (ahead === 0 && partialAdvance > 0) {
    return `Partial advance toward ${monthLabel(nextMonth(paidTill))}: ${fmtCurrency(partialAdvance)}`
  }
  const aheadLabel = `Paid ahead ${ahead} month${ahead === 1 ? '' : 's'}`
  return partialAdvance > 0
    ? `${aheadLabel} + partial advance for ${monthLabel(nextMonth(paidTill))}`
    : aheadLabel
}

export function arrearsStatusText(tenant: ArrearsTenant): string {
  return arrearsStatusTextForValues(
    tenant.status,
    tenant.months_behind,
    tenant.monthly_rent,
    tenant.paid_till_month,
    tenant.partial_paid_amount,
    tenant.partial_advance_amount,
    tenant.ahead_months
  )
}

export function calculateArrearsMath(row: ArrearsMathRow) {
  const behind = monthsBehind(row.balance, row.monthly_rent)
  const paidTill = paidTillMonth(row.latest_due_month, behind)
  return {
    months_behind: behind,
    paid_till_month: paidTill,
    partial_for_month: nextMonth(paidTill),
    partial_paid_amount: partialPaidAmount(row.balance, behind, row.monthly_rent),
    partial_advance_amount: partialAdvanceAmount(row.balance, behind, row.monthly_rent),
    ahead_months: aheadMonths(behind),
    status: arrearsStatus(row),
  }
}
