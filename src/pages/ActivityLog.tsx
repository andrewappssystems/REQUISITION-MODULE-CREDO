import { useQuery } from '@tanstack/react-query'
import { getAppAuditEvents } from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtDateTime } from '@/lib/utils'
import type { AppAuditEvent } from '@/types'

function describeChanges(event: AppAuditEvent) {
  const oldData = event.old_data
  const newData = event.new_data
  const data = newData ?? oldData
  if (!data) return 'No change details'

  const ignored = new Set(['id', 'created_at', 'updated_at'])
  const changed = Object.keys(data).filter(key =>
    !ignored.has(key) && (!oldData || oldData[key] !== newData?.[key])
  )
  if (changed.length === 0) return 'Record created or removed'
  return changed.map(key => {
    const value = newData?.[key]
    const label = key.replace(/_/g, ' ')
    const display = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : value == null ? '—' : JSON.stringify(value)
    return `${label}: ${display}`
  }).join(' · ')
}

export function ActivityLog() {
  const { data: events, isLoading, error } = useQuery({
    queryKey: ['activity-log'],
    queryFn: getAppAuditEvents,
  })

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Activity Log</h1>
        <p className="mt-1 text-sm text-gray-500">Recent changes made by users across the system</p>
      </div>
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error instanceof Error ? error.message : 'Could not load the activity log.'}
        </div>
      )}
      {isLoading ? <PageLoader/> : (
        <Card>
          <ScrollTable>
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Time', 'User', 'Action', 'Area', 'Details'].map(label => (
                    <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(events ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="py-12 text-center text-gray-400">No activity recorded yet.</td></tr>
                ) : (events ?? []).map((event, index) => (
                  <tr key={event.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-500">{fmtDateTime(event.created_at)}</td>
                    <td className="px-4 py-3 font-medium">{event.actor_name}</td>
                    <td className="px-4 py-3">{event.action.toLowerCase()}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {event.entity_table.replace(/_/g, ' ')}
                      {event.entity_id ? <span className="ml-1 font-mono text-xs text-gray-400">{event.entity_id.slice(0, 8)}</span> : null}
                    </td>
                    <td className="max-w-xl px-4 py-3 text-gray-500">{describeChanges(event)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          {(events?.length ?? 0) > 0 && (
            <p className="border-t border-gray-100 px-4 py-3 text-xs text-gray-400">
              Showing up to the latest 500 events.
            </p>
          )}
        </Card>
      )}
    </div>
  )
}
