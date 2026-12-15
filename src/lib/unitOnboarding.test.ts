import { describe, expect, it } from 'vitest'
import {
  emptyOnboardUnitDraft, normalizeUnitKey, validateOnboardUnitDrafts,
} from './unitOnboarding'

describe('unit onboarding validation', () => {
  it('uses the unit table key normalization for duplicate labels', () => {
    expect(normalizeUnitKey('House A-1')).toBe('a1')
    expect(normalizeUnitKey('Unit A 1')).toBe('a1')

    const first = { ...emptyOnboardUnitDraft(), unit_label: 'Unit A-1', monthly_rent: '800000' }
    const duplicate = { ...emptyOnboardUnitDraft(), unit_label: 'House A 1', monthly_rent: '800000' }
    const errors = validateOnboardUnitDrafts([first, duplicate], [], false)

    expect(errors[1]).toContain('This unit label already exists after normalization.')
  })

  it('detects existing unit keys and invalid rent, phone, and calendar dates', () => {
    const row = {
      ...emptyOnboardUnitDraft(),
      unit_label: 'A1',
      monthly_rent: '0',
      tenant_name: 'Tenant',
      phone: '12',
      move_in_date: '2026-02-30',
    }

    const errors = validateOnboardUnitDrafts([row], ['a1'], false)

    expect(errors[0]).toContain('This unit label already exists after normalization.')
    expect(errors[0]).toContain('Monthly rent is required and must be greater than zero.')
    expect(errors[0]).toContain('Enter a valid phone number.')
    expect(errors[0]).toContain('Move-in date is not a valid calendar date.')
  })

  it('accepts a paid-till month within range and ignores it when amount owed is supplied', () => {
    const row = {
      ...emptyOnboardUnitDraft(),
      unit_label: 'A1',
      monthly_rent: '800000',
      tenant_name: 'Tenant',
      amount_owed: '1600000',
      paid_till_month: '2023-12',
    }

    expect(validateOnboardUnitDrafts([row], [], true)).toEqual({})
  })
})
