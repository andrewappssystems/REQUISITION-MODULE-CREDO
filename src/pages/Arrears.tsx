import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'

export function Arrears() {
  return (
    <div className="mx-auto max-w-4xl">
      <Card>
        <CardHeader className="rounded-t-xl bg-blue-50">
          <CardTitle>Arrears</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="text-gray-600">The arrears module is coming soon.</p>
        </CardBody>
      </Card>
    </div>
  )
}
