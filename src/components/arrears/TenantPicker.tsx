import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Input, Label, Select } from '@/components/ui/Input'
import { getTenantPickerOpenOptions, getTenantPickerVacatedOptions } from '@/lib/api'
import type { TenantPickerOption } from '@/types'

const LAST_ESTATE_KEY = 'arrears-tenant-picker-estate'

function optionLabel(option: TenantPickerOption) {
  return `${option.unit_label} - ${option.tenant_name}${option.is_vacated ? ' (vacated)' : ''}`
}

export function TenantPicker({
  idPrefix,
  value,
  onChange,
  initialEstateId,
  initialTenancyId,
  initialIncludeVacated = false,
}: {
  idPrefix: string
  value: string
  onChange: (tenancyId: string, option: TenantPickerOption | null) => void
  initialEstateId?: string
  initialTenancyId?: string
  initialIncludeVacated?: boolean
}) {
  const [estateId, setEstateId] = useState(() =>
    initialEstateId || window.sessionStorage.getItem(LAST_ESTATE_KEY) || ''
  )
  const [includeVacated, setIncludeVacated] = useState(initialIncludeVacated)
  const [searchText, setSearchText] = useState('')
  const initialSelectionApplied = useRef(false)
  const initialEstateApplied = useRef(false)
  const openOptions = useQuery({
    queryKey: ['arrears', 'tenant-picker', 'open'],
    queryFn: getTenantPickerOpenOptions,
    staleTime: 60_000,
  })
  const vacatedOptions = useQuery({
    queryKey: ['arrears', 'tenant-picker', 'vacated', estateId],
    queryFn: () => getTenantPickerVacatedOptions(estateId),
    enabled: includeVacated && !!estateId,
    staleTime: 60_000,
  })

  const estates = openOptions.data?.estates ?? []
  const tenants = useMemo(() => {
    const options = (openOptions.data?.tenants ?? []).filter(option => option.estate_id === estateId)
    if (includeVacated) {
      options.push(...(vacatedOptions.data ?? []))
    }
    return options.sort((a, b) =>
      a.unit_label.localeCompare(b.unit_label, undefined, { numeric: true }) ||
      a.tenant_name.localeCompare(b.tenant_name) ||
      Number(a.is_vacated) - Number(b.is_vacated)
    )
  }, [estateId, includeVacated, openOptions.data, vacatedOptions.data])
  const selected = tenants.find(option => option.tenancy_id === value)
  const listId = `${idPrefix}-tenant-options`

  useEffect(() => {
    if (initialEstateId && !initialEstateApplied.current) {
      initialEstateApplied.current = true
      setEstateId(initialEstateId)
      window.sessionStorage.setItem(LAST_ESTATE_KEY, initialEstateId)
    }
  }, [initialEstateId])

  useEffect(() => {
    if (!estates.length) return
    if (!estateId || !estates.some(estate => estate.id === estateId)) {
      const nextEstateId = estates[0].id
      setEstateId(nextEstateId)
      window.sessionStorage.setItem(LAST_ESTATE_KEY, nextEstateId)
    }
  }, [estateId, estates])

  useEffect(() => {
    if (!initialTenancyId || initialSelectionApplied.current) return
    const initial = tenants.find(option => option.tenancy_id === initialTenancyId)
    if (!initial) return
    initialSelectionApplied.current = true
    if (estateId !== initial.estate_id) setEstateId(initial.estate_id)
    if (value !== initial.tenancy_id) onChange(initial.tenancy_id, initial)
  }, [estateId, initialTenancyId, tenants, value])

  useEffect(() => {
    if (selected) setSearchText(optionLabel(selected))
  }, [selected?.tenancy_id, selected?.is_vacated])

  function chooseEstate(nextEstateId: string) {
    setEstateId(nextEstateId)
    if (nextEstateId) window.sessionStorage.setItem(LAST_ESTATE_KEY, nextEstateId)
    setSearchText('')
    onChange('', null)
  }

  function changeSearch(value: string) {
    setSearchText(value)
    const match = tenants.find(option => optionLabel(option).toLocaleLowerCase() === value.trim().toLocaleLowerCase())
    onChange(match?.tenancy_id ?? '', match ?? null)
  }

  function toggleVacated(checked: boolean) {
    setIncludeVacated(checked)
    const selectedVacated = selected?.is_vacated ||
      (value === initialTenancyId && initialIncludeVacated)
    if (!checked && selectedVacated) {
      setSearchText('')
      onChange('', null)
    }
  }

  const error = openOptions.error || vacatedOptions.error

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error instanceof Error ? error.message : String(error)}
        </p>
      )}
      <div>
        <Label required htmlFor={`${idPrefix}-estate`}>Estate</Label>
        <Select
          id={`${idPrefix}-estate`}
          value={estateId}
          onChange={event => chooseEstate(event.target.value)}
          required
          disabled={openOptions.isLoading || !!openOptions.error || !estates.length}
        >
          <option value="">{openOptions.isLoading ? 'Loading estates…' : 'Select estate'}</option>
          {estates.map(estate => <option key={estate.id} value={estate.id}>{estate.name}</option>)}
        </Select>
      </div>
      <div>
        <Label required htmlFor={`${idPrefix}-tenant`}>Tenant</Label>
        <Input
          id={`${idPrefix}-tenant`}
          value={searchText}
          onChange={event => changeSearch(event.target.value)}
          list={listId}
          placeholder={estateId ? 'Search or select a tenant' : 'Select an estate first'}
          autoComplete="off"
          required
          disabled={!estateId || openOptions.isLoading || !!openOptions.error || (includeVacated && vacatedOptions.isLoading)}
        />
        <datalist id={listId}>
          {tenants.map(option => (
            <option key={option.tenancy_id} value={optionLabel(option)}/>
          ))}
        </datalist>
      </div>
      <label className="flex items-center gap-2 text-sm text-gray-700">
        <input
          type="checkbox"
          checked={includeVacated}
          onChange={event => toggleVacated(event.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-navy-600 focus:ring-navy-500"
          disabled={!estateId}
        />
        Include vacated tenants who still owe
      </label>
      {estateId && includeVacated && vacatedOptions.isLoading && (
        <p className="text-xs text-gray-500">Loading vacated tenants…</p>
      )}
      {!estateId && !openOptions.isLoading && !openOptions.error && !estates.length && (
        <p className="text-xs text-gray-500">No active estates have open tenancies.</p>
      )}
      {estateId && !openOptions.isLoading && !tenants.length && !vacatedOptions.isLoading && (
        <p className="text-xs text-gray-500">No tenants are available in this estate.</p>
      )}
    </div>
  )
}
