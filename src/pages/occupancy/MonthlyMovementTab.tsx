import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { Input, Label } from '@/components/ui/Input'
import { ScrollTable } from '@/components/ui/ScrollTable'
import {
  useOccupancyMovement, useOccupancyMovementEvents, useOccupancyMovementMonths,
  useOccupiedUnitsAtDate,
} from '@/hooks/useOccupancy'
import { fmtCurrency, fmtDate } from '@/lib/utils'
import { EmptyState, ListLoading, OccupancyError } from './shared'
import type { OccupancyMovementEvent } from '@/types'

const MOVEMENT_START_MONTH = '2026-12'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function shiftMonth(month: string, offset: number) {
  const [year, monthNumber] = month.split('-').map(Number)
  const shifted = new Date(year, monthNumber - 1 + offset, 1)
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}`
}

function monthRange(month: string) {
  const [yearText, monthText] = month.split('-')
  const year = Number(yearText)
  const monthNumber = Number(monthText)
  const lastDay = new Date(year, monthNumber, 0).getDate()
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' })
    .format(new Date(year, monthNumber - 1, 1))
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      </CardBody>
    </Card>
  )
}

function MovementList({
  title, events, isLoading, error, showRent, onOpenTenantRollUnit,
}: {
  title: string
  events: OccupancyMovementEvent[] | undefined
  isLoading: boolean
  error: unknown
  showRent: boolean
  onOpenTenantRollUnit?: (unitId: string) => void
}) {
  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <OccupancyError error={error}/>
      {isLoading ? <ListLoading/> : error ? null : !events?.length ? (
        <EmptyState>No tenants moved {showRent ? 'in' : 'out'} during this month.</EmptyState>
      ) : (
        <ScrollTable stickyColumns={2}>
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="bg-navy-600 text-white">
                {['Date', 'Estate', 'Unit', 'Tenant', ...(showRent ? ['Monthly rent'] : [])].map(label => (
                  <th key={label} className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wide">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {events?.map((event, index) => (
                <tr key={event.tenancy_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                  <td className="whitespace-nowrap px-3 py-3">{fmtDate(event.event_date)}</td>
                  <td className="px-3 py-3">{event.estate_name}</td>
                  <td className="px-3 py-3">
                    {onOpenTenantRollUnit ? (
                      <button
                        type="button"
                        className="font-medium text-navy-700 hover:underline"
                        onClick={() => onOpenTenantRollUnit(event.unit_id)}
                        aria-label={`Open tenant roll entry for ${event.unit_label}`}
                      >
                        {event.unit_label}
                      </button>
                    ) : event.unit_label}
                  </td>
                  <td className="px-3 py-3 font-medium">{event.tenant_name}</td>
                  {showRent && <td className="whitespace-nowrap px-3 py-3">{fmtCurrency(event.monthly_rent)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      )}
    </Card>
  )
}

export function MonthlyMovementTab({
  onOpenTenantRollUnit,
}: {
  onOpenTenantRollUnit?: (unitId: string) => void
} = {}) {
  const [month, setMonth] = useState(currentMonth)
  const range = useMemo(() => monthRange(month), [month])
  const chartRange = useMemo(() => ({
    from: `${shiftMonth(month, -11)}-01`,
    to: range.to,
  }), [month, range.to])
  const movement = useOccupancyMovement(range.from, range.to)
  const events = useOccupancyMovementEvents(range.from, range.to)
  const occupied = useOccupiedUnitsAtDate(range.to)
  const chart = useOccupancyMovementMonths(chartRange.from, chartRange.to)
  const chartData = (chart.data ?? []).map(item => ({
    ...item,
    monthLabel: monthLabel(item.month),
  }))

  function changeMonth(offset: number) {
    const nextMonth = shiftMonth(month, offset)
    if (nextMonth >= MOVEMENT_START_MONTH) setMonth(nextMonth)
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <CardTitle>Monthly movement</CardTitle>
            <p className="mt-2 text-sm text-gray-500">
              Movement is recorded from December 2026. Tenants imported at the start have no move-in date.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => changeMonth(-1)}
              disabled={month <= MOVEMENT_START_MONTH}
              aria-label="Previous month"
            >
              <ChevronLeft size={16}/>
            </Button>
            <div className="w-44">
              <Label htmlFor="occupancy-movement-month">Month</Label>
              <Input
                id="occupancy-movement-month"
                type="month"
                min={MOVEMENT_START_MONTH}
                value={month}
                onChange={event => {
                  if (event.target.value >= MOVEMENT_START_MONTH) setMonth(event.target.value)
                }}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => changeMonth(1)}
              aria-label="Next month"
            >
              <ChevronRight size={16}/>
            </Button>
          </div>
        </CardHeader>
        <CardBody>
          <OccupancyError error={movement.error}/>
          <OccupancyError error={occupied.error}/>
          {movement.isLoading || occupied.isLoading ? <ListLoading/>
            : movement.error || occupied.error ? null
              : !movement.data || occupied.data === undefined ? <ListLoading/> : (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="New tenants" value={movement.data.new_tenants}/>
              <StatCard label="Tenants vacated" value={movement.data.vacated}/>
              <StatCard label="Net change" value={movement.data.net_change}/>
              <StatCard label="Occupied units at month end" value={occupied.data}/>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>New versus vacated — 12 months</CardTitle></CardHeader>
        <CardBody>
          <OccupancyError error={chart.error}/>
          {chart.isLoading ? <ListLoading/> : chart.error ? null : (
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false}/>
                <XAxis dataKey="monthLabel" tick={{ fontSize: 11 }}/>
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={40}/>
                <Tooltip/>
                <Legend/>
                <Bar dataKey="new_tenants" name="New tenants" fill="#1B3A6B" radius={[4, 4, 0, 0]}/>
                <Bar dataKey="vacated" name="Tenants vacated" fill="#D97706" radius={[4, 4, 0, 0]}/>
              </BarChart>
            </ResponsiveContainer>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <MovementList
          title="Moved in"
          events={events.data?.movedIn}
          isLoading={events.isLoading}
          error={events.error}
          showRent
          onOpenTenantRollUnit={onOpenTenantRollUnit}
        />
        <MovementList
          title="Moved out"
          events={events.data?.movedOut}
          isLoading={events.isLoading}
          error={events.error}
          showRent={false}
          onOpenTenantRollUnit={onOpenTenantRollUnit}
        />
      </div>
    </div>
  )
}
