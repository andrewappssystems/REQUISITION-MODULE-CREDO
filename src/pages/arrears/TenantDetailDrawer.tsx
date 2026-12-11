import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Input, Label, Textarea, FormField } from '@/components/ui/Input'
import { TenantPicker } from '@/components/arrears/TenantPicker'
import {
  getArrearsTenantDetail, createArrearsFollowup, createArrearsAdjustment,
  deleteArrearsAdjustment, updateArrearsOpeningPosition,
} from '@/lib/api'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { ArrearsTenant, Profile } from '@/types'
import { ArrearsError, todayString } from './shared'

const OPENING_AS_OF = '2026-12-31'

export function TenantDetailDrawer({
  tenant, profile, onClose,
}: {
  tenant: ArrearsTenant
  profile: Profile | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const originalOpeningPaidTill = tenant.opening_paid_till_date ?? ''
  const [followupDate, setFollowupDate] = useState(todayString())
  const [followupTenancyId, setFollowupTenancyId] = useState(tenant.tenancy_id)
  const [byName, setByName] = useState(profile?.full_name ?? '')
  const [followupNote, setFollowupNote] = useState('')
  const [promiseDate, setPromiseDate] = useState('')
  const [promiseAmount, setPromiseAmount] = useState('')
  const [openingAmount, setOpeningAmount] = useState(String(tenant.opening_amount ?? 0))
  const [openingPaidTill, setOpeningPaidTill] = useState(tenant.opening_paid_till_date ?? '')
  const [adjustmentDate, setAdjustmentDate] = useState(todayString())
  const [adjustmentAmount, setAdjustmentAmount] = useState('')
  const [adjustmentNote, setAdjustmentNote] = useState('')
  const [formError, setFormError] = useState<unknown>(null)

  const openingMutation = useMutation({
    mutationFn: () => updateArrearsOpeningPosition({
      tenancy_id: tenant.tenancy_id,
      as_of: OPENING_AS_OF,
      amount: Number(openingAmount),
      paid_till_date: openingPaidTill || null,
      paid_till_text: openingPaidTill === originalOpeningPaidTill ? undefined : openingPaidTill || null,
    }),
    onSuccess: async () => {
      setFormError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['arrears'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant-picker', 'vacated'] }),
      ])
    },
  })
  const detail = useQuery({
    queryKey: ['arrears', 'tenant', tenant.tenancy_id],
    queryFn: () => getArrearsTenantDetail(tenant.tenancy_id),
  })
  const followupMutation = useMutation({
    mutationFn: () => createArrearsFollowup({
      tenancy_id: followupTenancyId,
      followed_up_on: followupDate,
      by_name: byName,
      note: followupNote,
      promise_date: promiseDate || null,
      promise_amount: promiseAmount ? Number(promiseAmount) : null,
      created_by: profile?.id ?? null,
    }),
    onSuccess: async () => {
      setFollowupNote('')
      setPromiseDate('')
      setPromiseAmount('')
      setFormError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant', followupTenancyId] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'followups'] }),
      ])
    },
  })
  const adjustmentMutation = useMutation({
    mutationFn: () => createArrearsAdjustment({
      tenancy_id: tenant.tenancy_id,
      due_date: adjustmentDate,
      amount: Number(adjustmentAmount),
      note: adjustmentNote,
    }),
    onSuccess: async () => {
      setAdjustmentAmount('')
      setAdjustmentNote('')
      setFormError(null)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant', tenant.tenancy_id] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancies'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'estate-subtotals'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'enforcement'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancy-options'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant-picker', 'vacated'] }),
      ])
    },
  })
  const deleteMutation = useMutation({
    mutationFn: deleteArrearsAdjustment,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant', tenant.tenancy_id] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancies'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'estate-subtotals'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'summary'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'enforcement'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenancy-options'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears', 'tenant-picker', 'vacated'] }),
      ])
    },
  })

  async function submitFollowup(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!followupNote.trim() || !byName.trim()) {
      setFormError(new Error('Follow-up note and the name of the person following up are required.'))
      return
    }
    if (promiseAmount && Number(promiseAmount) <= 0) {
      setFormError(new Error('Promise amount must be greater than zero.'))
      return
    }
    try {
      await followupMutation.mutateAsync()
    } catch (error) {
      setFormError(error)
    }
  }

  async function submitOpeningPosition(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!Number.isFinite(Number(openingAmount)) || Number(openingAmount) < 0) {
      setFormError(new Error('Enter a valid opening balance.'))
      return
    }
    try {
      await openingMutation.mutateAsync()
    } catch (error) {
      setFormError(error)
    }
  }

  async function submitAdjustment(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (Number(adjustmentAmount) <= 0 || !adjustmentNote.trim()) {
      setFormError(new Error('Enter a positive adjustment amount and a required note.'))
      return
    }
    try {
      await adjustmentMutation.mutateAsync()
    } catch (error) {
      setFormError(error)
    }
  }

  async function removeAdjustment(id: string) {
    if (!window.confirm('Delete this adjustment charge? This cannot be undone.')) return
    setFormError(null)
    try {
      await deleteMutation.mutateAsync(id)
    } catch (error) {
      setFormError(error)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/50">
      <aside className="flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-white shadow-xl" aria-label={`Tenant details for ${tenant.tenant_name}`}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-gray-900">{tenant.tenant_name}</h2>
            <p className="text-sm text-gray-500">{tenant.estate_name} · {tenant.unit_label}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close tenant details" className="rounded p-2 text-gray-500 hover:bg-gray-100">
            <X size={20}/>
          </button>
        </div>

        <div className="space-y-5 p-5">
          <div className="grid gap-3 rounded-lg bg-gray-50 p-4 sm:grid-cols-3">
            <Info title="Monthly rent" value={fmtCurrency(Number(tenant.monthly_rent))}/>
            <Info title="Rent due day" value={`Day ${tenant.rent_due_day}`}/>
            <Info
              title="Opening balance"
              value={`${fmtCurrency(Number(tenant.opening_amount))}${tenant.opening_as_of ? ` as of ${fmtDate(tenant.opening_as_of)}` : ''}`}
            />
          </div>

          {(profile?.role === 'finance' || profile?.role === 'manager') && (
            <details className="rounded-lg border border-gray-200">
              <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-800">
                Edit opening balance and paid-till date
              </summary>
              <form onSubmit={submitOpeningPosition} className="grid gap-3 border-t border-gray-100 p-4 sm:grid-cols-2">
                <p className="text-sm text-gray-600 sm:col-span-2">
                  Enter the starting position as of 31 December 2026. This is a baseline, not a recorded payment;
                  payments and charges from 1 January 2027 onward are recorded separately.
                </p>
                <p className="self-center text-sm text-gray-700">
                  Opening date: <strong>31 Dec 2026</strong>
                </p>
                <FormField>
                  <Label required htmlFor="opening-amount">Opening balance (UGX)</Label>
                  <Input
                    id="opening-amount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={openingAmount}
                    onChange={event => setOpeningAmount(event.target.value)}
                    required
                  />
                </FormField>
                <FormField>
                  <Label htmlFor="opening-paid-till">Paid till (optional)</Label>
                  <Input
                    id="opening-paid-till"
                    type="date"
                    value={openingPaidTill}
                    onChange={event => setOpeningPaidTill(event.target.value)}
                  />
                </FormField>
                <div className="flex items-end justify-end">
                  <Button type="submit" disabled={openingMutation.isPending || openingAmount === ''}>
                    {openingMutation.isPending ? 'Saving…' : 'Save opening position'}
                  </Button>
                </div>
                <div className="sm:col-span-2">
                  <ArrearsError error={formError ?? openingMutation.error}/>
                </div>
              </form>
            </details>
          )}

          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Ledger</h3>
            <ArrearsError error={detail.error}/>
            {detail.isLoading ? <p className="p-4 text-sm text-gray-500">Loading ledger…</p> : !detail.data?.ledger.length ? (
              <p className="rounded-lg border border-gray-200 p-4 text-sm text-gray-500">No charges or payments have been recorded after the opening balance.</p>
            ) : (
              <ScrollTable className="rounded-lg border border-gray-200">
                <table className="w-full min-w-[560px] text-sm">
                  <thead><tr className="bg-gray-50">
                    {['Date', 'Entry', 'Charge / payment', 'Running balance', ''].map(label => (
                      <th key={label} className="px-3 py-2 text-left text-xs font-medium uppercase text-gray-500">{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {detail.data.ledger.map(entry => (
                      <tr key={entry.id} className="border-t border-gray-100">
                        <td className="whitespace-nowrap px-3 py-2">{fmtDate(entry.date)}</td>
                        <td className="px-3 py-2">
                          <span>{entry.description}</span>
                          {entry.note && <p className="mt-0.5 text-xs text-gray-500">{entry.note}</p>}
                        </td>
                        <td className={`whitespace-nowrap px-3 py-2 ${entry.amount < 0 ? 'text-green-700' : 'text-gray-800'}`}>
                          {entry.amount < 0 ? '−' : ''}{fmtCurrency(Math.abs(entry.amount))}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-medium">{fmtCurrency(entry.balance)}</td>
                        <td className="px-3 py-2">
                          {profile?.role === 'manager' && entry.deletable && (
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              disabled={deleteMutation.isPending}
                              onClick={() => void removeAdjustment(entry.id)}
                            >
                              Delete
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
          </section>

          <ArrearsError error={formError}/>
          <details className="rounded-lg border border-gray-200">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-800">Add a follow-up</summary>
            <form onSubmit={submitFollowup} className="grid gap-3 border-t border-gray-100 p-4 sm:grid-cols-2">
              <FormField className="sm:col-span-2">
                <TenantPicker
                  idPrefix="drawer-followup"
                  value={followupTenancyId}
                  initialEstateId={tenant.estate_id}
                  initialTenancyId={tenant.tenancy_id}
                  initialIncludeVacated={tenant.is_vacated}
                  onChange={id => setFollowupTenancyId(id)}
                />
              </FormField>
              <FormField>
                <Label required htmlFor="drawer-followup-date">Date</Label>
                <Input id="drawer-followup-date" type="date" value={followupDate} onChange={event => setFollowupDate(event.target.value)} required/>
              </FormField>
              <FormField>
                <Label required htmlFor="drawer-followup-by">Followed up by</Label>
                <Input id="drawer-followup-by" value={byName} onChange={event => setByName(event.target.value)} required/>
              </FormField>
              <FormField className="sm:col-span-2">
                <Label required htmlFor="drawer-followup-note">Note</Label>
                <Textarea id="drawer-followup-note" rows={3} value={followupNote} onChange={event => setFollowupNote(event.target.value)} required/>
              </FormField>
              <FormField>
                <Label htmlFor="drawer-promise-date">Promise date</Label>
                <Input id="drawer-promise-date" type="date" value={promiseDate} onChange={event => setPromiseDate(event.target.value)}/>
              </FormField>
              <FormField>
                <Label htmlFor="drawer-promise-amount">Promise amount (UGX)</Label>
                <Input id="drawer-promise-amount" type="number" min="0.01" step="0.01" value={promiseAmount} onChange={event => setPromiseAmount(event.target.value)}/>
              </FormField>
              <Button type="submit" className="sm:col-span-2" disabled={followupMutation.isPending || !followupTenancyId}>
                {followupMutation.isPending ? 'Saving follow-up…' : 'Save follow-up'}
              </Button>
            </form>
          </details>

          <section>
            <h3 className="mb-2 text-sm font-semibold text-gray-900">Follow-up history</h3>
            {detail.data?.followups.length ? (
              <ul className="space-y-2">
                {detail.data.followups.map(item => (
                  <li key={item.id} className="rounded-lg border border-gray-200 p-3 text-sm">
                    <p className="font-medium text-gray-800">{fmtDate(item.followed_up_on)} · {item.by_name || '—'}</p>
                    <p className="mt-1 text-gray-600">{item.note || '—'}</p>
                    {(item.promise_date || item.promise_amount) && (
                      <p className="mt-1 text-xs text-gray-500">
                        Promise: {item.promise_date ? fmtDate(item.promise_date) : 'date not set'}
                        {item.promise_amount ? ` · ${fmtCurrency(Number(item.promise_amount))}` : ''}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-gray-500">No follow-ups recorded.</p>}
          </section>

          <details className="rounded-lg border border-amber-200">
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-800">Record a negative adjustment</summary>
            <form onSubmit={submitAdjustment} className="grid gap-3 border-t border-amber-100 p-4 sm:grid-cols-2">
              <FormField>
                <Label required htmlFor="adjustment-date">Charge date</Label>
                <Input id="adjustment-date" type="date" value={adjustmentDate} onChange={event => setAdjustmentDate(event.target.value)} required/>
              </FormField>
              <FormField>
                <Label required htmlFor="adjustment-amount">Amount to credit (UGX)</Label>
                <Input id="adjustment-amount" type="number" min="0.01" step="0.01" value={adjustmentAmount} onChange={event => setAdjustmentAmount(event.target.value)} required/>
              </FormField>
              <FormField className="sm:col-span-2">
                <Label required htmlFor="adjustment-note">Required note</Label>
                <Textarea id="adjustment-note" rows={2} value={adjustmentNote} onChange={event => setAdjustmentNote(event.target.value)} required/>
              </FormField>
              <Button type="submit" variant="secondary" className="sm:col-span-2" disabled={adjustmentMutation.isPending}>
                {adjustmentMutation.isPending ? 'Saving adjustment…' : 'Save adjustment'}
              </Button>
            </form>
          </details>
        </div>
      </aside>
    </div>
  )
}

function Info({ title, value }: { title: string; value: string }) {
  return <div><p className="text-xs text-gray-500">{title}</p><p className="mt-1 text-sm font-semibold text-gray-900">{value}</p></div>
}
