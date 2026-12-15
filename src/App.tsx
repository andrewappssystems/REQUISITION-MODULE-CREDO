import { lazy, Suspense } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { Layout } from '@/components/layout/Layout'
import {
  useAuth, useCanViewArrears, useCanViewOccupancy, useIsFinance,
  useIsOccupancyManager, useIsStaffOrAbove, useIsManager,
} from '@/context/AuthContext'
import { PageLoader }  from '@/components/ui/Spinner'
import { useLumpSumEndDate } from '@/hooks/useSettings'
import { isLumpSumRetired } from '@/lib/lumpSumRetirement'

const Login = lazy(() => import('@/pages/Login').then(module => ({ default: module.Login })))
const ChangePassword = lazy(() => import('@/pages/ChangePassword').then(module => ({ default: module.ChangePassword })))
const ResetPassword = lazy(() => import('@/pages/ResetPassword').then(module => ({ default: module.ResetPassword })))
const Dashboard = lazy(() => import('@/pages/Dashboard').then(module => ({ default: module.Dashboard })))
const NewRequest = lazy(() => import('@/pages/NewRequest').then(module => ({ default: module.NewRequest })))
const MasterLog = lazy(() => import('@/pages/MasterLog').then(module => ({ default: module.MasterLog })))
const ReportView = lazy(() => import('@/pages/ReportView').then(module => ({ default: module.ReportView })))
const Revenue = lazy(() => import('@/pages/Revenue').then(module => ({ default: module.Revenue })))
const Estates = lazy(() => import('@/pages/Estates').then(module => ({ default: module.Estates })))
const InactiveProperties = lazy(() => import('@/pages/InactiveProperties').then(module => ({ default: module.InactiveProperties })))
const Settings = lazy(() => import('@/pages/Settings').then(module => ({ default: module.Settings })))
const Users = lazy(() => import('@/pages/Users').then(module => ({ default: module.Users })))
const ActivityLog = lazy(() => import('@/pages/ActivityLog').then(module => ({ default: module.ActivityLog })))
const Occupancy = lazy(() => import('@/pages/Occupancy').then(module => ({ default: module.Occupancy })))
const Arrears = lazy(() => import('@/pages/Arrears').then(module => ({ default: module.Arrears })))

function roleHome(role: string | undefined) {
  if (role === 'finance') return '/revenue'
  if (role === 'occupancy_manager') return '/occupancy'
  return '/dashboard'
}

function ProtectedRoute({
  element,
  requireStaff    = false,
  requireManager  = false,
  requireNonFinance = false,
  requireRevenueAccess = false,
  requireNonOccupancy = false,
  requireOccupancyAccess = false,
  requireArrearsAccess = false,
  allowForcedPasswordChange = false,
}: {
  element:        React.ReactNode
  requireStaff?:  boolean
  requireManager?:boolean
  requireNonFinance?: boolean
  requireRevenueAccess?: boolean
  requireNonOccupancy?: boolean
  requireOccupancyAccess?: boolean
  requireArrearsAccess?: boolean
  allowForcedPasswordChange?: boolean
}) {
  const { loading, signedIn, profile } = useAuth()
  const isStaff   = useIsStaffOrAbove()
  const isManager = useIsManager()
  const isFinance = useIsFinance()
  const isOccupancyManager = useIsOccupancyManager()
  const canViewOccupancy = useCanViewOccupancy()
  const canViewArrears = useCanViewArrears()
  const lumpSumEndDateQuery = useLumpSumEndDate(requireRevenueAccess && (isStaff || isFinance))

  if (loading)    return <PageLoader/>
  if (!signedIn)  return <Navigate to="/login" replace/>
  if (profile?.must_change_password && !allowForcedPasswordChange) {
    return <Navigate
      to="/change-password"
      replace
      state={{ message: 'Please set your own password to continue' }}
    />
  }
  if (requireOccupancyAccess && !canViewOccupancy && !canViewArrears) {
    return <Navigate to={roleHome(profile?.role)} replace/>
  }
  if (requireArrearsAccess && !canViewArrears) return <Navigate to={roleHome(profile?.role)} replace/>
  if (requireNonOccupancy && isOccupancyManager) return <Navigate to="/occupancy" replace/>
  if (requireRevenueAccess && !(isStaff || isFinance)) return <Navigate to={roleHome(profile?.role)} replace/>
  if (requireRevenueAccess && (isStaff || isFinance)) {
    if (lumpSumEndDateQuery.isLoading) return <PageLoader/>
    if (lumpSumEndDateQuery.error) {
      return (
        <div role="alert" className="m-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Could not verify access to Rent Collected: {lumpSumEndDateQuery.error.message}
        </div>
      )
    }
    if (isLumpSumRetired(lumpSumEndDateQuery.data) && !isManager) {
      return <Navigate to={isFinance ? '/arrears' : '/dashboard'} replace/>
    }
  }
  if (requireNonFinance && isFinance) return <Navigate to="/revenue" replace/>
  if (requireManager && !isManager) return <Navigate to="/dashboard" replace/>
  if (requireStaff   && !isStaff)   return <Navigate to="/dashboard" replace/>
  return <>{element}</>
}

