import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Input, Label, Select, Textarea, FormField } from '@/components/ui/Input'
import { MonthYearPicker } from '@/components/arrears/MonthYearPicker'
import { TenantPicker } from '@/components/arrears/TenantPicker'
import { usePaymentMethods } from '@/hooks/useSettings'
import {
  arrearsStatusText, calculateArrearsMath, monthLabel, requiredAmountFor,
} from '@/lib/arrearsMath'
import { createRentPayment, setOpeningPaidTill } from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsTenant, TenantPickerOption } from '@/types'
import { OccupancyModal } from '../occupancy/shared'
import { ArrearsError, PaidTill, todayString } from './shared'

function isArrearsTenant(option: TenantPickerOption | null): option is ArrearsTenant {
  return option !== null &&
    typeof option.balance === 'number' &&
    typeof option.status === 'string' &&
    typeof option.opening_set === 'boolean' &&
    typeof option.latest_due_month === 'string' &&
    typeof option.paid_till_month === 'string' &&
    typeof option.months_behind === 'number' &&
    typeof option.partial_paid_amount === 'number' &&
    typeof option.partial_advance_amount === 'number' &&
    typeof option.ahead_months === 'number' &&
    typeof option.partial_for_month === 'string' &&
    typeof option.status_colour === 'string' &&
    typeof option.opening_amount === 'number' &&
    typeof option.latest_due_date === 'string' &&
    typeof option.charges_total === 'number' &&
    typeof option.payments_total === 'number'
}

