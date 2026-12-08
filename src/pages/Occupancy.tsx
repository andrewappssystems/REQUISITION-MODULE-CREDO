import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'

export function Occupancy() {
  return (
    <div className="mx-auto max-w-4xl">
      <Card>
        <CardHeader className="rounded-t-xl bg-blue-50">
          <CardTitle>Occupancy</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="text-gray-600">The occupancy module is coming soon.</p>
        </CardBody>
      </Card>
    </div>
  )
}
