import { useEffect, useState } from 'react'
import { Boxes, ChevronDown, ChevronRight, Pencil, Plus, Search } from 'lucide-react'
import { useEstates } from '@/hooks/useEstates'
import {
  useOccupancyOverview, useOccupancyUnitsPage,
} from '@/hooks/useOccupancy'
import { useAuth } from '@/context/AuthContext'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { StatusBadge } from '@/components/ui/Badge'
import { Input, Select } from '@/components/ui/Input'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import type { Estate, OccupancyEstateSummary, OccupancyStatusFilter, OccupancyUnit } from '@/types'
import {
  EmptyState, ListLoading, OccupancyError, Pagination, ordinalDay,
} from './shared'
import {
  EditTenantModal, MoveInModal, MoveOutModal, UnitFormModal,
} from './TenantActions'
import { OnboardUnitsModal } from './OnboardUnitsModal'

const COLUMNS = ['Estate', 'Unit', 'Tenant', 'Phone', 'Monthly rent', 'Rent due day', 'Move-in date', 'Status', '']

type ModalState =
  | { kind: 'add-unit' }
  | { kind: 'edit-unit'; unit: OccupancyUnit }
  | { kind: 'move-in'; unit: OccupancyUnit }
  | { kind: 'edit-tenant'; unit: OccupancyUnit }
  | { kind: 'move-out'; unit: OccupancyUnit }

