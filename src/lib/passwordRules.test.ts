import { describe, expect, it } from 'vitest'
import { validatePassword } from './passwordRules'

describe('validatePassword', () => {
  it('reports the required password rules', () => {
    const result = validatePassword('aaa', 'aaa@example.com')
    expect(result.problems).toEqual([
      'Use at least 10 characters.',
      'Do not use the same character throughout.',
    ])
    expect(result.strength).toBe(1)
  })

  it('rejects an email used as the password and scores all passing checks', () => {
    const result = validatePassword('Alice@example.com', 'alice@example.com')
    expect(result.problems).toContain('Do not use your email address as your password.')
    expect(result.strength).toBe(3)
  })

  it('accepts a sufficiently long, varied password that differs from the email', () => {
    expect(validatePassword('SecurePass9!', 'person@example.com')).toEqual({
      problems: [],
      strength: 4,
    })
  })
})
