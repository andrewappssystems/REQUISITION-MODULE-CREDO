import { useState, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { useEstates } from '@/hooks/useEstates'
import {
  useCreateSecurityDeposit, useSecurityDepositStatuses,
  useSecurityDepositsPage, useUpdateSecurityDeposit,
} from '@/hooks/useOccupancy'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea, Label, FormField } from '@/components/ui/Input'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { SecurityDeposit, SecurityDepositInput } from '@/types'
import {
  EmptyState, ListLoading, OccupancyError, OccupancyModal, Pagination,
} from './shared'

const EMPTY: SecurityDepositInput = {
  estate_id: null,
  estate_name: null,
  unit_label: null,
  tenant_name: null,
  contact: null,
  deposit_amount: null,
  amount_deducted: null,
  balance_to_refund: null,
  date_refunded: null,
  status: null,
  notes: null,
}

function nullableAmount(value: string) {
  return value === '' ? null : Number(value)
}

function DepositFormModal({
  deposit, onClose,
}: {
  deposit?: SecurityDeposit
  onClose: () => void
}) {
  const { data: estates = [], error: estatesError } = useEstates(false)
  const create = useCreateSecurityDeposit()
  const update = useUpdateSecurityDeposit()
  const [form, setForm] = useState<SecurityDepositInput>(() => deposit ? ({
    estate_id: deposit.estate_id,
    estate_name: deposit.estate_name,
    unit_label: deposit.unit_label,
    tenant_name: deposit.tenant_name,
    contact: deposit.contact,
    deposit_amount: deposit.deposit_amount,
    amount_deducted: deposit.amount_deducted,
    balance_to_refund: deposit.balance_to_refund,
    date_refunded: deposit.date_refunded,
    status: deposit.status,
    notes: deposit.notes,
  }) : EMPTY)
  const isPending = create.isPending || update.isPending
  const error = create.error ?? update.error ?? estatesError

  function set<K extends keyof SecurityDepositInput>(key: K, value: SecurityDepositInput[K]) {
    setForm(current => ({ ...current, [key]: value }))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const estate = estates.find(item => item.id === form.estate_id)
    const input = {
      ...form,
      estate_name: estate?.name ?? form.estate_name,
      unit_label: form.unit_label?.trim() || null,
      tenant_name: form.tenant_name?.trim() || null,
      contact: form.contact?.trim() || null,
      status: form.status?.trim() || null,
      notes: form.notes?.trim() || null,
    }
    if (deposit) {
      update.mutate({ id: deposit.id, patch: input }, { onSuccess: onClose })
    } else {
      create.mutate(input, { onSuccess: onClose })
    }
  }

  return (
    <OccupancyModal title={deposit ? 'Edit security deposit' : 'Add security deposit'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={error}/>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField>
            <Label htmlFor="deposit-estate">Estate</Label>
            <Select
              id="deposit-estate"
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
              {deposit?.estate_id && !estates.some(item => item.id === deposit.estate_id) && (
                <option value={deposit.estate_id}>{deposit.estate_name ?? 'Current estate'}</option>
              )}
              {estates.map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
            </Select>
          </FormField>
          <FormField>
            <Label htmlFor="deposit-unit">Unit</Label>
            <Input id="deposit-unit" value={form.unit_label ?? ''} onChange={event => set('unit_label', event.target.value || null)}/>
          </FormField>
          <FormField>
            <Label htmlFor="deposit-tenant">Tenant</Label>
            <Input id="deposit-tenant" value={form.tenant_name ?? ''} onChange={event => set('tenant_name', event.target.value || null)}/>
          </FormField>
          <FormField>
            <Label htmlFor="deposit-contact">Contact</Label>
            <Input id="deposit-contact" value={form.contact ?? ''} onChange={event => set('contact', event.target.value || null)}/>
          </FormField>
          <FormField>
            <Label htmlFor="deposit-amount">Deposit</Label>
            <Input
              id="deposit-amount"
              type="number"
              step="0.01"
              value={form.deposit_amount ?? ''}
              onChange={event => set('deposit_amount', nullableAmount(event.target.value))}
            />
          </FormField>
          <FormField>
            <Label htmlFor="deposit-deducted">Deducted</Label>
            <Input
              id="deposit-deducted"
              type="number"
              step="0.01"
              value={form.amount_deducted ?? ''}
              onChange={event => set('amount_deducted', nullableAmount(event.target.value))}
            />
          </FormField>
          <FormField>
            <Label htmlFor="deposit-refund">To refund</Label>
            <Input
              id="deposit-refund"
              type="number"
              step="0.01"
              value={form.balance_to_refund ?? ''}
              onChange={event => set('balance_to_refund', nullableAmount(event.target.value))}
            />
          </FormField>
          <FormField>
            <Label htmlFor="deposit-refunded-date">Date refunded</Label>
            <Input
              id="deposit-refunded-date"
              type="date"
              value={form.date_refunded ?? ''}
              onChange={event => set('date_refunded', event.target.value || null)}
            />
          </FormField>
          <FormField>
            <Label htmlFor="deposit-status">Status</Label>
            <Input id="deposit-status" value={form.status ?? ''} onChange={event => set('status', event.target.value || null)}/>
          </FormField>
        </div>
        <FormField>
          <Label htmlFor="deposit-notes">Notes</Label>
          <Textarea id="deposit-notes" rows={3} value={form.notes ?? ''} onChange={event => set('notes', event.target.value || null)}/>
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={isPending}>
            {isPending ? 'Saving…' : 'Save deposit'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function SecurityDepositsTab() {
  const { data: estates = [], error: estatesError } = useEstates(true)
  const { data: statuses = [], error: statusesError } = useSecurityDepositStatuses()
  const [estateId, setEstateId] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<SecurityDeposit | null | false>(false)
  const { data, isLoading, error } = useSecurityDepositsPage({
    page,
    estateId: estateId || undefined,
    status: status || undefined,
  })

  return (
    <div className="space-y-4">
      <OccupancyError error={estatesError}/>
      <OccupancyError error={statusesError}/>
      <OccupancyError error={error}/>
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full sm:max-w-xs">
            <label htmlFor="deposit-estate-filter" className="mb-1 block text-sm font-medium text-gray-700">Estate</label>
            <Select
              id="deposit-estate-filter"
              value={estateId}
              onChange={event => { setEstateId(event.target.value); setPage(1) }}
            >
              <option value="">All estates</option>
              {estates.map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
            </Select>
          </div>
          <div className="w-full sm:max-w-xs">
            <label htmlFor="deposit-status-filter" className="mb-1 block text-sm font-medium text-gray-700">Status</label>
            <Select
              id="deposit-status-filter"
              value={status}
              onChange={event => { setStatus(event.target.value); setPage(1) }}
            >
              <option value="">All statuses</option>
              {statuses.map(value => <option key={value} value={value}>{value}</option>)}
            </Select>
          </div>
          <Button type="button" className="sm:ml-auto" onClick={() => setEditing(null)}>
            <Plus size={16}/> Add deposit
          </Button>
        </CardBody>
      </Card>

      <Card>
        {isLoading ? <ListLoading/> : !data?.rows.length ? (
          <EmptyState>No security deposits found.</EmptyState>
        ) : (
          <>
            <ScrollTable stickyColumns={2}>
              <table className="w-full min-w-[1050px] text-sm">
                <thead>
                  <tr className="bg-navy-600 text-white">
                    {['Estate', 'Unit', 'Tenant', 'Contact', 'Deposit', 'Deducted', 'To refund', 'Date refunded', 'Status', 'Notes', ''].map(header => (
                      <th key={header} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((deposit, index) => (
                    <tr key={deposit.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-3 py-3">{deposit.estate_name ?? '—'}</td>
                      <td className="px-3 py-3">{deposit.unit_label ?? '—'}</td>
                      <td className="px-3 py-3">{deposit.tenant_name ?? '—'}</td>
                      <td className="px-3 py-3">{deposit.contact ?? '—'}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtCurrency(deposit.deposit_amount)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtCurrency(deposit.amount_deducted)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtCurrency(deposit.balance_to_refund)}</td>
                      <td className="px-3 py-3 whitespace-nowrap">{fmtDate(deposit.date_refunded)}</td>
                      <td className="px-3 py-3">{deposit.status ?? '—'}</td>
                      <td className="max-w-48 truncate px-3 py-3" title={deposit.notes ?? ''}>{deposit.notes ?? '—'}</td>
                      <td className="px-3 py-3">
                        <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(deposit)}>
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
        <DepositFormModal
          key={editing?.id ?? 'new'}
          deposit={editing || undefined}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  )
}
