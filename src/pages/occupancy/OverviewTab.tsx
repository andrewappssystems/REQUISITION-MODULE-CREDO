import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { useOccupancyOverview } from '@/hooks/useOccupancy'
import { EmptyState, ListLoading, OccupancyError } from './shared'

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
  const { data: estates, isLoading, error } = useOccupancyOverview()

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
    </div>
  )
}
