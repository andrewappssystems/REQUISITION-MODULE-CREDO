import { useState } from 'react'
import { Pencil, Search, SlidersHorizontal, X } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { updateRequisition } from '@/lib/api'
import { useRequisitions, useUpdateStatus } from '@/hooks/useRequisitions'
import { useEstates } from '@/hooks/useEstates'
import { usePaymentMethods } from '@/hooks/useSettings'
import { useIsStaffOrAbove } from '@/context/AuthContext'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { FormField, Input, Label, Select, Textarea } from '@/components/ui/Input'
import { StatusBadge, PriorityBadge } from '@/components/ui/Badge'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { Requisition, ReqStatus } from '@/types'

const STATUSES: ReqStatus[] = ['Pending','Paid','Rejected']

type EditableRequisition = Omit<Pick<Requisition,
  | 'estate_id'
  | 'category_name'
  | 'description'
  | 'reason'
  | 'priority'
  | 'quantity'
  | 'unit_cost'
  | 'vendor_cost'
  | 'vendor_name'
  | 'payment_method_id'
  | 'payment_method_name'
  | 'notes'
  | 'payment_notes'
>, 'category_name' | 'reason' | 'vendor_name' | 'payment_method_name' | 'notes' | 'payment_notes'> & {
  category_name: string
  reason: string
  vendor_name: string
  payment_method_name: string
  notes: string
  payment_notes: string
}

function editableFields(request: Requisition): EditableRequisition {
  return {
    estate_id: request.estate_id,
    category_name: request.category_name ?? '',
    description: request.description,
    reason: request.reason ?? '',
    priority: request.priority,
    quantity: request.quantity,
    unit_cost: request.unit_cost,
    vendor_cost: request.vendor_cost,
    vendor_name: request.vendor_name ?? '',
    payment_method_id: request.payment_method_id,
    payment_method_name: request.payment_method_name ?? '',
    notes: request.notes ?? '',
    payment_notes: request.payment_notes ?? '',
  }
}

