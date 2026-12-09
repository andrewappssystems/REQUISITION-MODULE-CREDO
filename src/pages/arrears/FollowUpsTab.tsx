import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { Input, Label, Select, Textarea, FormField } from '@/components/ui/Input'
import { useAuth } from '@/context/AuthContext'
import { useEstates } from '@/hooks/useEstates'
import { createArrearsFollowup, getArrearsFollowups, getArrearsTenancyOptions } from '@/lib/api'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import { ArrearsError, EmptyState, todayString } from './shared'

export function FollowUpsTab() {
  const { profile } = useAuth()
  const queryClient = useQueryClient()
  const { data: estates, error: estatesError } = useEstates(true)
  const [estateId, setEstateId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [promisesDue, setPromisesDue] = useState(false)
  const [tenancyId, setTenancyId] = useState('')
  const [followedUpOn, setFollowedUpOn] = useState(todayString())
  const [byName, setByName] = useState(profile?.full_name ?? '')
  const [note, setNote] = useState('')
  const [promiseDate, setPromiseDate] = useState('')
  const [promiseAmount, setPromiseAmount] = useState('')
  const [formError, setFormError] = useState<unknown>(null)

  const filters = useMemo(() => ({
    estateId: estateId || undefined,
    from: from || undefined,
    to: to || undefined,
    promisesDue,
  }), [estateId, from, to, promisesDue])
  const followups = useQuery({
    queryKey: ['arrears', 'followups', filters],
    queryFn: () => getArrearsFollowups(filters),
  })
  const tenantOptions = useQuery({
    queryKey: ['arrears', 'tenancy-options'],
    queryFn: getArrearsTenancyOptions,
  })
  const mutation = useMutation({
    mutationFn: () => createArrearsFollowup({
      tenancy_id: tenancyId,
      followed_up_on: followedUpOn,
      by_name: byName,
      note,
      promise_date: promiseDate || null,
      promise_amount: promiseAmount ? Number(promiseAmount) : null,
      created_by: profile?.id ?? null,
    }),
    onSuccess: async () => {
      setNote('')
      setPromiseDate('')
      setPromiseAmount('')
      setFormError(null)
      await queryClient.invalidateQueries({ queryKey: ['arrears', 'followups'] })
    },
  })

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!tenancyId || !note.trim() || !byName.trim()) {
      setFormError(new Error('Select a tenant and enter a follow-up name and note.'))
      return
    }
    if (promiseAmount && Number(promiseAmount) <= 0) {
      setFormError(new Error('Promise amount must be greater than zero.'))
      return
    }
    try {
      await mutation.mutateAsync()
    } catch (error) {
      setFormError(error)
    }
  }

  return (
    <div className="space-y-4">
      <ArrearsError error={estatesError}/>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <Card>
          <CardBody className="space-y-4">
            <h2 className="text-sm font-semibold text-gray-900">Recent follow-ups</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField>
                <Label htmlFor="followup-filter-estate">Estate</Label>
                <Select id="followup-filter-estate" value={estateId} onChange={event => setEstateId(event.target.value)}>
                  <option value="">All estates</option>
                  {(estates ?? []).map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
                </Select>
              </FormField>
              <FormField>
                <Label htmlFor="followup-filter-from">Date from</Label>
                <Input id="followup-filter-from" type="date" value={from} onChange={event => setFrom(event.target.value)}/>
              </FormField>
              <FormField>
                <Label htmlFor="followup-filter-to">Date to</Label>
                <Input id="followup-filter-to" type="date" value={to} onChange={event => setTo(event.target.value)}/>
              </FormField>
              <label className="flex items-center gap-2 self-end pb-2 text-sm text-gray-700">
                <input type="checkbox" checked={promisesDue} onChange={event => setPromisesDue(event.target.checked)} className="h-4 w-4 rounded border-gray-300"/>
                Promises due
              </label>
            </div>
            <ArrearsError error={followups.error}/>
            {followups.isLoading ? <p className="p-6 text-center text-sm text-gray-500">Loading follow-ups…</p> : !followups.data?.length ? (
              <EmptyState>No follow-ups match these filters.</EmptyState>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-sm">
                  <thead><tr className="bg-navy-600 text-white">
                    {['Date', 'Estate', 'Unit', 'Tenant', 'Followed up by', 'Note', 'Promise date / amount'].map(label => (
                      <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {followups.data.map(row => (
                      <tr key={row.id} className="border-t border-gray-100 even:bg-gray-50">
                        <td className="whitespace-nowrap px-3 py-3">{fmtDate(row.followed_up_on)}</td>
                        <td className="px-3 py-3">{row.estate_name}</td>
                        <td className="px-3 py-3">{row.unit_label}</td>
                        <td className="px-3 py-3 font-medium">{row.tenant_name}</td>
                        <td className="px-3 py-3">{row.by_name || '—'}</td>
                        <td className="max-w-xs whitespace-pre-wrap px-3 py-3">{row.note || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {row.promise_date ? fmtDate(row.promise_date) : '—'}
                          {row.promise_amount !== null ? ` · ${fmtCurrency(Number(row.promise_amount))}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h2 className="mb-4 text-sm font-semibold text-gray-900">Add follow-up</h2>
            <ArrearsError error={tenantOptions.error}/>
            <ArrearsError error={formError}/>
            <form onSubmit={submit} className="space-y-3">
              <FormField>
                <Label required htmlFor="followup-tenant">Tenant</Label>
                <Select id="followup-tenant" value={tenancyId} onChange={event => setTenancyId(event.target.value)} required disabled={tenantOptions.isLoading}>
                  <option value="">Select tenant</option>
                  {(tenantOptions.data ?? []).map(tenant => (
                    <option key={tenant.tenancy_id} value={tenant.tenancy_id}>
                      {tenant.estate_name} · {tenant.unit_label} · {tenant.tenant_name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField>
                <Label required htmlFor="followup-date">Date</Label>
                <Input id="followup-date" type="date" value={followedUpOn} onChange={event => setFollowedUpOn(event.target.value)} required/>
              </FormField>
              <FormField>
                <Label required htmlFor="followup-name">Followed up by</Label>
                <Input id="followup-name" value={byName} onChange={event => setByName(event.target.value)} required/>
              </FormField>
              <FormField>
                <Label required htmlFor="followup-note">Note</Label>
                <Textarea id="followup-note" rows={3} value={note} onChange={event => setNote(event.target.value)} required/>
              </FormField>
              <div className="grid grid-cols-2 gap-3">
                <FormField>
                  <Label htmlFor="followup-promise-date">Promise date</Label>
                  <Input id="followup-promise-date" type="date" value={promiseDate} onChange={event => setPromiseDate(event.target.value)}/>
                </FormField>
                <FormField>
                  <Label htmlFor="followup-promise-amount">Promise amount</Label>
                  <Input id="followup-promise-amount" type="number" min="0.01" step="0.01" value={promiseAmount} onChange={event => setPromiseAmount(event.target.value)}/>
                </FormField>
              </div>
              <Button type="submit" className="w-full" disabled={mutation.isPending || tenantOptions.isLoading || !!tenantOptions.error}>
                {mutation.isPending ? 'Saving follow-up…' : 'Save follow-up'}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
