import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getProfiles, updateProfile } from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { Select } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtDate } from '@/lib/utils'
import type { UserRole } from '@/types'

const ROLES: { value: UserRole; label: string }[] = [
  { value: 'field_officer', label: 'Field Officer' },
  { value: 'office_staff',  label: 'Office Staff'  },
  { value: 'manager',       label: 'Manager'        },
]

export function Users() {
  const qc = useQueryClient()
  const { data: profiles, isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn:  getProfiles,
  })

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => updateProfile(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profiles'] })
  })

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <p className="text-gray-500 text-sm mt-1">
          Manage team members and their access roles.
          New users are invited via Supabase Authentication.
        </p>
      </div>

      {isLoading ? <PageLoader/> : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Name','Email','Role','Active','Joined',''].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(profiles ?? []).map((p, i) => (
                  <tr key={p.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-4 py-2.5 font-medium">{p.full_name}</td>
                    <td className="px-4 py-2.5 text-gray-500">{p.email}</td>
                    <td className="px-4 py-2.5">
                      <Select
                        value={p.role}
                        onChange={e => updateMut.mutate({ id: p.id, payload: { role: e.target.value } })}
                        className="text-xs py-1 w-36"
                      >
                        {ROLES.map(r => (
                          <option key={r.value} value={r.value}>{r.label}</option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-4 py-2.5">
                      <Select
                        value={p.active ? 'Active' : 'Inactive'}
                        onChange={e => updateMut.mutate({ id: p.id, payload: { active: e.target.value === 'Active' } })}
                        className="text-xs py-1 w-28"
                      >
                        <option>Active</option>
                        <option>Inactive</option>
                      </Select>
                    </td>
                    <td className="px-4 py-2.5 text-gray-400 text-xs whitespace-nowrap">
                      {fmtDate(p.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-gray-400 font-mono">{p.id.slice(0,8)}…</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-3 border-t border-gray-100 bg-gray-50 rounded-b-xl">
            <p className="text-xs text-gray-400">
              To invite a new user: Supabase Dashboard → Authentication → Users → Invite user.
              They will receive an email link and their profile row is created automatically.
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}
