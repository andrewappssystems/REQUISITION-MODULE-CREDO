import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { getLumpSumEndDate, setLumpSumEndDate } from '@/lib/api'
import { fmtDate } from '@/lib/utils'
import { isLumpSumRetired, localDateString } from '@/lib/lumpSumRetirement'
import { LUMP_SUM_END_DATE_QUERY_KEY } from '@/hooks/useSettings'

function TagList({
  title, table, items, isLoading
}: {
  title: string
  table: 'categories' | 'payment_methods'
  items: any[]
  isLoading: boolean
}) {
  const qc = useQueryClient()
  const [newName, setNewName] = useState('')

  const addMut = useMutation({
    mutationFn: async (name: string) => {
      const maxOrder = items.reduce((m: number, i: any) => Math.max(m, i.sort_order), 0)
      const { error } = await supabase.from(table).insert({ name, sort_order: maxOrder + 1 })
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: [table] }); setNewName('') }
  })

  const toggleMut = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const { error } = await supabase.from(table).update({ active }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [table] })
  })

  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardBody>
        {isLoading ? <PageLoader/> : (
          <div className="space-y-1 mb-4">
            {items.map(item => (
              <div key={item.id} className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-gray-50 group">
                <span className={`text-sm ${item.active ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                  {item.name}
                </span>
                <button
                  onClick={() => toggleMut.mutate({ id: item.id, active: !item.active })}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-500 transition-all"
                >
                  <Trash2 size={13}/>
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2 mt-2">
          <Input
            placeholder={`Add ${title.toLowerCase()}…`}
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) addMut.mutate(newName.trim()) }}
            className="text-sm"
          />
          <Button
            size="sm" variant="secondary"
            onClick={() => newName.trim() && addMut.mutate(newName.trim())}
            disabled={!newName.trim() || addMut.isPending}
          >
            <Plus size={14}/>
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

export function Settings() {
  const qc = useQueryClient()
  const [retirementDate, setRetirementDate] = useState('')
  const [editingRetirementDate, setEditingRetirementDate] = useState(false)
  const [retirementError, setRetirementError] = useState('')
  const lumpSumSetting = useQuery({
    queryKey: LUMP_SUM_END_DATE_QUERY_KEY,
    queryFn: getLumpSumEndDate,
    staleTime: 0,
  })
  const configuredEndDate = lumpSumSetting.data
  const isCurrentlyRetired = isLumpSumRetired(configuredEndDate)

  useEffect(() => {
    if (lumpSumSetting.data !== undefined) setRetirementDate(lumpSumSetting.data)
  }, [lumpSumSetting.data])

  const saveRetirementDate = useMutation({
    mutationFn: setLumpSumEndDate,
    onSuccess: async (_data, value) => {
      setRetirementDate(value)
      setEditingRetirementDate(false)
      setRetirementError('')
      await qc.invalidateQueries({ queryKey: LUMP_SUM_END_DATE_QUERY_KEY })
    },
    onError: (error: unknown) => {
      setRetirementError(error instanceof Error ? error.message : 'Could not update the lump-sum end date.')
    },
  })

  const { data: categories,    isLoading: catLoading }  = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data } = await supabase.from('categories').select('*').order('sort_order')
      return data ?? []
    }
  })

  const { data: payMethods, isLoading: pmLoading } = useQuery({
    queryKey: ['payment_methods'],
    queryFn: async () => {
      const { data } = await supabase.from('payment_methods').select('*').order('sort_order')
      return data ?? []
    }
  })

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 text-sm mt-1">Manage categories and payment methods used across the system</p>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader><CardTitle>Rent Collected (lump sums)</CardTitle></CardHeader>
          <CardBody className="space-y-4">
            {lumpSumSetting.isLoading ? <PageLoader/> : lumpSumSetting.error ? (
              <p role="alert" className="text-sm text-red-700">
                Could not load the lump-sum retirement setting: {lumpSumSetting.error.message}
              </p>
            ) : (
              <>
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    {configuredEndDate
                      ? isCurrentlyRetired
                        ? `Retired from ${fmtDate(configuredEndDate)}`
                        : `Scheduled to retire on ${fmtDate(configuredEndDate)}`
                      : 'Never retire'}
                  </p>
                  <p className="mt-1 text-xs text-gray-500">
                    Lump sums count before the end date; tenant payments count on or after it.
                    {configuredEndDate === '' && ' An empty end date keeps lump sums active indefinitely.'}
                  </p>
                </div>

                {retirementError && (
                  <p role="alert" className="text-sm text-red-700">{retirementError}</p>
                )}

                <div className="flex flex-wrap gap-2">
                  {!isCurrentlyRetired && (
                    <Button
                      variant="secondary"
                      disabled={saveRetirementDate.isPending}
                      onClick={() => {
                        const today = localDateString()
                        if (window.confirm(
                          `Retire the Rent Collected tab today (${fmtDate(today)})? Lump sums will stop counting from today, and all rent must be entered as tenant payments.`
                        )) {
                          saveRetirementDate.mutate(today)
                        }
                      }}
                    >
                      Retire now
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    disabled={saveRetirementDate.isPending}
                    onClick={() => {
                      setRetirementError('')
                      setEditingRetirementDate(value => !value)
                    }}
                  >
                    Change date
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={saveRetirementDate.isPending || configuredEndDate === ''}
                    onClick={() => saveRetirementDate.mutate('')}
                  >
                    Never retire
                  </Button>
                  {isCurrentlyRetired && (
                    <Link
                      to="/revenue"
                      className="inline-flex items-center rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Rent Collected history
                    </Link>
                  )}
                </div>

                {editingRetirementDate && (
                  <div className="flex flex-wrap items-end gap-2 border-t border-gray-100 pt-4">
                    <div className="w-full max-w-xs">
                      <label htmlFor="lump-sum-end-date" className="mb-1 block text-sm font-medium text-gray-700">
                        Lump-sum end date
                      </label>
                      <Input
                        id="lump-sum-end-date"
                        type="date"
                        value={retirementDate}
                        onChange={event => setRetirementDate(event.target.value)}
                      />
                    </div>
                    <Button
                      disabled={!retirementDate || saveRetirementDate.isPending}
                      onClick={() => saveRetirementDate.mutate(retirementDate)}
                    >
                      {saveRetirementDate.isPending ? 'Saving…' : 'Save date'}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setRetirementDate(lumpSumSetting.data ?? '2027-01-01')
                        setEditingRetirementDate(false)
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                )}
              </>
            )}
          </CardBody>
        </Card>

        <TagList
          title="Categories" table="categories"
          items={categories ?? []} isLoading={catLoading}
        />
        <TagList
          title="Payment Methods" table="payment_methods"
          items={payMethods ?? []} isLoading={pmLoading}
        />

        <Card>
          <CardHeader><CardTitle>Priorities</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-1">
              {['High','Medium','Low'].map(p => (
                <div key={p} className="flex items-center py-1.5 px-2">
                  <span className="text-sm text-gray-900">{p}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-3">Priorities are fixed and cannot be changed.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Statuses</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-1">
              {['Pending','Paid','Rejected'].map(s => (
                <div key={s} className="flex items-center py-1.5 px-2">
                  <span className="text-sm text-gray-900">{s}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-3">Statuses are fixed — they drive reports and conditional formatting.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
