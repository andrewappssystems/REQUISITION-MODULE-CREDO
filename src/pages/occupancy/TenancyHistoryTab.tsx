import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { OccupancyTenancyHistoryRecord } from '@/types'
import { useOccupancyTenancyHistoryPage } from '@/hooks/useOccupancy'
import { EmptyState, ListLoading, OccupancyError, Pagination } from './shared'
import { EditMoveOutDateModal } from './TenantActions'

export function TenancyHistoryTab() {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<OccupancyTenancyHistoryRecord | null>(null)
  const { data, isLoading, error } = useOccupancyTenancyHistoryPage(page)

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600">
        Review former tenancies and correct move-out dates. Changes update occupancy records only.
      </p>
      <OccupancyError error={error}/>
      {isLoading ? <ListLoading/> : !data?.rows.length ? (
        <EmptyState>No former tenancies have been recorded.</EmptyState>
      ) : (
        <>
          <ScrollTable stickyColumns={2} className="rounded-lg border border-gray-200">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="bg-navy-600 text-white">
                {['Estate', 'Unit', 'Tenant', 'Phone', 'Monthly rent', 'Move-in date', 'Move-out date', ''].map(label => (
                  <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((tenancy, index) => (
                <tr
                  key={tenancy.tenancy_id}
                  className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                >
                  <td className="px-3 py-3 font-medium text-gray-800">{tenancy.estate_name}</td>
                  <td className="px-3 py-3">{tenancy.unit_label}</td>
                  <td className="px-3 py-3">{tenancy.tenant_name}</td>
                  <td className="px-3 py-3 text-gray-600">{tenancy.phone ?? '—'}</td>
                  <td className="whitespace-nowrap px-3 py-3">{fmtCurrency(tenancy.monthly_rent)}</td>
                  <td className="whitespace-nowrap px-3 py-3">{fmtDate(tenancy.move_in_date)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-medium">{fmtDate(tenancy.move_out_date)}</td>
                  <td className="px-3 py-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => setSelected(tenancy)}
                    >
                      Edit date
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </ScrollTable>
          <Pagination page={page} count={data.count} onChange={setPage}/>
        </>
      )}
      {selected && (
        <EditMoveOutDateModal
          tenancyId={selected.tenancy_id}
          tenantName={selected.tenant_name}
          unitLabel={selected.unit_label}
          moveInDate={selected.move_in_date}
          moveOutDate={selected.move_out_date}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}
