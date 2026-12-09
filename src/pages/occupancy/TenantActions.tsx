import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { Input, Label, FormField, Textarea } from '@/components/ui/Input'
import type { Estate, OccupancyUnit, OccupancyUnitInput } from '@/types'
import {
  useCreateOccupancyUnit, useMoveInOccupancyTenant,
  useRecordOccupancyMoveOut, useUpdateOccupancyMoveOutDate,
  useUpdateOccupancyTenant, useUpdateOccupancyUnit,
} from '@/hooks/useOccupancy'
import { OccupancyError, OccupancyModal, localDateString } from './shared'

export function UnitFormModal({
  unit, estates, onClose,
}: {
  unit?: OccupancyUnit
  estates: Estate[]
  onClose: () => void
}) {
  const create = useCreateOccupancyUnit()
  const update = useUpdateOccupancyUnit()
  const [estateId, setEstateId] = useState(unit?.estate_id ?? '')
  const [unitLabel, setUnitLabel] = useState(unit?.unit_label ?? '')
  const [description, setDescription] = useState(unit?.description ?? '')
  const [listedRent, setListedRent] = useState(
    unit?.listed_rent === null || unit?.listed_rent === undefined ? '' : String(unit.listed_rent)
  )

  function submit(event: FormEvent) {
    event.preventDefault()
    if (unit) {
      update.mutate({
        id: unit.unit_id,
        patch: {
          unit_label: unitLabel.trim(),
          description: description.trim() || null,
          listed_rent: listedRent === '' ? null : Number(listedRent),
        },
      }, { onSuccess: onClose })
      return
    }

    const input: OccupancyUnitInput = {
      estate_id: estateId,
      unit_label: unitLabel.trim(),
      description: description.trim() || null,
      listed_rent: listedRent === '' ? null : Number(listedRent),
    }
    create.mutate(input, { onSuccess: onClose })
  }

  const error = create.error ?? update.error
  const isPending = create.isPending || update.isPending

  return (
    <OccupancyModal title={unit ? 'Edit unit' : 'Add unit'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={error}/>
        {!unit && (
          <FormField>
            <Label htmlFor="unit-estate" required>Estate</Label>
            <select
              id="unit-estate"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
              value={estateId}
              onChange={event => setEstateId(event.target.value)}
              required
            >
              <option value="">Select estate</option>
              {estates.map(estate => (
                <option key={estate.id} value={estate.id}>{estate.name}</option>
              ))}
            </select>
          </FormField>
        )}
        <FormField>
          <Label htmlFor="unit-label" required>Unit label</Label>
          <Input id="unit-label" value={unitLabel} onChange={event => setUnitLabel(event.target.value)} required/>
        </FormField>
        <FormField>
          <Label htmlFor="unit-description">Description</Label>
          <Textarea id="unit-description" value={description} onChange={event => setDescription(event.target.value)}/>
        </FormField>
        <FormField>
          <Label htmlFor="unit-listed-rent">Listed rent</Label>
          <Input
            id="unit-listed-rent"
            type="number"
            min="0"
            step="0.01"
            value={listedRent}
            onChange={event => setListedRent(event.target.value)}
          />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={isPending || !unitLabel.trim() || (!unit && !estateId)}>
            {isPending ? 'Saving…' : 'Save unit'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function MoveInModal({ unit, onClose }: { unit: OccupancyUnit; onClose: () => void }) {
  const mutation = useMoveInOccupancyTenant()
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneAlt, setPhoneAlt] = useState('')
  const [monthlyRent, setMonthlyRent] = useState(
    unit.listed_rent === null ? '' : String(unit.listed_rent)
  )
  const [moveInDate, setMoveInDate] = useState(localDateString())
  const [rentDueDay, setRentDueDay] = useState('1')

  function submit(event: FormEvent) {
    event.preventDefault()
    mutation.mutate({
      unit_id: unit.unit_id,
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      phone_alt: phoneAlt.trim() || null,
      monthly_rent: Number(monthlyRent),
      move_in_date: moveInDate,
      rent_due_day: Number(rentDueDay),
    }, { onSuccess: onClose })
  }

  return (
    <OccupancyModal title={`Move in to ${unit.unit_label}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={mutation.error}/>
        <FormField>
          <Label htmlFor="move-in-name" required>Tenant name</Label>
          <Input id="move-in-name" value={fullName} onChange={event => setFullName(event.target.value)} required/>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField>
            <Label htmlFor="move-in-phone">Phone</Label>
            <Input id="move-in-phone" value={phone} onChange={event => setPhone(event.target.value)} type="tel"/>
          </FormField>
          <FormField>
            <Label htmlFor="move-in-phone-alt">Alternative phone</Label>
            <Input id="move-in-phone-alt" value={phoneAlt} onChange={event => setPhoneAlt(event.target.value)} type="tel"/>
          </FormField>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField>
            <Label htmlFor="move-in-rent" required>Monthly rent</Label>
            <Input
              id="move-in-rent"
              type="number"
              min="0"
              step="0.01"
              value={monthlyRent}
              onChange={event => setMonthlyRent(event.target.value)}
              required
            />
          </FormField>
          <FormField>
            <Label htmlFor="move-in-date" required>Move-in date</Label>
            <Input
              id="move-in-date"
              type="date"
              value={moveInDate}
              onChange={event => setMoveInDate(event.target.value)}
              required
            />
          </FormField>
          <FormField>
            <Label htmlFor="move-in-due-day" required>Rent due day</Label>
            <Input
              id="move-in-due-day"
              type="number"
              min="1"
              max="31"
              value={rentDueDay}
              onChange={event => setRentDueDay(event.target.value)}
              required
            />
          </FormField>
        </div>
        <p className="-mt-2 text-xs text-gray-500">
          Set this to the move-in day if the tenant pays on their tenancy anniversary.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={mutation.isPending || !fullName.trim() || !monthlyRent || !moveInDate}>
            {mutation.isPending ? 'Saving…' : 'Move in tenant'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function EditTenantModal({ unit, onClose }: { unit: OccupancyUnit; onClose: () => void }) {
  const mutation = useUpdateOccupancyTenant()
  const [fullName, setFullName] = useState(unit.tenant_name ?? '')
  const [phone, setPhone] = useState(unit.phone ?? '')
  const [phoneAlt, setPhoneAlt] = useState(unit.phone_alt ?? '')
  const [tenantNotes, setTenantNotes] = useState(unit.tenant_notes ?? '')
  const [monthlyRent, setMonthlyRent] = useState(
    unit.monthly_rent === null ? '' : String(unit.monthly_rent)
  )
  const [rentDueDay, setRentDueDay] = useState(String(unit.rent_due_day ?? 1))

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!unit.tenancy_id || !unit.tenant_id) return
    mutation.mutate({
      tenancy_id: unit.tenancy_id,
      tenant_id: unit.tenant_id,
      full_name: fullName.trim(),
      phone: phone.trim() || null,
      phone_alt: phoneAlt.trim() || null,
      tenant_notes: tenantNotes.trim() || null,
      monthly_rent: Number(monthlyRent),
      rent_due_day: Number(rentDueDay),
    }, { onSuccess: onClose })
  }

  return (
    <OccupancyModal title={`Edit ${unit.tenant_name ?? 'tenant'}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={mutation.error}/>
        <FormField>
          <Label htmlFor="edit-tenant-name" required>Tenant name</Label>
          <Input id="edit-tenant-name" value={fullName} onChange={event => setFullName(event.target.value)} required/>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField>
            <Label htmlFor="edit-tenant-phone">Phone</Label>
            <Input id="edit-tenant-phone" type="tel" value={phone} onChange={event => setPhone(event.target.value)}/>
          </FormField>
          <FormField>
            <Label htmlFor="edit-tenant-phone-alt">Alternative phone</Label>
            <Input id="edit-tenant-phone-alt" type="tel" value={phoneAlt} onChange={event => setPhoneAlt(event.target.value)}/>
          </FormField>
        </div>
        <FormField>
          <Label htmlFor="edit-tenant-notes">Tenant notes</Label>
          <Textarea id="edit-tenant-notes" value={tenantNotes} onChange={event => setTenantNotes(event.target.value)}/>
        </FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField>
            <Label htmlFor="edit-monthly-rent" required>Monthly rent</Label>
            <Input
              id="edit-monthly-rent"
              type="number"
              min="0"
              step="0.01"
              value={monthlyRent}
              onChange={event => setMonthlyRent(event.target.value)}
              required
            />
          </FormField>
          <FormField>
            <Label htmlFor="edit-rent-due-day" required>Rent due day</Label>
            <Input
              id="edit-rent-due-day"
              type="number"
              min="1"
              max="31"
              value={rentDueDay}
              onChange={event => setRentDueDay(event.target.value)}
              required
            />
          </FormField>
        </div>
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          The new rent applies to future charges only.
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            type="submit"
            disabled={mutation.isPending || !fullName.trim() || !monthlyRent || !unit.tenancy_id || !unit.tenant_id}
          >
            {mutation.isPending ? 'Saving…' : 'Save tenant'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function MoveOutModal({ unit, onClose }: { unit: OccupancyUnit; onClose: () => void }) {
  const mutation = useRecordOccupancyMoveOut()
  const [date, setDate] = useState(localDateString())

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!unit.tenancy_id) return
    mutation.mutate({ id: unit.tenancy_id, date }, { onSuccess: onClose })
  }

  return (
    <OccupancyModal title={`Record move-out: ${unit.unit_label}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={mutation.error}/>
        <p className="text-sm text-gray-600">
          The tenancy will be closed and the unit will become vacant. Tenancy and tenant records are retained.
        </p>
        <FormField>
          <Label htmlFor="move-out-date" required>Move-out date</Label>
          <Input
            id="move-out-date"
            type="date"
            value={date}
            onChange={event => setDate(event.target.value)}
            required
          />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={mutation.isPending || !date || !unit.tenancy_id}>
            {mutation.isPending ? 'Saving…' : 'Record move-out'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}

export function EditMoveOutDateModal({
  tenancyId, tenantName, unitLabel, moveInDate, moveOutDate, onClose,
}: {
  tenancyId: string
  tenantName: string
  unitLabel: string
  moveInDate: string | null
  moveOutDate: string
  onClose: () => void
}) {
  const mutation = useUpdateOccupancyMoveOutDate()
  const [date, setDate] = useState(moveOutDate)
  const [error, setError] = useState<string | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (!date) {
      setError('Move-out date is required.')
      return
    }
    if (moveInDate && date < moveInDate) {
      setError('Move-out date cannot be before the move-in date.')
      return
    }
    mutation.mutate({ id: tenancyId, date }, { onSuccess: onClose })
  }

  return (
    <OccupancyModal title={`Edit move-out date: ${tenantName}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <OccupancyError error={error ?? mutation.error}/>
        <p className="text-sm text-gray-600">
          Correct the tenancy record for {unitLabel}. This does not change the rent ledger.
        </p>
        <FormField>
          <Label htmlFor="edit-move-out-date" required>Move-out date</Label>
          <Input
            id="edit-move-out-date"
            type="date"
            min={moveInDate ?? undefined}
            value={date}
            onChange={event => setDate(event.target.value)}
            required
          />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={mutation.isPending || !date}>
            {mutation.isPending ? 'Saving…' : 'Save date'}
          </Button>
        </div>
      </form>
    </OccupancyModal>
  )
}
