import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Download, Search } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { useEstates } from '@/hooks/useEstates'
import {
  getArrearsPdfAgents, getArrearsEstateSubtotals, getArrearsPage, getArrearsPdfData,
} from '@/lib/api'
import { arrearsStatusText } from '@/lib/arrearsMath'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsColour, ArrearsTenant } from '@/types'
import {
  ARREARS_PAGE_SIZE, ArrearsError, EmptyState, PaidTill, Pagination, StatusColour, todayString,
} from './shared'

export function ArrearsListTab({
  onRecordPayment, onOpenTenant, canDownloadPdf,
}: {
  onRecordPayment: (tenant: ArrearsTenant) => void
  onOpenTenant: (tenant: ArrearsTenant) => void
  canDownloadPdf: boolean
}) {
  const { data: estates, error: estatesError } = useEstates(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [estateId, setEstateId] = useState('')
  const [colour, setColour] = useState<ArrearsColour | ''>('')
  const [showVacated, setShowVacated] = useState(false)
  const [includePaidAhead, setIncludePaidAhead] = useState(false)
  const [includeNotSet, setIncludeNotSet] = useState(false)
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false)
  const [selectedAgentId, setSelectedAgentId] = useState('')
  const [onlyMonthsBehind, setOnlyMonthsBehind] = useState(true)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfError, setPdfError] = useState<unknown>(null)

  const agentsQuery = useQuery({
    queryKey: ['arrears', 'pdf-agents'],
    queryFn: () => getArrearsPdfAgents(),
    enabled: canDownloadPdf && pdfMenuOpen,
  })
  const selectedAgent = (agentsQuery.data ?? []).find(agent => agent.id === selectedAgentId)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters = useMemo(() => ({
    page,
    pageSize: ARREARS_PAGE_SIZE,
    search: debouncedSearch || undefined,
    estateId: estateId || undefined,
    colour,
    showVacated,
    includePaidAhead,
    includeNotSet,
  }), [page, debouncedSearch, estateId, colour, showVacated, includePaidAhead, includeNotSet])
  const { data, isLoading, error } = useQuery({
    queryKey: ['arrears', 'tenancies', filters],
    queryFn: () => getArrearsPage(filters),
  })
  const subtotals = useQuery({
    queryKey: ['arrears', 'estate-subtotals', debouncedSearch, estateId, colour, showVacated, includePaidAhead, includeNotSet],
    queryFn: () => getArrearsEstateSubtotals(filters),
  })

  const groups = useMemo(() => {
    const byEstate = new Map<string, ArrearsTenant[]>()
    for (const tenant of data?.rows ?? []) {
      const rows = byEstate.get(tenant.estate_id) ?? []
      rows.push(tenant)
      byEstate.set(tenant.estate_id, rows)
    }
    const totalsByEstate = new Map((subtotals.data ?? []).map(summary => [summary.estate_id, summary]))
    return Array.from(byEstate.entries()).map(([id, rows]) => ({
      id,
      name: rows[0].estate_name,
      rows,
      subtotal: totalsByEstate.get(id)?.subtotal,
      tenantCount: totalsByEstate.get(id)?.tenant_count,
    }))
  }, [data?.rows, subtotals.data])

  function resetPage() {
    setPage(1)
    setExpanded({})
  }

  async function downloadPdf(mode: 'full' | 'agent' | 'all-agents') {
    if (mode === 'agent' && !selectedAgent) {
      setPdfError(new Error('Select an agent before downloading the agent report.'))
      return
    }
    setPdfLoading(true)
    setPdfError(null)
    try {
      const data = await getArrearsPdfData()
      const { generateArrearsPDF } = await import('@/lib/pdfArrears')
      const asOfDate = todayString()
      await generateArrearsPDF(data, {
        mode,
        agentId: mode === 'agent' ? selectedAgent?.id : undefined,
        agentName: mode === 'agent' ? selectedAgent?.name : undefined,
        onlyMonthsBehind,
        reportDate: asOfDate,
        asOfDate,
      })
      setPdfMenuOpen(false)
    } catch (error) {
      setPdfError(error)
    } finally {
      setPdfLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <ArrearsError error={estatesError}/>
      {canDownloadPdf && (
        <div className="flex justify-end">
          <div className="relative">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setPdfMenuOpen(open => !open)}
              aria-expanded={pdfMenuOpen}
              aria-haspopup="true"
            >
              <Download size={15}/>
              Download PDF
              <ChevronDown size={15}/>
            </Button>
            {pdfMenuOpen && (
              <div className="absolute right-0 z-20 mt-2 w-80 rounded-xl border border-gray-200 bg-white p-4 shadow-lg">
                <label className="mb-4 flex items-start gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={onlyMonthsBehind}
                    onChange={event => setOnlyMonthsBehind(event.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-navy-600"
                  />
                  <span>Only tenants 1 or more months behind</span>
                </label>
                <div className="space-y-2 border-t border-gray-100 pt-3">
                  <Button
                    type="button"
                    className="w-full justify-start"
                    onClick={() => void downloadPdf('full')}
                    disabled={pdfLoading}
                  >
                    {pdfLoading ? 'Preparing PDF…' : 'Full arrears report'}
                  </Button>
                  <div>
                    <label htmlFor="arrears-pdf-agent" className="mb-1 block text-xs font-medium text-gray-600">
                      By agent
                    </label>
                    <Select
                      id="arrears-pdf-agent"
                      value={selectedAgentId}
                      onChange={event => setSelectedAgentId(event.target.value)}
                      disabled={agentsQuery.isLoading || !agentsQuery.data?.length}
                    >
                      <option value="">
                        {agentsQuery.isLoading ? 'Loading agents…' : 'Select an agent'}
                      </option>
                      {(agentsQuery.data ?? []).map(agent => (
                        <option key={agent.id} value={agent.id}>{agent.name}</option>
                      ))}
                    </Select>
                    {agentsQuery.error && <ArrearsError error={agentsQuery.error}/>}
                    {!agentsQuery.isLoading && !agentsQuery.error && !agentsQuery.data?.length && (
                      <p className="mt-1 text-xs text-gray-500">No collection agents are configured.</p>
                    )}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full justify-start"
                    onClick={() => void downloadPdf('agent')}
                    disabled={pdfLoading || !selectedAgent}
                  >
                    Download for selected agent
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full justify-start"
                    onClick={() => void downloadPdf('all-agents')}
                    disabled={pdfLoading}
                  >
                    All agents
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <ArrearsError error={pdfError}/>
      <Card>
        <CardBody className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_220px_190px_auto_auto_auto] lg:items-end">
          <div>
            <label htmlFor="arrears-search" className="mb-1 block text-sm font-medium text-gray-700">Search tenants and units</label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <Input
                id="arrears-search"
                className="pl-9"
                value={search}
                onChange={event => { setSearch(event.target.value); resetPage() }}
                placeholder="Name, phone, unit or estate"
              />
            </div>
          </div>
          <div>
            <label htmlFor="arrears-estate" className="mb-1 block text-sm font-medium text-gray-700">Estate</label>
            <Select id="arrears-estate" value={estateId} onChange={event => { setEstateId(event.target.value); resetPage() }}>
              <option value="">All estates</option>
              {(estates ?? []).map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
            </Select>
          </div>
          <div>
            <label htmlFor="arrears-colour" className="mb-1 block text-sm font-medium text-gray-700">Status colour</label>
            <Select id="arrears-colour" value={colour} onChange={event => { setColour(event.target.value as ArrearsColour | ''); resetPage() }}>
              <option value="">All colours</option>
              <option value="red">Red — 3+ months</option>
              <option value="amber">Amber — 1–2 months</option>
              <option value="green">Green — up to date</option>
              <option value="blue">Blue — paid ahead</option>
            </Select>
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={showVacated}
              onChange={event => { setShowVacated(event.target.checked); resetPage() }}
              className="h-4 w-4 rounded border-gray-300 text-navy-600"
            />
            Show vacated tenants who owe
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={includePaidAhead}
              onChange={event => { setIncludePaidAhead(event.target.checked); resetPage() }}
              className="h-4 w-4 rounded border-gray-300 text-navy-600"
            />
            Include paid ahead
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={includeNotSet}
              onChange={event => { setIncludeNotSet(event.target.checked); resetPage() }}
              className="h-4 w-4 rounded border-gray-300 text-navy-600"
            />
            Include not set
          </label>
        </CardBody>
      </Card>

      <Card>
        <ArrearsError error={error}/>
        <ArrearsError error={subtotals.error}/>
        {isLoading || subtotals.isLoading ? (
          <p className="p-8 text-center text-sm text-gray-500">Loading arrears…</p>
        ) : !data?.rows.length ? (
          <EmptyState>No tenants with an outstanding balance match these filters.</EmptyState>
        ) : (
          <>
            <div>
              {groups.map(group => {
                const isExpanded = expanded[group.id] ?? false
                return (
                  <section key={group.id} className="border-b border-gray-100 last:border-b-0">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpanded(current => ({ ...current, [group.id]: !isExpanded }))}
                      className="flex w-full items-center gap-3 bg-gray-50 px-4 py-3 text-left hover:bg-gray-100"
                    >
                      {isExpanded ? <ChevronDown size={17}/> : <ChevronRight size={17}/>}
                      <span className="flex-1 font-semibold text-gray-900">{group.name}</span>
                      <span className="text-xs text-gray-500">{group.tenantCount ?? group.rows.length} tenants</span>
                      <span className="text-sm font-semibold text-gray-800">
                        Estate subtotal {group.subtotal === undefined ? '—' : fmtCurrency(group.subtotal)}
                      </span>
                    </button>
                    {isExpanded && (
                      <ScrollTable stickyColumns={2}>
                      <table className="w-full min-w-[1150px] text-sm">
                        <thead>
                          <tr className="bg-navy-600 text-white">
                            {['Unit', 'Tenant', 'Phone', 'Monthly rent', 'Balance', 'Months behind', 'Paid till', 'Status', ''].map(title => (
                              <th key={title} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{title}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {group.rows.map((tenant, index) => (
                            <tr
                              key={tenant.tenancy_id}
                              className={`${tenant.status === 'red' ? 'bg-red-50' : index % 2 ? 'bg-gray-50' : 'bg-white'} border-t border-gray-100`}
                            >
                              <td className="whitespace-nowrap px-3 py-3 font-medium text-gray-900">{tenant.unit_label}</td>
                              <td className="px-3 py-3">
                                <button type="button" className="font-medium text-navy-700 hover:underline" onClick={() => onOpenTenant(tenant)}>
                                  {tenant.tenant_name}
                                </button>
                                {tenant.is_vacated && <span className="ml-2 rounded-full border border-gray-300 bg-gray-100 px-2 py-0.5 text-xs text-gray-700">Vacated</span>}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-gray-600">{tenant.phone ?? '—'}</td>
                              <td className="whitespace-nowrap px-3 py-3">{fmtCurrency(Number(tenant.monthly_rent))}</td>
                              <td className="whitespace-nowrap px-3 py-3 font-semibold">{fmtCurrency(Number(tenant.balance))}</td>
                              <td className="px-3 py-3">{Number(tenant.months_behind)}</td>
                              <td className="px-3 py-3"><PaidTill date={tenant.paid_till_month}/></td>
                              <td className="px-3 py-3">
                                <StatusColour colour={tenant.status} label={arrearsStatusText(tenant)}/>
                              </td>
                              <td className="px-3 py-3">
                                <Button size="sm" onClick={() => onRecordPayment(tenant)}>Record payment</Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      </ScrollTable>
                    )}
                  </section>
                )
              })}
            </div>
            <Pagination page={page} count={data.count} onChange={setPage}/>
          </>
        )}
      </Card>

      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-gray-600" aria-label="Arrears status legend">
        <span><StatusColour colour="red"/> Red = 3 or more months behind</span>
        <span><StatusColour colour="amber"/> Amber = 1 to 2 months behind</span>
        <span><StatusColour colour="green"/> Green = up to date</span>
        <span><StatusColour colour="blue"/> Blue = paid ahead</span>
        <span><StatusColour colour="not_set"/> Grey = not set</span>
      </div>
    </div>
  )
}