export function MasterLog() {
  const qc = useQueryClient()
  const isStaff = useIsStaffOrAbove()
  const { data: estates } = useEstates()
  const { data: paymentMethods } = usePaymentMethods()
  const updateStatus = useUpdateStatus()

  const [search,      setSearch]      = useState('')
  const [filterStatus,setFilterStatus]= useState('')
  const [filterEstate,setFilterEstate]= useState('')
  const [filterFrom,  setFilterFrom]  = useState('')
  const [filterTo,    setFilterTo]    = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [editing, setEditing] = useState<Requisition | null>(null)
  const [editForm, setEditForm] = useState<EditableRequisition | null>(null)
  const [actionError, setActionError] = useState('')

  const editMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<Requisition> }) =>
      updateRequisition(id, payload),
    onSuccess: async () => {
      setEditing(null)
      setEditForm(null)
      setActionError('')
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['requisitions'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
        qc.invalidateQueries({ queryKey: ['report'] }),
      ])
    },
    onError: (error: unknown) => {
      setActionError(error instanceof Error ? error.message : 'Could not save the request changes.')
    },
  })

  const { data: reqs, isLoading } = useRequisitions({
    status:    filterStatus   || undefined,
    estate_id: filterEstate   || undefined,
    from:      filterFrom     || undefined,
    to:        filterTo       || undefined,
    search:    search         || undefined,
  })

  async function handleStatusChange(reqId: string, newStatus: ReqStatus) {
    setActionError('')
    try {
      await updateStatus.mutateAsync({ reqId, status: newStatus })
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Could not update request status.')
    }
  }

  function openEdit(request: Requisition) {
    setActionError('')
    setEditing(request)
    setEditForm(editableFields(request))
  }

  function closeEdit() {
    if (editMutation.isPending) return
    setEditing(null)
    setEditForm(null)
  }

  function saveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing || !editForm) return
    setActionError('')
    editMutation.mutate({
      id: editing.id,
      payload: {
        ...editForm,
        category_name: editForm.category_name.trim(),
        description: editForm.description.trim(),
        reason: editForm.reason.trim() || null,
        vendor_name: editForm.vendor_name.trim() || null,
        payment_method_name: editForm.payment_method_name.trim() || null,
        notes: editForm.notes.trim() || null,
        payment_notes: editForm.payment_notes.trim() || null,
      },
    })
  }

  function setEditField<K extends keyof EditableRequisition>(key: K, value: EditableRequisition[K]) {
    setEditForm(current => current ? { ...current, [key]: value } : current)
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

      {actionError && (
        <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {actionError}
        </div>
      )}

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
          <ScrollTable stickyColumns={1}>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['REQ ID','Date','Property','Category','Description',
                    'Priority','Qty','Unit Cost','Subtotal','Vendor Cost',
                    'Markup','Vendor','Status','Notes','Payment Notes', ...(isStaff ? ['Edit'] : [])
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
                    <td colSpan={isStaff ? 16 : 15} className="text-center py-12 text-gray-400">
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
                          disabled={updateStatus.isPending}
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
                    {isStaff && (
                      <td className="px-3 py-2.5">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
                          <Pencil size={14}/>
                          Edit
                        </Button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </Card>
      )}

      {editing && editForm && (
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:items-center"
          onMouseDown={event => {
            if (event.target === event.currentTarget) closeEdit()
          }}
        >
          <Card className="my-4 w-full max-w-3xl">
            <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Edit request</h2>
                <p className="mt-1 font-mono text-xs text-gray-500">{editing.req_code}</p>
              </div>
              <button type="button" onClick={closeEdit} aria-label="Close editor" className="rounded p-2 text-gray-500 hover:bg-gray-100">
                <X size={18}/>
              </button>
            </div>
            <form onSubmit={saveEdit} className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField>
                  <Label htmlFor="edit-estate" required>Property</Label>
                  <Select id="edit-estate" value={editForm.estate_id} onChange={e => setEditField('estate_id', e.target.value)} required>
                    {(estates ?? []).map(estate => (
                      <option key={estate.id} value={estate.id}>{estate.name}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-category" required>Category</Label>
                  <Input id="edit-category" value={editForm.category_name} onChange={e => setEditField('category_name', e.target.value)} required/>
                </FormField>
                <FormField className="sm:col-span-2">
                  <Label htmlFor="edit-description" required>Description</Label>
                  <Input id="edit-description" value={editForm.description} onChange={e => setEditField('description', e.target.value)} required/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-reason">Reason</Label>
                  <Input id="edit-reason" value={editForm.reason} onChange={e => setEditField('reason', e.target.value)}/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-priority">Priority</Label>
                  <Select id="edit-priority" value={editForm.priority} onChange={e => setEditField('priority', e.target.value as Requisition['priority'])}>
                    {(['High', 'Medium', 'Low'] as const).map(priority => <option key={priority}>{priority}</option>)}
                  </Select>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-quantity">Quantity</Label>
                  <Input id="edit-quantity" type="number" min="0" step="any" value={editForm.quantity} onChange={e => setEditField('quantity', Number(e.target.value))} required/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-unit-cost">Unit cost (UGX)</Label>
                  <Input id="edit-unit-cost" type="number" min="0" step="any" value={editForm.unit_cost} onChange={e => setEditField('unit_cost', Number(e.target.value))} required/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-vendor-cost">Vendor cost (UGX)</Label>
                  <Input id="edit-vendor-cost" type="number" min="0" step="any" value={editForm.vendor_cost} onChange={e => setEditField('vendor_cost', Number(e.target.value))} required/>
                </FormField>
                <FormField>
                  <Label>Subtotal</Label>
                  <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-800">
                    {fmtCurrency(editForm.quantity * editForm.unit_cost)}
                  </div>
                </FormField>
                <FormField>
                  <Label>Markup</Label>
                  <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-800">
                    {fmtCurrency(editForm.vendor_cost > 0 ? editForm.quantity * editForm.unit_cost - editForm.vendor_cost : 0)}
                  </div>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-vendor">Vendor / contact</Label>
                  <Input id="edit-vendor" value={editForm.vendor_name} onChange={e => setEditField('vendor_name', e.target.value)}/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-payment-method">Payment method</Label>
                  <Select
                    id="edit-payment-method"
                    value={editForm.payment_method_id ?? ''}
                    onChange={e => {
                      const id = e.target.value ? Number(e.target.value) : null
                      const method = (paymentMethods ?? []).find(item => item.id === id)
                      setEditField('payment_method_id', id)
                      setEditField('payment_method_name', method?.name ?? '')
                    }}
                  >
                    <option value="">Not selected</option>
                    {(paymentMethods ?? []).map(method => (
                      <option key={method.id} value={method.id}>{method.name}</option>
                    ))}
                  </Select>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-notes">Notes</Label>
                  <Textarea id="edit-notes" rows={3} value={editForm.notes} onChange={e => setEditField('notes', e.target.value)}/>
                </FormField>
                <FormField>
                  <Label htmlFor="edit-payment-notes">Payment notes</Label>
                  <Textarea id="edit-payment-notes" rows={3} value={editForm.payment_notes} onChange={e => setEditField('payment_notes', e.target.value)}/>
                </FormField>
              </div>
              <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                <Button type="button" variant="secondary" onClick={closeEdit} disabled={editMutation.isPending}>Cancel</Button>
                <Button type="submit" disabled={editMutation.isPending}>
                  {editMutation.isPending ? 'Saving…' : 'Save changes'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  )
}
