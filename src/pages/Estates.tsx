import { useState } from 'react'
import { Plus, Pencil, Check, X } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getEstates, createEstate, updateEstate } from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { Input, Select, Label, FormField } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import type { Estate, PropertyType } from '@/types'

const TYPES: PropertyType[] = ['Residential','Commercial','Industrial','Mixed Use']

export function Estates() {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [editId, setEditId]     = useState<string|null>(null)
  const [form, setForm]         = useState({ name:'', location:'', property_type:'Residential' as PropertyType, notes:'' })

  const { data: estates, isLoading } = useQuery({
    queryKey: ['estates', false],
    queryFn:  () => getEstates(false),
  })

  const createMut = useMutation({
    mutationFn: (p: Partial<Estate>) => createEstate(p),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['estates'] }); setShowForm(false); resetForm() }
  })
  const updateMut = useMutation({
    mutationFn: ({ id, p }: { id: string; p: Partial<Estate> }) => updateEstate(id, p),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['estates'] }); setEditId(null) }
  })

  function resetForm() { setForm({ name:'', location:'', property_type:'Residential', notes:'' }) }

  function startEdit(e: Estate) {
    setEditId(e.id)
    setForm({ name: e.name, location: e.location ?? '', property_type: e.property_type, notes: e.notes ?? '' })
  }

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Properties</h1>
          <p className="text-gray-500 text-sm mt-1">{(estates ?? []).length} properties total</p>
        </div>
        <Button onClick={() => { setShowForm(s => !s); setEditId(null); resetForm() }}>
          <Plus size={15}/> Add property
        </Button>
      </div>

      {showForm && (
        <Card className="mb-6 p-5">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">New property</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField>
              <Label required>Property name</Label>
              <Input value={form.name} onChange={e => setForm(f=>({...f,name:e.target.value}))} placeholder="e.g. Bugolobi" required/>
            </FormField>
            <FormField>
              <Label>Location</Label>
              <Input value={form.location} onChange={e => setForm(f=>({...f,location:e.target.value}))} placeholder="e.g. Bugolobi, Kampala"/>
            </FormField>
            <FormField>
              <Label>Type</Label>
              <Select value={form.property_type} onChange={e => setForm(f=>({...f,property_type:e.target.value as PropertyType}))}>
                {TYPES.map(t => <option key={t}>{t}</option>)}
              </Select>
            </FormField>
            <FormField>
              <Label>Notes</Label>
              <Input value={form.notes} onChange={e => setForm(f=>({...f,notes:e.target.value}))} placeholder="Optional"/>
            </FormField>
          </div>
          <div className="flex gap-3 mt-4">
            <Button onClick={() => createMut.mutate(form)} disabled={!form.name || createMut.isPending}>
              Save property
            </Button>
            <Button variant="secondary" onClick={() => { setShowForm(false); resetForm() }}>Cancel</Button>
          </div>
        </Card>
      )}

      {isLoading ? <PageLoader/> : (
        <Card>
          <ScrollTable>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Code','Name','Location','Type','Active','Notes',''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(estates ?? []).map((e, i) => (
                  <tr key={e.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    {editId === e.id ? (
                      <>
                        <td className="px-4 py-2 text-gray-400 text-xs">{e.estate_code}</td>
                        <td className="px-4 py-2"><Input value={form.name} onChange={ev=>setForm(f=>({...f,name:ev.target.value}))} className="text-xs py-1"/></td>
                        <td className="px-4 py-2"><Input value={form.location} onChange={ev=>setForm(f=>({...f,location:ev.target.value}))} className="text-xs py-1"/></td>
                        <td className="px-4 py-2">
                          <Select value={form.property_type} onChange={ev=>setForm(f=>({...f,property_type:ev.target.value as PropertyType}))} className="text-xs py-1">
                            {TYPES.map(t=><option key={t}>{t}</option>)}
                          </Select>
                        </td>
                        <td className="px-4 py-2">
                          <Select value={e.active?'YES':'NO'} onChange={ev=>updateMut.mutate({id:e.id,p:{active:ev.target.value==='YES'}})} className="text-xs py-1">
                            <option>YES</option><option>NO</option>
                          </Select>
                        </td>
                        <td className="px-4 py-2"><Input value={form.notes} onChange={ev=>setForm(f=>({...f,notes:ev.target.value}))} className="text-xs py-1"/></td>
                        <td className="px-4 py-2">
                          <div className="flex gap-1">
                            <button onClick={()=>updateMut.mutate({id:e.id,p:form})} className="p-1.5 text-green-600 hover:bg-green-50 rounded">
                              <Check size={14}/>
                            </button>
                            <button onClick={()=>setEditId(null)} className="p-1.5 text-gray-400 hover:bg-gray-100 rounded">
                              <X size={14}/>
                            </button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-4 py-2.5 text-gray-400 text-xs font-mono">{e.estate_code}</td>
                        <td className="px-4 py-2.5 font-medium">{e.name}</td>
                        <td className="px-4 py-2.5 text-gray-500">{e.location ?? '—'}</td>
                        <td className="px-4 py-2.5 text-gray-500">{e.property_type}</td>
                        <td className="px-4 py-2.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${e.active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                            {e.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-gray-400 text-xs">{e.notes ?? '—'}</td>
                        <td className="px-4 py-2.5">
                          <button onClick={()=>startEdit(e)} className="p-1.5 text-gray-400 hover:text-navy-600 hover:bg-navy-50 rounded transition-colors">
                            <Pencil size={14}/>
                          </button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        </Card>
      )}
    </div>
  )
}
