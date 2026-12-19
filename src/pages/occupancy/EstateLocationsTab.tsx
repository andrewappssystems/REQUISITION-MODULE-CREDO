import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, ExternalLink, MapPin, Pencil, Search } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { Input, Label, Textarea } from '@/components/ui/Input'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { useAuth } from '@/context/AuthContext'
import { getEstateLocationsPage, saveEstateLocation } from '@/lib/api'
import { isGoogleMapsUrl } from '@/lib/googleMaps'
import { fmtDateTime } from '@/lib/utils'
import type { EstateLocationRow, EstateLocationsPage } from '@/types'
import { OccupancyModal, Pagination } from './shared'

const PAGE_SIZE = 25
const LINK_HELP = 'Paste a link from Google Maps (the Share button gives one that starts with https://maps.app.goo.gl).'

function shareText(estate: EstateLocationRow) {
  return [
    `Estate: ${estate.estate_name}`,
    `Directions: ${estate.directions || '—'}`,
    `Google Maps: ${estate.map_url || '—'}`,
  ].join('\n')
}

function locationActions(
  estate: EstateLocationRow,
  onCopy: (estate: EstateLocationRow) => void,
  onEdit?: (estate: EstateLocationRow) => void,
) {
  const linkClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm font-medium text-navy-700 hover:bg-navy-50 dark:border-gray-600 dark:text-blue-200 dark:hover:bg-gray-700'
  return (
    <div className="flex flex-wrap gap-2">
      {estate.map_url && (
        <a
          href={estate.map_url}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
        >
          <MapPin size={16}/> Open in Google Maps
        </a>
      )}
      <Button type="button" size="sm" variant="secondary" className="min-h-11 px-4 dark:text-blue-200" onClick={() => onCopy(estate)}>
        <Copy size={15}/> Copy
      </Button>
      <a
        href={`https://wa.me/?text=${encodeURIComponent(shareText(estate))}`}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
      >
        WhatsApp
      </a>
      {onEdit && (
        <Button type="button" size="sm" variant="secondary" className="min-h-11 px-4 dark:text-blue-200" onClick={() => onEdit(estate)}>
          <Pencil size={15}/> Edit
        </Button>
      )}
    </div>
  )
}

