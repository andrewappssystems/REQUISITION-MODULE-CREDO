import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { Login }      from '@/pages/Login'
import { Dashboard }  from '@/pages/Dashboard'
import { NewRequest } from '@/pages/NewRequest'
import { MasterLog }  from '@/pages/MasterLog'
import { ReportView } from '@/pages/ReportView'
import { Revenue }    from '@/pages/Revenue'
import { Estates }    from '@/pages/Estates'
import { Settings }   from '@/pages/Settings'
import { Users }      from '@/pages/Users'
import { useAuth, useIsStaffOrAbove, useIsManager } from '@/context/AuthContext'
import { PageLoader }  from '@/components/ui/Spinner'

function ProtectedRoute({
  element,
  requireStaff    = false,
  requireManager  = false,
}: {
  element:        React.ReactNode
  requireStaff?:  boolean
  requireManager?:boolean
}) {
  const { loading, signedIn } = useAuth()
  const isStaff   = useIsStaffOrAbove()
  const isManager = useIsManager()

  if (loading)    return <PageLoader/>
  if (!signedIn)  return <Navigate to="/login" replace/>
  if (requireManager && !isManager) return <Navigate to="/dashboard" replace/>
  if (requireStaff   && !isStaff)   return <Navigate to="/dashboard" replace/>
  return <>{element}</>
}

export default function App() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<Login/>}/>

      {/* Protected — all authenticated users */}
      <Route element={<Layout/>}>
        <Route index element={<Navigate to="/dashboard" replace/>}/>
        <Route path="/dashboard"   element={<ProtectedRoute element={<Dashboard/>}/>}/>
        <Route path="/new-request" element={<ProtectedRoute element={<NewRequest/>}/>}/>

        {/* Office staff + managers */}
        <Route path="/log"    element={<ProtectedRoute element={<MasterLog/>}  requireStaff/>}/>
        <Route path="/report" element={<ProtectedRoute element={<ReportView/>} requireStaff/>}/>
        <Route path="/revenue"element={<ProtectedRoute element={<Revenue/>}    requireStaff/>}/>

        {/* Managers only */}
        <Route path="/estates"  element={<ProtectedRoute element={<Estates/>}  requireManager/>}/>
        <Route path="/settings" element={<ProtectedRoute element={<Settings/>} requireManager/>}/>
        <Route path="/users"    element={<ProtectedRoute element={<Users/>}    requireManager/>}/>
      </Route>

      {/* Fallback */}
      <Route path="*" element={<Navigate to="/dashboard" replace/>}/>
    </Routes>
  )
}
