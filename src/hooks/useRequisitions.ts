import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getRequisitions, createRequisition,
  updateRequisitionStatus, softDeleteRequisition
} from '@/lib/api'
import { useAuth } from '@/context/AuthContext'
import type { RequisitionInput } from '@/types'

export function useRequisitions(filters?: {
  estate_id?: string
  status?: string
  from?: string
  to?: string
  search?: string
}) {
  return useQuery({
    queryKey: ['requisitions', filters],
    queryFn:  () => getRequisitions(filters),
    staleTime: 30_000,
  })
}

export function useCreateRequisition() {
  const qc = useQueryClient()
  const { profile } = useAuth()

  return useMutation({
    mutationFn: (input: RequisitionInput) => {
      if (!profile) throw new Error('Not authenticated')
      return createRequisition(input, profile.id, profile.full_name)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requisitions'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      qc.invalidateQueries({ queryKey: ['report'] })
    },
  })
}

export function useUpdateStatus() {
  const qc = useQueryClient()
  const { profile } = useAuth()

  return useMutation({
    mutationFn: ({ reqId, status, note }: {
      reqId: string; status: string; note?: string
    }) => {
      if (!profile) throw new Error('Not authenticated')
      return updateRequisitionStatus(reqId, status, profile.id, note)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requisitions'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
  })
}

export function useDeleteRequisition() {
  const qc = useQueryClient()
  const { profile } = useAuth()

  return useMutation({
    mutationFn: ({ reqId, note }: { reqId: string; note?: string }) => {
      if (!profile) throw new Error('Not authenticated')
      return softDeleteRequisition(reqId, profile.id, note)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['requisitions'] })
    },
  })
}
