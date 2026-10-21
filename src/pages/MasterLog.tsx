import { useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { useRequisitions, useUpdateStatus } from '@/hooks/useRequisitions'
import { useEstates } from '@/hooks/useEstates'
import { useIsStaffOrAbove } from '@/context/AuthContext'
import { Card } from '@/components/ui/Card'
import { Input, Select } from '@/components/ui/Input'
import { StatusBadge, PriorityBadge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { ReqStatus } from '@/types'

const STATUSES: ReqStatus[] = ['Pending','Approved','Paid','Carried Forward','Rejected']

export function MasterLog() {
  const isStaff = useIsStaffOrAbove()
  const { data: estates } = useEstates()
  const updateStatus = useUpdateStatus()

  const [search,      setSearch]      = useState('')
  const [filterStatus,setFilterStatus]= useState('')
  const [filterEstate,setFilterEstate]= useState('')
  const [filterFrom,  setFilterFrom]  = useState('')
  const [filterTo,    setFilterTo]    = useState('')
  const [showFilters, setShowFilters] = useState(false)

  const { data: reqs, isLoading } = useRequisitions({
    status:    filterStatus   || undefined,
    estate_id: filterEstate   || undefined,
    from:      filterFrom     || undefined,
    to:        filterTo       || undefined,
    search:    search         || undefined,
  })

  async function handleStatusChange(reqId: string, newStatus: ReqStatus) {
    try {
      await updateStatus.mutateAsync({ reqId, status: newStatus })
    } catch (err: any) {
      alert('Could not update status: ' + err.message)
    }
  }

  return (
    <div className="p-6 max-w-full">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Master Log</h1>
          <p className="text-gray-500 text-sm mt-1">
            {reqs ? `${reqs.length} request${reqs.length !== 1 ? 's' : ''}` : '—'}
          </p>
        </div>
        <button
          onClick={() => setShowFilters(f => !f)}
          className="flex items-center gap-2 text-sm text-gray-600 hover:text-navy-600 border border-gray-200 rounded-lg px-3 py-2 transition-colors"
        >
          <SlidersHorizontal size={15}/>
          Filters
        </button>
      </div>

      {/* Search + filters */}
      <div className="mb-4 space-y-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
          <Input
            className="pl-9"
            placeholder="Search by description…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {showFilters && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUSES.map(s => <option key={s}>{s}</option>)}
            </Select>
            <Select value={filterEstate} onChange={e => setFilterEstate(e.target.value)}>
              <option value="">All properties</option>
              {(estates ?? []).map(e => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </Select>
            <Input type="date" value={filterFrom} onChange={e => setFilterFrom(e.target.value)}
              title="From date"/>
            <Input type="date" value={filterTo} onChange={e => setFilterTo(e.target.value)}
              title="To date"/>
          </div>
        )}
      </div>

      {isLoading ? <PageLoader/> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['REQ ID','Date','Property','Category','Description',
                    'Priority','Qty','Unit Cost','Subtotal','Vendor Cost',
                    'Markup','Vendor','Status','Notes','Payment Notes'
                  ].map(h => (
                    <th key={h} className="px-3 py-3 text-left font-medium text-xs uppercase tracking-wide whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(reqs ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={15} className="text-center py-12 text-gray-400">
                      No requests match this filter
                    </td>
                  </tr>
                ) : (reqs ?? []).map((r, i) => (
                  <tr key={r.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-3 py-2.5 font-mono text-xs text-gray-600 whitespace-nowrap">{r.req_code}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(r.submitted_at)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium">{r.estate_name}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{r.category_name}</td>
                    <td className="px-3 py-2.5 max-w-xs">{r.description}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap"><PriorityBadge priority={r.priority}/></td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{r.quantity}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{r.unit_cost.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap font-medium">{r.subtotal.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{r.vendor_cost.toLocaleString()}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">{r.markup.toLocaleString()}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{r.vendor_name ?? '—'}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {isStaff ? (
                        <select
                          value={r.status}
                          onChange={e => handleStatusChange(r.id, e.target.value as ReqStatus)}
                          className="text-xs border border-gray-200 rounded px-1.5 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-navy-500"
                        >
                          {STATUSES.map(s => <option key={s}>{s}</option>)}
                        </select>
                      ) : (
                        <StatusBadge status={r.status}/>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-gray-500 text-xs max-w-[160px]">{r.notes ?? '—'}</td>
                    <td className="px-3 py-2.5 text-gray-500 text-xs max-w-[160px]">{r.payment_notes ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
