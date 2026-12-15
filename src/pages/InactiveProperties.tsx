import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { PageLoader } from '@/components/ui/Spinner'
import { getInactiveEstatesSummary, reactivateEstate } from '@/lib/api'
import { fmtCurrency, fmtDateTime } from '@/lib/utils'

export function InactiveProperties() {
  const queryClient = useQueryClient()
  const estatesQuery = useQuery({
    queryKey: ['inactive-estates-summary'],
    queryFn: getInactiveEstatesSummary,
  })
  const reactivateMutation = useMutation({
    mutationFn: reactivateEstate,
    onSuccess: async () => {
      queryClient.removeQueries({ type: 'inactive' })
      await queryClient.invalidateQueries({ type: 'active' })
    },
  })

  const estates = estatesQuery.data ?? []

  return (
    <div className="mx-auto max-w-7xl p-6">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Inactive properties</h1>
        <p className="mt-1 text-sm text-gray-500">
          Inactive properties are hidden throughout the system. Their records remain intact and return when reactivated.
        </p>
      </div>

      {reactivateMutation.error && (
        <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not reactivate this property: {reactivateMutation.error.message}
        </p>
      )}

      {estatesQuery.isLoading ? <PageLoader/> : estatesQuery.error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Could not load inactive properties: {estatesQuery.error.message}
        </p>
      ) : estates.length === 0 ? (
        <Card>
          <p className="p-8 text-center text-sm text-gray-500">There are no inactive properties.</p>
        </Card>
      ) : (
        <Card>
          <ScrollTable>
            <table className="w-full min-w-[1050px] text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Property', 'Units', 'Occupied tenants', 'Tenants owing', 'Total arrears', 'Deactivated', 'Deactivated by', 'Reason', ''].map(heading => (
                    <th key={heading} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {estates.map(estate => (
                  <tr key={estate.estate_id} className="border-t border-gray-100 align-top">
                    <td className="px-4 py-3 font-medium text-gray-900">{estate.estate_name}</td>
                    <td className="px-4 py-3">{estate.units}</td>
                    <td className="px-4 py-3">{estate.occupied_tenants}</td>
                    <td className="px-4 py-3">{estate.tenants_owing}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{fmtCurrency(estate.total_arrears)}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{fmtDateTime(estate.deactivated_at)}</td>
                    <td className="px-4 py-3">{estate.deactivated_by_name ?? '—'}</td>
                    <td className="max-w-xs whitespace-pre-wrap px-4 py-3 text-gray-600">{estate.deactivation_reason ?? '—'}</td>
                    <td className="px-4 py-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={reactivateMutation.isPending}
                        onClick={() => reactivateMutation.mutate(estate.estate_id)}
                      >
                        Reactivate
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </Card>
      )}
    </div>
  )
}
