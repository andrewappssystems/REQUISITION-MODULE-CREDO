import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, Boxes, Check, Pencil, Plus, X } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createEstate, deactivateEstate, getEstateDeactivationPreview, getEstates,
  reactivateEstate, updateEstate,
} from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select, Textarea, Label, FormField } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency } from '@/lib/utils'
import { OnboardUnitsModal } from '@/pages/occupancy/OnboardUnitsModal'
import type { Estate, PropertyType } from '@/types'

const TYPES: PropertyType[] = ['Residential', 'Commercial', 'Industrial', 'Mixed Use']

export function Estates() {
  const queryClient = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [onboardingEstate, setOnboardingEstate] = useState<Estate | null>(null)
  const [deactivatingEstateId, setDeactivatingEstateId] = useState<string | null>(null)
  const [confirmName, setConfirmName] = useState('')
  const [reason, setReason] = useState('')
  const [form, setForm] = useState({
    name: '',
    location: '',
    property_type: 'Residential' as PropertyType,
    notes: '',
  })

  const estatesQuery = useQuery({
    queryKey: ['estates', false],
    queryFn: () => getEstates(false),
  })
  const estates = estatesQuery.data ?? []
  const estateToDeactivate = estates.find(estate => estate.id === deactivatingEstateId)
  const previewQuery = useQuery({
    queryKey: ['estate-deactivation-preview', deactivatingEstateId],
    queryFn: () => getEstateDeactivationPreview(deactivatingEstateId!),
    enabled: !!deactivatingEstateId,
  })

  async function refreshEstateViews() {
    queryClient.removeQueries({ type: 'inactive' })
    await queryClient.invalidateQueries({ type: 'active' })
  }

  const createMut = useMutation({
    mutationFn: (payload: Partial<Estate>) => createEstate(payload),
    onSuccess: async estate => {
      await queryClient.invalidateQueries({ queryKey: ['estates'] })
      setShowForm(false)
      resetForm()
      setOnboardingEstate(estate)
    },
  })
  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<Estate> }) => updateEstate(id, payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['estates'] })
      setEditId(null)
    },
  })
  const deactivateMut = useMutation({
    mutationFn: () => {
      if (!deactivatingEstateId) throw new Error('Choose an active property to deactivate.')
      return deactivateEstate(deactivatingEstateId, reason, confirmName)
    },
    onSuccess: async () => {
      setDeactivatingEstateId(null)
      setConfirmName('')
      setReason('')
      await refreshEstateViews()
    },
  })
  const reactivateMut = useMutation({
    mutationFn: reactivateEstate,
    onSuccess: refreshEstateViews,
  })

  function resetForm() {
    setForm({ name: '', location: '', property_type: 'Residential', notes: '' })
  }

  function startEdit(estate: Estate) {
    setEditId(estate.id)
    setForm({
      name: estate.name,
      location: estate.location ?? '',
      property_type: estate.property_type,
      notes: estate.notes ?? '',
    })
  }

  function closeDeactivation() {
    if (deactivateMut.isPending) return
    setDeactivatingEstateId(null)
    setConfirmName('')
    setReason('')
  }

  const canDeactivate = !!estateToDeactivate
    && !!previewQuery.data
    && confirmName.trim().toLowerCase() === estateToDeactivate.name.trim().toLowerCase()
    && reason.trim().length >= 10
    && !previewQuery.isFetching
    && !deactivateMut.isPending

  useEffect(() => {
    if (!deactivatingEstateId) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !deactivateMut.isPending) {
        setDeactivatingEstateId(null)
        setConfirmName('')
        setReason('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [deactivatingEstateId, deactivateMut.isPending])

  return (
    <div className="mx-auto max-w-5xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Properties</h1>
          <p className="mt-1 text-sm text-gray-500">{estates.length} properties total</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/inactive-properties"
            className="inline-flex items-center gap-2 rounded-lg border border-navy-200 bg-white px-4 py-2 text-sm font-medium text-navy-700 hover:bg-navy-50"
          >
            <Archive size={15}/> Inactive properties
          </Link>
          <Button onClick={() => { setShowForm(value => !value); setEditId(null); resetForm() }}>
            <Plus size={15}/> Add property
          </Button>
        </div>
      </div>

      {createMut.error && <p role="alert" className="mb-4 text-sm text-red-700">{createMut.error.message}</p>}
      {updateMut.error && <p role="alert" className="mb-4 text-sm text-red-700">{updateMut.error.message}</p>}
      {reactivateMut.error && <p role="alert" className="mb-4 text-sm text-red-700">{reactivateMut.error.message}</p>}

      {showForm && (
        <Card className="mb-6 p-5">
          <h2 className="mb-4 text-sm font-semibold text-gray-700">New property</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField>
              <Label required>Property name</Label>
              <Input value={form.name} onChange={event => setForm(value => ({ ...value, name: event.target.value }))} placeholder="e.g. Bugolobi" required/>
            </FormField>
            <FormField>
              <Label>Location</Label>
              <Input value={form.location} onChange={event => setForm(value => ({ ...value, location: event.target.value }))} placeholder="e.g. Bugolobi, Kampala"/>
            </FormField>
            <FormField>
              <Label>Type</Label>
              <Select value={form.property_type} onChange={event => setForm(value => ({ ...value, property_type: event.target.value as PropertyType }))}>
                {TYPES.map(type => <option key={type}>{type}</option>)}
              </Select>
            </FormField>
            <FormField>
              <Label>Notes</Label>
              <Input value={form.notes} onChange={event => setForm(value => ({ ...value, notes: event.target.value }))} placeholder="Optional"/>
            </FormField>
          </div>
          <div className="mt-4 flex gap-3">
            <Button onClick={() => createMut.mutate(form)} disabled={!form.name.trim() || createMut.isPending}>
              {createMut.isPending ? 'Saving…' : 'Save property'}
            </Button>
            <Button variant="secondary" onClick={() => { setShowForm(false); resetForm() }}>Cancel</Button>
          </div>
        </Card>
      )}

      {estatesQuery.isLoading ? <PageLoader/> : estatesQuery.error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Could not load properties: {estatesQuery.error.message}
        </p>
      ) : (
        <Card>
          <ScrollTable>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Code', 'Name', 'Location', 'Type', 'Status', 'Notes', ''].map(heading => (
                    <th key={heading} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {estates.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-sm text-gray-500">No properties found.</td></tr>
                ) : estates.map((estate, index) => (
                  <tr key={estate.id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    {editId === estate.id ? (
                      <>
                        <td className="px-4 py-2 text-xs text-gray-400">{estate.estate_code}</td>
                        <td className="px-4 py-2"><Input value={form.name} onChange={event => setForm(value => ({ ...value, name: event.target.value }))} className="py-1 text-xs"/></td>
                        <td className="px-4 py-2"><Input value={form.location} onChange={event => setForm(value => ({ ...value, location: event.target.value }))} className="py-1 text-xs"/></td>
                        <td className="px-4 py-2">
                          <Select value={form.property_type} onChange={event => setForm(value => ({ ...value, property_type: event.target.value as PropertyType }))} className="py-1 text-xs">
                            {TYPES.map(type => <option key={type}>{type}</option>)}
                          </Select>
                        </td>
                        <td className="px-4 py-2 text-xs text-gray-500">{estate.active ? 'Active' : 'Inactive'}</td>
                        <td className="px-4 py-2"><Input value={form.notes} onChange={event => setForm(value => ({ ...value, notes: event.target.value }))} className="py-1 text-xs"/></td>
                        <td className="px-4 py-2">
                          <div className="flex gap-1">
                            <button
                              type="button"
                              disabled={!form.name.trim() || updateMut.isPending}
                              onClick={() => updateMut.mutate({ id: estate.id, payload: form })}
                              className="rounded p-1.5 text-green-600 hover:bg-green-50 disabled:opacity-50"
                              aria-label={`Save ${estate.name}`}
                            >
                              <Check size={14}/>
                            </button>
                            <button type="button" onClick={() => setEditId(null)} className="rounded p-1.5 text-gray-400 hover:bg-gray-100" aria-label="Cancel edit">
                              <X size={14}/>
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 font-mono text-xs text-gray-400">{estate.estate_code}</td>
                        <td className="px-4 py-2.5 font-medium">{estate.name}</td>
                        <td className="px-4 py-2.5 text-gray-500">{estate.location ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500">{estate.property_type}</td>
                        <td className="px-4 py-2.5">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${estate.active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                            {estate.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-gray-400">{estate.notes ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <Button type="button" size="sm" variant="ghost" onClick={() => startEdit(estate)} aria-label={`Edit ${estate.name}`}>
                              <Pencil size={14}/>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={!estate.active}
                              onClick={() => setOnboardingEstate(estate)}
                            >
                              <Boxes size={14}/> Add units in bulk
                            </Button>
                            {estate.active ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onClick={() => setDeactivatingEstateId(estate.id)}
                              >
                                Deactivate…
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={reactivateMut.isPending}
                                onClick={() => reactivateMut.mutate(estate.id)}
                              >
                                Reactivate
                              </Button>
                            )}
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </Card>
      )}

      {deactivatingEstateId && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onMouseDown={event => { if (event.target === event.currentTarget) closeDeactivation() }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivate-estate-title"
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"
          >
            <h2 id="deactivate-estate-title" className="text-lg font-semibold text-gray-900">
              Deactivate {estateToDeactivate?.name ?? 'property'}?
            </h2>
            {previewQuery.isLoading || previewQuery.isFetching ? (
              <p className="mt-4 text-sm text-gray-500">Loading the impact preview…</p>
            ) : previewQuery.error ? (
              <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                This property is no longer available to deactivate: {previewQuery.error.message}
              </p>
            ) : previewQuery.data ? (
              <>
                <p className="mt-4 text-sm text-gray-700">
                  {previewQuery.data.occupied_tenants} occupied {previewQuery.data.occupied_tenants === 1 ? 'tenant' : 'tenants'} and {fmtCurrency(previewQuery.data.total_arrears)} in arrears will be hidden from every screen, report and total. Nothing is deleted.
                </p>
                <p className="mt-2 text-sm text-gray-600">
                  {previewQuery.data.tenants_owing} tenants owing; {previewQuery.data.pending_requests} pending {previewQuery.data.pending_requests === 1 ? 'request' : 'requests'} will also be hidden.
                </p>
                <div className="mt-4 space-y-3">
                  <FormField>
                    <Label htmlFor="estate-name-confirmation" required>Type “{estateToDeactivate?.name}” to confirm</Label>
                    <Input
                      id="estate-name-confirmation"
                      autoComplete="off"
                      autoFocus
                      value={confirmName}
                      onChange={event => setConfirmName(event.target.value)}
                    />
                  </FormField>
                  <FormField>
                    <Label htmlFor="estate-deactivation-reason" required>Reason (at least 10 characters)</Label>
                    <Textarea
                      id="estate-deactivation-reason"
                      rows={3}
                      value={reason}
                      onChange={event => setReason(event.target.value)}
                    />
                  </FormField>
                </div>
              </>
            ) : null}
            {deactivateMut.error && <p role="alert" className="mt-3 text-sm text-red-700">{deactivateMut.error.message}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <Button type="button" variant="secondary" onClick={closeDeactivation} disabled={deactivateMut.isPending}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={!canDeactivate}
                onClick={() => deactivateMut.mutate()}
              >
                {deactivateMut.isPending ? 'Deactivating…' : 'Deactivate property'}
              </Button>
            </div>
          </section>
        </div>
      )}
      {onboardingEstate && (
        <OnboardUnitsModal estate={onboardingEstate} onClose={() => setOnboardingEstate(null)}/>
      )}
    </div>
  )
}
