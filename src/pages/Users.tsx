import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getProfiles, inviteUser, updateProfile } from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { FormField, Input, Label, Select } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtDate } from '@/lib/utils'
import type { Profile, UserRole } from '@/types'

const ROLES: { value: UserRole; label: string }[] = [
  { value: 'field_officer', label: 'Field Officer' },
  { value: 'office_staff',  label: 'Office Staff'  },
  { value: 'manager',       label: 'Manager'        },
]

export function Users() {
  const qc = useQueryClient()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<UserRole>('field_officer')
  const [inviteError, setInviteError] = useState('')
  const [inviteSent, setInviteSent] = useState(false)
  const { data: profiles, isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn:  getProfiles,
  })

  const inviteMut = useMutation({
    mutationFn: inviteUser,
    onSuccess: async () => {
      setFullName('')
      setEmail('')
      setRole('field_officer')
      setInviteError('')
      setInviteSent(true)
      await qc.invalidateQueries({ queryKey: ['profiles'] })
    },
    onError: (error: unknown) => {
      setInviteSent(false)
      setInviteError(
        error instanceof Error ? error.message : 'Could not send the invitation. Check your connection and try again.'
      )
    },
  })

  const updateMut = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<Pick<Profile, 'role' | 'active'>> }) =>
      updateProfile(id, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profiles'] })
  })

  function handleInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setInviteSent(false)
    setInviteError('')
    inviteMut.mutate({ fullName: fullName.trim(), email: email.trim(), role })
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <p className="text-gray-500 text-sm mt-1">
          Invite team members and manage their access roles.
        </p>
      </div>

      <Card className="mb-6">
        <form onSubmit={handleInvite} className="p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Invite a user</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField>
              <Label htmlFor="new-user-name" required>Full name</Label>
              <Input
                id="new-user-name"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                autoComplete="name"
                maxLength={120}
                required
              />
            </FormField>
            <FormField>
              <Label htmlFor="new-user-email" required>Email</Label>
              <Input
                id="new-user-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                required
              />
            </FormField>
            <FormField>
              <Label htmlFor="new-user-role" required>Access role</Label>
              <Select id="new-user-role" value={role} onChange={e => setRole(e.target.value as UserRole)}>
                {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
            </FormField>
            <div className="flex items-end">
              <Button type="submit" disabled={inviteMut.isPending}>
                {inviteMut.isPending ? 'Sending invite…' : 'Send invitation'}
              </Button>
            </div>
          </div>
          {inviteError && (
            <p role="alert" className="mt-4 text-sm text-red-700">{inviteError}</p>
          )}
          {inviteSent && (
            <p role="status" className="mt-4 text-sm text-green-700">
              Invitation sent. The user can set a password from the email link.
            </p>
          )}
        </form>
      </Card>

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
                        onChange={e => updateMut.mutate({ id: p.id, payload: { role: e.target.value as UserRole } })}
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
              Invited users receive an email link and their profile is created with the selected role.
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}
