import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { Card, CardHeader, CardTitle, CardBody } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'

function TagList({
  title, table, items, isLoading
}: {
  title: string
  table: 'categories' | 'payment_methods'
  items: any[]
  isLoading: boolean
}) {
  const qc = useQueryClient()
  const [newName, setNewName] = useState('')

  const addMut = useMutation({
    mutationFn: async (name: string) => {
      const maxOrder = items.reduce((m: number, i: any) => Math.max(m, i.sort_order), 0)
      const { error } = await supabase.from(table).insert({ name, sort_order: maxOrder + 1 })
      if (error) throw error
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: [table] }); setNewName('') }
  })

  const toggleMut = useMutation({
    mutationFn: async ({ id, active }: { id: number; active: boolean }) => {
      const { error } = await supabase.from(table).update({ active }).eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [table] })
  })

  return (
    <Card>
      <CardHeader><CardTitle>{title}</CardTitle></CardHeader>
      <CardBody>
        {isLoading ? <PageLoader/> : (
          <div className="space-y-1 mb-4">
            {items.map(item => (
              <div key={item.id} className="flex items-center justify-between py-1.5 px-2 rounded-lg hover:bg-gray-50 group">
                <span className={`text-sm ${item.active ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                  {item.name}
                </span>
                <button
                  onClick={() => toggleMut.mutate({ id: item.id, active: !item.active })}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded text-gray-400 hover:text-red-500 transition-all"
                >
                  <Trash2 size={13}/>
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2 mt-2">
          <Input
            placeholder={`Add ${title.toLowerCase()}…`}
            value={newName}
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && newName.trim()) addMut.mutate(newName.trim()) }}
            className="text-sm"
          />
          <Button
            size="sm" variant="secondary"
            onClick={() => newName.trim() && addMut.mutate(newName.trim())}
            disabled={!newName.trim() || addMut.isPending}
          >
            <Plus size={14}/>
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

export function Settings() {
  const qc = useQueryClient()

  const { data: categories,    isLoading: catLoading }  = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const { data } = await supabase.from('categories').select('*').order('sort_order')
      return data ?? []
    }
  })

  const { data: payMethods, isLoading: pmLoading } = useQuery({
    queryKey: ['payment_methods'],
    queryFn: async () => {
      const { data } = await supabase.from('payment_methods').select('*').order('sort_order')
      return data ?? []
    }
  })

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
        <p className="text-gray-500 text-sm mt-1">Manage categories and payment methods used across the system</p>
      </div>

      <div className="space-y-6">
        <TagList
          title="Categories" table="categories"
          items={categories ?? []} isLoading={catLoading}
        />
        <TagList
          title="Payment Methods" table="payment_methods"
          items={payMethods ?? []} isLoading={pmLoading}
        />

        <Card>
          <CardHeader><CardTitle>Priorities</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-1">
              {['High','Medium','Low'].map(p => (
                <div key={p} className="flex items-center py-1.5 px-2">
                  <span className="text-sm text-gray-900">{p}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-3">Priorities are fixed and cannot be changed.</p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Statuses</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-1">
              {['Pending','Approved','Paid','Carried Forward','Rejected'].map(s => (
                <div key={s} className="flex items-center py-1.5 px-2">
                  <span className="text-sm text-gray-900">{s}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-400 mt-3">Statuses are fixed — they drive reports and conditional formatting.</p>
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
