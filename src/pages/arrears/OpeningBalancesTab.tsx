import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { FormField, Input, Label, Select } from '@/components/ui/Input'
import { MonthYearPicker } from '@/components/arrears/MonthYearPicker'
import { useEstates } from '@/hooks/useEstates'
import { getArrearsOpeningBalancePage, setOpeningPaidTill } from '@/lib/api'
import { monthDifference } from '@/lib/arrearsMath'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsOpeningBalanceRow } from '@/types'
import { ARREARS_PAGE_SIZE, ArrearsError, EmptyState, Pagination } from './shared'

function rowMonth(row: ArrearsOpeningBalanceRow) {
  return row.opening_set ? row.opening_paid_till_date?.slice(0, 7) ?? '' : ''
}

function openingSummary(row: ArrearsOpeningBalanceRow) {
  if (!row.opening_set || !row.opening_paid_till_date) return '—'
  const monthsOwed = monthDifference(row.opening_paid_till_date, '2026-12-01')
  if (monthsOwed < 0) return `Paid ahead ${-monthsOwed} month${monthsOwed === -1 ? '' : 's'}`
  return `${monthsOwed} month${monthsOwed === 1 ? '' : 's'}, ${fmtCurrency(monthsOwed * row.monthly_rent)}`
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export function OpeningBalancesTab() {
  const queryClient = useQueryClient()
  const { data: estates, error: estatesError } = useEstates()
  const [page, setPage] = useState(1)
  const [estateId, setEstateId] = useState('')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [notSetOnly, setNotSetOnly] = useState(false)
  const [months, setMonths] = useState<Record<string, string>>({})
  const [allMonth, setAllMonth] = useState('')
  const [savedRows, setSavedRows] = useState<Record<string, boolean>>({})
  const [bulkError, setBulkError] = useState('')
  const [bulkResult, setBulkResult] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const filters = useMemo(() => ({
    page,
    pageSize: ARREARS_PAGE_SIZE,
    search: debouncedSearch || undefined,
    estateId: estateId || undefined,
    notSetOnly,
  }), [page, debouncedSearch, estateId, notSetOnly])
  const balances = useQuery({
    queryKey: ['arrears', 'opening-balances', filters],
    queryFn: () => getArrearsOpeningBalancePage(filters),
  })

  useEffect(() => {
    if (!balances.data) return
    setMonths(Object.fromEntries(
      balances.data.rows.map(row => [row.tenancy_id, rowMonth(row)])
    ))
  }, [balances.data])

  const saveMonth = useMutation({
    mutationFn: ({ tenancyId, month }: { tenancyId: string; month: string }) =>
      setOpeningPaidTill(tenancyId, `${month}-01`),
    onSuccess: async (_, variables) => {
      setSavedRows(current => ({ ...current, [variables.tenancyId]: true }))
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })

  const saveAllShown = useMutation({
    mutationFn: async (rows: ArrearsOpeningBalanceRow[]) => {
      const outcomes = await Promise.all(rows.map(async row => {
        try {
          await setOpeningPaidTill(row.tenancy_id, `${allMonth}-01`)
          return { row, error: null }
        } catch (error) {
          return { row, error }
        }
      }))
      return outcomes
    },
    onSuccess: async outcomes => {
      const succeeded = outcomes.filter(outcome => !outcome.error)
      const failed = outcomes.filter((outcome): outcome is typeof outcome & { error: unknown } =>
        outcome.error !== null
      )
      setSavedRows(current => ({
        ...current,
        ...Object.fromEntries(succeeded.map(({ row }) => [row.tenancy_id, true])),
      }))
      setBulkResult(`Saved ${succeeded.length} of ${outcomes.length} tenants.`)
      setBulkError(failed.length
        ? failed.map(({ row, error }) => `${row.tenant_name}: ${errorText(error)}`).join(' ')
        : '')
      await queryClient.invalidateQueries({ queryKey: ['arrears'] })
    },
  })

  function applyMonthToShown() {
    if (!balances.data || !allMonth) return
    const changed = balances.data.rows.filter(row => rowMonth(row) !== allMonth)
    if (!changed.length) {
      setBulkResult('All tenants shown already have this paid-till month.')
      setBulkError('')
      return
    }
    const names = changed.map(row => row.tenant_name).join(', ')
    if (!window.confirm(`This will change ${changed.length} tenant${changed.length === 1 ? '' : 's'} shown on this page: ${names}. Continue?`)) {
      return
    }
    setBulkError('')
    setBulkResult('')
    saveAllShown.mutate(changed)
  }

  const data = balances.data

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-2">
          <h2 className="text-sm font-semibold text-gray-900">Opening position</h2>
          <p className="text-sm text-gray-600">
            Set each tenant&apos;s paid-till month at 31 December 2026. The opening amount is
            calculated from that month and the tenant&apos;s current monthly rent.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="grid gap-3 lg:grid-cols-[minmax(220px,1fr)_220px_180px_auto] lg:items-end">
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
          <label className="flex items-center gap-2 pb-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={notSetOnly}
              onChange={event => {
                setNotSetOnly(event.target.checked)
                setPage(1)
              }}
              className="h-4 w-4 rounded border-gray-300 text-navy-600"
            />
            Not set only
          </label>
          <div className="rounded-lg bg-gray-50 px-4 py-2">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">Tenants set</p>
            <p className="text-lg font-semibold text-gray-900">
              {data ? `${data.setCount} of ${data.totalCount} tenants set` : 'Loading…'}
            </p>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="grid gap-3 sm:grid-cols-[minmax(240px,1fr)_auto] sm:items-end">
          <FormField>
            <Label>Apply this month to all tenants shown</Label>
            <MonthYearPicker
              idPrefix="opening-bulk-month"
              value={allMonth}
              onChange={setAllMonth}
            />
          </FormField>
          <Button
            type="button"
            disabled={!allMonth || !data?.rows.length || saveAllShown.isPending}
            onClick={applyMonthToShown}
          >
            {saveAllShown.isPending ? 'Saving…' : 'Apply to all shown'}
          </Button>
        </CardBody>
      </Card>

      <ArrearsError error={estatesError}/>
      <ArrearsError error={balances.error}/>
      <ArrearsError error={saveMonth.error}/>
      {bulkError && <ArrearsError error={bulkError}/>}
      {bulkResult && <p role="status" className="text-sm text-green-700">{bulkResult}</p>}

      {balances.isLoading ? (
        <Card><p className="p-8 text-center text-sm text-gray-500">Loading opening positions…</p></Card>
      ) : balances.isError ? null : !data?.rows.length ? (
        <Card><EmptyState>No open tenancies match these filters.</EmptyState></Card>
      ) : (
        <Card>
          <ScrollTable stickyColumns={2}>
            <table className="w-full min-w-[1050px] text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Estate', 'Unit', 'Tenant', 'Monthly rent', 'Paid till', 'Pending at 31 Dec 2026', 'State', ''].map(label => (
                    <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map(row => {
                  const month = months[row.tenancy_id] ?? ''
                  return (
                    <tr key={row.tenancy_id} className="border-t border-gray-100 even:bg-gray-50">
                      <td className="whitespace-nowrap px-3 py-3">{row.estate_name}</td>
                      <td className="whitespace-nowrap px-3 py-3">{row.unit_label}</td>
                      <td className="whitespace-nowrap px-3 py-3 font-medium">{row.tenant_name}</td>
                      <td className="whitespace-nowrap px-3 py-3">{fmtCurrency(row.monthly_rent)}</td>
                      <td className="min-w-60 px-3 py-2">
                        <MonthYearPicker
                          idPrefix={`opening-${row.tenancy_id}`}
                          value={month}
                          onChange={value => {
                            setMonths(current => ({ ...current, [row.tenancy_id]: value }))
                            setSavedRows(current => ({ ...current, [row.tenancy_id]: false }))
                          }}
                        />
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">{openingSummary(row)}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full border px-2 py-1 text-xs ${
                          row.opening_set
                            ? 'border-green-200 bg-green-50 text-green-800'
                            : 'border-gray-300 bg-gray-100 text-gray-700'
                        }`}>
                          {row.opening_set ? 'Set' : 'Not set'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Button
                          size="sm"
                          disabled={!month || saveMonth.isPending || rowMonth(row) === month}
                          onClick={() => saveMonth.mutate({ tenancyId: row.tenancy_id, month })}
                        >
                          {savedRows[row.tenancy_id] ? 'Saved' : 'Save'}
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </ScrollTable>
          <Pagination page={page} count={data.count} onChange={setPage}/>
        </Card>
      )}
    </div>
  )
}
