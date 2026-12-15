import { Fragment, useMemo, useState, type ClipboardEvent, type FormEvent } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { useCanViewArrears } from '@/context/AuthContext'
import { useEstateUnitKeys, useOnboardUnits } from '@/hooks/useOccupancy'
import type { Estate, OnboardUnitInput } from '@/types'
import {
  emptyOnboardUnitDraft, validateOnboardUnitDrafts,
  type OnboardUnitDraft, type OnboardUnitField,
} from '@/lib/unitOnboarding'
import { OccupancyError, OccupancyModal } from './shared'

const INITIAL_ROWS = 5
const MAX_ROWS = 300

const FIELD_LABELS: Record<OnboardUnitField, string> = {
  unit_label: 'Unit',
  monthly_rent: 'Monthly rent',
  tenant_name: 'Tenant name',
  phone: 'Phone',
  move_in_date: 'Move-in date',
  amount_owed: 'Amount owed (UGX)',
  paid_till_month: 'Paid till',
}

function headerField(value: string): OnboardUnitField | null {
  const header = value.toLowerCase().replace(/[^a-z]/g, '')
  if (['unit', 'unitlabel', 'unitname'].includes(header)) return 'unit_label'
  if (['rent', 'monthlyrent', 'askingrent'].includes(header)) return 'monthly_rent'
  if (['tenant', 'tenantname', 'name'].includes(header)) return 'tenant_name'
  if (['phone', 'contact', 'phonenumber'].includes(header)) return 'phone'
  if (['movein', 'moveindate'].includes(header)) return 'move_in_date'
  if (['amount', 'amountowed', 'amountowedugx', 'openingamount'].includes(header)) return 'amount_owed'
  if (['paidtill', 'paidtillmonth'].includes(header)) return 'paid_till_month'
  return null
}

function hasDraftContent(draft: OnboardUnitDraft) {
  return Object.values(draft).some(value => value.trim() !== '')
}

