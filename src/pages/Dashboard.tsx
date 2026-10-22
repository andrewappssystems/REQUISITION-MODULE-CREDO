import { useEffect, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { ClipboardList, Clock, Banknote, Building2, TrendingUp, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useDashboardKPIs, useSpendByEstate, useSpendByCategory } from '@/hooks/useDashboard'
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtCurrency } from '@/lib/utils'

function KPICard({
  label, value, icon, color
}: {
  label: string; value: string | number; icon: React.ReactNode; color: string
}) {
  return (
    <Card className="flex items-center gap-4 p-5">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${color}`}>
        {icon}
      </div>
      <div>
        <p className="text-xs text-gray-500 uppercase tracking-wide font-medium">{label}</p>
        <p className="text-2xl font-bold text-gray-900 mt-0.5">{value}</p>
      </div>
    </Card>
  )
}

const NAVY = '#1B3A6B'
const CHART_COLORS = ['#1B3A6B','#2d4f8f','#4d6eb0','#7e97c8','#b0c0df','#d8e0ef']

export function Dashboard() {
  const [now, setNow] = useState(() => new Date())
  const { data: kpis,     isLoading: kLoading } = useDashboardKPIs()
  const { data: byEstate, isLoading: eLoading } = useSpendByEstate()
  const { data: byCat,    isLoading: cLoading } = useSpendByCategory()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  if (kLoading) return <PageLoader/>

  const hour = now.getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">{greeting}</h1>
            <p className="text-gray-500 text-sm mt-1">Live overview of all requisitions</p>
          </div>
          <Link
            to="/new-request"
            className="inline-flex items-center gap-2 rounded-lg bg-navy-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-700"
          >
            <Plus size={16}/>
            New Request
          </Link>
        </div>
        <time dateTime={now.toISOString()} className="text-sm text-gray-500">
          {now.toLocaleString('en-UG', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
          })}
        </time>
      </div>

      {/* KPI grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <KPICard
          label="Total Requests" value={kpis?.total ?? 0}
          icon={<ClipboardList size={20} className="text-navy-600"/>}
          color="bg-navy-50"
        />
        <KPICard
          label="Pending" value={kpis?.pending ?? 0}
          icon={<Clock size={20} className="text-amber-600"/>}
          color="bg-amber-50"
        />
        <KPICard
          label="Paid" value={kpis?.paid ?? 0}
          icon={<Banknote size={20} className="text-green-600"/>}
          color="bg-green-50"
        />
        <KPICard
          label="Rejected" value={kpis?.rejected ?? 0}
          icon={<ClipboardList size={20} className="text-red-500"/>}
          color="bg-red-50"
        />
        <KPICard
          label="Active Properties" value={kpis?.active_estates ?? 0}
          icon={<Building2 size={20} className="text-navy-600"/>}
          color="bg-navy-50"
        />
        <KPICard
          label="Total Spend" value={fmtCurrency(kpis?.total_spend)}
          icon={<TrendingUp size={20} className="text-green-600"/>}
          color="bg-green-50"
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Spend by property (top 10)</CardTitle>
          </CardHeader>
          <CardBody>
            {eLoading ? (
              <div className="h-64 flex items-center justify-center text-gray-400 text-sm">Loading…</div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={(byEstate ?? []).slice(0, 10)}
                  layout="vertical"
                  margin={{ left: 20, right: 30, top: 0, bottom: 0 }}
                >
                  <XAxis
                    type="number"
                    tickFormatter={v => (v / 1000).toFixed(0) + 'K'}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    type="category" dataKey="name" width={120}
                    tick={{ fontSize: 11 }} tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: number) => fmtCurrency(v)}
                    labelStyle={{ fontWeight: 600 }}
                  />
                  <Bar dataKey="total_spend" radius={[0, 4, 4, 0]}>
                    {(byEstate ?? []).slice(0, 10).map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]}/>
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Spend by category</CardTitle>
          </CardHeader>
          <CardBody>
            {cLoading ? (
              <div className="h-64 flex items-center justify-center text-gray-400 text-sm">Loading…</div>
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart
                  data={byCat ?? []}
                  layout="vertical"
                  margin={{ left: 20, right: 30, top: 0, bottom: 0 }}
                >
                  <XAxis
                    type="number"
                    tickFormatter={v => (v / 1000).toFixed(0) + 'K'}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    type="category" dataKey="category_name" width={120}
                    tick={{ fontSize: 11 }} tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: number) => fmtCurrency(v)}
                    labelStyle={{ fontWeight: 600 }}
                  />
                  <Bar dataKey="total_spend" fill={NAVY} radius={[0, 4, 4, 0]}/>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
