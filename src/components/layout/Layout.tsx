import { Outlet, Navigate } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { useAuth } from '@/context/AuthContext'
import { PageLoader } from '@/components/ui/Spinner'

export function Layout() {
  const { loading, signedIn } = useAuth()
  if (loading)   return <PageLoader/>
  if (!signedIn) return <Navigate to="/login" replace/>
  return (
    <div className="flex h-screen bg-gray-50 overflow-hidden">
      <Sidebar/>
      <main className="flex-1 overflow-y-auto">
        <Outlet/>
      </main>
    </div>
  )
}
