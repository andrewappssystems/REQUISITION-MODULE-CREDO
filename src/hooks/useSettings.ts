import { useQuery } from '@tanstack/react-query'
import { getCategories, getPaymentMethods } from '@/lib/api'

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
