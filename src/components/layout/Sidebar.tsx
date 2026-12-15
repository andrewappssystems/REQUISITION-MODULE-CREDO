import { useEffect, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard, PlusCircle, Database, CalendarRange, KeyRound, Archive,
  Building2, TrendingUp, Settings, Users, LogOut, Moon, Sun, X, ClipboardList, Wallet
} from 'lucide-react'
import { signOut } from '@/lib/api'
import {
  useAuth, useCanViewArrears, useCanViewOccupancy, useIsFinance,
  useIsManager, useIsOccupancyManager, useIsStaffOrAbove,
} from '@/context/AuthContext'
import { cn } from '@/lib/utils'
import { BrandLogo } from '@/components/ui/BrandLogo'
import { useLumpSumEndDate } from '@/hooks/useSettings'
import { isLumpSumRetired } from '@/lib/lumpSumRetirement'

const ROLE_LABELS: Record<string, string> = {
  field_officer: 'Field Officer',
  office_staff:  'Office Staff',
  manager:       'Manager',
  finance:       'Finance',
  occupancy_manager: 'Occupancy Manager',
}

interface NavItem {
  to:    string
  label: string
  icon:  React.ReactNode
  staffOnly?:   boolean
  managerOnly?: boolean
  managerOrOccupancy?: boolean
  managerOrFinance?: boolean
}

const NAV: NavItem[] = [
  { to: '/dashboard',   label: 'Dashboard',     icon: <LayoutDashboard size={18}/> },
  { to: '/new-request', label: 'New Request',    icon: <PlusCircle size={18}/> },
  { to: '/log',         label: 'Master Log',     icon: <Database size={18}/>,     staffOnly: true },
  { to: '/report',      label: 'Report View',    icon: <CalendarRange size={18}/>, staffOnly: true },
  { to: '/revenue',     label: 'Rent Collected', icon: <TrendingUp size={18}/>,   staffOnly: true },
  { to: '/occupancy',   label: 'Occupancy',      icon: <Building2 size={18}/>,    managerOrOccupancy: true },
  { to: '/arrears',     label: 'Arrears',        icon: <Wallet size={18}/>,       managerOrFinance: true },
  { to: '/estates',     label: 'Properties',     icon: <Building2 size={18}/>,    managerOnly: true },
  { to: '/inactive-properties', label: 'Inactive properties', icon: <Archive size={18}/>, managerOnly: true },
  { to: '/settings',    label: 'Settings',       icon: <Settings size={18}/>,     managerOnly: true },
  { to: '/users',       label: 'Users',          icon: <Users size={18}/>,        managerOnly: true },
  { to: '/activity',    label: 'Activity Log',   icon: <ClipboardList size={18}/>, managerOnly: true },
]

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useAuth()
  const isManager   = useIsManager()
  const isStaff     = useIsStaffOrAbove()
  const isFinance   = useIsFinance()
  const isOccupancyManager = useIsOccupancyManager()
  const canViewOccupancy = useCanViewOccupancy()
  const canViewArrears = useCanViewArrears()
  const lumpSumEndDateQuery = useLumpSumEndDate()
  const lumpSumsRetired = isLumpSumRetired(lumpSumEndDateQuery.data)
  const navigate    = useNavigate()
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem('credo-theme') === 'dark'
    } catch {
      return false
    }
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode)
    try {
      localStorage.setItem('credo-theme', darkMode ? 'dark' : 'light')
    } catch {
      // Theme remains active for the current page if storage is unavailable.
    }
  }, [darkMode])

  async function handleSignOut() {
    await signOut()
    onClose()
    navigate('/login')
  }

  const visibleNav = NAV.filter(item => {
    if (isOccupancyManager) return item.to === '/occupancy'
    if (item.managerOrOccupancy) {
      return canViewOccupancy || (item.to === '/occupancy' && isFinance)
    }
    if (item.managerOrFinance) return canViewArrears
    if (item.managerOnly) return isManager
    if (item.to === '/revenue') {
      return lumpSumEndDateQuery.data !== undefined
        && !lumpSumsRetired
        && (isStaff || isFinance)
    }
    if (item.staffOnly)   return isStaff
    if (profile?.role === 'finance') return false
    return true
  })

  return (
    <>
      {open && (
        <button
          aria-label="Close navigation menu"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={onClose}
        />
      )}
      <aside className={cn(
        'fixed inset-y-0 left-0 z-50 flex h-screen w-64 flex-shrink-0 flex-col bg-navy-600 transition-transform duration-200 md:relative md:z-auto md:w-56 md:translate-x-0',
        open ? 'translate-x-0' : '-translate-x-full'
      )}>
      {/* Logo */}
      <div className="flex items-center justify-between border-b border-navy-700 px-5 py-5">
        <BrandLogo variant="sidebar"/>
        <button className="rounded p-1 text-navy-200 hover:text-white md:hidden" onClick={onClose} aria-label="Close menu">
          <X size={19}/>
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {visibleNav.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onClose}
            className={({ isActive }) => cn(
              'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors',
              isActive
                ? 'bg-white/10 text-white font-medium'
                : 'text-navy-200 hover:bg-white/5 hover:text-white'
            )}
          >
            {item.icon}
            {item.label}
          </NavLink>
        ))}
      </nav>

      {/* User + sign out */}
      <div className="px-4 py-4 border-t border-navy-700">
        <div className="mb-3">
          <p className="text-white text-sm font-medium truncate">
            {profile?.full_name ?? '—'}
          </p>
          <p className="text-navy-300 text-xs">
            {ROLE_LABELS[profile?.role ?? ''] ?? profile?.role}
          </p>
        </div>
        <button
          onClick={() => setDarkMode(value => !value)}
          className="mb-3 flex w-full items-center gap-2 text-sm text-navy-200 transition-colors hover:text-white"
          aria-label={`Switch to ${darkMode ? 'light' : 'dark'} mode`}
        >
          {darkMode ? <Sun size={15}/> : <Moon size={15}/>}
          {darkMode ? 'Light mode' : 'Dark mode'}
        </button>
        <NavLink
          to="/change-password"
          onClick={onClose}
          className={({ isActive }) => cn(
            'mb-3 flex w-full items-center gap-2 text-sm transition-colors',
            isActive ? 'text-white' : 'text-navy-200 hover:text-white'
          )}
        >
          <KeyRound size={15}/>
          Change password
        </NavLink>
        <button
          onClick={handleSignOut}
          className="flex items-center gap-2 text-navy-300 hover:text-white text-sm transition-colors w-full"
        >
          <LogOut size={15}/>
          Sign out
        </button>
      </div>
      </aside>
    </>
  )
}
