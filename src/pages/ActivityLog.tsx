import { useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import {
  getAppAuditEvents, getAppAuditEventsForPdf, getAppAuditLookups, getProfiles,
} from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { FormField, Input, Label, Select } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import {
  AUDIT_AREAS, auditActorName, formatAuditDateTime, groupAuditEvents,
} from '@/lib/auditFormat'
import type { AppAuditEvent, AppAuditFilters, AppAuditLookups } from '@/types'

const PAGE_SIZE = 50
const EMPTY_LOOKUPS: AppAuditLookups = { byField: {}, tenancyParts: {} }

function kampalaDate(date: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Kampala',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function defaultRange() {
  const to = kampalaDate(new Date())
  const from = new Date(`${to}T12:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 29)
  return { from: from.toISOString().slice(0, 10), to }
}

function errorText(error: unknown) {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  return 'Could not load the activity log. Please try again.'
}

function EventDetails({ event }: { event: ReturnType<typeof groupAuditEvents>[number]['events'][number] }) {
  return (
    <div className="space-y-2 border-t border-gray-100 pt-2">
      <p className="text-xs font-medium text-gray-500">
        {formatAuditDateTime(event.event.created_at)} · {event.area} · {event.where}
      </p>
      {event.changes.length ? (
        <ul className="space-y-1">
          {event.changes.map(change => (
            <li key={change.key} className="text-xs text-gray-600">
              <span className="font-medium text-gray-800">{change.label}:</span>{' '}
              {change.oldValue} <span aria-label="changed to">-&gt;</span> {change.newValue}
            </li>
          ))}
        </ul>
      ) : <p className="text-xs text-gray-500">No field details were recorded.</p>}
    </div>
  )
}

export function ActivityLog() {
  const { profile } = useAuth()
  const initialRange = useMemo(defaultRange, [])
  const [from, setFrom] = useState(initialRange.from)
  const [to, setTo] = useState(initialRange.to)
  const [user, setUser] = useState('')
  const [area, setArea] = useState('')
  const [action, setAction] = useState<AppAuditEvent['action'] | ''>('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [groupBulk, setGroupBulk] = useState(true)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfError, setPdfError] = useState<unknown>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters: AppAuditFilters = useMemo(() => ({
    from, to, user, area, action, search: debouncedSearch,
  }), [from, to, user, area, action, debouncedSearch])
  const validRange = !!from && !!to && from <= to
  const eventsQuery = useQuery({
    queryKey: ['activity-log', filters, page],
    queryFn: () => getAppAuditEvents(filters, page, PAGE_SIZE),
    enabled: validRange,
  })
  const eventRows = eventsQuery.data?.rows ?? []
  const lookupsQuery = useQuery({
    queryKey: ['activity-log-lookups', eventRows.map(event => event.id)],
    queryFn: () => getAppAuditLookups(eventRows),
    enabled: eventRows.length > 0,
  })
  const profilesQuery = useQuery({
    queryKey: ['activity-log-users'],
    queryFn: getProfiles,
  })
  const lookups = lookupsQuery.data ?? EMPTY_LOOKUPS
  const displayGroups = useMemo(
    () => groupAuditEvents(eventRows, lookups, groupBulk),
    [eventRows, lookups, groupBulk],
  )
  const totalCount = eventsQuery.data?.count ?? 0
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  function resetPage(update: () => void) {
    update()
    setPage(1)
  }

  async function downloadPdf() {
    setPdfLoading(true)
    setPdfError(null)
    try {
      const exportFilters = { ...filters, search: search.trim() }
      const result = await getAppAuditEventsForPdf(exportFilters)
      const resolved = await getAppAuditLookups(result.rows)
      const groups = groupAuditEvents(result.rows, resolved, groupBulk)
      const { generateActivityPDF } = await import('@/lib/pdfActivity')
      const userLabel = user === 'system'
        ? 'System'
        : user
          ? profilesQuery.data?.find(item => item.id === user)?.full_name ?? 'Selected user'
          : 'All users'
      const areaLabel = AUDIT_AREAS.find(item => item.table === area)?.label ?? (area ? area : 'All areas')
      const actionLabel = action === 'INSERT'
        ? 'Created'
        : action === 'UPDATE'
          ? 'Changed'
          : action === 'DELETE'
            ? 'Deleted'
            : 'All actions'
      await generateActivityPDF(groups, {
        filters: exportFilters,
        userLabel,
        areaLabel,
        actionLabel,
        generatedBy: profile?.full_name ?? 'Manager',
        totalCount: result.count,
        showingLatest: result.count > result.rows.length,
        groupBulk,
      })
    } catch (error) {
      setPdfError(error)
    } finally {
      setPdfLoading(false)
    }
  }

  const loadError = eventsQuery.error ?? lookupsQuery.error

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Activity Log</h1>
          <p className="mt-1 text-sm text-gray-500">
            A clear record of who changed what and when across the system.
          </p>
        </div>
        <Button type="button" variant="secondary" onClick={() => void downloadPdf()} disabled={pdfLoading || !validRange}>
          <Download size={16}/>
          {pdfLoading ? 'Preparing PDF…' : 'Download PDF'}
        </Button>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <FormField>
            <Label htmlFor="activity-from">Date from</Label>
            <Input id="activity-from" type="date" value={from} onChange={event => resetPage(() => setFrom(event.target.value))}/>
          </FormField>
          <FormField>
            <Label htmlFor="activity-to">Date to</Label>
            <Input id="activity-to" type="date" value={to} onChange={event => resetPage(() => setTo(event.target.value))}/>
          </FormField>
          <FormField>
            <Label htmlFor="activity-user">User</Label>
            <Select id="activity-user" value={user} onChange={event => resetPage(() => setUser(event.target.value))}>
              <option value="">All users</option>
              <option value="system">System (data import or automated task)</option>
              {(profilesQuery.data ?? []).map(item => (
                <option key={item.id} value={item.id}>{item.full_name}</option>
              ))}
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="activity-area">Area</Label>
            <Select id="activity-area" value={area} onChange={event => resetPage(() => setArea(event.target.value))}>
              <option value="">All areas</option>
              {AUDIT_AREAS.map(item => <option key={item.table} value={item.table}>{item.label}</option>)}
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="activity-action">Action</Label>
            <Select
              id="activity-action"
              value={action}
              onChange={event => resetPage(() => setAction(event.target.value as AppAuditEvent['action'] | ''))}
            >
              <option value="">All actions</option>
              <option value="INSERT">Created</option>
              <option value="UPDATE">Changed</option>
              <option value="DELETE">Deleted</option>
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="activity-search">Record name</Label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <Input
                id="activity-search"
                className="pl-9"
                value={search}
                onChange={event => resetPage(() => setSearch(event.target.value))}
                placeholder="Search record name"
              />
            </div>
          </FormField>
        </div>
        {from && to && from > to && (
          <p role="alert" className="mt-3 text-sm text-red-700">The start date must be on or before the end date.</p>
        )}
        {profilesQuery.error && <p role="alert" className="mt-3 text-sm text-red-700">{errorText(profilesQuery.error)}</p>}
      </Card>

      {pdfError !== null && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorText(pdfError)}
        </div>
      )}
      {loadError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {errorText(loadError)}
        </div>
      )}

      {validRange && (eventsQuery.isLoading || lookupsQuery.isLoading) ? <PageLoader/> : validRange && !loadError && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-4 py-3">
            <p className="text-sm text-gray-600">
              {totalCount.toLocaleString()} matching event{totalCount === 1 ? '' : 's'}
              {totalCount > 0 && (
                <span className="ml-1 text-gray-400">
                  · Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalCount)}
                </span>
              )}
            </p>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={groupBulk}
                onChange={event => setGroupBulk(event.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-navy-600"
              />
              Group bulk events
            </label>
          </div>
          <ScrollTable stickyColumns={1}>
            <table className="w-full min-w-[1050px] text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Date and time', 'User', 'Action', 'Where', 'What changed'].map(label => (
                    <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!totalCount ? (
                  <tr><td colSpan={5} className="py-12 text-center text-gray-400">No activity matches these filters.</td></tr>
                ) : displayGroups.map((group, index) => (
                  <tr key={`${group.event.id}-${index}`} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="whitespace-nowrap px-4 py-3 text-gray-600">
                      {formatAuditDateTime(group.event.created_at)}
                      {group.events.length > 1 && <span className="ml-1 text-xs text-gray-400">({group.events.length})</span>}
                    </td>
                    <td className="px-4 py-3 font-medium text-gray-800">{auditActorName(group.event)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{group.action}</td>
                    <td className="px-4 py-3">{group.where}</td>
                    <td className="min-w-[420px] px-4 py-3 text-gray-600">
                      <p>{group.sentence}</p>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs font-medium text-navy-700 hover:underline">
                          {group.events.length > 1 ? `View ${group.events.length} event details` : 'View field details'}
                        </summary>
                        <div className="mt-2 space-y-3">
                          {group.events.map(item => (
                            <EventDetails key={item.event.id} event={item}/>
                          ))}
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          {totalCount > 0 && (
            <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage(current => Math.max(1, current - 1))}
              >
                Previous
              </Button>
              <span className="text-sm text-gray-500">Page {page} of {pageCount}</span>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= pageCount}
                onClick={() => setPage(current => Math.min(pageCount, current + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
