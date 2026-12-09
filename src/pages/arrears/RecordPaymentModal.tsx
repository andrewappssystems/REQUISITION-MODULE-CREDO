import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Input, Label, Select, Textarea, FormField } from '@/components/ui/Input'
import { usePaymentMethods } from '@/hooks/useSettings'
import { createRentPayment } from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsTenant } from '@/types'
import { OccupancyModal } from '../occupancy/shared'
import { ArrearsError, PaidTill, todayString } from './shared'

export function RecordPaymentModal({
  tenant, enteredBy, onClose,
}: {
  tenant: ArrearsTenant
  enteredBy: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: methods, error: methodsError, isLoading: methodsLoading } = usePaymentMethods()
  const [amount, setAmount] = useState('')
  const [paidOn, setPaidOn] = useState(todayString())
  const [method, setMethod] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [savedTenant, setSavedTenant] = useState<ArrearsTenant | null>(null)
  const [refreshWarning, setRefreshWarning] = useState('')

  const mutation = useMutation({
    mutationFn: () => createRentPayment({
      tenancy_id: tenant.tenancy_id,
      amount: Number(amount),
      paid_on: paidOn,
      method: method || null,
      reference: reference.trim() || null,
      notes: notes.trim() || null,
      entered_by: enteredBy,
    }, tenant),
    onSuccess: async result => {
      setSavedTenant(result.tenant)
      setRefreshWarning(result.refreshError ?? '')
      setError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancies'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'estate-subtotals'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant', tenant.tenancy_id] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'enforcement'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'estate-totals'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancy-options'] }),
      ])
    },
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError(new Error('Payment amount must be greater than zero.'))
      return
    }
    if (!method) {
      setError(new Error('Select a payment method.'))
      return
    }
    try {
      await mutation.mutateAsync()
    } catch (reason) {
      setError(reason)
    }
  }

  return (
    <OccupancyModal title="Record rent payment" onClose={onClose}>
      {savedTenant ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            Payment saved. New balance: <strong>{fmtCurrency(Number(savedTenant.balance))}</strong>.
            {' '}Paid till: <strong><PaidTill date={savedTenant.paid_till} dueDay={savedTenant.rent_due_day}/></strong>.
          </div>
          {refreshWarning && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              Payment was recorded, but the latest balance could not be refreshed: {refreshWarning}
            </div>
          )}
          <Button type="button" className="w-full" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <ArrearsError error={methodsError}/>
          <ArrearsError error={error}/>
          <div className="rounded-lg bg-gray-50 p-3 text-sm">
            <p className="font-semibold text-gray-900">{tenant.tenant_name}</p>
            <p className="text-gray-600">{tenant.estate_name} · {tenant.unit_label} · Balance {fmtCurrency(Number(tenant.balance))}</p>
          </div>
          <FormField>
            <Label required htmlFor="arrears-payment-amount">Amount (UGX)</Label>
            <Input
              id="arrears-payment-amount"
              type="number"
              min="0.01"
              step="0.01"
              value={amount}
              onChange={event => setAmount(event.target.value)}
              required
            />
          </FormField>
          <FormField>
            <Label required htmlFor="arrears-paid-on">Paid on</Label>
            <Input id="arrears-paid-on" type="date" value={paidOn} onChange={event => setPaidOn(event.target.value)} required/>
          </FormField>
          <FormField>
            <Label required htmlFor="arrears-payment-method">Method</Label>
            <Select id="arrears-payment-method" value={method} onChange={event => setMethod(event.target.value)} required disabled={methodsLoading || !!methodsError}>
              <option value="">Select method</option>
              {(methods ?? []).map(item => <option key={item.id} value={item.name}>{item.name}</option>)}
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="arrears-payment-reference">Reference</Label>
            <Input id="arrears-payment-reference" value={reference} onChange={event => setReference(event.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="arrears-payment-notes">Notes</Label>
            <Textarea id="arrears-payment-notes" rows={3} value={notes} onChange={event => setNotes(event.target.value)}/>
          </FormField>
          <Button type="submit" className="w-full" disabled={mutation.isPending || methodsLoading || !!methodsError}>
            {mutation.isPending ? 'Saving payment…' : 'Save payment'}
          </Button>
        </form>
      )}
    </OccupancyModal>
  )
}
