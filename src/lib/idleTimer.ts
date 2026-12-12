export type IdleDecision = 'active' | 'warning' | 'expired'
export const DEFAULT_IDLE_TIMEOUT_MS = 30 * 60 * 1000
export const IDLE_WARNING_MS = 60 * 1000
export const IDLE_ACTIVITY_STORAGE_KEY = 'credo-last-activity'

export function markIdleActivity(now = Date.now()) {
  try {
    localStorage.setItem(IDLE_ACTIVITY_STORAGE_KEY, String(now))
  } catch {
    // The timer continues to work in memory when browser storage is unavailable.
  }
}

export function getIdleDecision(
  lastActivityAt: number,
  now: number,
  timeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
  warningMs = IDLE_WARNING_MS,
): IdleDecision {
  const idleFor = now - lastActivityAt
  if (idleFor >= timeoutMs) return 'expired'
  if (idleFor >= timeoutMs - warningMs) return 'warning'
  return 'active'
}
