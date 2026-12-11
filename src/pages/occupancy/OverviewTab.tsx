import { useMemo, useState } from 'react'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Input, Label } from '@/components/ui/Input'
import { useOccupancyMovement, useOccupancyOverview } from '@/hooks/useOccupancy'
import { EmptyState, ListLoading, OccupancyError } from './shared'

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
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

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <Card>
      <CardBody>
        <p className="text-sm text-gray-500">{label}</p>
        <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      </CardBody>
    </Card>
  )
}

export function OverviewTab() {
  const [month, setMonth] = useState(currentMonth)
  const { data: estates, isLoading, error } = useOccupancyOverview()
  const range = useMemo(() => monthRange(month), [month])
  const movement = useOccupancyMovement(range.from, range.to)

  const sortedEstates = [...(estates ?? [])].sort((a, b) =>
    a.estate_name.localeCompare(b.estate_name)
  )
  const totals = sortedEstates.reduce((result, estate) => ({
    units: result.units + Number(estate.total_units),
    occupied: result.occupied + Number(estate.occupied_units),
    vacant: result.vacant + Number(estate.vacant_units),
  }), { units: 0, occupied: 0, vacant: 0 })
  const occupancyRate = totals.units ? totals.occupied / totals.units * 100 : 0
  const vacancyRate = totals.units ? totals.vacant / totals.units * 100 : 0

  return (
    <div className="space-y-5">
      <OccupancyError error={error}/>
      {isLoading ? <ListLoading/> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Estates" value={sortedEstates.length}/>
            <StatCard label="Total units" value={totals.units}/>
            <StatCard label="Occupied" value={totals.occupied}/>
            <StatCard label="Vacant" value={totals.vacant}/>
            <StatCard label="Occupancy rate" value={`${occupancyRate.toFixed(1)}%`}/>
            <StatCard label="Vacancy rate" value={`${vacancyRate.toFixed(1)}%`}/>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Occupancy by estate</CardTitle>
            </CardHeader>
            {sortedEstates.length === 0 ? <EmptyState>No active units found.</EmptyState> : (
              <ScrollTable>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-navy-600 text-white">
                      {['Estate', 'Units', 'Occupied', 'Vacant', 'Occupancy', 'Vacancy'].map(label => (
                        <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sortedEstates.map((estate, index) => (
                      <tr key={estate.estate_id} className={index % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                        <td className="px-4 py-3 font-medium text-gray-900">{estate.estate_name}</td>
                        <td className="px-4 py-3">{estate.total_units}</td>
                        <td className="px-4 py-3">{estate.occupied_units}</td>
                        <td className="px-4 py-3">{estate.vacant_units}</td>
                        <td className="px-4 py-3">{Number(estate.occupancy_rate).toFixed(1)}%</td>
                        <td className="px-4 py-3">{Number(estate.vacancy_rate).toFixed(1)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
          </Card>
        </>
      )}

      <Card>
        <CardHeader className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <CardTitle>Monthly movement</CardTitle>
            <p className="mt-1 text-xs text-gray-500">
              Movement is calculated from move-in and move-out dates recorded from December 2026.
            </p>
          </div>
          <div className="w-full sm:w-48">
            <Label htmlFor="occupancy-movement-month">Month</Label>
            <Input
              id="occupancy-movement-month"
              type="month"
              min="2026-12"
              value={month}
              onChange={event => {
                if (event.target.value) setMonth(event.target.value)
              }}
            />
          </div>
        </CardHeader>
        <CardBody>
          <OccupancyError error={movement.error}/>
          {movement.isLoading ? <ListLoading/> : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <StatCard label="New tenants" value={movement.data?.new_tenants ?? 0}/>
              <StatCard label="Tenants vacated" value={movement.data?.vacated ?? 0}/>
              <StatCard label="Net change" value={movement.data?.net_change ?? 0}/>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
