import { useState } from 'react'
import { Card } from '@/components/ui/Card'
import { useAuth } from '@/context/AuthContext'
import { OnboardingTab } from './occupancy/OnboardingTab'
import { OverviewTab } from './occupancy/OverviewTab'
import { RenovationsTab } from './occupancy/RenovationsTab'
import { MonthlyMovementTab } from './occupancy/MonthlyMovementTab'
import { SecurityDepositsTab } from './occupancy/SecurityDepositsTab'
import { TenantRollTab } from './occupancy/TenantRollTab'
import { TenancyHistoryTab } from './occupancy/TenancyHistoryTab'
import { VacantUnitsTab } from './occupancy/VacantUnitsTab'
import { EstateLocationsTab } from './occupancy/EstateLocationsTab'

const TABS = [
  { id: 'overview', label: 'Overview', component: OverviewTab },
  { id: 'tenants', label: 'Tenant roll', component: TenantRollTab },
  { id: 'history', label: 'Former tenancies', component: TenancyHistoryTab },
  { id: 'vacant', label: 'Vacant units', component: VacantUnitsTab },
  { id: 'onboarding', label: 'Onboarding', component: OnboardingTab },
  { id: 'deposits', label: 'Security deposits', component: SecurityDepositsTab },
  { id: 'renovations', label: 'Renovations', component: RenovationsTab },
  { id: 'movement', label: 'Monthly movement', component: MonthlyMovementTab },
  { id: 'estate-locations', label: 'Estate locations', component: EstateLocationsTab },
] as const

export function Occupancy() {
  const { profile } = useAuth()
  const financeReadOnly = profile?.role === 'finance'
  const canViewEstateLocations = profile?.role === 'manager'
    || profile?.role === 'occupancy_manager'
    || financeReadOnly
  const [activeTab, setActiveTab] = useState<(typeof TABS)[number]['id']>(
    () => financeReadOnly ? 'tenants' : 'overview'
  )
  const [tenantRollUnitId, setTenantRollUnitId] = useState<string>()
  const visibleTabs = financeReadOnly
    ? TABS.filter(tab => tab.id === 'tenants' || tab.id === 'vacant' || tab.id === 'estate-locations')
    : TABS.filter(tab => tab.id !== 'estate-locations' || canViewEstateLocations)
  const ActiveTab = TABS.find(tab => tab.id === activeTab)?.component ?? OverviewTab

  function openTenantRollUnit(unitId: string) {
    setTenantRollUnitId(unitId)
    setActiveTab('tenants')
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Occupancy</h1>
        <p className="mt-1 text-sm text-gray-500">
          {financeReadOnly
            ? 'View the tenant roll, vacant units, and estate locations, or onboard new units.'
            : 'Manage units, tenancies, and occupancy records.'}
        </p>
      </div>
      <Card className="overflow-hidden">
        <div role="tablist" aria-label="Occupancy modules" className="flex overflow-x-auto border-b border-gray-200">
          {visibleTabs.map(tab => (
            <button
              key={tab.id}
              id={`occupancy-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls="occupancy-tab-panel"
              onClick={() => {
                setActiveTab(tab.id)
                setTenantRollUnitId(undefined)
              }}
              className={`shrink-0 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? 'border-navy-600 bg-navy-50 text-gray-900'
                  : 'border-transparent text-gray-500 hover:bg-gray-50 hover:text-gray-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div
          id="occupancy-tab-panel"
          role="tabpanel"
          aria-labelledby={`occupancy-tab-${activeTab}`}
          className="p-4 sm:p-5"
        >
          {activeTab === 'movement' ? (
            <MonthlyMovementTab onOpenTenantRollUnit={openTenantRollUnit}/>
          ) : activeTab === 'tenants' ? (
            <TenantRollTab
              initialUnitId={tenantRollUnitId}
              onClearUnitFilter={() => setTenantRollUnitId(undefined)}
            />
          ) : <ActiveTab/>}
        </div>
      </Card>
    </div>
  )
}
