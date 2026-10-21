import { useQuery } from '@tanstack/react-query'
import { getDashboardKPIs, getSpendByEstate, getSpendByCategory } from '@/lib/api'

export function useDashboardKPIs() {
  return useQuery({
    queryKey: ['dashboard', 'kpis'],
    queryFn:  getDashboardKPIs,
    staleTime: 60_000,
  })
}

export function useSpendByEstate() {
  return useQuery({
    queryKey: ['dashboard', 'spend_estate'],
    queryFn:  getSpendByEstate,
    staleTime: 60_000,
  })
}

export function useSpendByCategory() {
  return useQuery({
    queryKey: ['dashboard', 'spend_category'],
    queryFn:  getSpendByCategory,
    staleTime: 60_000,
  })
}
