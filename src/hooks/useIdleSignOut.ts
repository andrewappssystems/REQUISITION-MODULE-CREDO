import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { signOut } from '@/lib/api'
import {
  getIdleDecision, DEFAULT_IDLE_TIMEOUT_MS, IDLE_WARNING_MS,
  IDLE_ACTIVITY_STORAGE_KEY, markIdleActivity,
} from '@/lib/idleTimer'

const IDLE_TIMEOUT_MS = DEFAULT_IDLE_TIMEOUT_MS

function readLastActivity() {
  try {
    const stored = Number(localStorage.getItem(IDLE_ACTIVITY_STORAGE_KEY))
    if (Number.isFinite(stored) && stored > 0) return stored
  } catch {
    // Keep an in-memory timestamp when browser storage is unavailable.
  }
  return Date.now()
}

export function useIdleSignOut() {
  const navigate = useNavigate()
  const lastActivity = useRef(readLastActivity())
  const signOutAttempted = useRef(false)
  const [warning, setWarning] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  useEffect(() => {
    try {
      if (!localStorage.getItem(IDLE_ACTIVITY_STORAGE_KEY)) {
        localStorage.setItem(IDLE_ACTIVITY_STORAGE_KEY, String(lastActivity.current))
      } else {
        const stored = Number(localStorage.getItem(IDLE_ACTIVITY_STORAGE_KEY))
        if (Number.isFinite(stored) && stored > lastActivity.current) lastActivity.current = stored
      }
    } catch {
      // The timer remains active in this tab when browser storage is unavailable.
    }

    let lastWrite = 0
    const recordActivity = () => {
      const now = Date.now()
      lastActivity.current = now
      setWarning(false)
      signOutAttempted.current = false
      setSignOutError('')
      if (now - lastWrite < 1000) return
      lastWrite = now
      markIdleActivity(now)
    }
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== IDLE_ACTIVITY_STORAGE_KEY) return
      const timestamp = Number(event.newValue)
      if (Number.isFinite(timestamp) && timestamp > 0) {
        lastActivity.current = timestamp
        setWarning(false)
        signOutAttempted.current = false
        setSignOutError('')
      }
    }
    const events: Array<keyof WindowEventMap> = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll']
    events.forEach(event => window.addEventListener(event, recordActivity, { passive: true }))
    window.addEventListener('storage', handleStorage)

    const timer = window.setInterval(() => {
      const decision = getIdleDecision(lastActivity.current, Date.now(), IDLE_TIMEOUT_MS, IDLE_WARNING_MS)
      setWarning(decision !== 'active')
      if (decision === 'expired' && !signOutAttempted.current) {
        signOutAttempted.current = true
        void signOut()
          .then(() => navigate('/login', {
            replace: true,
            state: { message: 'You were signed out because of inactivity.' },
          }))
          .catch((reason: unknown) => {
            setSignOutError(reason instanceof Error ? reason.message : 'Could not sign out. Please try again.')
          })
      }
    }, 1000)

    return () => {
      window.clearInterval(timer)
      events.forEach(event => window.removeEventListener(event, recordActivity))
      window.removeEventListener('storage', handleStorage)
    }
  }, [navigate])

  function staySignedIn() {
    const now = Date.now()
    lastActivity.current = now
    signOutAttempted.current = false
    setWarning(false)
    setSignOutError('')
    markIdleActivity(now)
  }

  function retrySignOut() {
    signOutAttempted.current = false
    setSignOutError('')
    lastActivity.current = Date.now() - IDLE_TIMEOUT_MS
  }

  return { warning, signOutError, staySignedIn, retrySignOut }
}
