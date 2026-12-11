import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useOccupancyOnboardingPage, useUpdateOccupancyOnboarding } from '@/hooks/useOccupancy'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Textarea } from '@/components/ui/Input'
import { fmtDate } from '@/lib/utils'
import type { OccupancyOnboardingInput } from '@/types'
import { EmptyState, ListLoading, OccupancyError, Pagination } from './shared'

type OnboardingDraft = Omit<OccupancyOnboardingInput, 'tenancy_id'>

export function OnboardingTab() {
  const [page, setPage] = useState(1)
  const [drafts, setDrafts] = useState<Record<string, OnboardingDraft>>({})
  const { data, isLoading, error } = useOccupancyOnboardingPage(page)
  const mutation = useUpdateOccupancyOnboarding()

  useEffect(() => {
    if (!data) return
    setDrafts(current => {
      const next = { ...current }
      for (const row of data.rows) {
        next[row.tenancy_id] ??= {
          handover_form_status: row.handover_form_status,
          initial_feedback: row.initial_feedback,
          followup_feedback: row.followup_feedback,
        }
      }
      return next
    })
  }, [data])

  function setField(
    id: string,
    field: keyof OnboardingDraft,
    value: string
  ) {
    setDrafts(current => ({
      ...current,
      [id]: { ...current[id], [field]: value || null },
    }))
  }

  return (
    <div className="space-y-4">
      <OccupancyError error={error}/>
      <OccupancyError error={mutation.error}/>
      <Card>
        {isLoading ? <ListLoading/> : !data?.rows.length ? (
          <EmptyState>No move-ins have been recorded yet.</EmptyState>
        ) : (
          <>
            <ScrollTable stickyColumns={2}>
              <table className="w-full min-w-[1150px] text-sm">
                <thead>
                  <tr className="bg-navy-600 text-white">
                    {['Move-in', 'Estate / unit', 'Tenant', 'Hand-over form', 'Initial feedback', 'Follow-up feedback', ''].map(header => (
                      <th key={header} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row, index) => {
                    const draft = drafts[row.tenancy_id] ?? {
                      handover_form_status: row.handover_form_status,
                      initial_feedback: row.initial_feedback,
                      followup_feedback: row.followup_feedback,
                    }
                    return (
                      <tr key={row.tenancy_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="whitespace-nowrap px-3 py-3">{fmtDate(row.move_in_date)}</td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-gray-800">{row.estate_name}</div>
                          <div className="text-xs text-gray-500">{row.unit_label}</div>
                        </td>
                        <td className="px-3 py-3">{row.tenant_name}</td>
                        <td className="px-3 py-3">
                          <Input
                            aria-label={`Hand-over form status for ${row.tenant_name}`}
                            value={draft.handover_form_status ?? ''}
                            onChange={event => setField(row.tenancy_id, 'handover_form_status', event.target.value)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Textarea
                            aria-label={`Initial feedback for ${row.tenant_name}`}
                            rows={2}
                            value={draft.initial_feedback ?? ''}
                            onChange={event => setField(row.tenancy_id, 'initial_feedback', event.target.value)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Textarea
                            aria-label={`Follow-up feedback for ${row.tenant_name}`}
                            rows={2}
                            value={draft.followup_feedback ?? ''}
                            onChange={event => setField(row.tenancy_id, 'followup_feedback', event.target.value)}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => mutation.mutate({
                              tenancy_id: row.tenancy_id,
                              ...draft,
                            })}
                            disabled={mutation.isPending}
                          >
                            <Check size={14}/> Save
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </ScrollTable>
            <Pagination page={page} count={data.count} onChange={setPage}/>
          </>
        )}
      </Card>
    </div>
  )
}