function DefaultRoute() {
  const { profile, loading, signedIn } = useAuth()
  if (loading) return <PageLoader/>
  if (!signedIn) return <Navigate to="/login" replace/>
  if (profile?.must_change_password) {
    return <Navigate to="/change-password" replace state={{ message: 'Please set your own password to continue' }}/>
  }
  return <Navigate to={roleHome(profile?.role)} replace/>
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader/>}>
      <Routes>
        {/* Public */}
        <Route path="/login" element={<Login/>}/>
        <Route path="/reset-password" element={<ResetPassword/>}/>

        {/* Protected — all authenticated users */}
        <Route element={<Layout/>}>
          <Route path="/change-password" element={<ProtectedRoute element={<ChangePassword/>} allowForcedPasswordChange/>}/>
          <Route index element={<DefaultRoute/>}/>
          <Route path="/dashboard"   element={<ProtectedRoute element={<Dashboard/>} requireNonFinance requireNonOccupancy/>}/>
          <Route path="/new-request" element={<ProtectedRoute element={<NewRequest/>} requireNonFinance requireNonOccupancy/>}/>

          {/* Office staff + managers */}
          <Route path="/log"    element={<ProtectedRoute element={<MasterLog/>}  requireStaff requireNonOccupancy/>}/>
          <Route path="/report" element={<ProtectedRoute element={<ReportView/>} requireStaff requireNonOccupancy/>}/>
          <Route path="/revenue"element={<ProtectedRoute element={<Revenue/>} requireRevenueAccess requireNonOccupancy/>}/>

          {/* Managers only */}
          <Route path="/estates"  element={<ProtectedRoute element={<Estates/>}  requireManager requireNonOccupancy/>}/>
          <Route path="/inactive-properties" element={<ProtectedRoute element={<InactiveProperties/>} requireManager requireNonOccupancy/>}/>
          <Route path="/settings" element={<ProtectedRoute element={<Settings/>} requireManager requireNonOccupancy/>}/>
          <Route path="/users"    element={<ProtectedRoute element={<Users/>}    requireManager requireNonOccupancy/>}/>
          <Route path="/activity" element={<ProtectedRoute element={<ActivityLog/>} requireManager requireNonOccupancy/>}/>
          <Route path="/occupancy" element={<ProtectedRoute element={<Occupancy/>} requireOccupancyAccess/>}/>
          <Route path="/arrears"   element={<ProtectedRoute element={<Arrears/>} requireArrearsAccess/>}/>
        </Route>

        {/* Fallback */}
        <Route path="*" element={<DefaultRoute/>}/>
      </Routes>
    </Suspense>
  )
}
