import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import Papa from 'papaparse'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { FormField, Input, Label, Select } from '@/components/ui/Input'
import { useEstates } from '@/hooks/useEstates'
import {
  getArrearsOpeningBalancePage, getArrearsOpeningBalanceTotal,
  getArrearsOpeningCsvTenancies, setOpeningPaidTill, upsertArrearsOpeningBalances,
} from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import type {
  ArrearsOpeningBalanceInput, ArrearsOpeningBalanceRow, ArrearsOpeningCsvTenancy,
} from '@/types'
import { ARREARS_PAGE_SIZE, ArrearsError, EmptyState, Pagination } from './shared'

const CSV_HEADERS = [
  'Estate (final name in system)',
  'Unit',
  'Tenant',
  'Amount demanded (UGX)',
  'Pending months (text)',
  'Paid till (text)',
] as const

type CsvSourceRow = {
  rowNumber: number
  estateName: string
  unitLabel: string
  csvTenantName: string
  amountText: string
  pendingMonthsText: string
  paidTillText: string
}

type CsvPreviewStatus = 'matched' | 'unmatched' | 'unchanged'

type CsvPreviewRow = CsvSourceRow & {
  status: CsvPreviewStatus
  tenancyId: string | null
  tenantName: string
  amount: number | null
  reason: string | null
}

type OpeningBalanceDraft = {
  amount: string
  pendingMonthsText: string
  paidTillText: string
  paidTillMonth: string
}

