import { describe, expect, it } from 'vitest'
import { getAgentPerformanceTotals } from './agentPerformance'

describe('getAgentPerformanceTotals', () => {
  it('calculates the aggregate collection rate from collected divided by target', () => {
    const totals = getAgentPerformanceTotals([
      {
        estate_id: 'a',
        estate_name: 'A',
        agent_id: 'agent-a',
        agent_name: 'Sam',
        units_total: 1,
        occupied_units: 1,
        rent_roll: 800_000,
        collected: 400_000,
        collected_pct: 50,
        tenants_total: 1,
        tenants_owing: 1,
        arrears_outstanding: 100_000,
      },
      {
        estate_id: 'b',
        estate_name: 'B',
        agent_id: 'agent-a',
        agent_name: 'Sam',
        units_total: 1,
        occupied_units: 1,
        rent_roll: 1_200_000,
        collected: 900_000,
        collected_pct: 75,
        tenants_total: 1,
        tenants_owing: 0,
        arrears_outstanding: 0,
      },
    ])

    expect(totals).toEqual({
      target: 2_000_000,
      collected: 1_300_000,
      tenantsOwing: 1,
      arrears: 100_000,
      collectedPct: 65,
    })
  })

  it('returns zero percent when the rent-roll target is zero', () => {
    expect(getAgentPerformanceTotals([]).collectedPct).toBe(0)
  })
})