function monthAfter(value: string) {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  const date = new Date(Date.UTC(year, month, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

function defaultPaymentMonth(row: ArrearsTenant) {
  return row.balance !== 0 ? monthAfter(row.paid_till_month) : row.latest_due_month.slice(0, 7)
}

function paymentPreview(row: ArrearsTenant, amount: number): string {
  const next = calculateArrearsMath({
    balance: row.balance - amount,
    monthly_rent: row.monthly_rent,
    latest_due_month: row.latest_due_month,
    opening_set: row.opening_set,
    move_in_date: row.move_in_date ?? undefined,
    current_status: row.status,
  })
  if (next.status === 'not_set') return "Set this tenant's paid-till month first"
  if (next.status === 'blue') {
    if (next.partial_advance_amount > 0) {
      return `Paid ahead to ${monthLabel(next.paid_till_month)}, with a partial advance of ${fmtCurrency(next.partial_advance_amount)} toward ${monthLabel(next.partial_for_month)}`
    }
    return `Paid ahead to ${monthLabel(next.paid_till_month)}`
  }
  if (next.partial_paid_amount > 0) {
    return `Paid till ${monthLabel(next.paid_till_month)}. Partial for ${monthLabel(next.partial_for_month)}: ${fmtCurrency(next.partial_paid_amount)} of ${fmtCurrency(row.monthly_rent)} paid`
  }
  return `After this payment: Paid till ${monthLabel(next.paid_till_month)}`
}

export function RecordPaymentModal({
  tenant, onClose,
}: {
  tenant: ArrearsTenant
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const { data: methods, error: methodsError, isLoading: methodsLoading } = usePaymentMethods()
  const [selectedTenancyId, setSelectedTenancyId] = useState(tenant.tenancy_id)
  const [selectedTenant, setSelectedTenant] = useState<ArrearsTenant | null>(tenant)
  const [targetMonth, setTargetMonth] = useState(defaultPaymentMonth(tenant))
  const [amount, setAmount] = useState(String(requiredAmountFor(targetMonth, tenant)))
  const [paidOn, setPaidOn] = useState(todayString())
  const [method, setMethod] = useState('')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [openingMonth, setOpeningMonth] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [savedTenant, setSavedTenant] = useState<ArrearsTenant | null>(null)

  const paymentMutation = useMutation({
    mutationFn: () => createRentPayment({
      tenancy_id: selectedTenancyId,
      amount: Number(amount),
      paid_on: paidOn,
      method: method || null,
      reference: reference.trim() || null,
      notes: notes.trim() || null,
    }),
    onSuccess: async result => {
      setSavedTenant(result)
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })

  const openingMutation = useMutation({
    mutationFn: () => setOpeningPaidTill(selectedTenancyId, `${openingMonth}-01`),
    onSuccess: async result => {
      setSelectedTenant(result)
      setOpeningMonth('')
      setTargetMonth(defaultPaymentMonth(result))
      setAmount(String(requiredAmountFor(defaultPaymentMonth(result), result)))
      setError(null)
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })

  const preview = useMemo(() => {
    if (!selectedTenant || !Number.isFinite(Number(amount))) return ''
    return paymentPreview(selectedTenant, Number(amount))
  }, [amount, selectedTenant])

  function chooseTenant(id: string, option: TenantPickerOption | null) {
    setSelectedTenancyId(id)
    setError(null)
    if (!isArrearsTenant(option)) {
      setSelectedTenant(null)
      setTargetMonth('')
      setAmount('')
      setOpeningMonth('')
      return
    }
    const target = defaultPaymentMonth(option)
    setSelectedTenant(option)
    setTargetMonth(target)
    setAmount(String(requiredAmountFor(target, option)))
    setOpeningMonth(option.opening_paid_till_date?.slice(0, 7) ?? '')
  }

  function chooseTargetMonth(value: string) {
    setTargetMonth(value)
    if (selectedTenant && value) {
      setAmount(String(requiredAmountFor(`${value}-01`, selectedTenant)))
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!selectedTenant) {
      setError(new Error('Select a tenant with an available arrears balance.'))
      return
    }
    if (selectedTenant.status === 'not_set') {
      setError(new Error("Set this tenant's paid-till month first"))
      return
    }
    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
      setError(new Error('Payment amount must be greater than zero.'))
      return
    }
    if (!method) {
      setError(new Error('Select a payment method.'))
      return
    }
    try {
      await paymentMutation.mutateAsync()
    } catch (reason) {
      setError(reason)
    }
  }

  return (
    <OccupancyModal title="Record rent payment" onClose={onClose}>
      {savedTenant ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            Payment saved. New line: Paid till <strong><PaidTill date={savedTenant.paid_till_month}/></strong>.
            {' '}<strong>{arrearsStatusText(savedTenant)}</strong>.
            {' '}{fmtCurrency(Number(savedTenant.balance))} balance.
          </div>
          <Button type="button" className="w-full" onClick={onClose}>Done</Button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <ArrearsError error={methodsError}/>
          <ArrearsError error={error}/>
          <TenantPicker
            idPrefix="payment"
            value={selectedTenancyId}
            initialEstateId={tenant.estate_id}
            initialTenancyId={tenant.tenancy_id}
            initialIncludeVacated={tenant.is_vacated}
            onChange={chooseTenant}
          />

          {selectedTenant && (
            <div className="rounded-lg bg-gray-50 p-3 text-sm">
              <p className="font-semibold text-gray-900">{selectedTenant.tenant_name}</p>
              <p className="text-gray-600">
                {selectedTenant.status === 'not_set'
                  ? "Set this tenant's paid-till month first"
                  : `Paid till ${monthLabel(selectedTenant.paid_till_month)}, ${
                    selectedTenant.balance > 0
                      ? `owes ${selectedTenant.months_behind} months, ${fmtCurrency(selectedTenant.balance)}`
                      : selectedTenant.status === 'blue'
                        ? `paid ahead ${selectedTenant.ahead_months} months`
                        : 'up to date'
                  }`}
              </p>
            </div>
          )}

          {selectedTenant?.status === 'not_set' && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-medium text-amber-900">Set this tenant&apos;s paid-till month first</p>
              <MonthYearPicker
                idPrefix="payment-opening-month"
                value={openingMonth}
                onChange={setOpeningMonth}
                minYear={2024}
                maxYear={2028}
              />
              <Button
                type="button"
                size="sm"
                disabled={!openingMonth || openingMutation.isPending}
                onClick={() => openingMutation.mutate()}
              >
                {openingMutation.isPending ? 'Saving…' : 'Set paid-till month'}
              </Button>
              <ArrearsError error={openingMutation.error}/>
            </div>
          )}

          <FormField>
            <Label required>Paid till month</Label>
            <MonthYearPicker
              idPrefix="payment-target-month"
              value={targetMonth}
              onChange={chooseTargetMonth}
              minYear={2024}
              maxYear={2028}
            />
          </FormField>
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
          {preview && (
            <p role="status" className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
              {preview}
            </p>
          )}
          <Button
            type="submit"
            className="w-full"
            disabled={paymentMutation.isPending || methodsLoading || !!methodsError || !selectedTenancyId || selectedTenant?.status === 'not_set'}
          >
            {paymentMutation.isPending ? 'Saving payment…' : 'Save payment'}
          </Button>
        </form>
      )}
    </OccupancyModal>
  )
}