function normalizeEstateName(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

function normalizeUnitKey(value: string) {
  return value
    .toLocaleLowerCase()
    .replace(/\b(unit|hse|house|room)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function parseCsvAmount(value: string): number | null {
  const numericText = value.trim().replace(/^(UGX|USh)\s*/i, '').replace(/[,\s]/g, '')
  if (!numericText) return 0
  const amount = Number(numericText)
  return Number.isFinite(amount) && amount >= 0
    ? Number(amount.toFixed(2))
    : null
}

function makeCsvPreview(
  sourceRows: CsvSourceRow[],
  tenancies: ArrearsOpeningCsvTenancy[]
): CsvPreviewRow[] {
  const byEstateAndUnit = new Map<string, ArrearsOpeningCsvTenancy[]>()
  for (const tenancy of tenancies) {
    const key = `${normalizeEstateName(tenancy.estate_name)}\u0000${tenancy.unit_key}`
    const matches = byEstateAndUnit.get(key) ?? []
    matches.push(tenancy)
    byEstateAndUnit.set(key, matches)
  }

  const preview = sourceRows.map(row => {
    const amount = parseCsvAmount(row.amountText)
    if (!row.estateName || !row.unitLabel) {
      return {
        ...row,
        status: 'unmatched' as const,
        tenancyId: null,
        tenantName: '',
        amount,
        reason: 'Estate and unit are required.',
      }
    }
    const key = `${normalizeEstateName(row.estateName)}\u0000${normalizeUnitKey(row.unitLabel)}`
    const matches = byEstateAndUnit.get(key) ?? []
    if (!matches.length) {
      return {
        ...row,
        status: 'unmatched' as const,
        tenancyId: null,
        tenantName: '',
        amount,
        reason: 'No open tenancy matches this estate and unit.',
      }
    }
    if (matches.length > 1) {
      return {
        ...row,
        status: 'unmatched' as const,
        tenancyId: null,
        tenantName: '',
        amount,
        reason: 'More than one open tenancy matches this estate and unit.',
      }
    }

    const tenancy = matches[0]
    if (amount === null) {
      return {
        ...row,
        status: 'unmatched' as const,
        tenancyId: tenancy.tenancy_id,
        tenantName: tenancy.tenant_name,
        amount: null,
        reason: 'Amount must be a non-negative number.',
      }
    }

    const pendingMonthsText = row.pendingMonthsText.trim()
    const paidTillText = row.paidTillText.trim()
    const unchanged = Number(tenancy.opening_amount.toFixed(2)) === amount &&
      (tenancy.pending_months_text ?? '') === pendingMonthsText &&
      (tenancy.paid_till_text ?? '') === paidTillText

    return {
      ...row,
      status: unchanged ? 'unchanged' as const : 'matched' as const,
      tenancyId: tenancy.tenancy_id,
      tenantName: tenancy.tenant_name,
      amount,
      reason: null,
    }
  })

  const tenancyRowCounts = new Map<string, number>()
  for (const row of preview) {
    if (row.tenancyId) {
      tenancyRowCounts.set(row.tenancyId, (tenancyRowCounts.get(row.tenancyId) ?? 0) + 1)
    }
  }

  return preview.map(row => row.tenancyId && (tenancyRowCounts.get(row.tenancyId) ?? 0) > 1
    ? {
      ...row,
      status: 'unmatched',
      reason: 'Multiple CSV rows target the same open tenancy.',
    }
    : row)
}

function openingDraft(row: ArrearsOpeningBalanceRow): OpeningBalanceDraft {
  return {
    amount: row.opening_amount ? String(row.opening_amount) : '',
    pendingMonthsText: row.pending_months_text ?? '',
    paidTillText: row.paid_till_text ?? '',
    paidTillMonth: row.paid_till_month?.slice(0, 7) ?? '',
  }
}

function lastUpdated(value: string | null) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString()
}

export function OpeningBalancesTab() {
  const queryClient = useQueryClient()
  const { data: estates, error: estatesError } = useEstates()
  const [page, setPage] = useState(1)
  const [estateId, setEstateId] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [drafts, setDrafts] = useState<Record<string, OpeningBalanceDraft>>({})
  const [csvPreview, setCsvPreview] = useState<CsvPreviewRow[]>([])
  const [csvError, setCsvError] = useState<unknown>(null)
  const [csvSuccess, setCsvSuccess] = useState('')
  const [isParsing, setIsParsing] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters = useMemo(() => ({
    page,
    pageSize: ARREARS_PAGE_SIZE,
    search: debouncedSearch || undefined,
    estateId: estateId || undefined,
  }), [page, debouncedSearch, estateId])
  const balances = useQuery({
    queryKey: ['arrears', 'opening-balances', filters],
    queryFn: () => getArrearsOpeningBalancePage(filters),
  })
  const total = useQuery({
    queryKey: ['arrears', 'opening-balances-total', debouncedSearch, estateId],
    queryFn: () => getArrearsOpeningBalanceTotal({
      search: debouncedSearch || undefined,
      estateId: estateId || undefined,
    }),
  })

  useEffect(() => {
    if (!balances.data) return
    setDrafts(Object.fromEntries(
      balances.data.rows.map(row => [row.tenancy_id, openingDraft(row)])
    ))
  }, [balances.data])

  const saveRow = useMutation({
    mutationFn: (input: ArrearsOpeningBalanceInput) => upsertArrearsOpeningBalances([input]),
    onSuccess: async () => {
      setCsvError(null)
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })
  const setPaidTill = useMutation({
    mutationFn: ({ tenancyId, paidTill }: { tenancyId: string; paidTill: string }) =>
      setOpeningPaidTill(tenancyId, `${paidTill}-01`),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })
  const confirmImport = useMutation({
    mutationFn: (inputs: ArrearsOpeningBalanceInput[]) => upsertArrearsOpeningBalances(inputs),
    onSuccess: async (_, inputs) => {
      setCsvError(null)
      setCsvSuccess(`Saved ${inputs.length} opening balance${inputs.length === 1 ? '' : 's'}.`)
      setCsvPreview(current => current.map(row =>
        row.status === 'matched' ? { ...row, status: 'unchanged' } : row
      ))
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
    onError: error => setCsvError(error),
  })

  function setField(tenancyId: string, field: keyof OpeningBalanceDraft, value: string) {
    setDrafts(current => ({
      ...current,
      [tenancyId]: { ...current[tenancyId], [field]: value },
    }))
  }

  function saveOpening(row: ArrearsOpeningBalanceRow) {
    const draft = drafts[row.tenancy_id] ?? openingDraft(row)
    const amount = draft.amount.trim() ? Number(draft.amount) : 0
    saveRow.mutate({
      tenancy_id: row.tenancy_id,
      amount,
      pending_months_text: draft.pendingMonthsText,
      paid_till_text: draft.paidTillText,
    })
  }

  async function previewCsv(sourceRows: CsvSourceRow[]) {
    setIsParsing(true)
    setCsvError(null)
    setCsvSuccess('')
    try {
      const tenancies = await getArrearsOpeningCsvTenancies()
      setCsvPreview(makeCsvPreview(sourceRows, tenancies))
    } catch (error) {
      setCsvPreview([])
      setCsvError(error)
    } finally {
      setIsParsing(false)
    }
  }

  function parseCsv(file: File) {
    setCsvPreview([])
    setCsvError(null)
    setCsvSuccess('')
    setIsParsing(true)
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: header => header.replace(/^\uFEFF/, '').trim(),
      complete: results => {
        const parseError = results.errors.find(error =>
          error.code !== 'TooManyFields' && error.code !== 'TooFewFields'
        )
        if (parseError) {
          const row = typeof parseError.row === 'number' ? ` row ${parseError.row + 1}` : ''
          setCsvError(new Error(`Could not read CSV${row}: ${parseError.message}`))
          setIsParsing(false)
          return
        }
        const fields = results.meta.fields ?? []
        const missingHeaders = CSV_HEADERS.filter(header => !fields.includes(header))
        if (missingHeaders.length) {
          setCsvError(new Error(`Missing CSV headers: ${missingHeaders.join(', ')}`))
          setIsParsing(false)
          return
        }
        if (!results.data.length) {
          setCsvError(new Error('CSV contains no data rows.'))
          setIsParsing(false)
          return
        }
        const sourceRows = results.data.map((row, index) => ({
          rowNumber: index + 2,
          estateName: row[CSV_HEADERS[0]]?.trim() ?? '',
          unitLabel: row[CSV_HEADERS[1]]?.trim() ?? '',
          csvTenantName: row[CSV_HEADERS[2]]?.trim() ?? '',
          amountText: row[CSV_HEADERS[3]]?.trim() ?? '',
          pendingMonthsText: row[CSV_HEADERS[4]]?.trim() ?? '',
          paidTillText: row[CSV_HEADERS[5]]?.trim() ?? '',
        }))
        void previewCsv(sourceRows)
      },
      error: error => {
        setCsvError(error)
        setIsParsing(false)
      },
    })
  }

  function confirmCsvImport() {
    const inputs = csvPreview
      .filter((row): row is CsvPreviewRow & { tenancyId: string; amount: number } =>
        row.status === 'matched' && row.tenancyId !== null && row.amount !== null
      )
      .map(row => ({
        tenancy_id: row.tenancyId,
        amount: row.amount,
        pending_months_text: row.pendingMonthsText,
        paid_till_text: row.paidTillText,
      }))
    confirmImport.mutate(inputs)
  }

  const matchedCount = csvPreview.filter(row => row.status === 'matched').length
  const unmatchedRows = csvPreview.filter(row => row.status === 'unmatched')
  const unchangedCount = csvPreview.filter(row => row.status === 'unchanged').length

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-900">Opening balance rule</h2>
          <p className="text-sm text-gray-600">
            Rent charges start on 1 January 2027. Setting a paid-till month creates the opening
            balance from the tenant&apos;s current rent. Payments reduce the balance when entered,
            regardless of the paid-on date.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_260px_auto] lg:items-end">
          <FormField>
            <Label htmlFor="opening-balance-search">Search tenant, unit or estate</Label>
            <Input
              id="opening-balance-search"
              value={search}
              onChange={event => {
                setSearch(event.target.value)
                setPage(1)
              }}
              placeholder="Tenant, unit or estate"
            />
          </FormField>
          <FormField>
            <Label htmlFor="opening-balance-estate">Estate</Label>
            <Select
              id="opening-balance-estate"
              value={estateId}
              onChange={event => {
                setEstateId(event.target.value)
                setPage(1)
              }}
            >
              <option value="">All estates</option>
              {(estates ?? []).map(estate => (
                <option key={estate.id} value={estate.id}>{estate.name}</option>
              ))}
            </Select>
          </FormField>
          <div className="rounded-lg bg-gray-50 px-4 py-2">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Total opening balances</p>
            <p className="text-lg font-semibold text-gray-900">
              {total.isLoading ? 'Loading…' : total.isError ? 'Unavailable' : fmtCurrency(total.data ?? 0)}
            </p>
          </div>
        </CardBody>
      </Card>

      <ArrearsError error={estatesError}/>
      <ArrearsError error={balances.error}/>
      <ArrearsError error={total.error}/>
      <ArrearsError error={saveRow.error}/>
      <ArrearsError error={setPaidTill.error}/>
      {balances.isLoading ? (
        <Card><p className="p-8 text-center text-sm text-gray-500">Loading opening balances…</p></Card>
      ) : balances.isError ? null : !balances.data?.rows.length ? (
        <Card><EmptyState>No open tenancies match these filters.</EmptyState></Card>
      ) : (
        <Card>
          <ScrollTable stickyColumns={2}>
            <table className="w-full min-w-[1250px] text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Estate', 'Unit', 'Tenant', 'Monthly rent', 'Opening amount (UGX)', 'Pending months (text)', 'Paid till (text)', 'Set paid till month', 'Last updated', ''].map(label => (
                    <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {balances.data.rows.map(row => {
                  const draft = drafts[row.tenancy_id] ?? openingDraft(row)
                  return (
                    <tr key={row.tenancy_id} className="border-t border-gray-100 even:bg-gray-50">
                      <td className="whitespace-nowrap px-3 py-3">{row.estate_name}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.unit_label}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-medium">{row.tenant_name}</td>
                      <td className="whitespace-nowrap px-3 py-3">{fmtCurrency(row.monthly_rent)}</td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label={`Opening amount for ${row.tenant_name}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.amount}
                          onChange={event => setField(row.tenancy_id, 'amount', event.target.value)}
                          className="min-w-36"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label={`Pending months for ${row.tenant_name}`}
                          value={draft.pendingMonthsText}
                          onChange={event => setField(row.tenancy_id, 'pendingMonthsText', event.target.value)}
                          className="min-w-40"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          aria-label={`Paid till for ${row.tenant_name}`}
                          value={draft.paidTillText}
                          onChange={event => setField(row.tenancy_id, 'paidTillText', event.target.value)}
                          className="min-w-40"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <Input
                            aria-label={`Set paid till month for ${row.tenant_name}`}
                            type="month"
                            min="2024-01"
                            max="2028-12"
                            value={draft.paidTillMonth}
                            onChange={event => setField(row.tenancy_id, 'paidTillMonth', event.target.value)}
                          />
                          <Button
                            size="sm"
                            disabled={setPaidTill.isPending || !draft.paidTillMonth}
                            onClick={() => setPaidTill.mutate({
                              tenancyId: row.tenancy_id,
                              paidTill: draft.paidTillMonth,
                            })}
                          >
                            Set
                          </Button>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-gray-600">{lastUpdated(row.updated_at)}</td>
                      <td className="px-3 py-2">
                        <Button
                          size="sm"
                          disabled={saveRow.isPending}
                          onClick={() => saveOpening(row)}
                        >
                          Save
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} count={balances.data.count} onChange={setPage}/>
        </Card>
      )}

      <Card>
        <CardBody className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-900">Import opening balances from CSV</h2>
            <p className="mt-1 text-sm text-gray-600">
              Required headers: {CSV_HEADERS.join(', ')}. Extra columns are ignored.
            </p>
          </div>
          <FormField>
            <Label htmlFor="opening-balance-csv">CSV file</Label>
            <Input
              id="opening-balance-csv"
              type="file"
              accept=".csv,text/csv"
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                const file = event.target.files?.[0]
                if (file) parseCsv(file)
                event.target.value = ''
              }}
            />
          </FormField>
          {isParsing && <p className="text-sm text-gray-500">Reading CSV and matching open tenancies…</p>}
          <ArrearsError error={csvError}/>
          {csvSuccess && <p role="status" className="text-sm text-green-700">{csvSuccess}</p>}

          {!!csvPreview.length && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                  Matched: <strong>{matchedCount}</strong>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  Unmatched: <strong>{unmatchedRows.length}</strong>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
                  Unchanged: <strong>{unchangedCount}</strong>
                </div>
              </div>
              <ScrollTable stickyColumns={2}>
                <table className="w-full min-w-[1050px] text-sm">
                  <thead>
                    <tr className="bg-navy-600 text-white">
                      {['CSV row', 'Status', 'Estate', 'Unit', 'CSV tenant', 'Matched tenant', 'Amount demanded', 'Pending months', 'Paid till', 'Reason'].map(label => (
                        <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {csvPreview.map(row => (
                      <tr key={row.rowNumber} className="border-t border-gray-100 even:bg-gray-50">
                        <td className="px-3 py-2">{row.rowNumber}</td>
                        <td className="px-3 py-2 capitalize">{row.status}</td>
                        <td className="px-3 py-2">{row.estateName || '—'}</td>
                        <td className="px-3 py-2">{row.unitLabel || '—'}</td>
                        <td className="px-3 py-2">{row.csvTenantName || '—'}</td>
                        <td className="px-3 py-2">{row.tenantName || '—'}</td>
                        <td className="px-3 py-2">{row.amount === null ? row.amountText || '—' : fmtCurrency(row.amount)}</td>
                        <td className="px-3 py-2">{row.pendingMonthsText || '—'}</td>
                        <td className="px-3 py-2">{row.paidTillText || '—'}</td>
                        <td className="px-3 py-2 text-red-700">{row.reason || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
              {!!unmatchedRows.length && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-gray-900">Unmatched rows and reasons</h3>
                  <ul className="list-inside list-disc space-y-1 text-sm text-gray-700">
                    {unmatchedRows.map(row => (
                      <li key={row.rowNumber}>
                        Row {row.rowNumber} — {row.estateName || 'unknown estate'} / {row.unitLabel || 'unknown unit'}: {row.reason}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <Button
                type="button"
                disabled={!matchedCount || confirmImport.isPending || isParsing}
                onClick={confirmCsvImport}
              >
                {confirmImport.isPending ? 'Saving matched rows…' : `Confirm and save ${matchedCount} matched rows`}
              </Button>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
