import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle } from 'lucide-react'
import { useEstates } from '@/hooks/useEstates'
import { useCategories, usePaymentMethods } from '@/hooks/useSettings'
import { useCreateRequisition } from '@/hooks/useRequisitions'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Textarea, Select, Label, FormField } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { fmtCurrency } from '@/lib/utils'
import type { RequisitionInput, ReqPriority, ReqStatus } from '@/types'

const PRIORITIES: ReqPriority[] = ['High', 'Medium', 'Low']
const STATUSES:   ReqStatus[]   = ['Pending', 'Approved', 'Paid']

const EMPTY: RequisitionInput = {
  estate_id: '', category_id: null, category_name: '',
  description: '', reason: '', priority: 'Medium',
  quantity: 1, unit_cost: 0, vendor_cost: 0, vendor_name: '',
  status: 'Pending', requested_by_name: '',
  payment_method_id: null, payment_method_name: '',
  notes: '', payment_notes: '',
}

export function NewRequest() {
  const navigate   = useNavigate()
  const { profile }= useAuth()
  const { data: estates }  = useEstates(true)
  const { data: categories}= useCategories()
  const { data: payMethods}= usePaymentMethods()
  const createMut  = useCreateRequisition()

  const [form, setForm] = useState<RequisitionInput>({
    ...EMPTY, requested_by_name: profile?.full_name ?? ''
  })
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState('')

  const subtotal = form.quantity * form.unit_cost
  const markup   = form.vendor_cost > 0 ? subtotal - form.vendor_cost : 0

  function set<K extends keyof RequisitionInput>(k: K, v: RequisitionInput[K]) {
    setForm(f => ({ ...f, [k]: v }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!form.estate_id)    { setError('Property is required'); return }
    if (!form.category_name){ setError('Category is required'); return }
    if (!form.description)  { setError('Description is required'); return }
    try {
      const req = await createMut.mutateAsync(form)
      setSaved(req.req_code)
      setForm({ ...EMPTY, requested_by_name: profile?.full_name ?? '' })
    } catch (err: any) {
      setError(err.message ?? 'Failed to save request')
    }
  }

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">New Request</h1>
        <p className="text-gray-500 text-sm mt-1">Submit a maintenance or purchase request</p>
      </div>

      {saved && (
        <div className="mb-5 flex items-center gap-3 p-4 bg-green-50 border border-green-200 rounded-xl text-green-800">
          <CheckCircle size={20} className="text-green-600 flex-shrink-0"/>
          <div>
            <p className="font-semibold">Request saved — {saved}</p>
            <p className="text-sm mt-0.5">Form cleared and ready for the next entry.</p>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <Card className="mb-4">
          <CardHeader><CardTitle>Property &amp; Category</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField>
              <Label required>Property</Label>
              <Select value={form.estate_id} onChange={e => set('estate_id', e.target.value)} required>
                <option value="">Select property…</option>
                {(estates ?? []).map(e => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField>
              <Label required>Category</Label>
              <Select
                value={form.category_name}
                onChange={e => {
                  const cat = (categories ?? []).find(c => c.name === e.target.value)
                  set('category_name', e.target.value)
                  set('category_id', cat?.id ?? null)
                }}
                required
              >
                <option value="">Select…</option>
                {(categories ?? []).map(c => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField className="sm:col-span-2">
              <Label required>Description</Label>
              <Input
                value={form.description}
                onChange={e => set('description', e.target.value)}
                placeholder="What is needed?"
                required
              />
            </FormField>
            <FormField className="sm:col-span-2">
              <Label>Reason</Label>
              <Input
                value={form.reason}
                onChange={e => set('reason', e.target.value)}
                placeholder="Why is it needed?"
              />
            </FormField>
            <FormField>
              <Label>Priority</Label>
              <Select value={form.priority} onChange={e => set('priority', e.target.value as ReqPriority)}>
                {PRIORITIES.map(p => <option key={p}>{p}</option>)}
              </Select>
            </FormField>
            <FormField>
              <Label>Requested by</Label>
              <Input
                value={form.requested_by_name}
                onChange={e => set('requested_by_name', e.target.value)}
                placeholder="Name"
              />
            </FormField>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader><CardTitle>Costs</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <FormField>
              <Label>Quantity</Label>
              <Input
                type="number" min="0" step="any"
                value={form.quantity}
                onChange={e => set('quantity', parseFloat(e.target.value) || 0)}
              />
            </FormField>
            <FormField>
              <Label>Unit cost (UGX)</Label>
              <Input
                type="number" min="0" step="any"
                value={form.unit_cost || ''}
                onChange={e => set('unit_cost', parseFloat(e.target.value) || 0)}
                placeholder="0"
              />
            </FormField>
            <FormField>
              <Label>Subtotal (auto)</Label>
              <div className="px-3 py-2 text-sm font-semibold text-navy-700 bg-navy-50 rounded-lg border border-navy-200">
                {subtotal ? fmtCurrency(subtotal) : '—'}
              </div>
            </FormField>
            <FormField>
              <Label>Vendor cost (UGX)</Label>
              <Input
                type="number" min="0" step="any"
                value={form.vendor_cost || ''}
                onChange={e => set('vendor_cost', parseFloat(e.target.value) || 0)}
                placeholder="0"
              />
            </FormField>
            <FormField>
              <Label>Markup (auto)</Label>
              <div className="px-3 py-2 text-sm font-semibold text-navy-700 bg-navy-50 rounded-lg border border-navy-200">
                {subtotal ? fmtCurrency(markup) : '—'}
              </div>
            </FormField>
            <FormField>
              <Label>Vendor / contact</Label>
              <Input
                value={form.vendor_name}
                onChange={e => set('vendor_name', e.target.value)}
                placeholder="Vendor name"
              />
            </FormField>
          </CardBody>
        </Card>

        <Card className="mb-4">
          <CardHeader><CardTitle>Status &amp; Payment</CardTitle></CardHeader>
          <CardBody className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField>
              <Label>Status</Label>
              <Select value={form.status} onChange={e => set('status', e.target.value as ReqStatus)}>
                {STATUSES.map(s => <option key={s}>{s}</option>)}
              </Select>
            </FormField>
            <FormField>
              <Label>Payment method</Label>
              <Select
                value={form.payment_method_name}
                onChange={e => {
                  const pm = (payMethods ?? []).find(p => p.name === e.target.value)
                  set('payment_method_name', e.target.value)
                  set('payment_method_id', pm?.id ?? null)
                }}
              >
                <option value="">Select…</option>
                {(payMethods ?? []).map(p => (
                  <option key={p.id} value={p.name}>{p.name}</option>
                ))}
              </Select>
            </FormField>
            <FormField>
              <Label>Notes</Label>
              <Textarea
                value={form.notes}
                onChange={e => set('notes', e.target.value)}
                placeholder="Any additional instructions"
                rows={2}
              />
            </FormField>
            <FormField>
              <Label>Payment notes</Label>
              <Textarea
                value={form.payment_notes}
                onChange={e => set('payment_notes', e.target.value)}
                placeholder="Invoice ref, receipt no., pay to number…"
                rows={2}
              />
            </FormField>
          </CardBody>
        </Card>

        <div className="flex gap-3 justify-end">
          <Button type="button" variant="secondary" onClick={() => setForm({
            ...EMPTY, requested_by_name: profile?.full_name ?? ''
          })}>
            Clear
          </Button>
          <Button type="submit" disabled={createMut.isPending}>
            {createMut.isPending ? <><Spinner className="h-4 w-4"/>Saving…</> : 'Save request'}
          </Button>
        </div>
      </form>
    </div>
  )
}
