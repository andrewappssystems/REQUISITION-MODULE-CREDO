import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Input, Select } from '@/components/ui/Input'
import {
  bulkAssignEstates, createCollectionAgent, getAgentPerformance, getCollectionAgentAssignmentCounts,
  getCollectionAgents, setCollectionAgentActive, unassignEstates, updateCollectionAgent,
} from '@/lib/api'
import { getAgentPerformanceTotals } from '@/lib/agentPerformance'
import { localDateString } from '@/lib/lumpSumRetirement'
import { fmtCurrency } from '@/lib/utils'
import type { AgentPerformanceEstate, CollectionAgent } from '@/types'
import { ArrearsError, EmptyState } from './shared'

function currentMonth() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
}

function monthRange(month: string) {
  const [yearText, monthText] = month.split('-')
  const year = Number(yearText)
  const monthNumber = Number(monthText)
  if (!year || monthNumber < 1 || monthNumber > 12) return null
  const lastDay = new Date(year, monthNumber, 0).getDate()
  return {
    from: `${month}-01`,
    to: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`
}

function PerformanceCard({
  title,
  rows,
}: {
  title: string
  rows: AgentPerformanceEstate[]
}) {
  const [expanded, setExpanded] = useState(false)
  const totals = getAgentPerformanceTotals(rows)
  const progress = Math.max(0, Math.min(100, totals.collectedPct))

  return (
    <Card>
      <button
        type="button"
        className="flex w-full items-start justify-between gap-4 p-5 text-left"
        onClick={() => setExpanded(value => !value)}
        aria-expanded={expanded}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            {expanded ? <ChevronDown size={16}/> : <ChevronRight size={16}/>}
            <h3 className="truncate text-sm font-semibold text-gray-900">{title}</h3>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-gray-500">Target (rent roll)</p>
              <p className="font-semibold">{fmtCurrency(totals.target)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Collected</p>
              <p className="font-semibold">{fmtCurrency(totals.collected)}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Tenants owing</p>
              <p className="font-semibold">{totals.tenantsOwing}</p>
            </div>
            <div>
              <p className="text-xs text-gray-500">Outstanding arrears</p>
              <p className="font-semibold">{fmtCurrency(totals.arrears)}</p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-3">
            <div
              className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100"
              role="progressbar"
              aria-label={`${title} collection progress`}
              aria-valuenow={progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-full bg-green-600" style={{ width: `${progress}%` }}/>
            </div>
            <span className="w-14 text-right text-sm font-semibold text-gray-700">
              {formatPercent(totals.collectedPct)}
            </span>
          </div>
        </div>
      </button>
      {expanded && (
        <CardBody className="border-t border-gray-100 p-0">
          {rows.length === 0 ? <EmptyState>No estates are assigned to this agent.</EmptyState> : (
            <ScrollTable>
              <table className="w-full min-w-[660px] text-sm">
                <thead><tr className="bg-gray-50">
                  {['Estate', 'Target', 'Collected', 'Collected %', 'Tenants owing', 'Outstanding arrears'].map(label => (
                    <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-600">{label}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {rows.map(row => (
                    <tr key={row.estate_id} className="border-t border-gray-100">
                      <td className="px-4 py-3 font-medium">{row.estate_name}</td>
                      <td className="px-4 py-3">{fmtCurrency(row.rent_roll)}</td>
                      <td className="px-4 py-3">{fmtCurrency(row.collected)}</td>
                      <td className="px-4 py-3">{formatPercent(row.collected_pct)}</td>
                      <td className="px-4 py-3">{row.tenants_owing}</td>
                      <td className="px-4 py-3">{fmtCurrency(row.arrears_outstanding)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}
        </CardBody>
      )}
    </Card>
  )
}

export function EnforcementTab() {
  const queryClient = useQueryClient()
  const [newAgentName, setNewAgentName] = useState('')
  const [newAgentPhone, setNewAgentPhone] = useState('')
  const [agentDrafts, setAgentDrafts] = useState<Record<string, { name: string; phone: string }>>({})
  const [estateSearch, setEstateSearch] = useState('')
  const [unassignedOnly, setUnassignedOnly] = useState(false)
  const [assignmentFilter, setAssignmentFilter] = useState('all')
  const [targetAgentId, setTargetAgentId] = useState('')
  const [selectedEstateIds, setSelectedEstateIds] = useState<string[]>([])
  const [performanceMonth, setPerformanceMonth] = useState(currentMonth)
  const selectedRange = monthRange(performanceMonth)
  const currentMonthRange = monthRange(currentMonth())
  const currentRange = currentMonthRange
    ? { ...currentMonthRange, to: localDateString() }
    : null

  const agentsQuery = useQuery({
    queryKey: ['arrears', 'collection-agents'],
    queryFn: () => getCollectionAgents(true),
  })
  const assignmentCountsQuery = useQuery({
    queryKey: ['arrears', 'collection-agent-assignment-counts'],
    queryFn: getCollectionAgentAssignmentCounts,
  })
  const assignmentRowsQuery = useQuery({
    queryKey: ['arrears', 'agent-performance', currentRange?.from, currentRange?.to],
    queryFn: () => currentRange
      ? getAgentPerformance(currentRange.from, currentRange.to)
      : Promise.resolve([]),
    enabled: !!currentRange,
  })
  const performanceQuery = useQuery({
    queryKey: ['arrears', 'agent-performance', selectedRange?.from, selectedRange?.to],
    queryFn: () => selectedRange
      ? getAgentPerformance(selectedRange.from, selectedRange.to)
      : Promise.resolve([]),
    enabled: !!selectedRange,
  })

  useEffect(() => {
    if (!agentsQuery.data) return
    setAgentDrafts(Object.fromEntries(agentsQuery.data.map(agent => [
      agent.id,
      { name: agent.name, phone: agent.phone ?? '' },
    ])))
  }, [agentsQuery.data])

  const refreshAgentData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['arrears', 'collection-agents'] }),
      queryClient.invalidateQueries({ queryKey: ['arrears', 'collection-agent-assignment-counts'] }),
      queryClient.invalidateQueries({ queryKey: ['arrears', 'agent-performance'] }),
      queryClient.invalidateQueries({ queryKey: ['arrears', 'pdf-agents'] }),
      queryClient.invalidateQueries({ queryKey: ['arrears', 'enforcement'] }),
    ])
  }

  const addAgentMutation = useMutation({
    mutationFn: createCollectionAgent,
    onSuccess: async () => {
      setNewAgentName('')
      setNewAgentPhone('')
      await refreshAgentData()
    },
  })
  const updateAgentMutation = useMutation({
    mutationFn: ({ id, name, phone }: { id: string; name: string; phone: string }) =>
      updateCollectionAgent(id, { name, phone: phone || null }),
    onSuccess: refreshAgentData,
  })
  const activeAgentMutation = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      setCollectionAgentActive(id, active),
    onSuccess: refreshAgentData,
  })
  const assignMutation = useMutation({
    mutationFn: ({ agentId, estateIds }: { agentId: string; estateIds: string[] }) =>
      bulkAssignEstates(agentId, estateIds),
    onSuccess: async () => {
      setSelectedEstateIds([])
      await refreshAgentData()
    },
  })
  const unassignMutation = useMutation({
    mutationFn: unassignEstates,
    onSuccess: async () => {
      setSelectedEstateIds([])
      await refreshAgentData()
    },
  })

  const agents = agentsQuery.data ?? []
  const activeAgents = agents.filter(agent => agent.active)
  const assignmentRows = assignmentRowsQuery.data ?? []
  const performanceRows = performanceQuery.data ?? []
  const assignedCounts = useMemo(() => {
    const counts = new Map<string, number>(Object.entries(assignmentCountsQuery.data ?? {}).map(
      ([agentId, count]): [string, number] => [agentId, Number(count)]
    ))
    for (const row of assignmentRows) {
      if (row.agent_id && !counts.has(row.agent_id)) counts.set(row.agent_id, 1)
    }
    return counts
  }, [assignmentCountsQuery.data, assignmentRows])

  const filteredEstates = useMemo(() => {
    const search = estateSearch.trim().toLocaleLowerCase()
    return assignmentRows.filter(row => {
      if (search && !row.estate_name.toLocaleLowerCase().includes(search)) return false
      if (unassignedOnly && row.agent_id) return false
      if (assignmentFilter !== 'all' && row.agent_id !== assignmentFilter) return false
      return true
    })
  }, [assignmentRows, estateSearch, unassignedOnly, assignmentFilter])
  const selectedRows = assignmentRows.filter(row => selectedEstateIds.includes(row.estate_id))
  const selectedAgent = activeAgents.find(agent => agent.id === targetAgentId)
  const hasSelectionChange = !!selectedAgent && selectedRows.some(row => row.agent_id !== selectedAgent.id)
  const unassignableSelected = selectedRows.some(row => row.agent_id)
  const allFilteredSelected = filteredEstates.length > 0
    && filteredEstates.every(row => selectedEstateIds.includes(row.estate_id))
  const agentPerformance = activeAgents.map(agent => ({
    agent,
    rows: performanceRows.filter(row => row.agent_id === agent.id),
  }))
  const unassignedRows = performanceRows.filter(row => !row.agent_id)
  const companyTotals = getAgentPerformanceTotals(performanceRows)
  const hasError = addAgentMutation.error
    ?? updateAgentMutation.error
    ?? activeAgentMutation.error
    ?? assignMutation.error
    ?? unassignMutation.error

  function setSelected(estateId: string, checked: boolean) {
    setSelectedEstateIds(current => checked
      ? current.includes(estateId) ? current : [...current, estateId]
      : current.filter(id => id !== estateId))
  }

  function toggleFilteredSelection() {
    const filteredIds = filteredEstates.map(row => row.estate_id)
    setSelectedEstateIds(current => allFilteredSelected
      ? current.filter(id => !filteredIds.includes(id))
      : [...new Set([...current, ...filteredIds])])
  }

  function confirmAssignment() {
    if (!selectedAgent || !selectedRows.length || !hasSelectionChange) return
    const affectedRows = selectedRows.filter(row => row.agent_id !== selectedAgent.id)
    const movers = affectedRows.filter(row => row.agent_id)
    const movedByAgent = new Map<string, { name: string; count: number }>()
    for (const row of movers) {
      const key = row.agent_id ?? ''
      const group = movedByAgent.get(key) ?? { name: row.agent_name ?? 'another agent', count: 0 }
      group.count += 1
      movedByAgent.set(key, group)
    }
    const movedDescription = movers.length
      ? ` ${movers.length} will move from ${[...movedByAgent.values()]
        .map(group => `${group.name} (${group.count})`).join(', ')}.`
      : ''
    const estateWord = affectedRows.length === 1 ? 'estate' : 'estates'
    if (!window.confirm(`Assign ${affectedRows.length} ${estateWord} to ${selectedAgent.name}?${movedDescription}`)) return
    assignMutation.mutate({
      agentId: selectedAgent.id,
      estateIds: selectedRows.map(row => row.estate_id),
    })
  }

  function confirmUnassignment() {
    const estateIds = selectedRows.filter(row => row.agent_id).map(row => row.estate_id)
    if (!estateIds.length) return
    const estateWord = estateIds.length === 1 ? 'estate' : 'estates'
    if (!window.confirm(`Unassign ${estateIds.length} ${estateWord}?`)) return
    unassignMutation.mutate(estateIds)
  }

  function addAgent(event: FormEvent) {
    event.preventDefault()
    addAgentMutation.mutate({
      name: newAgentName.trim(),
      phone: newAgentPhone.trim() || null,
    })
  }

  function saveAgent(agent: CollectionAgent) {
    const draft = agentDrafts[agent.id]
    if (!draft?.name.trim()) return
    updateAgentMutation.mutate({
      id: agent.id,
      name: draft.name.trim(),
      phone: draft.phone.trim(),
    })
  }

  return (
    <div className="space-y-5">
      <ArrearsError error={agentsQuery.error}/>
      <ArrearsError error={assignmentCountsQuery.error}/>
      <ArrearsError error={assignmentRowsQuery.error}/>
      <ArrearsError error={performanceQuery.error}/>
      <ArrearsError error={hasError}/>

      <Card>
        <CardHeader><CardTitle>Collection agents</CardTitle></CardHeader>
        <CardBody className="space-y-4">
          <form onSubmit={addAgent} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <Input
              aria-label="Agent name"
              value={newAgentName}
              onChange={event => setNewAgentName(event.target.value)}
              placeholder="Agent name"
              required
            />
            <Input
              aria-label="Agent phone"
              value={newAgentPhone}
              onChange={event => setNewAgentPhone(event.target.value)}
              placeholder="Phone (optional)"
            />
            <Button type="submit" disabled={!newAgentName.trim() || addAgentMutation.isPending}>
              {addAgentMutation.isPending ? 'Adding…' : 'Add agent'}
            </Button>
          </form>

          {agentsQuery.isLoading ? <p className="text-sm text-gray-500">Loading agents…</p>
            : agentsQuery.error ? <p className="text-sm text-red-700">Agent data is unavailable.</p>
              : agents.length === 0 ? (
            <EmptyState>No collection agents have been added.</EmptyState>
          ) : (
            <div className="space-y-3">
              {agents.map(agent => {
                const draft = agentDrafts[agent.id] ?? { name: agent.name, phone: agent.phone ?? '' }
                const isDirty = draft.name.trim() !== agent.name || (draft.phone.trim() || '') !== (agent.phone ?? '')
                const assignedCount = assignedCounts.get(agent.id) ?? 0
                return (
                  <div key={agent.id} className="grid gap-2 rounded-lg border border-gray-100 p-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center">
                    <Input
                      aria-label={`Name for ${agent.name}`}
                      value={draft.name}
                      onChange={event => setAgentDrafts(current => ({
                        ...current,
                        [agent.id]: { ...draft, name: event.target.value },
                      }))}
                    />
                    <Input
                      aria-label={`Phone for ${agent.name}`}
                      value={draft.phone}
                      onChange={event => setAgentDrafts(current => ({
                        ...current,
                        [agent.id]: { ...draft, phone: event.target.value },
                      }))}
                      placeholder="Phone (optional)"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => saveAgent(agent)}
                      disabled={!isDirty || !draft.name.trim() || updateAgentMutation.isPending}
                    >
                      Save
                    </Button>
                    {agent.active ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          if (assignedCount) return
                          if (window.confirm(`Deactivate ${agent.name}?`)) {
                            activeAgentMutation.mutate({ id: agent.id, active: false })
                          }
                        }}
                        disabled={assignedCount > 0 || activeAgentMutation.isPending || assignmentCountsQuery.isLoading || !!assignmentCountsQuery.error}
                        title={assignedCount > 0 ? 'Unassign all estates before deactivating.' : undefined}
                      >
                        Deactivate
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => activeAgentMutation.mutate({ id: agent.id, active: true })}
                        disabled={activeAgentMutation.isPending}
                      >
                        Reactivate
                      </Button>
                    )}
                    <p className="text-xs text-gray-500 sm:col-span-4">
                      {assignedCount} assigned estate{assignedCount === 1 ? '' : 's'}
                      {agent.active && assignedCount > 0 ? ' — unassign all before deactivation' : ''}
                    </p>
                  </div>
                )
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader><CardTitle>Assign estates</CardTitle></CardHeader>
        <CardBody className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_200px_200px]">
            <Input
              aria-label="Search estates"
              value={estateSearch}
              onChange={event => setEstateSearch(event.target.value)}
              placeholder="Search estates"
            />
            <Select
              aria-label="Filter by agent"
              value={assignmentFilter}
              onChange={event => setAssignmentFilter(event.target.value)}
            >
              <option value="all">All agents</option>
              {activeAgents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
            </Select>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={unassignedOnly}
                onChange={event => setUnassignedOnly(event.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-navy-600"
              />
              Unassigned only
            </label>
          </div>

          <div className="flex flex-wrap items-end gap-3 rounded-lg bg-gray-50 p-3">
            <div className="min-w-[220px] flex-1">
              <label htmlFor="assign-agent" className="mb-1 block text-sm font-medium text-gray-700">Assign to</label>
              <Select
                id="assign-agent"
                value={targetAgentId}
                onChange={event => setTargetAgentId(event.target.value)}
              >
                <option value="">Select an agent</option>
                {activeAgents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
              </Select>
            </div>
            <span className="pb-2 text-sm text-gray-600">{selectedEstateIds.length} selected</span>
            <Button
              type="button"
              onClick={confirmAssignment}
              disabled={!hasSelectionChange || assignMutation.isPending}
            >
              {assignMutation.isPending ? 'Assigning…' : 'Assign selected'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={confirmUnassignment}
              disabled={!unassignableSelected || unassignMutation.isPending}
            >
              {unassignMutation.isPending ? 'Unassigning…' : 'Unassign selected'}
            </Button>
          </div>

          {assignmentRowsQuery.isLoading ? <p className="p-6 text-center text-sm text-gray-500">Loading active estates…</p>
            : assignmentRowsQuery.error ? <p className="p-6 text-center text-sm text-red-700">Estate assignment data is unavailable.</p>
              : filteredEstates.length === 0 ? <EmptyState>No estates match these filters.</EmptyState> : (
              <ScrollTable>
                <table className="w-full min-w-[720px] text-sm">
                  <thead><tr className="bg-gray-50">
                    <th className="w-10 px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label="Select all filtered estates"
                        checked={allFilteredSelected}
                        onChange={toggleFilteredSelection}
                        className="h-4 w-4 rounded border-gray-300 text-navy-600"
                      />
                    </th>
                    {['Estate', 'Units', 'Occupied', 'Rent roll', 'Current agent'].map(label => (
                      <th key={label} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide text-gray-600">{label}</th>
                    ))}
                  </tr></thead>
                  <tbody>
                    {filteredEstates.map(row => (
                      <tr key={row.estate_id} className="border-t border-gray-100">
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            aria-label={`Select ${row.estate_name}`}
                            checked={selectedEstateIds.includes(row.estate_id)}
                            onChange={event => setSelected(row.estate_id, event.target.checked)}
                            className="h-4 w-4 rounded border-gray-300 text-navy-600"
                          />
                        </td>
                        <td className="px-4 py-3 font-medium">{row.estate_name}</td>
                        <td className="px-4 py-3">{row.units_total}</td>
                        <td className="px-4 py-3">{row.occupied_units}</td>
                        <td className="px-4 py-3">{fmtCurrency(row.rent_roll)}</td>
                        <td className="px-4 py-3">{row.agent_name ?? 'Unassigned'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <CardTitle>Agent performance</CardTitle>
              <p className="mt-1 text-xs text-gray-500">Target is the monthly rent roll of estates assigned for the selected period.</p>
            </div>
            <div>
              <label htmlFor="agent-performance-month" className="mb-1 block text-xs font-medium text-gray-600">Performance month</label>
              <Input
                id="agent-performance-month"
                type="month"
                value={performanceMonth}
                onChange={event => setPerformanceMonth(event.target.value)}
              />
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-4">
          {!selectedRange ? <p className="p-6 text-center text-sm text-gray-500">Choose a valid month to view performance.</p>
            : performanceQuery.isLoading ? <p className="p-6 text-center text-sm text-gray-500">Loading agent performance…</p>
              : performanceQuery.error ? <p className="p-6 text-center text-sm text-red-700">Agent performance is unavailable.</p> : (
            <>
              <div className="grid gap-4 rounded-lg bg-navy-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
                <div><p className="text-xs text-gray-500">Company target</p><p className="font-semibold">{fmtCurrency(companyTotals.target)}</p></div>
                <div><p className="text-xs text-gray-500">Collected</p><p className="font-semibold">{fmtCurrency(companyTotals.collected)}</p></div>
                <div><p className="text-xs text-gray-500">Collection rate</p><p className="font-semibold">{formatPercent(companyTotals.collectedPct)}</p></div>
                <div><p className="text-xs text-gray-500">Tenants owing</p><p className="font-semibold">{companyTotals.tenantsOwing}</p></div>
                <div><p className="text-xs text-gray-500">Outstanding arrears</p><p className="font-semibold">{fmtCurrency(companyTotals.arrears)}</p></div>
              </div>
              {agentPerformance.map(({ agent, rows }) => (
                <PerformanceCard key={agent.id} title={agent.name} rows={rows}/>
              ))}
              <PerformanceCard title="Unassigned estates" rows={unassignedRows}/>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  )
}
