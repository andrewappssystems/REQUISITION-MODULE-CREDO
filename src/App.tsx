import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import { useAuth, useIsFinance, useIsStaffOrAbove, useIsManager } from '@/context/AuthContext'
import { PageLoader }  from '@/components/ui/Spinner'

const Login = lazy(() => import('@/pages/Login').then(module => ({ default: module.Login })))
const Dashboard = lazy(() => import('@/pages/Dashboard').then(module => ({ default: module.Dashboard })))
const NewRequest = lazy(() => import('@/pages/NewRequest').then(module => ({ default: module.NewRequest })))
const MasterLog = lazy(() => import('@/pages/MasterLog').then(module => ({ default: module.MasterLog })))
const ReportView = lazy(() => import('@/pages/ReportView').then(module => ({ default: module.ReportView })))
const Revenue = lazy(() => import('@/pages/Revenue').then(module => ({ default: module.Revenue })))
const Estates = lazy(() => import('@/pages/Estates').then(module => ({ default: module.Estates })))
const Settings = lazy(() => import('@/pages/Settings').then(module => ({ default: module.Settings })))
const Users = lazy(() => import('@/pages/Users').then(module => ({ default: module.Users })))
const ActivityLog = lazy(() => import('@/pages/ActivityLog').then(module => ({ default: module.ActivityLog })))

function ProtectedRoute({
  element,
  requireStaff    = false,
  requireManager  = false,
  requireNonFinance = false,
  requireRevenueAccess = false,
}: {
  element:        React.ReactNode
  requireStaff?:  boolean
  requireManager?:boolean
  requireNonFinance?: boolean
  requireRevenueAccess?: boolean
}) {
  const { loading, signedIn, profile } = useAuth()
  const isStaff   = useIsStaffOrAbove()
  const isManager = useIsManager()
  const isFinance = useIsFinance()

  if (loading)    return <PageLoader/>
  if (!signedIn)  return <Navigate to="/login" replace/>
  if (requireRevenueAccess && !(isStaff || isFinance)) return <Navigate to="/dashboard" replace/>
  if (requireNonFinance && isFinance) return <Navigate to="/revenue" replace/>
  if (requireManager && !isManager) return <Navigate to="/dashboard" replace/>
  if (requireStaff   && !isStaff)   return <Navigate to="/dashboard" replace/>
  return <>{element}</>
}

function DefaultRoute() {
  const { profile } = useAuth()
  return <Navigate to={profile?.role === 'finance' ? '/revenue' : '/dashboard'} replace/>
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader/>}>
      <Routes>
        {/* Public */}
        <Route path="/login" element={<Login/>}/>

        {/* Protected — all authenticated users */}
        <Route element={<Layout/>}>
          <Route index element={<DefaultRoute/>}/>
          <Route path="/dashboard"   element={<ProtectedRoute element={<Dashboard/>} requireNonFinance/>}/>
          <Route path="/new-request" element={<ProtectedRoute element={<NewRequest/>} requireNonFinance/>}/>

          {/* Office staff + managers */}
          <Route path="/log"    element={<ProtectedRoute element={<MasterLog/>}  requireStaff/>}/>
          <Route path="/report" element={<ProtectedRoute element={<ReportView/>} requireStaff/>}/>
          <Route path="/revenue"element={<ProtectedRoute element={<Revenue/>} requireRevenueAccess/>}/>

          {/* Managers only */}
          <Route path="/estates"  element={<ProtectedRoute element={<Estates/>}  requireManager/>}/>
          <Route path="/settings" element={<ProtectedRoute element={<Settings/>} requireManager/>}/>
          <Route path="/users"    element={<ProtectedRoute element={<Users/>}    requireManager/>}/>
          <Route path="/activity" element={<ProtectedRoute element={<ActivityLog/>} requireManager/>}/>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<DefaultRoute/>}/>
      </Routes>
    </Suspense>
  )
}