export function OnboardUnitsModal({
  estate, onClose,
}: {
  estate: Estate
  onClose: () => void
}) {
  const canViewArrears = useCanViewArrears()
  const [rows, setRows] = useState<OnboardUnitDraft[]>(
    () => Array.from({ length: INITIAL_ROWS }, emptyOnboardUnitDraft)
  )
  const [prefix, setPrefix] = useState('')
  const [rangeFrom, setRangeFrom] = useState('1')
  const [rangeTo, setRangeTo] = useState('12')
  const [suffix, setSuffix] = useState('')
  const [defaultRent, setDefaultRent] = useState('')
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [serverErrors, setServerErrors] = useState<Record<number, string[]>>({})
  const [serverMessage, setServerMessage] = useState('')
  const unitKeysQuery = useEstateUnitKeys(estate.id)
  const mutation = useOnboardUnits()

  const fields: OnboardUnitField[] = [
    'unit_label',
    'monthly_rent',
    'tenant_name',
    'phone',
    'move_in_date',
    ...(canViewArrears ? ['amount_owed', 'paid_till_month'] as OnboardUnitField[] : []),
  ]
  const existingKeys = unitKeysQuery.data ?? []
  const validationErrors = useMemo(
    () => validateOnboardUnitDrafts(rows, existingKeys, canViewArrears),
    [rows, existingKeys, canViewArrears]
  )
  const filledRows = rows.filter(hasDraftContent)
  const unitRows = rows.filter(row => row.unit_label.trim())
  const tenantCount = unitRows.filter(row => row.tenant_name.trim()).length
  const vacantCount = unitRows.length - tenantCount
  const hasValidationErrors = Object.keys(validationErrors).length > 0

  function updateRow(index: number, field: OnboardUnitField, value: string) {
    setRows(current => current.map((row, rowIndex) =>
      rowIndex === index ? { ...row, [field]: value } : row
    ))
    setServerErrors({})
    setServerMessage('')
  }

  function addRows(count = 1) {
    setRows(current => {
      const available = MAX_ROWS - current.length
      return [...current, ...Array.from({ length: Math.min(count, available) }, emptyOnboardUnitDraft)]
    })
  }

  function addRange() {
    setRangeError(null)
    const from = Number(rangeFrom)
    const to = Number(rangeTo)
    const count = to - from + 1
    const savedRowCount = rows.filter(hasDraftContent).length
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || count < 1) {
      setRangeError('Enter a valid range where the ending number is at least the starting number.')
      return
    }
    if (count > MAX_ROWS || savedRowCount + count > MAX_ROWS) {
      setRangeError(`A save can contain at most ${MAX_ROWS} rows.`)
      return
    }
    setRows(current => [
      ...current.filter(hasDraftContent),
      ...Array.from({ length: count }, (_, index) => ({
        ...emptyOnboardUnitDraft(),
        unit_label: `${prefix}${from + index}${suffix}`,
        monthly_rent: defaultRent,
      })),
    ])
    setServerErrors({})
  }

  function removeRow(index: number) {
    setRows(current => current.filter((_, rowIndex) => rowIndex !== index))
    setServerErrors({})
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>, rowIndex: number, field: OnboardUnitField) {
    const text = event.clipboardData.getData('text/plain')
    if (!text.includes('\t') && !text.includes('\n')) return
    event.preventDefault()

    const matrix = text.replace(/\r/g, '').split('\n')
    if (matrix[matrix.length - 1] === '') matrix.pop()
    const parsed = matrix.map(line => line.split('\t'))
    const headerFields = parsed[0]?.map(headerField) ?? []
    const hasHeader = headerFields.includes('unit_label')
      && headerFields.some(item => item === 'monthly_rent' || item === 'tenant_name')
    const dataRows = hasHeader ? parsed.slice(1) : parsed
    const needed = rowIndex + dataRows.length
    if (needed > MAX_ROWS) {
      setServerMessage(`A save can contain at most ${MAX_ROWS} rows.`)
      return
    }
    const startFieldIndex = fields.indexOf(field)
    const pasteFieldMap = hasHeader
      ? headerFields.map(item => item && fields.includes(item) ? item : null)
      : parsed[0]?.map((_, index) => fields[startFieldIndex + index] ?? null) ?? []

    setRows(current => {
      const next = [...current]
      while (next.length < needed) next.push(emptyOnboardUnitDraft())
      for (let pastedRow = 0; pastedRow < dataRows.length; pastedRow += 1) {
        const targetRow = rowIndex + pastedRow
        const draft = { ...next[targetRow] }
        dataRows[pastedRow].forEach((value, column) => {
          const targetField = pasteFieldMap[column]
          if (targetField) draft[targetField] = value.trim()
        })
        next[targetRow] = draft
      }
      return next
    })
    setServerErrors({})
    setServerMessage('')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setServerErrors({})
    setServerMessage('')
    const activeRowsWithIndexes = rows
      .map((row, index) => ({ row, index }))
      .filter(item => hasDraftContent(item.row))
    const activeRows = activeRowsWithIndexes.map(item => item.row)
    const errors = validateOnboardUnitDrafts(rows, existingKeys, canViewArrears)
    if (!activeRows.length) {
      setServerMessage('Enter at least one unit before saving.')
      return
    }
    if (Object.keys(errors).length) return

    const payload: OnboardUnitInput[] = activeRows.map(row => ({
      unit_label: row.unit_label.trim(),
      monthly_rent: Number(row.monthly_rent),
      tenant_name: row.tenant_name.trim() || null,
      phone: row.tenant_name.trim() ? row.phone.trim() || null : null,
      move_in_date: row.tenant_name.trim() ? row.move_in_date || null : null,
      amount_owed: canViewArrears && row.tenant_name.trim() && row.amount_owed.trim()
        ? Number(row.amount_owed)
        : null,
      paid_till_month: canViewArrears && row.tenant_name.trim() && !row.amount_owed.trim() && row.paid_till_month
        ? `${row.paid_till_month}-01`
        : null,
    }))
    mutation.mutate({ estateId: estate.id, rows: payload }, {
      onSuccess: result => {
        if (result.ok) {
          onClose()
          return
        }
        const nextErrors: Record<number, string[]> = {}
        const general: string[] = []
        for (const rowError of result.errors) {
          if (rowError.row < 1) general.push(...rowError.messages)
          else {
            const draftIndex = activeRowsWithIndexes[rowError.row - 1]?.index
            if (draftIndex !== undefined) nextErrors[draftIndex] = rowError.messages
            else general.push(...rowError.messages)
          }
        }
        setServerErrors(nextErrors)
        setServerMessage(general.join(' '))
      },
    })
  }

  return (
    <OccupancyModal title={`Onboard units — ${estate.name}`} onClose={onClose} className="max-w-7xl">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-gray-600">
          Paste spreadsheet cells directly into the grid, or generate unit labels with a range. Use YYYY-MM-DD for pasted dates; blank rows are ignored.
        </p>

        <section className="rounded-lg border border-gray-200 bg-gray-50 p-3">
          <h3 className="mb-2 text-sm font-semibold text-gray-800">Add a range</h3>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input aria-label="Unit prefix" value={prefix} onChange={event => setPrefix(event.target.value)} placeholder="Prefix (A)"/>
            <Input aria-label="Range from" type="number" min="0" value={rangeFrom} onChange={event => setRangeFrom(event.target.value)} placeholder="From (1)"/>
            <Input aria-label="Range to" type="number" min="0" value={rangeTo} onChange={event => setRangeTo(event.target.value)} placeholder="To (12)"/>
            <Input aria-label="Unit suffix" value={suffix} onChange={event => setSuffix(event.target.value)} placeholder="Suffix (optional)"/>
            <Input aria-label="Default monthly rent" type="number" min="0.01" step="0.01" value={defaultRent} onChange={event => setDefaultRent(event.target.value)} placeholder="Default rent"/>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="secondary" onClick={addRange}>Add range</Button>
            <span className="text-xs text-gray-500">Example: prefix A, from 1, to 12 creates A1 through A12.</span>
            {rangeError && <span role="alert" className="text-xs text-red-700">{rangeError}</span>}
          </div>
        </section>

        {unitKeysQuery.error && <OccupancyError error={unitKeysQuery.error}/>}
        <OccupancyError error={mutation.error}/>
        {serverMessage && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{serverMessage}</p>}
        {!unitKeysQuery.isLoading && !unitKeysQuery.error && hasValidationErrors && (
          <p role="alert" className="text-sm text-amber-700">Fix the highlighted rows before saving.</p>
        )}

        <div className="max-h-[55vh] overflow-auto rounded-lg border border-gray-200">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 z-10 bg-navy-600 text-white">
              <tr>
                {fields.map(item => (
                  <th key={item} className="whitespace-nowrap px-2 py-2 text-left text-xs font-semibold">
                    {FIELD_LABELS[item]}{['unit_label', 'monthly_rent'].includes(item) && <span className="text-red-200"> *</span>}
                  </th>
                ))}
                <th className="px-2 py-2"/>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const rowErrors = [...(validationErrors[index] ?? []), ...(serverErrors[index] ?? [])]
                const openingEnabled = !!row.tenant_name.trim()
                const futureMoveIn = row.move_in_date >= '2027-01-01' && !!row.move_in_date
                return (
                  <Fragment key={index}>
                    <tr className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      {fields.map(item => {
                        const inputType = item === 'move_in_date' ? 'date'
                          : item === 'paid_till_month' ? 'month'
                            : item === 'monthly_rent' || item === 'amount_owed' ? 'number'
                              : item === 'phone' ? 'tel' : 'text'
                        const isOpeningField = item === 'amount_owed' || item === 'paid_till_month'
                        return (
                          <td key={item} className="min-w-36 px-1.5 py-1.5">
                            <Input
                              type={inputType}
                              min={item === 'monthly_rent' ? '0.01' : item === 'paid_till_month' ? '2024-01' : undefined}
                              max={item === 'paid_till_month' ? '2028-12' : undefined}
                              step={item === 'monthly_rent' || item === 'amount_owed' ? '0.01' : undefined}
                              value={row[item]}
                              disabled={isOpeningField && !openingEnabled}
                              aria-label={`${FIELD_LABELS[item]}, row ${index + 1}`}
                              data-onboard-row={index}
                              data-onboard-field={item}
                              onChange={event => updateRow(index, item, event.target.value)}
                              onPaste={event => handlePaste(event, index, item)}
                            />
                          </td>
                        )
                      })}
                      <td className="px-1.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => removeRow(index)}
                          disabled={rows.length === 1}
                          className="rounded p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                          aria-label={`Remove row ${index + 1}`}
                        >
                          <Trash2 size={15}/>
                        </button>
                      </td>
                    </tr>
                    {rowErrors.length > 0 && (
                      <tr><td colSpan={fields.length + 1} className="px-3 pb-2 text-xs text-red-700">{rowErrors.join(' ')}</td></tr>
                    )}
                    {canViewArrears && row.amount_owed.trim() && row.paid_till_month && (
                      <tr><td colSpan={fields.length + 1} className="px-3 pb-2 text-xs text-gray-500">Amount owed takes precedence; the paid-till month will be ignored.</td></tr>
                    )}
                    {canViewArrears && futureMoveIn && (row.amount_owed.trim() || row.paid_till_month) && (
                      <tr><td colSpan={fields.length + 1} className="px-3 pb-2 text-xs text-blue-700">A move-in on or after 1 January 2027 does not need an opening balance.</td></tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-gray-800">
              {unitRows.length} units, {tenantCount} tenants, {vacantCount} vacant
            </p>
            <p className="text-xs text-gray-500">
              {canViewArrears
                ? 'If Amount owed and Paid till are both filled, Amount owed takes precedence.'
                : 'Opening arrears fields are only available to manager and finance users.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => addRows()} disabled={rows.length >= MAX_ROWS}>
              <Plus size={15}/> Add row
            </Button>
            <Button type="button" variant="secondary" onClick={onClose}>Do this later</Button>
            <Button
              type="submit"
              disabled={
                mutation.isPending || unitKeysQuery.isLoading || !!unitKeysQuery.error
                || !filledRows.length || hasValidationErrors || rows.length > MAX_ROWS
              }
            >
              {mutation.isPending ? 'Saving…' : `Save ${filledRows.length} ${filledRows.length === 1 ? 'unit' : 'units'}`}
            </Button>
          </div>
        </div>
      </form>
    </OccupancyModal>
  )
}