function EstateLocationEditor({
  estate,
  onClose,
  onSave,
  onSaveAndNext,
  canSaveAndNext,
  isSaving,
  saveError,
}: {
  estate: EstateLocationRow
  onClose: () => void
  onSave: (mapUrl: string, directions: string) => void
  onSaveAndNext: (mapUrl: string, directions: string) => void
  canSaveAndNext: boolean
  isSaving: boolean
  saveError: string | null
}) {
  const [mapUrl, setMapUrl] = useState(estate.map_url ?? '')
  const [directions, setDirections] = useState(estate.directions ?? '')
  const trimmedUrl = mapUrl.trim()
  const validUrl = !trimmedUrl || (
    trimmedUrl.length <= 2048 && isGoogleMapsUrl(trimmedUrl)
  )
  const canSubmit = validUrl && directions.length <= 2000 && !isSaving

  return (
    <OccupancyModal title={`Estate location: ${estate.estate_name}`} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <Label htmlFor="estate-location-name">Estate</Label>
          <Input id="estate-location-name" value={estate.estate_name} readOnly/>
        </div>
        <div>
          <Label htmlFor="estate-location-map-url">Google Maps link</Label>
          <Input
            id="estate-location-map-url"
            type="url"
            value={mapUrl}
            maxLength={2048}
            onChange={event => setMapUrl(event.target.value)}
            placeholder="https://maps.app.goo.gl/..."
            aria-invalid={!validUrl}
          />
          {!validUrl && <p role="alert" className="mt-1 text-sm text-red-700">{LINK_HELP}</p>}
          {validUrl && (
            <p className="mt-1 text-xs text-gray-500">{LINK_HELP} Maximum 2048 characters.</p>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="mt-2 dark:text-blue-200"
            disabled={!trimmedUrl || !validUrl}
            onClick={() => window.open(trimmedUrl, '_blank', 'noopener,noreferrer')}
          >
            <ExternalLink size={14}/> Test link
          </Button>
        </div>
        <div>
          <Label htmlFor="estate-location-directions">Directions</Label>
          <Textarea
            id="estate-location-directions"
            rows={5}
            maxLength={2000}
            value={directions}
            onChange={event => setDirections(event.target.value)}
            placeholder="Describe the route using landmarks."
            aria-describedby="estate-directions-help estate-directions-count"
          />
          <div className="mt-1 flex justify-between gap-3 text-xs text-gray-500">
            <span id="estate-directions-help">
              Describe the route using landmarks. Do not put tenant names or phone numbers here.
            </span>
            <span id="estate-directions-count" className="shrink-0">{directions.length}/2000</span>
          </div>
        </div>
        {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" className="dark:text-blue-200" onClick={onClose} disabled={isSaving}>Cancel</Button>
          <Button type="button" onClick={() => onSave(trimmedUrl, directions)} disabled={!canSubmit}>
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="dark:text-blue-200"
            onClick={() => onSaveAndNext(trimmedUrl, directions)}
            disabled={!canSubmit || !canSaveAndNext}
          >
            Save and next estate
          </Button>
        </div>
      </div>
    </OccupancyModal>
  )
}

export function EstateLocationsTab() {
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const canEditLocations = profile?.role === 'manager' || profile?.role === 'occupancy_manager'
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [missingOnly, setMissingOnly] = useState(false)
  const [page, setPage] = useState(1)
  const [editingEstate, setEditingEstate] = useState<EstateLocationRow | null>(null)
  const [advanceAfterPageLoad, setAdvanceAfterPageLoad] = useState(false)
  const [copyMessage, setCopyMessage] = useState<string | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const locationsQuery = useQuery({
    queryKey: ['estate-locations', debouncedSearch, missingOnly, page],
    queryFn: () => getEstateLocationsPage(debouncedSearch, missingOnly, page),
  })
  const rows = locationsQuery.data?.rows ?? []
  const total = locationsQuery.data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const editingIndex = editingEstate
    ? rows.findIndex(row => row.estate_id === editingEstate.estate_id)
    : -1

  useEffect(() => {
    if (!advanceAfterPageLoad || !rows.length || locationsQuery.isFetching) return
    setEditingEstate(rows[0])
    setAdvanceAfterPageLoad(false)
  }, [advanceAfterPageLoad, rows, locationsQuery.isFetching])

  const saveMutation = useMutation({
    mutationFn: ({
      estateId, mapUrl, directions,
    }: { estateId: string; mapUrl: string; directions: string; advance: boolean }) =>
      saveEstateLocation(estateId, mapUrl, directions),
    onSuccess: async (_result, variables) => {
      await queryClient.invalidateQueries({ queryKey: ['estate-locations'] })
      if (variables.advance) {
        const index = rows.findIndex(row => row.estate_id === variables.estateId)
        if (index >= 0 && index < rows.length - 1) {
          setEditingEstate(rows[index + 1])
        } else {
          const refreshedRows = queryClient.getQueryData<EstateLocationsPage>([
            'estate-locations', debouncedSearch, missingOnly, page,
          ])?.rows ?? rows
          const shiftedNext = refreshedRows[refreshedRows.length - 1]
          if (shiftedNext && shiftedNext.estate_id !== variables.estateId) {
            setEditingEstate(shiftedNext)
          } else if (page < pageCount) {
            setEditingEstate(null)
            setAdvanceAfterPageLoad(true)
            setPage(current => current + 1)
          } else {
            setEditingEstate(null)
          }
        }
      } else {
        setEditingEstate(null)
      }
    },
  })

  async function copyEstateLocation(estate: EstateLocationRow) {
    try {
      await navigator.clipboard.writeText(shareText(estate))
      setCopyMessage(`Copied ${estate.estate_name} location details.`)
    } catch (error) {
      setCopyMessage(`Could not copy location details: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  function submitSave(mapUrl: string, directions: string, advance = false) {
    if (!editingEstate) return
    saveMutation.mutate({
      estateId: editingEstate.estate_id,
      mapUrl,
      directions,
      advance,
    })
  }

  function changeFilters(nextSearch: string, nextMissingOnly: boolean) {
    setSearch(nextSearch)
    setMissingOnly(nextMissingOnly)
    setPage(1)
    setEditingEstate(null)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <Label htmlFor="estate-locations-search">Search estates and directions</Label>
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <Input
                id="estate-locations-search"
                className="pl-9"
                value={search}
                onChange={event => changeFilters(event.target.value, missingOnly)}
                placeholder="Estate name or directions"
              />
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={missingOnly}
              onChange={event => changeFilters(search, event.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-navy-600 focus:ring-navy-500"
            />
            Missing pin only
          </label>
        </CardBody>
      </Card>

      {locationsQuery.error && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not load estate locations: {locationsQuery.error.message}
        </p>
      )}
      {saveMutation.error && !editingEstate && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Could not save estate location: {saveMutation.error.message}
        </p>
      )}
      {copyMessage && <p role="status" className="text-sm text-gray-600">{copyMessage}</p>}
      {locationsQuery.data && (
        <p className="text-sm text-gray-600">
          {locationsQuery.data.pinned} of {locationsQuery.data.active_count} estates have a pin.
        </p>
      )}

      <Card>
        {locationsQuery.isLoading ? (
          <p className="p-6 text-center text-sm text-gray-500">Loading estate locations…</p>
        ) : !locationsQuery.error && rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-gray-500">No estates match these filters.</p>
        ) : (
          <>
            <div className="hidden md:block">
              <ScrollTable stickyColumns={1}>
                <table className="w-full min-w-[1100px] text-sm">
                  <thead>
                    <tr className="bg-navy-600 text-white">
                      {['Estate', 'Area', 'Map pin', 'Directions', 'Last updated', 'Actions'].map(heading => (
                        <th key={heading} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((estate, index) => (
                      <tr key={estate.estate_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="px-3 py-3 font-medium text-gray-900">{estate.estate_name}</td>
                        <td className="px-3 py-3 text-gray-600">{estate.area || '—'}</td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            estate.map_url
                              ? 'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                              : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                          }`}>
                            {estate.map_url ? 'Added' : 'Missing'}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-gray-600" title={estate.directions ?? undefined}>
                          {estate.directions ? `${estate.directions.slice(0, 80)}${estate.directions.length > 80 ? '…' : ''}` : '—'}
                        </td>
                        <td className="px-3 py-3 text-xs text-gray-600">
                          <div>{fmtDateTime(estate.updated_at)}</div>
                          {estate.updated_by_name && <div className="text-gray-500">by {estate.updated_by_name}</div>}
                        </td>
                        <td className="px-3 py-3">
                          {locationActions(
                            estate,
                            copyEstateLocation,
                            canEditLocations ? setEditingEstate : undefined,
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            </div>
            <div className="space-y-3 p-3 md:hidden">
              {rows.map(estate => (
                <article key={estate.estate_id} className="rounded-lg border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="font-semibold text-gray-900">{estate.estate_name}</h2>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${
                      estate.map_url
                        ? 'bg-green-50 text-green-700 dark:bg-green-900/40 dark:text-green-300'
                        : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                    }`}>
                      {estate.map_url ? 'Added' : 'Missing'}
                    </span>
                  </div>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div><dt className="inline font-medium text-gray-700">Area: </dt><dd className="inline text-gray-600">{estate.area || '—'}</dd></div>
                    <div>
                      <dt className="inline font-medium text-gray-700">Directions: </dt>
                      <dd className="inline text-gray-600" title={estate.directions ?? undefined}>
                        {estate.directions ? `${estate.directions.slice(0, 80)}${estate.directions.length > 80 ? '…' : ''}` : '—'}
                      </dd>
                    </div>
                    <div className="text-xs text-gray-500">
                      Last updated {fmtDateTime(estate.updated_at)}
                      {estate.updated_by_name ? ` by ${estate.updated_by_name}` : ''}
                    </div>
                  </dl>
                  <div className="mt-4">
                    {locationActions(
                      estate,
                      copyEstateLocation,
                      canEditLocations ? setEditingEstate : undefined,
                    )}
                  </div>
                </article>
              ))}
            </div>
            <Pagination page={page} count={total} onChange={setPage}/>
          </>
        )}
      </Card>

      {editingEstate && (
        <EstateLocationEditor
          key={editingEstate.estate_id}
          estate={editingEstate}
          onClose={() => setEditingEstate(null)}
          onSave={(mapUrl, directions) => submitSave(mapUrl, directions)}
          onSaveAndNext={(mapUrl, directions) => submitSave(mapUrl, directions, true)}
          canSaveAndNext={(editingIndex >= 0 && editingIndex < rows.length - 1) || page < pageCount}
          isSaving={saveMutation.isPending}
          saveError={saveMutation.error?.message ?? null}
        />
      )}
    </div>
  )
}
