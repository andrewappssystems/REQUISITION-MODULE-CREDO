export interface PasswordValidation {
  problems: string[]
  strength: 0 | 1 | 2 | 3 | 4
}

export function validatePassword(password: string, email: string): PasswordValidation {
  const normalizedPassword = password.trim().toLowerCase()
  const normalizedEmail = email.trim().toLowerCase()
  const allSameCharacter = password.length > 0 && [...password].every(character => character === password[0])
  const hasCharacterVariety = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /\d/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length >= 2
  const checks = [
    password.length >= 10,
    normalizedPassword !== normalizedEmail,
    !allSameCharacter,
    hasCharacterVariety,
  ]
  const problems: string[] = []
  if (!checks[0]) problems.push('Use at least 10 characters.')
  if (!checks[1]) problems.push('Do not use your email address as your password.')
  if (!checks[2]) problems.push('Do not use the same character throughout.')
  return { problems, strength: checks.filter(Boolean).length as PasswordValidation['strength'] }
}
