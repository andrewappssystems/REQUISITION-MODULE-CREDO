import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { getCurrentProfile } from '@/lib/api'
import type { Profile } from '@/types'

interface AuthState {
  profile:   Profile | null
  loading:   boolean
  signedIn:  boolean
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthState>({
  profile:  null,
  loading:  true,
  signedIn: false,
  refreshProfile: async () => {},
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  async function refreshProfile() {
    const currentProfile = await getCurrentProfile()
    setProfile(currentProfile)
  }

  useEffect(() => {
    // Load session on mount
    getCurrentProfile()
      .then(p => { setProfile(p); setLoading(false) })
      .catch(() => setLoading(false))

    // Listen for auth changes (sign in / sign out / token refresh)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event) => {
        if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
          const p = await getCurrentProfile()
          setProfile(p)
        } else if (event === 'SIGNED_OUT') {
          setProfile(null)
        }
        setLoading(false)
      }
    )
    return () => subscription.unsubscribe()
  }, [])

  return (
    <AuthContext.Provider value={{ profile, loading, signedIn: !!profile?.active, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

// Role helpers
export function useIsManager() {
  const { profile } = useAuth()
  return profile?.role === 'manager'
}

export function useIsStaffOrAbove() {
  const { profile } = useAuth()
  return profile?.role === 'office_staff' || profile?.role === 'manager'
}

export function useIsFinance() {
  const { profile } = useAuth()
  return profile?.role === 'finance'
}

export function useIsOccupancyManager() {
  const { profile } = useAuth()
  return profile?.role === 'occupancy_manager'
}

export function useCanViewOccupancy() {
  const { profile } = useAuth()
  return profile?.role === 'manager' || profile?.role === 'occupancy_manager'
}

export function useCanViewArrears() {
  const { profile } = useAuth()
  return profile?.role === 'manager' || profile?.role === 'finance'
}
