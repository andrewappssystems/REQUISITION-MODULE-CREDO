import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Card, CardBody } from '@/components/ui/Card'
import { useAuth } from '@/context/AuthContext'
import { fmtCurrency } from '@/lib/utils'
import { generateRentCharges, getArrearsSummary } from '@/lib/api'
import { ArrearsError } from './arrears/shared'
import { ArrearsListTab } from './arrears/ArrearsListTab'
import { FollowUpsTab } from './arrears/FollowUpsTab'
import { EnforcementTab } from './arrears/EnforcementTab'
import { EstateTotalsTab } from './arrears/EstateTotalsTab'
import { OpeningBalancesTab } from './arrears/OpeningBalancesTab'
import { RecordPaymentModal } from './arrears/RecordPaymentModal'
import { TenantDetailDrawer } from './arrears/TenantDetailDrawer'
import type { ArrearsTenant } from '@/types'

const BASE_TABS = ['Arrears list', 'Follow-ups', 'Enforcement', 'Estate totals'] as const
const OPENING_BALANCES_TAB = 'Opening balances' as const
type Tab = typeof BASE_TABS[number] | typeof OPENING_BALANCES_TAB

export function Arrears() {
  const { profile } = useAuth()
  const canEditOpeningBalances = profile?.role === 'finance' || profile?.role === 'manager'
  const tabs: readonly Tab[] = canEditOpeningBalances
    ? [...BASE_TABS, OPENING_BALANCES_TAB]
    : BASE_TABS
  const [tab, setTab] = useState<Tab>('Arrears list')
  const [paymentTenant, setPaymentTenant] = useState<ArrearsTenant | null>(null)
  const [detailTenant, setDetailTenant] = useState<ArrearsTenant | null>(null)

  const chargesQuery = useQuery({
    queryKey: ['arrears', 'generate-charges'],
    queryFn: generateRentCharges,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    retry: false,
  })
  const summaryQuery = useQuery({
    queryKey: ['arrears', 'summary'],
    queryFn: getArrearsSummary,
    enabled: chargesQuery.isSuccess,
  })

  return (
    <div className="mx-auto max-w-[1500px] space-y-5 p-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Arrears</h1>
        <p className="mt-1 text-sm text-gray-500">Rent balances, tenant follow-ups and estate collections</p>
      </div>

      <ArrearsError error={chargesQuery.error}/>
      {chargesQuery.isSuccess && <ArrearsError error={summaryQuery.error}/>}

      {chargesQuery.isSuccess && !chargesQuery.isFetching && (
        <div className="grid gap-4 sm:grid-cols-3">
          <KpiCard title="Total outstanding" value={summaryQuery.data ? fmtCurrency(summaryQuery.data.outstanding) : '…'}/>
          <KpiCard title="Tenants in arrears" value={summaryQuery.data ? String(summaryQuery.data.tenantsInArrears) : '…'}/>
          <KpiCard title="3+ months behind" value={summaryQuery.data ? String(summaryQuery.data.tenantsThreeMonthsBehind) : '…'}/>
        </div>
      )}

      <Card>
        <div role="tablist" aria-label="Arrears sections" className="flex flex-wrap gap-1 border-b border-gray-100 px-4 pt-3">
          {tabs.map(item => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={tab === item}
              onClick={() => setTab(item)}
              className={`border-b-2 px-4 py-3 text-sm font-medium ${
                tab === item
                  ? 'border-navy-600 text-navy-700'
                  : 'border-transparent text-gray-500 hover:text-gray-800'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        {chargesQuery.isLoading || chargesQuery.isFetching ? (
          <CardBody><p className="text-sm text-gray-500">Updating rent charges…</p></CardBody>
        ) : chargesQuery.isError ? (
          <CardBody><p className="text-sm text-gray-500">Arrears data is unavailable until rent charges update successfully.</p></CardBody>
        ) : (
          <div role="tabpanel" className="p-4">
            {tab === 'Arrears list' && (
              <ArrearsListTab
                onRecordPayment={setPaymentTenant}
                onOpenTenant={setDetailTenant}
                canDownloadPdf={canEditOpeningBalances}
              />
            )}
            {tab === 'Follow-ups' && <FollowUpsTab/>}
            {tab === 'Enforcement' && <EnforcementTab/>}
            {tab === 'Estate totals' && <EstateTotalsTab/>}
            {tab === 'Opening balances' && canEditOpeningBalances && <OpeningBalancesTab/>}
          </div>
        )}
      </Card>

      {paymentTenant && profile && (
        <RecordPaymentModal
          tenant={paymentTenant}
          enteredBy={profile.id}
          onClose={() => setPaymentTenant(null)}
        />
      )}
      {detailTenant && (
        <TenantDetailDrawer
          tenant={detailTenant}
          profile={profile}
          onClose={() => setDetailTenant(null)}
        />
      )}
    </div>
  )
}

function KpiCard({ title, value }: { title: string; value: string }) {
  return (
    <Card>
      <CardBody>
        <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
        <p className="mt-2 text-2xl font-semibold text-gray-900">{value}</p>
      </CardBody>
    </Card>
  )
}
