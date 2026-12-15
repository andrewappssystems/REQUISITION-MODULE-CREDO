import { useQuery } from '@tanstack/react-query'
import { getCategories, getLumpSumEndDate, getPaymentMethods } from '@/lib/api'

export const LUMP_SUM_END_DATE_QUERY_KEY = ['settings', 'lump-sum-end-date'] as const

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn:  getCategories,
    staleTime: 300_000,
  })
}

export function usePaymentMethods() {
  return useQuery({
    queryKey: ['payment_methods'],
    queryFn:  getPaymentMethods,
    staleTime: 300_000,
  })
}

export function useLumpSumEndDate(enabled = true) {
  return useQuery({
    queryKey: LUMP_SUM_END_DATE_QUERY_KEY,
    queryFn: getLumpSumEndDate,
    enabled,
    staleTime: 0,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}
