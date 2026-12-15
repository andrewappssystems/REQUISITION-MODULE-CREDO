import { describe, expect, it } from 'vitest'
import { isLumpSumRetired, isValidIsoDate } from './lumpSumRetirement'

describe('isLumpSumRetired', () => {
  it('retires on the end date and stays active before it', () => {
    expect(isLumpSumRetired('2027-01-01', '2026-12-31')).toBe(false)
    expect(isLumpSumRetired('2027-01-01', '2027-01-01')).toBe(true)
  })

  it('does not retire when the end date is empty or missing', () => {
    expect(isLumpSumRetired('')).toBe(false)
    expect(isLumpSumRetired(undefined)).toBe(false)
  })

  it('accepts only real ISO calendar dates for the configured end date', () => {
    expect(isValidIsoDate('2027-01-01')).toBe(true)
    expect(isValidIsoDate('2027-02-29')).toBe(false)
    expect(isValidIsoDate('2027-1-01')).toBe(false)
  })
})
