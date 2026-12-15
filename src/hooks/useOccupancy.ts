import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createOccupancyUnit, createSecurityDeposit, createUnitRenovation,
  getOccupancyMovement, getOccupancyMovementEvents, getOccupancyMovementMonths,
  getOccupancyOverview, getOccupiedUnitsAtDate, getOccupancyOnboardingPage,
  getOccupancyTenancyHistoryPage, getOccupancyUnitsPage,
  getEstateUnitKeys, getSecurityDepositStatuses, getSecurityDepositsPage,
  getUnitRenovationsPage, getVacantOccupancyUnitsPage,
  moveInOccupancyTenant, onboardUnits, recordOccupancyMoveOut, updateOccupancyMoveOutDate,
  updateOccupancyOnboarding,
  updateOccupancyTenant, updateOccupancyUnit, updateSecurityDeposit,
  updateUnitRenovation,
} from '@/lib/api'
import type { OccupancyUnitFilters, OnboardUnitInput } from '@/types'

const PAGE_SIZE = 25
const OCCUPANCY_QUERY_KEY = ['occupancy'] as const

export function useOccupancyOverview() {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'overview'],
    queryFn: getOccupancyOverview,
    staleTime: 30_000,
  })
}

export function useEstateUnitKeys(estateId: string) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'unit-keys', estateId],
    queryFn: () => getEstateUnitKeys(estateId),
    enabled: !!estateId,
    staleTime: 15_000,
  })
}

export function useOccupancyMovement(from: string, to: string) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'movement', from, to],
    queryFn: () => getOccupancyMovement(from, to),
    staleTime: 30_000,
  })
}

export function useOccupancyMovementEvents(from: string, to: string) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'movement-events', from, to],
    queryFn: () => getOccupancyMovementEvents(from, to),
    staleTime: 30_000,
  })
}

export function useOccupancyMovementMonths(from: string, to: string) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'movement-months', from, to],
    queryFn: () => getOccupancyMovementMonths(from, to),
    staleTime: 30_000,
  })
}

export function useOccupiedUnitsAtDate(date: string) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'occupied-at-date', date],
    queryFn: () => getOccupiedUnitsAtDate(date),
    staleTime: 30_000,
  })
}

export function useOccupancyUnitsPage(filters: OccupancyUnitFilters) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'units', filters],
    queryFn: () => getOccupancyUnitsPage({ ...filters, pageSize: PAGE_SIZE }),
    staleTime: 15_000,
  })
}

export function useVacantOccupancyUnitsPage(estateId: string | undefined, page: number) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'vacant', estateId ?? 'all', page],
    queryFn: () => getVacantOccupancyUnitsPage(estateId, page, PAGE_SIZE),
    staleTime: 15_000,
  })
}

export function useOccupancyOnboardingPage(page: number) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'onboarding', page],
    queryFn: () => getOccupancyOnboardingPage(page, PAGE_SIZE),
    staleTime: 15_000,
  })
}

export function useOccupancyTenancyHistoryPage(page: number) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'tenancy-history', page],
    queryFn: () => getOccupancyTenancyHistoryPage(page, PAGE_SIZE),
    staleTime: 15_000,
  })
}

export function useSecurityDepositsPage(filters: {
  page: number
  estateId?: string
  status?: string
}) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'security-deposits', filters],
    queryFn: () => getSecurityDepositsPage({ ...filters, pageSize: PAGE_SIZE }),
    staleTime: 15_000,
  })
}

export function useSecurityDepositStatuses() {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'security-deposit-statuses'],
    queryFn: getSecurityDepositStatuses,
    staleTime: 60_000,
  })
}

export function useUnitRenovationsPage(page: number) {
  return useQuery({
    queryKey: [...OCCUPANCY_QUERY_KEY, 'renovations', page],
    queryFn: () => getUnitRenovationsPage(page, PAGE_SIZE),
    staleTime: 15_000,
  })
}

function useOccupancyMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>
) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: OCCUPANCY_QUERY_KEY }),
  })
}

export function useCreateOccupancyUnit() {
  return useOccupancyMutation(createOccupancyUnit)
}

export function useUpdateOccupancyUnit() {
  return useOccupancyMutation((input: { id: string; patch: Parameters<typeof updateOccupancyUnit>[1] }) =>
    updateOccupancyUnit(input.id, input.patch)
  )
}

export function useMoveInOccupancyTenant() {
  return useOccupancyMutation(moveInOccupancyTenant)
}

export function useOnboardUnits() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: { estateId: string; rows: OnboardUnitInput[] }) =>
      onboardUnits(input.estateId, input.rows),
    onSuccess: async result => {
      if (!result.ok) return
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: OCCUPANCY_QUERY_KEY }),
        queryClient.invalidateQueries({ queryKey: ['estates'] }),
        queryClient.invalidateQueries({ queryKey: ['arrears'] }),
      ])
    },
  })
}

export function useUpdateOccupancyTenant() {
  return useOccupancyMutation(updateOccupancyTenant)
}

export function useRecordOccupancyMoveOut() {
  return useOccupancyMutation((input: { id: string; date: string }) =>
    recordOccupancyMoveOut(input.id, input.date)
  )
}

export function useUpdateOccupancyMoveOutDate() {
  return useOccupancyMutation((input: { id: string; date: string }) =>
    updateOccupancyMoveOutDate(input.id, input.date)
  )
}

export function useUpdateOccupancyOnboarding() {
  return useOccupancyMutation(updateOccupancyOnboarding)
}

export function useCreateSecurityDeposit() {
  return useOccupancyMutation(createSecurityDeposit)
}

export function useUpdateSecurityDeposit() {
  return useOccupancyMutation((input: { id: string; patch: Parameters<typeof updateSecurityDeposit>[1] }) =>
    updateSecurityDeposit(input.id, input.patch)
  )
}

export function useCreateUnitRenovation() {
  return useOccupancyMutation(createUnitRenovation)
}

export function useUpdateUnitRenovation() {
  return useOccupancyMutation((input: { id: string; patch: Parameters<typeof updateUnitRenovation>[1] }) =>
    updateUnitRenovation(input.id, input.patch)
  )
}
