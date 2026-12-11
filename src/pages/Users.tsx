import { useState, type FormEvent } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { createUser, getProfiles, updateUser } from '@/lib/api'
import { Card } from '@/components/ui/Card'
import { ScrollTable } from '@/components/ui/ScrollTable'
import { Button } from '@/components/ui/Button'
import { FormField, Input, Label, Select } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { fmtDate } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import type { Profile, UserRole } from '@/types'
import { Save } from 'lucide-react'

const ROLES: { value: UserRole; label: string }[] = [
  { value: 'field_officer', label: 'Field Officer' },
  { value: 'office_staff',  label: 'Office Staff'  },
  { value: 'manager',       label: 'Manager'        },
  { value: 'finance',       label: 'Finance'        },
  { value: 'occupancy_manager', label: 'Occupancy Manager' },
]

export function Users() {
  const { profile: currentProfile, refreshProfile } = useAuth()
  const qc = useQueryClient()
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('field_officer')
  const [createError, setCreateError] = useState('')
  const [created, setCreated] = useState(false)
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({})
  const [updateError, setUpdateError] = useState('')
  const { data: profiles, isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn:  getProfiles,
  })

  const createMut = useMutation({
    mutationFn: createUser,
    onSuccess: async () => {
      setFullName('')
      setEmail('')
      setPassword('')
      setRole('field_officer')
      setCreateError('')
      setCreated(true)
      await qc.invalidateQueries({ queryKey: ['profiles'] })
    },
    onError: (error: unknown) => {
      setCreated(false)
      setCreateError(
        error instanceof Error ? error.message : 'Could not create the user. Check your connection and try again.'
      )
    },
  })

  const updateMut = useMutation({
    mutationFn: updateUser,
    onSuccess: async (_data, variables) => {
      setUpdateError('')
      setNameDrafts(drafts => {
        const remaining = { ...drafts }
        delete remaining[variables.id]
        return remaining
      })
      await qc.invalidateQueries({ queryKey: ['profiles'] })
      if (currentProfile?.id === variables.id) await refreshProfile()
    },
    onError: (error: unknown) => {
      setUpdateError(error instanceof Error ? error.message : 'Could not update this user.')
    },
  })

  function saveUser(profile: Profile, changes: Partial<Pick<Profile, 'role' | 'active' | 'full_name'>>) {
    const fullName = (changes.full_name ?? nameDrafts[profile.id] ?? profile.full_name).trim()
    if (!fullName) {
      setUpdateError('A user name cannot be empty.')
      return
    }
    updateMut.mutate({
      id: profile.id,
      fullName,
      role: changes.role ?? profile.role,
      active: changes.active ?? profile.active,
    })
  }

  function handleCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setCreated(false)
    setCreateError('')
    createMut.mutate({ fullName: fullName.trim(), email: email.trim(), password, role })
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Users</h1>
        <p className="text-gray-500 text-sm mt-1">
          Add team members directly and manage their access roles.
        </p>
      </div>

      <Card className="mb-6">
        <form onSubmit={handleCreate} className="p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Add a user</h2>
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
              <Label htmlFor="new-user-password" required>Temporary password</Label>
              <Input
                id="new-user-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <span className="mt-1 text-xs text-gray-500">At least 8 characters. Share it with the user privately.</span>
            </FormField>
            <FormField>
              <Label htmlFor="new-user-role" required>Access role</Label>
              <Select id="new-user-role" value={role} onChange={e => setRole(e.target.value as UserRole)}>
                {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
            </FormField>
            <div className="flex items-end">
              <Button type="submit" disabled={createMut.isPending}>
                {createMut.isPending ? 'Creating user…' : 'Add user'}
              </Button>
            </div>
          </div>
          {createError && (
            <p role="alert" className="mt-4 text-sm text-red-700">{createError}</p>
          )}
          {created && (
            <p role="status" className="mt-4 text-sm text-green-700">
              User created successfully. They can sign in immediately using this email and temporary password.
            </p>
          )}
        </form>
      </Card>

      {isLoading ? <PageLoader/> : (
        <Card>
          <ScrollTable>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Name','Email','Role','Active','Joined','Save'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wide">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(profiles ?? []).map((p, i) => (
                  <tr key={p.id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="min-w-56 px-4 py-2.5">
                      <Input
                        aria-label={`Name for ${p.email}`}
                        value={nameDrafts[p.id] ?? p.full_name}
                        onChange={e => setNameDrafts(drafts => ({ ...drafts, [p.id]: e.target.value }))}
                        maxLength={120}
                        className="min-w-48"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-gray-500">{p.email}</td>
                    <td className="px-4 py-2.5">
                      <Select
                        value={p.role}
                        onChange={e => saveUser(p, { role: e.target.value as UserRole })}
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
                        onChange={e => saveUser(p, { active: e.target.value === 'Active' })}
                        className="text-xs py-1 w-28"
                      >
                        <option>Active</option>
                        <option>Inactive</option>
                      </Select>
                    </td>
                    <td className="px-4 py-2.5 text-gray-400 text-xs whitespace-nowrap">
                      {fmtDate(p.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        aria-label={`Save changes for ${p.email}`}
                        disabled={updateMut.isPending}
                        onClick={() => saveUser(p, { full_name: nameDrafts[p.id] ?? p.full_name })}
                      >
                        <Save size={14}/>
                        Save
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
          {updateError && (
            <p role="alert" className="border-t border-red-100 px-4 py-3 text-sm text-red-700">{updateError}</p>
          )}
          <div className="px-4 py-3 border-t border-gray-100 bg-gray-50 rounded-b-xl">
            <p className="text-xs text-gray-400">
              New users are ready to sign in as soon as they are created.
            </p>
          </div>
        </Card>
      )}
    </div>
  )
}
