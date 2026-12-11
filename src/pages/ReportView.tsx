import { useState } from 'react'
import { Download, RefreshCw } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { getPeriodReport } from '@/lib/api'
import { useEstates } from '@/hooks/useEstates'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Label, Select, FormField } from '@/components/ui/Input'
import { StatusBadge, PriorityBadge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { ReportEstate } from '@/types'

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

export function ReportView() {
  const [from, setFrom] = useState(startOfMonth())
  const [to,   setTo]   = useState(today())
  const [estateId, setEstateId] = useState('')
  const [run,  setRun]  = useState(false)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [actionError, setActionError] = useState('')
  const { data: estates } = useEstates()
  const selectedEstate = (estates ?? []).find(estate => estate.id === estateId)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['report', from, to],
    queryFn:  () => getPeriodReport(from, to),
    enabled:  run,
  })

  const reportData = estateId ? (data ?? []).filter(estate => estate.estate_id === estateId) : data ?? []
  const grandTotal = reportData.reduce((sum, estate) => sum + Number(estate.estate_total), 0)
  const totalRequests = reportData.reduce((sum, estate) => sum + Number(estate.req_count), 0)

  function handleLoad() {
    if (from > to) {
      setActionError('The start date must be on or before the end date.')
      return
    }
    setActionError('')
    setRun(true)
    void refetch()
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

  return (
    <div className="p-6 max-w-full">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Report View</h1>
          <p className="text-gray-500 text-sm mt-1">Requests grouped by estate for any period</p>
        </div>
        {reportData.length > 0 && (
          <Button variant="secondary" onClick={handlePDF} disabled={pdfLoading}>
            <Download size={15}/>
            {pdfLoading ? 'Preparing PDF…' : 'Download PDF'}
          </Button>
        )}
      </div>

      {/* Date range picker */}
      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-end gap-4">
          <FormField>
            <Label htmlFor="from">From</Label>
            <Input id="from" type="date" value={from} onChange={e => setFrom(e.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="to">To</Label>
            <Input id="to" type="date" value={to} onChange={e => setTo(e.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="report-estate">Estate</Label>
            <Select id="report-estate" value={estateId} onChange={e => setEstateId(e.target.value)}>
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

        {run && !isLoading && !error && (
          <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap gap-6 text-sm">
            <span><span className="font-semibold text-gray-900">{totalRequests}</span>
              <span className="text-gray-500 ml-1">requests</span></span>
            <span><span className="font-semibold text-gray-900">{fmtCurrency(grandTotal)}</span>
              <span className="text-gray-500 ml-1">total spend</span></span>
            <span><span className="font-semibold text-gray-900">{reportData.length}</span>
              <span className="text-gray-500 ml-1">estates</span></span>
            <span className="text-gray-500">
              {fmtDate(from + 'T00:00:00')} – {fmtDate(to + 'T00:00:00')}
            </span>
          </div>
        )}
      </Card>

      {(actionError || error) && (
        <div role="alert" className="mb-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError || getErrorMessage(error)}
        </div>
      )}
      {isLoading && <PageLoader/>}

      {run && !isLoading && !error && reportData.length === 0 && (
        <div className="text-center py-16 text-gray-400">
          No pending requests found for this period{selectedEstate ? ` at ${selectedEstate.name}` : ''}.
        </div>
      )}

      {/* Estate groups */}
      {reportData.map((estate: ReportEstate) => (
        <div key={estate.estate_id} className="mb-6">
          {/* Estate heading */}
          <div className="bg-navy-600 text-white rounded-t-xl px-4 py-3 flex items-center justify-between">
            <div>
              {estate.rent_collected > 0 && (
                <p className="text-navy-200 text-xs font-medium mb-0.5 italic">
                  Rent collected: {fmtCurrency(estate.rent_collected)}
                </p>
              )}
              <span className="font-semibold">{estate.estate_name}</span>
              <span className="text-navy-200 ml-2 text-sm">
                ({estate.req_count} request{Number(estate.req_count) !== 1 ? 's' : ''})
              </span>
            </div>
            <span className="font-semibold">{fmtCurrency(estate.estate_total)}</span>
          </div>

          {/* Requests table */}
          <Card className="rounded-t-none border-t-0">
            <ScrollTable>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-xs text-gray-500 uppercase tracking-wide">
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
                  {estate.requests.map((r, i) => (
                    <tr key={r.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-2.5 font-mono text-xs text-gray-500 whitespace-nowrap">{r.req_code}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{r.category_name}</td>
                      <td className="px-4 py-2.5 max-w-xs">{r.description}</td>
                      <td className="px-4 py-2.5"><PriorityBadge priority={r.priority}/></td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">{Number(r.unit_cost).toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap font-medium">{Number(r.subtotal).toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">{Number(r.vendor_cost).toLocaleString()}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">{Number(r.markup).toLocaleString()}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap text-gray-500">{r.vendor_name ?? '—'}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap"><StatusBadge status={r.status}/></td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs max-w-[140px]">{r.notes ?? '—'}</td>
                      <td className="px-4 py-2.5 text-gray-500 text-xs max-w-[140px]">{r.payment_notes ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-navy-50 border-t border-navy-100">
                    <td colSpan={5} className="px-4 py-2.5 text-right text-xs font-semibold text-navy-700 uppercase tracking-wide">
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

      {/* Grand total */}
      {run && !isLoading && reportData.length > 0 && (
        <div className="bg-navy-600 text-white rounded-xl px-5 py-4 flex justify-between items-center mt-2">
          <span className="font-semibold text-sm uppercase tracking-wide">Grand Total</span>
          <span className="text-xl font-bold">{fmtCurrency(grandTotal)}</span>
        </div>
      )}
    </div>
  )
}
