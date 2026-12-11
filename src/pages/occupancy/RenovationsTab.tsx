import { useState, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { useEstates } from '@/hooks/useEstates'
import {
  useCreateUnitRenovation, useUnitRenovationsPage, useUpdateUnitRenovation,
} from '@/hooks/useOccupancy'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea, Label, FormField } from '@/components/ui/Input'
import { fmtDate } from '@/lib/utils'
import type { UnitRenovation, UnitRenovationInput } from '@/types'
import {
  EmptyState, ListLoading, OccupancyError, OccupancyModal, Pagination,
} from './shared'

const STATUSES: UnitRenovation['status'][] = [
  'Needs renovation', 'In progress', 'Ready', 'Occupied',
]

const EMPTY: UnitRenovationInput = {
  estate_id: null,
  estate_name: null,
  unit_label: null,
  size: null,
  effective_date: null,
  status: 'Needs renovation',
  comment: null,
}

function RenovationFormModal({
  renovation, onClose,
}: {
  renovation?: UnitRenovation
  onClose: () => void
}) {
  const { data: estates = [], error: estatesError } = useEstates(false)
  const create = useCreateUnitRenovation()
  const update = useUpdateUnitRenovation()
  const [form, setForm] = useState<UnitRenovationInput>(() => renovation ? ({
    estate_id: renovation.estate_id,
    estate_name: renovation.estate_name,
    unit_label: renovation.unit_label,
    size: renovation.size,
    effective_date: renovation.effective_date,
    status: renovation.status,
    comment: renovation.comment,
  }) : EMPTY)
  const isPending = create.isPending || update.isPending
  const error = create.error ?? update.error ?? estatesError

  function set<K extends keyof UnitRenovationInput>(key: K, value: UnitRenovationInput[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const estate = estates.find(item => item.id === form.estate_id)
    const input = {
      ...form,
      estate_name: estate?.name ?? form.estate_name,
      unit_label: form.unit_label?.trim() || null,
      size: form.size?.trim() || null,
      comment: form.comment?.trim() || null,
    }
    if (renovation) {
      update.mutate({ id: renovation.id, patch: input }, { onSuccess: onClose })
    } else {
      create.mutate(input, { onSuccess: onClose })
    }
  }

  return (
    <OccupancyModal title={renovation ? 'Edit renovation' : 'Add renovation'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={error}/>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField>
            <Label htmlFor="renovation-estate">Estate</Label>
            <Select
              id="renovation-estate"
              value={form.estate_id ?? ''}
              onChange={event => {
                const estate = estates.find(item => item.id === event.target.value)
                setForm(current => ({
                  ...current,
                  estate_id: event.target.value || null,
                  estate_name: estate?.name ?? null,
                }))
              }}
            >
              <option value="">No estate</option>
              {renovation?.estate_id && !estates.some(item => item.id === renovation.estate_id) && (
                <option value={renovation.estate_id}>{renovation.estate_name ?? 'Current estate'}</option>
              )}
              {estates.map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="renovation-unit">Unit</Label>
            <Input id="renovation-unit" value={form.unit_label ?? ''} onChange={event => set('unit_label', event.target.value || null)}/>
          </FormField>
          <FormField>
            <Label htmlFor="renovation-size">Size</Label>
            <Input id="renovation-size" value={form.size ?? ''} onChange={event => set('size', event.target.value || null)}/>
          </FormField>
          <FormField>
            <Label htmlFor="renovation-date">Effective date</Label>
            <Input
              id="renovation-date"
              type="date"
              value={form.effective_date ?? ''}
              onChange={event => set('effective_date', event.target.value || null)}
            />
          </FormField>
          <FormField>
            <Label htmlFor="renovation-status">Status</Label>
            <Select
              id="renovation-status"
              value={form.status}
              onChange={event => set('status', event.target.value as UnitRenovation['status'])}
            >
              {STATUSES.map(value => <option key={value} value={value}>{value}</option>)}
            </Select>
          </FormField>
        </div>
        <FormField>
          <Label htmlFor="renovation-comment">Comment</Label>
          <Textarea id="renovation-comment" rows={3} value={form.comment ?? ''} onChange={event => set('comment', event.target.value || null)}/>
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Saving…' : 'Save renovation'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function RenovationsTab() {
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<UnitRenovation | null | false>(false)
  const { data, isLoading, error } = useUnitRenovationsPage(page)

  return (
    <div className="space-y-4">
      <OccupancyError error={error}/>
      <Card>
        <CardBody className="flex justify-end">
          <Button type="button" onClick={() => setEditing(null)}>
            <Plus size={16}/> Add renovation
          </Button>
        </CardBody>
      </Card>
      <Card>
        {isLoading ? <ListLoading/> : !data?.rows.length ? (
          <EmptyState>No renovation records found.</EmptyState>
        ) : (
          <>
            <ScrollTable>
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="bg-navy-600 text-white">
                    {['Estate', 'Unit', 'Size', 'Effective date', 'Status', 'Comment', ''].map(header => (
                      <th key={header} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((renovation, index) => (
                    <tr key={renovation.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-3 py-3">{renovation.estate_name ?? '—'}</td>
                      <td className="px-3 py-3">{renovation.unit_label ?? '—'}</td>
                      <td className="px-3 py-3">{renovation.size ?? '—'}</td>
                      <td className="whitespace-nowrap px-3 py-3">{fmtDate(renovation.effective_date)}</td>
                      <td className="px-3 py-3">{renovation.status}</td>
                      <td className="max-w-64 truncate px-3 py-3" title={renovation.comment ?? ''}>{renovation.comment ?? '—'}</td>
                      <td className="px-3 py-3">
                        <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(renovation)}>
                          <Pencil size={14}/> Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
            <Pagination page={page} count={data.count} onChange={setPage}/>
          </>
        )}
      </Card>
      {editing !== false && (
        <RenovationFormModal
          key={editing?.id ?? 'new'}
          renovation={editing || undefined}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  )
}
