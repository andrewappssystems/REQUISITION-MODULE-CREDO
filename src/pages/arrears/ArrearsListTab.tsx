import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Search } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { useEstates } from '@/hooks/useEstates'
import { getArrearsEstateSubtotals, getArrearsPage } from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsColour, ArrearsTenant } from '@/types'
import { ARREARS_PAGE_SIZE, ArrearsError, EmptyState, PaidTill, Pagination, StatusColour } from './shared'

export function ArrearsListTab({
  onRecordPayment, onOpenTenant,
}: {
  onRecordPayment: (tenant: ArrearsTenant) => void
  onOpenTenant: (tenant: ArrearsTenant) => void
}) {
  const { data: estates, error: estatesError } = useEstates(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [estateId, setEstateId] = useState('')
  const [colour, setColour] = useState<ArrearsColour | ''>('')
  const [showVacated, setShowVacated] = useState(false)
  const [page, setPage] = useState(1)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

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
  }), [page, debouncedSearch, estateId, colour, showVacated])
  const { data, isLoading, error } = useQuery({
    queryKey: ['arrears', 'tenancies', filters],
    queryFn: () => getArrearsPage(filters),
  })
  const subtotals = useQuery({
    queryKey: ['arrears', 'estate-subtotals', debouncedSearch, estateId, colour, showVacated],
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

  return (
    <div className="space-y-4">
      <ArrearsError error={estatesError}/>
      <Card>
        <CardBody className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_220px_190px_auto] lg:items-end">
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
                            {['Unit', 'Tenant', 'Phone', 'Monthly rent', 'Rent due day', 'Balance', 'Months behind', 'Paid till', 'Status', ''].map(title => (
                              <th key={title} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{title}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {group.rows.map((tenant, index) => (
                            <tr
                              key={tenant.tenancy_id}
                              className={`${tenant.status_colour === 'red' ? 'bg-red-50' : index % 2 ? 'bg-gray-50' : 'bg-white'} border-t border-gray-100`}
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
                              <td className="whitespace-nowrap px-3 py-3">{tenant.rent_due_day}</td>
                              <td className="whitespace-nowrap px-3 py-3 font-semibold">{fmtCurrency(Number(tenant.balance))}</td>
                              <td className="px-3 py-3">{Number(tenant.months_behind)}</td>
                              <td className="px-3 py-3"><PaidTill date={tenant.paid_till} dueDay={tenant.rent_due_day}/></td>
                              <td className="px-3 py-3"><StatusColour colour={tenant.status_colour}/></td>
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
      </div>
    </div>
  )
}