function UnitTable({
  rows, onAction, canManageOccupancy,
}: {
  rows: OccupancyUnit[]
  onAction: (action: ModalState) => void
  canManageOccupancy: boolean
}) {
  return (
    <ScrollTable stickyColumns={2}>
      <table className="w-full min-w-[1050px] text-sm">
        <thead>
          <tr className="bg-navy-600 text-white">
            {COLUMNS.map(column => (
              <th key={column} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((unit, index) => {
            const occupied = !!unit.tenancy_id
            return (
              <tr key={unit.unit_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                <td className="px-3 py-3 font-medium text-gray-800">{unit.estate_name}</td>
                <td className="px-3 py-3">
                  <div className="font-medium text-gray-900">{unit.unit_label}</div>
                  {unit.description && <div className="mt-0.5 text-xs text-gray-500">{unit.description}</div>}
                </td>
                <td className="px-3 py-3">{unit.tenant_name ?? '—'}</td>
                <td className="px-3 py-3 text-gray-600">{unit.phone ?? unit.phone_alt ?? '—'}</td>
                <td className="px-3 py-3 whitespace-nowrap">{fmtCurrency(unit.monthly_rent)}</td>
                <td className="px-3 py-3 whitespace-nowrap">
                  {unit.rent_due_day ? (
                    unit.rent_due_day === 1
                      ? '1st'
                      : <span className="inline-flex rounded-full border border-gray-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-800">
                          due on the {ordinalDay(unit.rent_due_day)}
                        </span>
                  ) : '—'}
                </td>
                <td className="px-3 py-3 whitespace-nowrap">{fmtDate(unit.move_in_date)}</td>
                <td className="px-3 py-3"><StatusBadge status={occupied ? 'Occupied' : 'Vacant'}/></td>
                <td className="px-3 py-2">
                  {canManageOccupancy && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => onAction({ kind: 'edit-unit', unit })}
                      aria-label={`Edit unit ${unit.unit_label}`}
                      title="Edit unit"
                    >
                      <Pencil size={14}/>
                    </Button>
                    {occupied ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => onAction({ kind: 'edit-tenant', unit })}
                        >
                          Edit tenant
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => onAction({ kind: 'move-out', unit })}
                        >
                          Move out
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => onAction({ kind: 'move-in', unit })}
                      >
                        Move in
                      </Button>
                    )}
                  </div>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </ScrollTable>
  )
}

function UnitPage({
  filters, onAction, onPageChange, canManageOccupancy,
}: {
  filters: { page: number; estateId?: string; unitId?: string; status?: OccupancyStatusFilter; search?: string }
  onAction: (action: ModalState) => void
  onPageChange: (page: number) => void
  canManageOccupancy: boolean
}) {
  const { data, isLoading, error } = useOccupancyUnitsPage(filters)
  return (
    <>
      <OccupancyError error={error}/>
      {isLoading ? <ListLoading/> : !data?.rows.length ? (
        <EmptyState>No units match these filters.</EmptyState>
      ) : (
        <>
          <UnitTable rows={data.rows} onAction={onAction} canManageOccupancy={canManageOccupancy}/>
          <Pagination page={filters.page} count={data.count} onChange={onPageChange}/>
        </>
      )}
    </>
  )
}

function EstateGroup({
  estate, expanded, page, onToggle, onPageChange, onAction, canManageOccupancy, canOnboard, onBulk,
}: {
  estate: OccupancyEstateSummary
  expanded: boolean
  page: number
  onToggle: () => void
  onPageChange: (page: number) => void
  onAction: (action: ModalState) => void
  canManageOccupancy: boolean
  canOnboard: boolean
  onBulk: () => void
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 pr-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-3 px-4 py-4 text-left hover:bg-gray-50"
        >
          {expanded ? <ChevronDown size={18}/> : <ChevronRight size={18}/>}
          <span className="min-w-0 flex-1 truncate font-semibold text-gray-900">{estate.estate_name}</span>
          <span className="hidden text-sm text-gray-500 sm:inline">{estate.total_units} units</span>
          <span className="text-xs text-gray-500">{estate.occupied_units} occupied</span>
          <span className="text-xs text-gray-500">{estate.vacant_units} vacant</span>
        </button>
        {canOnboard && (
          <Button type="button" size="sm" variant="secondary" onClick={onBulk}>
            <Boxes size={14}/> Add units in bulk
          </Button>
        )}
      </div>
      {expanded && (
        <CardBody className="border-t border-gray-100 p-0">
          <UnitPage
            filters={{ estateId: estate.estate_id, page }}
            onAction={onAction}
            onPageChange={onPageChange}
            canManageOccupancy={canManageOccupancy}
          />
        </CardBody>
      )}
    </Card>
  )
}

export function TenantRollTab({
  initialUnitId,
  onClearUnitFilter,
}: {
  initialUnitId?: string
  onClearUnitFilter?: () => void
} = {}) {
  const { data: estates, isLoading: estatesLoading, error: estatesError } = useEstates(true)
  const { data: summaries, isLoading: summaryLoading, error: summaryError } = useOccupancyOverview()
  const { profile } = useAuth()
  const canManageOccupancy = profile?.role === 'manager' || profile?.role === 'occupancy_manager'
  const canOnboard = canManageOccupancy || profile?.role === 'finance'
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [estateId, setEstateId] = useState('')
  const [unitId, setUnitId] = useState(initialUnitId ?? '')
  const [status, setStatus] = useState<OccupancyStatusFilter>('all')
  const [page, setPage] = useState(1)
  const [expandedEstate, setExpandedEstate] = useState<string | null>(null)
  const [groupPages, setGroupPages] = useState<Record<string, number>>({})
  const [modal, setModal] = useState<ModalState | null>(null)
  const [onboardingEstate, setOnboardingEstate] = useState<Estate | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    setUnitId(initialUnitId ?? '')
    if (initialUnitId) setPage(1)
  }, [initialUnitId])

  const flatMode = !!debouncedSearch || !!estateId || !!unitId || status !== 'all'
  const sortedSummaries = [...(summaries ?? [])].sort((a, b) =>
    a.estate_name.localeCompare(b.estate_name)
  )
  const summarizedEstateIds = new Set((summaries ?? []).map(estate => estate.estate_id))
  const emptyUnitEstates = (estates ?? []).filter(estate => !summarizedEstateIds.has(estate.id))

  function openBulkOnboarding(estateId: string) {
    const estate = estates?.find(item => item.id === estateId)
    if (estate) setOnboardingEstate(estate)
  }

  function clearFilters() {
    setSearch('')
    setDebouncedSearch('')
    setEstateId('')
    setUnitId('')
    setStatus('all')
    setPage(1)
    onClearUnitFilter?.()
  }

  function setFilterEstate(value: string) {
    setEstateId(value)
    setPage(1)
  }

  function setFilterStatus(value: OccupancyStatusFilter) {
    setStatus(value)
    setPage(1)
  }

  return (
    <div className="space-y-4">
      <OccupancyError error={estatesError}/>
      {!flatMode && <OccupancyError error={summaryError}/>}
      {unitId && <p className="text-sm text-gray-500">Showing the selected unit from Monthly movement.</p>}
      <Card>
        <CardBody className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1">
            <label htmlFor="occupancy-search" className="mb-1 block text-sm font-medium text-gray-700">
              Search tenants and units
            </label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <Input
                id="occupancy-search"
                className="pl-9"
                value={search}
                onChange={event => {
                  setSearch(event.target.value)
                  setPage(1)
                }}
                placeholder="Name, phone, unit or estate"
              />
            </div>
          </div>
          <div className="w-full lg:w-56">
            <label htmlFor="occupancy-estate-filter" className="mb-1 block text-sm font-medium text-gray-700">
              Estate
            </label>
            <Select
              id="occupancy-estate-filter"
              value={estateId}
              onChange={event => setFilterEstate(event.target.value)}
              disabled={estatesLoading}
            >
              <option value="">All estates</option>
              {(estates ?? []).map(estate => (
                <option key={estate.id} value={estate.id}>{estate.name}</option>
              ))}
            </Select>
          </div>
          <div className="w-full lg:w-44">
            <label htmlFor="occupancy-status-filter" className="mb-1 block text-sm font-medium text-gray-700">
              Occupancy
            </label>
            <Select
              id="occupancy-status-filter"
              value={status}
              onChange={event => setFilterStatus(event.target.value as OccupancyStatusFilter)}
            >
              <option value="all">Occupied and vacant</option>
              <option value="occupied">Occupied</option>
              <option value="vacant">Vacant</option>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={clearFilters}>
              Clear filters
            </Button>
            {canManageOccupancy && (
              <Button type="button" onClick={() => setModal({ kind: 'add-unit' })}>
                <Plus size={16}/> Add unit
              </Button>
            )}
            {canOnboard && estateId && (
              <Button type="button" variant="secondary" onClick={() => openBulkOnboarding(estateId)}>
                <Boxes size={16}/> Add units in bulk
              </Button>
            )}
          </div>
        </CardBody>
      </Card>

      {!summaryLoading && !summaryError && emptyUnitEstates.length > 0 && (
        <div className="space-y-2" aria-label="Properties without units">
          {emptyUnitEstates
            .filter(estate => !estateId || estate.id === estateId)
            .map(estate => (
              <div key={estate.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <span><strong>{estate.name}:</strong> This property has no units yet.</span>
                {canOnboard && (
                  <Button type="button" size="sm" variant="secondary" onClick={() => setOnboardingEstate(estate)}>
                    <Boxes size={14}/> Add units in bulk
                  </Button>
                )}
              </div>
            ))}
        </div>
      )}

      {flatMode ? (
        <Card>
          <UnitPage
            filters={{
              page,
              estateId: estateId || undefined,
              unitId: unitId || undefined,
              status,
              search: debouncedSearch || undefined,
            }}
            onAction={setModal}
            onPageChange={setPage}
            canManageOccupancy={canManageOccupancy}
          />
        </Card>
      ) : estatesLoading || summaryLoading ? <ListLoading/> : sortedSummaries.length === 0 ? (
        <Card><EmptyState>No estates with active units were found.</EmptyState></Card>
      ) : (
        <div className="space-y-3">
          {sortedSummaries.map(estate => (
            <EstateGroup
              key={estate.estate_id}
              estate={estate}
              expanded={expandedEstate === estate.estate_id}
              page={groupPages[estate.estate_id] ?? 1}
              canManageOccupancy={canManageOccupancy}
              canOnboard={canOnboard}
              onBulk={() => openBulkOnboarding(estate.estate_id)}
              onToggle={() => setExpandedEstate(current =>
                current === estate.estate_id ? null : estate.estate_id
              )}
              onPageChange={nextPage => setGroupPages(current => ({
                ...current,
                [estate.estate_id]: nextPage,
              }))}
              onAction={setModal}
            />
          ))}
        </div>
      )}

      {canManageOccupancy && modal?.kind === 'add-unit' && (
        <UnitFormModal estates={estates ?? []} onClose={() => setModal(null)}/>
      )}
      {modal?.kind === 'edit-unit' && (
        <UnitFormModal unit={modal.unit} estates={estates ?? []} onClose={() => setModal(null)}/>
      )}
      {modal?.kind === 'move-in' && (
        <MoveInModal unit={modal.unit} onClose={() => setModal(null)}/>
      )}
      {modal?.kind === 'edit-tenant' && (
        <EditTenantModal unit={modal.unit} onClose={() => setModal(null)}/>
      )}
      {modal?.kind === 'move-out' && (
        <MoveOutModal unit={modal.unit} onClose={() => setModal(null)}/>
      )}
      {onboardingEstate && (
        <OnboardUnitsModal estate={onboardingEstate} onClose={() => setOnboardingEstate(null)}/>
      )}
    </div>
  )
}
