import { Outlet, Navigate } from 'react-router-dom'
import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Sidebar } from './Sidebar'
import { useAuth } from '@/context/AuthContext'
import { PageLoader } from '@/components/ui/Spinner'
import { BrandLogo } from '@/components/ui/BrandLogo'

export function Layout() {
  const { loading, signedIn } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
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
    </div>
  )
}
