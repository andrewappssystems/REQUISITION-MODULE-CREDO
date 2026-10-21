import { useState, type FormEvent } from 'react'
import { CheckCircle } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getRevenueEntries, createRevenueEntry } from '@/lib/api'
import { useEstates } from '@/hooks/useEstates'
import { useAuth } from '@/context/AuthContext'
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea, Label, FormField } from '@/components/ui/Input'
import { Spinner, PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { RevenueInput } from '@/types'

const EMPTY: RevenueInput = {
  estate_id: '', period_from: '', period_to: '', amount: 0, notes: ''
}

export function Revenue() {
  const { profile }       = useAuth()
  const qc                = useQueryClient()
  const { data: estates } = useEstates(true)
  const [form, setForm]   = useState<RevenueInput>(EMPTY)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const { data: entries, isLoading, error: entriesError } = useQuery({
    queryKey: ['revenue'],
    queryFn:  () => getRevenueEntries(),
  })

  const overlappingEntry = (entries ?? []).find(entry =>
    entry.estate_id === form.estate_id &&
    form.period_from !== '' &&
    form.period_to !== '' &&
    entry.period_from <= form.period_to &&
    entry.period_to >= form.period_from
  )

  const createMut = useMutation({
    mutationFn: (input: RevenueInput) => {
      if (!profile) throw new Error('Not authenticated')
      return createRevenueEntry(input, profile.id)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['revenue'] })
      setSaved(true)
      setForm(EMPTY)
      setTimeout(() => setSaved(false), 3000)
    },
  })

  function set<K extends keyof RevenueInput>(k: K, v: RevenueInput[K]) {
    setForm(f => ({ ...f, [k]: v }))
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!form.estate_id)   { setError('Property is required'); return }
    if (!form.period_from) { setError('Period From is required'); return }
    if (!form.period_to)   { setError('Period To is required'); return }
    if (!form.amount)      { setError('Amount is required'); return }
    if (form.period_to < form.period_from) {
      setError('Period To must be on or after Period From'); return
    }
    if (overlappingEntry && !window.confirm(
      `A rent entry already exists for this estate during ${fmtDate(overlappingEntry.period_from)} to ${fmtDate(overlappingEntry.period_to)}. Save another overlapping entry anyway?`
    )) return
    try {
      await createMut.mutateAsync(form)
    } catch (err: any) {
      setError(err.message ?? 'Failed to save')
    }
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Rent Collected</h1>
        <p className="text-gray-500 text-sm mt-1">Log monthly rent collected per estate per period</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Entry form */}
        <div className="lg:col-span-1">
          <Card>
            <CardHeader><CardTitle>Log rent collected</CardTitle></CardHeader>
            <CardBody>
              {saved && (
                <div className="mb-4 flex items-center gap-2 p-3 bg-green-50 border border-green-200 rounded-lg text-green-800 text-sm">
                  <CheckCircle size={16} className="text-green-600 flex-shrink-0"/>
                  Saved successfully
                </div>
              )}
              {error && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                  {error}
                </div>
              )}
              {overlappingEntry && (
                <div role="alert" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                  <strong>Check for a duplicate:</strong> this estate already has a rent entry for
                  {' '}{fmtDate(overlappingEntry.period_from)} – {fmtDate(overlappingEntry.period_to)}
                  {' '}({fmtCurrency(overlappingEntry.amount)}). Confirm before saving another entry for an overlapping period.
                </div>
              )}
              <form onSubmit={handleSubmit} className="space-y-4">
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
                  <Label required>Period from</Label>
                  <Input type="date" value={form.period_from}
                    onChange={e => set('period_from', e.target.value)} required/>
                </FormField>
                <FormField>
                  <Label required>Period to</Label>
                  <Input type="date" value={form.period_to}
                    onChange={e => set('period_to', e.target.value)} required/>
                </FormField>
                <FormField>
                  <Label required>Rent collected (UGX)</Label>
                  <Input type="number" min="0" step="any"
                    value={form.amount || ''}
                    onChange={e => set('amount', parseFloat(e.target.value) || 0)}
                    placeholder="0" required/>
                </FormField>
                <FormField>
                  <Label>Notes</Label>
                  <Textarea rows={2} value={form.notes}
                    onChange={e => set('notes', e.target.value)}
                    placeholder="Optional"/>
                </FormField>
                <Button type="submit" className="w-full" disabled={createMut.isPending || isLoading || !!entriesError}>
                  {createMut.isPending
                    ? <><Spinner className="h-4 w-4"/>Saving…</>
                    : isLoading ? 'Checking existing entries…' : 'Save entry'}
                </Button>
              </form>
            </CardBody>
          </Card>
        </div>

        {/* Entries list */}
        <div className="lg:col-span-2">
          <Card>
            <CardHeader><CardTitle>Recent entries</CardTitle></CardHeader>
            {entriesError ? (
              <div role="alert" className="p-5 text-sm text-red-700">
                Could not check existing revenue entries. Reload this page before saving to avoid a duplicate.
              </div>
            ) : isLoading ? <div className="p-6"><PageLoader/></div> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-600 text-white">
                      {['Property','Period From','Period To','Rent Collected','Notes','Entered'].map(h => (
                        <th key={h} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(entries ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-10 text-gray-400">
                          No entries yet
                        </td>
                      </tr>
                    ) : (entries ?? []).map((r, i) => (
                      <tr key={r.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="px-4 py-2.5 font-medium">{r.estate_name}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(r.period_from)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-gray-600">{fmtDate(r.period_to)}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-green-700">
                          {fmtCurrency(r.amount)}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500 text-xs">{r.notes ?? '—'}</td>
                        <td className="px-4 py-2.5 whitespace-nowrap text-gray-400 text-xs">
                          {fmtDate(r.entered_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}
