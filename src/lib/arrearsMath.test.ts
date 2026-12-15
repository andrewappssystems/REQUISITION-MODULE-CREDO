import { describe, expect, it } from 'vitest'
import {
  calculateArrearsMath,
  requiredAmountFor,
} from './arrearsMath'

describe('arrearsMath', () => {
  it('calculates the 800,000 rent / 1,600,000 balance scenario', () => {
    const row = {
      balance: 1_600_000,
      monthly_rent: 800_000,
      latest_due_month: '2026-12-01',
      opening_set: true,
      move_in_date: '2025-01-01',
    }

    expect(calculateArrearsMath(row)).toEqual({
      months_behind: 2,
      paid_till_month: '2026-10-01',
      partial_for_month: '2026-11-01',
      partial_paid_amount: 0,
      partial_advance_amount: 0,
      ahead_months: 0,
      status: 'amber',
    })
    expect(requiredAmountFor('2026-11-01', row)).toBe(800_000)
    expect(requiredAmountFor('2026-10-01', row)).toBe(0)
    expect(requiredAmountFor('2026-12-01', row)).toBe(1_600_000)
  })

  it('calculates a partial month and a partial advance', () => {
    const base = {
      monthly_rent: 800_000,
      latest_due_month: '2026-12-01',
      opening_set: true,
      move_in_date: '2025-01-01',
    }

    expect(calculateArrearsMath({ ...base, balance: 2_100_000 })).toMatchObject({
      months_behind: 3,
      paid_till_month: '2026-09-01',
      partial_paid_amount: 300_000,
      status: 'red',
    })
    expect(calculateArrearsMath({ ...base, balance: -2_100_000 })).toMatchObject({
      months_behind: -2,
      paid_till_month: '2027-02-01',
      partial_advance_amount: 500_000,
      ahead_months: 2,
      status: 'blue',
    })
  })

  it('marks an uninitialized legacy tenancy as not set', () => {
    expect(calculateArrearsMath({
      balance: 0,
      monthly_rent: 800_000,
      latest_due_month: '2026-12-01',
      opening_set: false,
      move_in_date: '2026-08-01',
    }).status).toBe('not_set')
  })

  it('preserves the server-set green state for post-start tenancies without an opening row', () => {
    expect(calculateArrearsMath({
      balance: 0,
      monthly_rent: 800_000,
      latest_due_month: '2026-12-01',
      opening_set: false,
      current_status: 'green',
    }).status).toBe('green')
  })
})
