import { useQuery } from '@tanstack/react-query'
import { getEstates } from '@/lib/api'

export function useEstates(activeOnly = true) {
  return useQuery({
    queryKey: ['estates', activeOnly],
    queryFn:  () => getEstates(activeOnly),
    staleTime: 300_000, // 5 minutes — estates rarely change
  })
}
