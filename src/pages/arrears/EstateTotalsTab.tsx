import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Input, Label, FormField } from '@/components/ui/Input'
import { getEstateCollectedByEstate } from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import { ArrearsError, EmptyState } from './shared'
import { useState } from 'react'

function monthStart() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
}

function monthEnd() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()).padStart(2, '0')}`
}

export function EstateTotalsTab() {
  const [from, setFrom] = useState(monthStart)
  const [to, setTo] = useState(monthEnd)
  const totals = useQuery({
    queryKey: ['arrears', 'estate-totals', from, to],
    queryFn: () => getEstateCollectedByEstate(from, to),
    enabled: !!from && !!to && from <= to,
  })

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-2 sm:max-w-xl">
          <FormField>
            <Label required htmlFor="estate-totals-from">From</Label>
            <Input id="estate-totals-from" type="date" value={from} onChange={event => setFrom(event.target.value)} required/>
          </FormField>
          <FormField>
            <Label required htmlFor="estate-totals-to">To</Label>
            <Input id="estate-totals-to" type="date" value={to} onChange={event => setTo(event.target.value)} required/>
          </FormField>
        </CardBody>
      </Card>
      {from && to && from > to && <ArrearsError error={new Error('The end date must be on or after the start date.')}/>}
      <Card>
        <ArrearsError error={totals.error}/>
        {!from || !to ? <EmptyState>Select both dates to view estate totals.</EmptyState>
          : from > to ? <EmptyState>Choose a valid date range to view estate totals.</EmptyState>
            : totals.isLoading ? <p className="p-8 text-center text-sm text-gray-500">Loading estate reconciliation…</p> : !totals.data?.length ? (
          <EmptyState>No estate totals are available for this period.</EmptyState>
        ) : (
          <CardBody className="p-0">
            <ScrollTable>
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="bg-navy-600 text-white">
                {['Estate', 'Lump sums', 'Tenant payments', 'Total collected', 'Difference'].map(label => (
                  <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                ))}
              </tr></thead>
              <tbody>
                {totals.data.map(row => (
                  <tr key={row.estate_id} className="border-t border-gray-100 even:bg-gray-50">
                    <td className="px-4 py-3 font-medium">
                      <Link to="/revenue" className="text-navy-700 hover:underline">{row.estate_name}</Link>
                    </td>
                    <td className="px-4 py-3">{fmtCurrency(row.lump_sum_amount)}</td>
                    <td className="px-4 py-3">{fmtCurrency(row.tenant_payment_amount)}</td>
                    <td className="px-4 py-3 font-medium">{fmtCurrency(row.collected_amount)}</td>
                    <td className={`px-4 py-3 font-semibold ${row.tenant_payment_amount - row.lump_sum_amount < 0 ? 'text-red-700' : row.tenant_payment_amount - row.lump_sum_amount > 0 ? 'text-green-700' : 'text-gray-700'}`}>
                      {fmtCurrency(row.tenant_payment_amount - row.lump_sum_amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </ScrollTable>
          </CardBody>
        )}
      </Card>
      <p className="text-xs text-gray-500">Collected amounts follow the configured lump-sum end date. Historical entries are retained.</p>
    </div>
  )
}
