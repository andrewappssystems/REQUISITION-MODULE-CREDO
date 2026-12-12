import { Outlet, Navigate } from 'react-router-dom'
import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { useAuth } from '@/context/AuthContext'
import { PageLoader } from '@/components/ui/Spinner'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { useIdleSignOut } from '@/hooks/useIdleSignOut'
import { OccupancyModal } from '@/pages/occupancy/shared'
import { Button } from '@/components/ui/Button'

export function Layout() {
  const { loading, signedIn } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const { warning, signOutError, staySignedIn, retrySignOut } = useIdleSignOut()
  if (loading)   return <PageLoader/>
  if (!signedIn) return <Navigate to="/login" replace/>
  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)}/>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3 md:hidden">
          <button
            aria-label="Open navigation menu"
            onClick={() => setMenuOpen(true)}
            className="rounded-lg p-2 text-gray-600 hover:bg-gray-100"
          >
            <Menu size={21}/>
          </button>
          <BrandLogo variant="header"/>
          <span className="w-10"/>
        </header>
        <div className="page-enter">
          <Outlet/>
        </div>
      </main>
      {warning && (
        <OccupancyModal title="Session timeout" onClose={staySignedIn} className="max-w-md">
          <div className="space-y-4">
            <p className="text-sm text-gray-700 dark:text-gray-200">
              You will be signed out in 60 seconds
            </p>
            {signOutError && (
              <p role="alert" className="text-sm text-red-700">{signOutError}</p>
            )}
            <div className="flex justify-end gap-2">
              {signOutError && (
                <Button type="button" variant="danger" onClick={retrySignOut}>
                  Try sign out again
                </Button>
              )}
              <Button type="button" onClick={staySignedIn}>Stay signed in</Button>
            </div>
          </div>
        </OccupancyModal>
      )}
    </div>
  )
}
