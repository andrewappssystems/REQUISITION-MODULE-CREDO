import { Boxes, Check, Pencil, X } from 'lucide-react'
import { useState } from 'react'
import { useEstates } from '@/hooks/useEstates'
import {
  useOccupancyOverview, useUpdateOccupancyUnit, useVacantOccupancyUnitsPage,
} from '@/hooks/useOccupancy'
import { useAuth } from '@/context/AuthContext'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select } from '@/components/ui/Input'
import { fmtCurrency } from '@/lib/utils'
import type { Estate, OccupancyUnit } from '@/types'
import { EmptyState, ListLoading, OccupancyError, Pagination } from './shared'
import { OnboardUnitsModal } from './OnboardUnitsModal'

export function VacantUnitsTab() {
  const { data: estates, isLoading: estatesLoading, error: estatesError } = useEstates(true)
  const { data: summaries, isLoading: summaryLoading, error: summaryError } = useOccupancyOverview()
  const { profile } = useAuth()
  const canManageOccupancy = profile?.role === 'manager' || profile?.role === 'occupancy_manager'
  const canOnboard = canManageOccupancy || profile?.role === 'finance'
  const [estateId, setEstateId] = useState('')
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<OccupancyUnit | null>(null)
  const [description, setDescription] = useState('')
  const [listedRent, setListedRent] = useState('')
  const [onboardingEstate, setOnboardingEstate] = useState<Estate | null>(null)
  const mutation = useUpdateOccupancyUnit()
  const { data, isLoading, error } = useVacantOccupancyUnitsPage(estateId || undefined, page)

  function startEditing(unit: OccupancyUnit) {
    setEditing(unit)
    setDescription(unit.description ?? '')
    setListedRent(unit.listed_rent === null ? '' : String(unit.listed_rent))
  }

  function save(unit: OccupancyUnit) {
    mutation.mutate({
      id: unit.unit_id,
      patch: {
        description: description.trim() || null,
        listed_rent: listedRent === '' ? null : Number(listedRent),
      },
    }, { onSuccess: () => setEditing(null) })
  }

  return (
    <div className="space-y-4">
      <OccupancyError error={estatesError}/>
      <OccupancyError error={summaryError}/>
      <OccupancyError error={error}/>
      <OccupancyError error={mutation.error}/>
      <Card className="p-4">
        <label htmlFor="vacant-estate-filter" className="mb-1 block text-sm font-medium text-gray-700">
          Estate
        </label>
        <Select
          id="vacant-estate-filter"
          className="max-w-sm"
          value={estateId}
          onChange={event => {
            setEstateId(event.target.value)
            setPage(1)
          }}
          disabled={estatesLoading}
        >
          <option value="">All estates</option>
          {(estates ?? []).map(estate => (
            <option key={estate.id} value={estate.id}>{estate.name}</option>
          ))}
        </Select>
        {canOnboard && estateId && (
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => setOnboardingEstate(estates?.find(estate => estate.id === estateId) ?? null)}
          >
            <Boxes size={15}/> Add units in bulk
          </Button>
        )}
      </Card>

      {!summaryLoading && !summaryError && (
        <div className="space-y-2">
          {(estates ?? [])
            .filter(estate => !summaries?.some(summary => summary.estate_id === estate.id))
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

      <Card>
        {isLoading ? <ListLoading/> : !data?.rows.length ? (
          <EmptyState>No vacant units found.</EmptyState>
        ) : (
          <>
            <ScrollTable>
              <table className="w-full min-w-[700px] text-sm">
                <thead>
                  <tr className="bg-navy-600 text-white">
                    {['Estate', 'Unit', 'Description', 'Listed rent', ''].map(header => (
                      <th key={header} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((unit, index) => (
                    <tr key={unit.unit_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                      <td className="px-4 py-3 font-medium text-gray-800">{unit.estate_name}</td>
                      <td className="px-4 py-3 font-medium">{unit.unit_label}</td>
                      <td className="px-4 py-3">
                        {editing?.unit_id === unit.unit_id ? (
                          <Input value={description} onChange={event => setDescription(event.target.value)}/>
                        ) : unit.description || '—'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {editing?.unit_id === unit.unit_id ? (
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={listedRent}
                            onChange={event => setListedRent(event.target.value)}
                            className="min-w-32"
                          />
                        ) : fmtCurrency(unit.listed_rent)}
                      </td>
                      <td className="px-4 py-3">
                        {editing?.unit_id === unit.unit_id ? (
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => save(unit)}
                              disabled={mutation.isPending}
                              aria-label={`Save ${unit.unit_label}`}
                            >
                              <Check size={14}/>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => setEditing(null)}
                              aria-label={`Cancel editing ${unit.unit_label}`}
                            >
                              <X size={14}/>
                            </Button>
                          </div>
                        ) : canManageOccupancy ? (
                          <Button type="button" size="sm" variant="secondary" onClick={() => startEditing(unit)}>
                            <Pencil size={14}/> Edit
                          </Button>
                        ) : null}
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
      {onboardingEstate && (
        <OnboardUnitsModal estate={onboardingEstate} onClose={() => setOnboardingEstate(null)}/>
      )}
    </div>
  )
}
