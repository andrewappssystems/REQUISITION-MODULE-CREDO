import { useMemo, useState } from 'react'
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { Download, RefreshCw } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getPeriodMarkupRequests, getPeriodReport, getPeriodSummary } from '@/lib/api'
import { useEstates } from '@/hooks/useEstates'
import { useCanViewArrears } from '@/context/AuthContext'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Label, Select, FormField } from '@/components/ui/Input'
import { StatusBadge, PriorityBadge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type {
  MarkupAggregateRow, PeriodMarkupAnalysis, PeriodMarkupRequest, PeriodSummaryRow, ReportEstate,
} from '@/types'

function localDate(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
function today() { return localDate(new Date()) }
function startOfMonth() {
  const d = new Date(); d.setDate(1); return localDate(d)
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = error.message
    if (typeof message === 'string') return message
  }
  return 'Could not load the report. Check your connection and try again.'
}

function formatPercent(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`
}

function monthParts(timestamp: string) {
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = date.getMonth()
  return {
    key: `${year}-${String(month + 1).padStart(2, '0')}`,
    label: new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric' })
      .format(new Date(year, month, 1)),
  }
}

function aggregateMarkupRows(
  requests: PeriodMarkupRequest[],
  getGroup: (request: PeriodMarkupRequest) => { key: string; label: string },
  sortAlphabetically = true,
): MarkupAggregateRow[] {
  const groups = new Map<string, {
    label: string
    charged: number
    vendor_cost: number
    markup: number
    count: number
  }>()
  for (const request of requests) {
    const { key, label } = getGroup(request)
    let group = groups.get(key)
    if (!group) {
      group = { label, charged: 0, vendor_cost: 0, markup: 0, count: 0 }
      groups.set(key, group)
    }
    group.charged += request.subtotal
    group.count += 1
    if (request.vendor_cost > 0) {
      group.vendor_cost += request.vendor_cost
      group.markup += request.markup
    }
  }
  const rows = [...groups.values()].map(group => ({
    ...group,
    markup_percent: group.vendor_cost > 0
      ? group.markup / group.vendor_cost * 100
      : null,
  }))
  return sortAlphabetically ? rows.sort((a, b) => a.label.localeCompare(b.label)) : rows
}

function buildMarkupAnalysis(requests: PeriodMarkupRequest[]): PeriodMarkupAnalysis {
  const withVendorCost = requests.filter(request => request.vendor_cost > 0)
  const totalCharged = requests.reduce((sum, request) => sum + request.subtotal, 0)
  const totalVendorCost = withVendorCost.reduce((sum, request) => sum + request.vendor_cost, 0)
  const totalMarkup = withVendorCost.reduce((sum, request) => sum + request.markup, 0)
  const chargedWithVendorCost = withVendorCost.reduce((sum, request) => sum + request.subtotal, 0)

  return {
    metrics: {
      total_charged: totalCharged,
      total_vendor_cost: totalVendorCost,
      total_markup: totalMarkup,
      markup_percent: totalVendorCost > 0 ? totalMarkup / totalVendorCost * 100 : null,
      margin_percent: chargedWithVendorCost > 0 ? totalMarkup / chargedWithVendorCost * 100 : null,
      requests_without_vendor_cost: requests.length - withVendorCost.length,
    },
    by_estate: aggregateMarkupRows(requests, request => ({
      key: request.estate_id,
      label: request.estate_name,
    })),
    by_category: aggregateMarkupRows(requests, request => {
      const label = request.category_name?.trim() || 'Uncategorized'
      return { key: label.toLocaleLowerCase(), label }
    }),
    by_vendor: aggregateMarkupRows(requests, request => {
      const label = request.vendor_name?.trim() || 'No vendor recorded'
      return { key: label.toLocaleLowerCase(), label }
    }),
    by_month: aggregateMarkupRows(requests, request => monthParts(request.submitted_at), false),
    top_requests: [...withVendorCost]
      .sort((a, b) => b.markup - a.markup || a.req_code.localeCompare(b.req_code))
      .slice(0, 10),
  }
}

function SummaryMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="mt-1 text-xl font-semibold text-gray-900">{value}</p>
      </CardBody>
    </Card>
  )
}

function MarkupGroupTable({ title, rows }: { title: string; rows: MarkupAggregateRow[] }) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      {!rows.length ? (
        <p className="p-6 text-center text-sm text-gray-500">No requests to analyze.</p>
      ) : (
        <ScrollTable stickyColumns={1}>
          <table className="w-full min-w-[790px] text-sm">
            <thead>
              <tr className="bg-navy-600 text-white">
                {[title.replace('By ', ''), 'Charged', 'Vendor cost', 'Markup', 'Markup %', 'Count'].map(label => (
                  <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={`${row.label}-${index}`} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="px-3 py-2.5 font-medium">{row.label}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{fmtCurrency(row.charged)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{fmtCurrency(row.vendor_cost)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{fmtCurrency(row.markup)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right">{formatPercent(row.markup_percent)}</td>
                  <td className="px-3 py-2.5 text-right">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </Card>
  )
}

const REPORT_SECTIONS = [
  { id: 'report', label: 'Report' },
  { id: 'summary', label: 'Summary' },
  { id: 'markup', label: 'Markup analysis' },
] as const

export function ReportView() {
  const [from, setFrom] = useState(startOfMonth())
  const [to,   setTo]   = useState(today())
  const [estateId, setEstateId] = useState('')
  const [run,  setRun]  = useState(true)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const [activeSection, setActiveSection] = useState<'report' | 'summary' | 'markup'>('report')
  const [includeRejected, setIncludeRejected] = useState(false)
  const canViewArrears = useCanViewArrears()
  const { data: estates } = useEstates()
  const selectedEstate = (estates ?? []).find(estate => estate.id === estateId)

  const reportQuery = useQuery({
    queryKey: ['report', from, to],
    queryFn:  () => getPeriodReport(from, to),
    enabled:  run,
  })
  const summaryQuery = useQuery({
    queryKey: ['report-summary', from, to, canViewArrears],
    queryFn: () => getPeriodSummary(from, to, canViewArrears),
    enabled: run,
  })
  const markupQuery = useQuery({
    queryKey: ['report-markup', from, to, includeRejected],
    queryFn: () => getPeriodMarkupRequests(from, to, includeRejected),
    enabled: run,
  })

  const reportData = estateId
    ? (reportQuery.data ?? []).filter(estate => estate.estate_id === estateId)
    : reportQuery.data ?? []
  const summaryData = estateId
    ? (summaryQuery.data ?? []).filter(estate => estate.estate_id === estateId)
    : summaryQuery.data ?? []
  const markupRequests = estateId
    ? (markupQuery.data ?? []).filter(request => request.estate_id === estateId)
    : markupQuery.data ?? []
  const markupAnalysis = useMemo(() => buildMarkupAnalysis(markupRequests), [markupRequests])
  const grandTotal = reportData.reduce((sum, estate) => sum + Number(estate.estate_total), 0)
  const totalRequests = reportData.reduce((sum, estate) => sum + Number(estate.req_count), 0)
  const summaryTotals = summaryData.reduce((totals, estate) => ({
    rentCollected: totals.rentCollected + estate.rent_collected,
    requestsTotal: totals.requestsTotal + estate.requests_total,
    balance: totals.balance + estate.balance,
    arrearsOutstanding: totals.arrearsOutstanding + (estate.arrears_outstanding ?? 0),
  }), { rentCollected: 0, requestsTotal: 0, balance: 0, arrearsOutstanding: 0 })
  const isLoading = reportQuery.isLoading || summaryQuery.isFetching || markupQuery.isFetching

  function handleLoad() {
    if (from > to) {
      setActionError('The start date must be on or before the end date.')
      return
    }
    setActionError('')
    setRun(true)
    void Promise.all([
      reportQuery.refetch(),
      summaryQuery.refetch(),
      markupQuery.refetch(),
    ])
  }

  async function handlePDF() {
    if (!reportData.length) return
    setPdfLoading(true)
    setActionError('')
    try {
      const { generateReportPDF } = await import('@/lib/pdf')
      await generateReportPDF(reportData, from, to, grandTotal, totalRequests, selectedEstate?.name)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not generate the PDF. Please try again.')
    } finally {
      setPdfLoading(false)
    }
  }

  async function handleSummaryPDF() {
    if (!summaryData.length) return
    setPdfLoading(true)
    setActionError('')
    try {
      const { generateSummaryPDF } = await import('@/lib/pdfSummary')
      await generateSummaryPDF(summaryData, from, to, selectedEstate?.name, canViewArrears)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not generate the summary PDF. Please try again.')
    } finally {
      setPdfLoading(false)
    }
  }

  async function handleMarkupPDF() {
    if (!markupRequests.length) return
    setPdfLoading(true)
    setActionError('')
    try {
      const { generateMarkupPDF } = await import('@/lib/pdfMarkup')
      await generateMarkupPDF(markupAnalysis, from, to, selectedEstate?.name, includeRejected)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not generate the markup PDF. Please try again.')
    } finally {
      setPdfLoading(false)
    }
  }

  return (
    <div className="p-6 max-w-full">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Report View</h1>
        <p className="mt-1 text-sm text-gray-500">Period reports, collections and markup analysis</p>
      </div>

      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <FormField>
            <Label htmlFor="from">From</Label>
            <Input id="from" type="date" value={from} onChange={event => setFrom(event.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="to">To</Label>
            <Input id="to" type="date" value={to} onChange={event => setTo(event.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="report-estate">Estate</Label>
            <Select id="report-estate" value={estateId} onChange={event => setEstateId(event.target.value)}>
              <option value="">All estates</option>
              {(estates ?? []).map(estate => (
                <option key={estate.id} value={estate.id}>{estate.name}</option>
              ))}
            </Select>
          </FormField>
          <Button onClick={handleLoad} disabled={isLoading}>
            {isLoading
              ? <><RefreshCw size={15} className="animate-spin"/>Loading…</>
              : <><RefreshCw size={15}/>Load report</>
            }
          </Button>
        </div>
      </Card>

      <div role="tablist" aria-label="Report sections" className="mb-5 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
        {REPORT_SECTIONS.map(section => (
          <button
            key={section.id}
            id={`report-tab-${section.id}`}
            type="button"
            role="tab"
            aria-selected={activeSection === section.id}
            aria-controls="report-tab-panel"
            onClick={() => setActiveSection(section.id)}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeSection === section.id
                ? 'bg-white text-navy-700 shadow-sm'
                : 'text-gray-500 hover:text-gray-800'
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

      <div id="report-tab-panel" role="tabpanel" aria-labelledby={`report-tab-${activeSection}`}>
        {activeSection === 'report' && (
          <>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Report</h2>
                <p className="mt-1 text-sm text-gray-500">Requests grouped by estate for the selected period</p>
              </div>
              {reportData.length > 0 && (
                <Button variant="secondary" onClick={handlePDF} disabled={pdfLoading}>
                  <Download size={15}/>
                  {pdfLoading ? 'Preparing PDF…' : 'Download PDF'}
                </Button>
              )}
            </div>

            {run && !reportQuery.isLoading && !reportQuery.error && (
              <div className="mb-5 flex flex-wrap gap-6 border-b border-gray-100 pb-4 text-sm">
                <span><span className="font-semibold text-gray-900">{totalRequests}</span>
                  <span className="ml-1 text-gray-500">requests</span></span>
                <span><span className="font-semibold text-gray-900">{fmtCurrency(grandTotal)}</span>
                  <span className="ml-1 text-gray-500">total spend</span></span>
                <span><span className="font-semibold text-gray-900">{reportData.length}</span>
                  <span className="ml-1 text-gray-500">estates</span></span>
                <span className="text-gray-500">
                  {fmtDate(from + 'T00:00:00')} – {fmtDate(to + 'T00:00:00')}
                </span>
              </div>
            )}

            {reportQuery.error && (
              <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {getErrorMessage(reportQuery.error)}
              </div>
            )}
            {reportQuery.isLoading && <PageLoader/>}

            {run && !reportQuery.isLoading && !reportQuery.error && reportData.length === 0 && (
              <div className="py-16 text-center text-gray-400">
                No pending requests found for this period{selectedEstate ? ` at ${selectedEstate.name}` : ''}.
              </div>
            )}

            {reportData.map((estate: ReportEstate) => (
              <div key={estate.estate_id} className="mb-6">
                <div className="flex items-center justify-between rounded-t-xl bg-navy-600 px-4 py-3 text-white">
                  <div>
                    {estate.rent_collected > 0 && (
                      <p className="mb-0.5 text-xs font-medium italic text-navy-200">
                        Rent collected: {fmtCurrency(estate.rent_collected)}
                      </p>
                    )}
                    <span className="font-semibold">{estate.estate_name}</span>
                    <span className="ml-2 text-sm text-navy-200">
                      ({estate.req_count} request{Number(estate.req_count) !== 1 ? 's' : ''})
                    </span>
                  </div>
                  <span className="font-semibold">{fmtCurrency(estate.estate_total)}</span>
                </div>

                <Card className="rounded-t-none border-t-0">
                  <ScrollTable>
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-500">
                          <th className="px-4 py-2.5 text-left font-medium">REQ ID</th>
                          <th className="px-4 py-2.5 text-left font-medium">Category</th>
                          <th className="px-4 py-2.5 text-left font-medium">Description</th>
                          <th className="px-4 py-2.5 text-left font-medium">Priority</th>
                          <th className="px-4 py-2.5 text-right font-medium">Unit Cost</th>
                          <th className="px-4 py-2.5 text-right font-medium">Subtotal</th>
                          <th className="px-4 py-2.5 text-right font-medium">Vendor Cost</th>
                          <th className="px-4 py-2.5 text-right font-medium">Markup</th>
                          <th className="px-4 py-2.5 text-left font-medium">Vendor</th>
                          <th className="px-4 py-2.5 text-left font-medium">Status</th>
                          <th className="px-4 py-2.5 text-left font-medium">Notes</th>
                          <th className="px-4 py-2.5 text-left font-medium">Payment Notes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {estate.requests.map((request, index) => (
                          <tr key={request.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                            <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-gray-500">{request.req_code}</td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-gray-600">{request.category_name}</td>
                            <td className="max-w-xs px-4 py-2.5">{request.description}</td>
                            <td className="px-4 py-2.5"><PriorityBadge priority={request.priority}/></td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right">{Number(request.unit_cost).toLocaleString()}</td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right font-medium">{Number(request.subtotal).toLocaleString()}</td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right">{Number(request.vendor_cost).toLocaleString()}</td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-right">{Number(request.markup).toLocaleString()}</td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-gray-500">{request.vendor_name ?? '—'}</td>
                            <td className="whitespace-nowrap px-4 py-2.5"><StatusBadge status={request.status}/></td>
                            <td className="max-w-[140px] px-4 py-2.5 text-xs text-gray-500">{request.notes ?? '—'}</td>
                            <td className="max-w-[140px] px-4 py-2.5 text-xs text-gray-500">{request.payment_notes ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-navy-100 bg-navy-50">
                          <td colSpan={5} className="px-4 py-2.5 text-right text-xs font-semibold uppercase tracking-wide text-navy-700">
                            Subtotal
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-navy-700">
                            {fmtCurrency(estate.estate_total)}
                          </td>
                          <td colSpan={6}/>
                        </tr>
                      </tfoot>
                    </table>
                  </ScrollTable>
                </Card>
              </div>
            ))}

            {run && !reportQuery.isLoading && !reportQuery.error && reportData.length > 0 && (
              <div className="mt-2 flex items-center justify-between rounded-xl bg-navy-600 px-5 py-4 text-white">
                <span className="text-sm font-semibold uppercase tracking-wide">Grand Total</span>
                <span className="text-xl font-bold">{fmtCurrency(grandTotal)}</span>
              </div>
            )}
          </>
        )}

        {activeSection === 'summary' && (
          <>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Summary</h2>
                <p className="mt-1 text-sm text-gray-500">Overlapping rent collections compared with pending requests</p>
              </div>
              {summaryData.length > 0 && (
                <Button variant="secondary" onClick={handleSummaryPDF} disabled={pdfLoading}>
                  <Download size={15}/>
                  {pdfLoading ? 'Preparing PDF…' : 'Download summary PDF'}
                </Button>
              )}
            </div>
            {summaryQuery.error && (
              <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {getErrorMessage(summaryQuery.error)}
              </div>
            )}
            {summaryQuery.isLoading ? <PageLoader/> : !summaryQuery.error && !summaryData.length ? (
              <p className="py-12 text-center text-sm text-gray-500">
                No estates had rent collections or pending requests for this period.
              </p>
            ) : !summaryQuery.error && (
              <Card>
                <ScrollTable stickyColumns={1}>
                  <table className="w-full min-w-[760px] text-sm">
                    <thead>
                      <tr className="bg-navy-600 text-white">
                        {[
                          'Estate', 'Rent collected', 'Requests total', 'Balance',
                          ...(canViewArrears ? ['Arrears outstanding'] : []),
                        ].map(label => (
                          <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {summaryData.map((estate, index) => (
                        <tr key={estate.estate_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                          <td className="px-4 py-3 font-medium">{estate.estate_name}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCurrency(estate.rent_collected)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCurrency(estate.requests_total)}</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">{fmtCurrency(estate.balance)}</td>
                          {canViewArrears && (
                            <td className="whitespace-nowrap px-4 py-3 text-right">
                              {fmtCurrency(estate.arrears_outstanding ?? 0)}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-navy-100 bg-navy-50 font-semibold text-navy-700">
                        <td className="px-4 py-3">Total</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCurrency(summaryTotals.rentCollected)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCurrency(summaryTotals.requestsTotal)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCurrency(summaryTotals.balance)}</td>
                        {canViewArrears && (
                          <td className="whitespace-nowrap px-4 py-3 text-right">
                            {fmtCurrency(summaryTotals.arrearsOutstanding)}
                          </td>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </ScrollTable>
              </Card>
            )}
          </>
        )}

        {activeSection === 'markup' && (
          <>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Markup analysis</h2>
                <p className="mt-1 text-sm text-gray-500">
                  Requests with no positive vendor cost are excluded from markup percentage calculations.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={includeRejected}
                    onChange={event => setIncludeRejected(event.target.checked)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  Include rejected requests
                </label>
                {markupRequests.length > 0 && (
                  <Button variant="secondary" onClick={handleMarkupPDF} disabled={pdfLoading}>
                    <Download size={15}/>
                    {pdfLoading ? 'Preparing PDF…' : 'Download markup PDF'}
                  </Button>
                )}
              </div>
            </div>
            {markupQuery.error && (
              <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {getErrorMessage(markupQuery.error)}
              </div>
            )}
            {markupQuery.isLoading ? <PageLoader/> : !markupQuery.error && !markupRequests.length ? (
              <p className="py-12 text-center text-sm text-gray-500">
                No requests match these filters for this period.
              </p>
            ) : !markupQuery.error && (
              <div className="space-y-5">
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <SummaryMetric label="Total charged" value={fmtCurrency(markupAnalysis.metrics.total_charged)}/>
                  <SummaryMetric label="Total vendor cost" value={fmtCurrency(markupAnalysis.metrics.total_vendor_cost)}/>
                  <SummaryMetric label="Total markup" value={fmtCurrency(markupAnalysis.metrics.total_markup)}/>
                  <SummaryMetric label="Markup % of vendor cost" value={formatPercent(markupAnalysis.metrics.markup_percent)}/>
                  <SummaryMetric label="Margin % of charged amount" value={formatPercent(markupAnalysis.metrics.margin_percent)}/>
                  <SummaryMetric label="Requests with no vendor cost recorded" value={markupAnalysis.metrics.requests_without_vendor_cost}/>
                </div>

                <div className="grid gap-4 xl:grid-cols-2">
                  <MarkupGroupTable title="By Estate" rows={markupAnalysis.by_estate}/>
                  <MarkupGroupTable title="By Category" rows={markupAnalysis.by_category}/>
                  <MarkupGroupTable title="By Vendor" rows={markupAnalysis.by_vendor}/>
                  <MarkupGroupTable title="By Month" rows={markupAnalysis.by_month}/>
                </div>

                <Card>
                  <CardHeader><CardTitle>Monthly markup trend</CardTitle></CardHeader>
                  <CardBody>
                    <ResponsiveContainer width="100%" height={280}>
                      <BarChart data={markupAnalysis.by_month} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false}/>
                        <XAxis dataKey="label" tick={{ fontSize: 11 }}/>
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11 }}
                          tickFormatter={value => `${(Number(value) / 1000).toFixed(0)}K`}
                        />
                        <Tooltip formatter={value => fmtCurrency(Number(value))}/>
                        <Bar dataKey="markup" name="Markup" fill="#1B3A6B" radius={[4, 4, 0, 0]}/>
                      </BarChart>
                    </ResponsiveContainer>
                  </CardBody>
                </Card>

                <Card>
                  <CardHeader><CardTitle>10 highest-markup requests</CardTitle></CardHeader>
                  {!markupAnalysis.top_requests.length ? (
                    <p className="p-6 text-center text-sm text-gray-500">No requests have vendor costs recorded.</p>
                  ) : (
                    <ScrollTable stickyColumns={1}>
                      <table className="w-full min-w-[1160px] text-sm">
                        <thead>
                          <tr className="bg-navy-600 text-white">
                            {['REQ ID', 'Date', 'Estate', 'Category', 'Vendor', 'Status', 'Charged', 'Vendor cost', 'Markup'].map(label => (
                              <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                                {label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {markupAnalysis.top_requests.map((request, index) => (
                            <tr key={request.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                              <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">{request.req_code}</td>
                              <td className="whitespace-nowrap px-3 py-2.5">{fmtDate(request.submitted_at)}</td>
                              <td className="px-3 py-2.5">{request.estate_name}</td>
                              <td className="px-3 py-2.5">{request.category_name || 'Uncategorized'}</td>
                              <td className="px-3 py-2.5">{request.vendor_name || 'No vendor recorded'}</td>
                              <td className="px-3 py-2.5"><StatusBadge status={request.status}/></td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right">{fmtCurrency(request.subtotal)}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right">{fmtCurrency(request.vendor_cost)}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">{fmtCurrency(request.markup)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </ScrollTable>
                  )}
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
