import type { AgentPerformanceEstate } from '@/types'

export function getAgentPerformanceTotals(rows: AgentPerformanceEstate[]) {
  const totals = rows.reduce((result, row) => ({
    target: result.target + row.rent_roll,
    collected: result.collected + row.collected,
    tenantsOwing: result.tenantsOwing + row.tenants_owing,
    arrears: result.arrears + row.arrears_outstanding,
  }), { target: 0, collected: 0, tenantsOwing: 0, arrears: 0 })
  return {
    ...totals,
    collectedPct: totals.target === 0 ? 0 : totals.collected / totals.target * 100,
  }
}
