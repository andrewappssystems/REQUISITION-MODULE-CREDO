import { describe, expect, it } from 'vitest'
import { DEFAULT_IDLE_TIMEOUT_MS, getIdleDecision, IDLE_WARNING_MS } from './idleTimer'

describe('getIdleDecision', () => {
  it('remains active before the warning threshold', () => {
    expect(getIdleDecision(0, DEFAULT_IDLE_TIMEOUT_MS - IDLE_WARNING_MS - 1)).toBe('active')
  })

  it('warns during the final minute and expires at the timeout', () => {
    expect(getIdleDecision(0, DEFAULT_IDLE_TIMEOUT_MS - IDLE_WARNING_MS)).toBe('warning')
    expect(getIdleDecision(0, DEFAULT_IDLE_TIMEOUT_MS - 1)).toBe('warning')
    expect(getIdleDecision(0, DEFAULT_IDLE_TIMEOUT_MS)).toBe('expired')
  })

  it('uses the refreshed activity time shared by callers', () => {
    expect(getIdleDecision(10_000, 10_000 + DEFAULT_IDLE_TIMEOUT_MS - 1)).toBe('warning')
  })
})
