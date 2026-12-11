import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card, CardBody } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Input } from '@/components/ui/Input'
import { getArrearsEnforcement, saveCollectionAgent } from '@/lib/api'
import { fmtCurrency } from '@/lib/utils'
import type { ArrearsEnforcement } from '@/types'
import { ArrearsError, EmptyState } from './shared'

export function EnforcementTab() {
  const queryClient = useQueryClient()
  const [agentFilter, setAgentFilter] = useState('all')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [saveError, setSaveError] = useState<unknown>(null)
  const enforcement = useQuery({
    queryKey: ['arrears', 'enforcement'],
    queryFn: getArrearsEnforcement,
  })
  const mutation = useMutation({
    mutationFn: ({ estateId, agentName }: { estateId: string; agentName: string }) =>
      saveCollectionAgent(estateId, agentName),
    onSuccess: async () => {
      setSaveError(null)
      await queryClient.invalidateQueries({ queryKey: ['arrears', 'enforcement'] })
    },
  })

  const agentNames = useMemo(() => Array.from(new Set(
    (enforcement.data ?? []).map(row => row.agent_name?.trim() || 'Unassigned')
  )).sort((a, b) => a.localeCompare(b)), [enforcement.data])
  const rows = (enforcement.data ?? []).filter(row =>
    agentFilter === 'all' || (row.agent_name?.trim() || 'Unassigned') === agentFilter
  )
  const groups = new Map<string, ArrearsEnforcement[]>()
  for (const row of rows) {
    const key = row.agent_name?.trim() || 'Unassigned'
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }

  async function save(row: ArrearsEnforcement) {
    const agentName = drafts[row.estate_id] ?? row.agent_name ?? ''
    setSaveError(null)
    try {
      await mutation.mutateAsync({ estateId: row.estate_id, agentName })
    } catch (error) {
      setSaveError(error)
    }
  }

  return (
    <div className="space-y-4">
      <ArrearsError error={enforcement.error}/>
      <ArrearsError error={saveError}/>
      <Card>
        <CardBody>
          <label htmlFor="enforcement-agent-filter" className="mb-1 block text-sm font-medium text-gray-700">Collection agent</label>
          <select
            id="enforcement-agent-filter"
            className="w-full max-w-sm rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            value={agentFilter}
            onChange={event => setAgentFilter(event.target.value)}
          >
            <option value="all">All agents</option>
            {agentNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </CardBody>
      </Card>

      {enforcement.isLoading ? <p className="p-8 text-center text-sm text-gray-500">Loading estate enforcement…</p> : rows.length === 0 ? (
        <Card><EmptyState>No estates have tenants at least one month behind.</EmptyState></Card>
      ) : (
        Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([agentName, estates]) => (
          <Card key={agentName}>
            <div className="border-b border-gray-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-gray-900">{agentName}</h2>
            </div>
            <CardBody className="p-0">
              <ScrollTable>
              <table className="w-full min-w-[780px] text-sm">
                <thead><tr className="bg-gray-50">
                  {['Estate', 'Collection agent', 'Tenants in arrears', 'Total owed', 'Worst months behind', ''].map(label => (
                    <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-600">{label}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {estates.map(row => (
                    <tr key={row.estate_id} className="border-t border-gray-100">
                      <td className="px-4 py-3 font-medium text-gray-900">{row.estate_name}</td>
                      <td className="px-4 py-3">
                        <Input
                          aria-label={`Collection agent for ${row.estate_name}`}
                          value={drafts[row.estate_id] ?? row.agent_name ?? ''}
                          onChange={event => setDrafts(current => ({ ...current, [row.estate_id]: event.target.value }))}
                          placeholder="Enter agent name"
                        />
                      </td>
                      <td className="px-4 py-3">{row.tenants_in_arrears}</td>
                      <td className="px-4 py-3 font-semibold">{fmtCurrency(Number(row.total_positive_balance))}</td>
                      <td className="px-4 py-3">{Number(row.worst_months_behind)}</td>
                      <td className="px-4 py-3">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void save(row)}
                          disabled={mutation.isPending}
                        >
                          Save agent
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </ScrollTable>
            </CardBody>
          </Card>
        ))
      )}
    </div>
  )
}
