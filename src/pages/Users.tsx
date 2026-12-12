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
import { Eye, EyeOff, Save } from 'lucide-react'
import { deleteUser } from '@/lib/api'
import { OccupancyModal } from './occupancy/shared'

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
  const [deleteProfile, setDeleteProfile] = useState<Profile | null>(null)
  const [confirmEmail, setConfirmEmail] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deleteSuccess, setDeleteSuccess] = useState('')
  const [resetProfile, setResetProfile] = useState<Profile | null>(null)
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [showTemporaryPassword, setShowTemporaryPassword] = useState(false)
  const [resetError, setResetError] = useState('')
  const [resetSuccess, setResetSuccess] = useState('')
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

  const deleteMut = useMutation({
    mutationFn: deleteUser,
    onSuccess: async (_data, variables) => {
      const deleted = deleteProfile
      setDeleteProfile(null)
      setConfirmEmail('')
      setDeleteError('')
      setDeleteSuccess(`${deleted?.full_name ?? 'User'} was deleted.`)
      await qc.invalidateQueries({ queryKey: ['profiles'] })
    },
    onError: (error: unknown) => {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete this user.')
    },
  })

  const resetMut = useMutation({
    mutationFn: updateUser,
    onSuccess: async (_data, variables) => {
      setResetSuccess('Temporary password reset. Share it with the user privately.')
      setResetProfile(null)
      setTemporaryPassword('')
      setResetError('')
      await qc.invalidateQueries({ queryKey: ['profiles'] })
      if (currentProfile?.id === variables.id) await refreshProfile()
    },
    onError: (error: unknown) => {
      setResetError(error instanceof Error ? error.message : 'Could not reset this password.')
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
    if (password.length < 10) {
      setCreateError('The temporary password must be at least 10 characters.')
      return
    }
    createMut.mutate({ fullName: fullName.trim(), email: email.trim(), password, role })
  }

  function openDelete(profile: Profile) {
    setDeleteProfile(profile)
    setConfirmEmail('')
    setDeleteError('')
    setDeleteSuccess('')
  }

  function openReset(profile: Profile) {
    setResetProfile(profile)
    setTemporaryPassword('')
    setShowTemporaryPassword(false)
    setResetError('')
    setResetSuccess('')
  }

  function submitDelete(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!deleteProfile || confirmEmail !== deleteProfile.email) return
    setDeleteError('')
    deleteMut.mutate({ id: deleteProfile.id, confirmEmail })
  }

  function submitPasswordReset(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!resetProfile || temporaryPassword.length < 10) return
    setResetError('')
    resetMut.mutate({
      id: resetProfile.id,
      fullName: resetProfile.full_name,
      role: resetProfile.role,
      active: resetProfile.active,
      newTemporaryPassword: temporaryPassword,
    })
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
                minLength={10}
                required
              />
              <span className="mt-1 text-xs text-gray-500">At least 10 characters. Share it with the user privately.</span>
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
              User created successfully. They can sign in using this email and temporary password, then must set their own password.
            </p>
          )}
        </form>
      </Card>

      {isLoading ? <PageLoader/> : (
        <Card>
          {deleteSuccess && (
            <p role="status" className="border-b border-green-100 bg-green-50 px-4 py-3 text-sm text-green-800">
              {deleteSuccess}
            </p>
          )}
          {resetSuccess && (
            <p role="status" className="border-b border-green-100 bg-green-50 px-4 py-3 text-sm text-green-800">
              {resetSuccess}
            </p>
          )}
          <ScrollTable>
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-navy-600 text-white">
                  {['Name','Email','Role','Active','Joined','Actions'].map(h => (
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
                      <div className="flex flex-wrap gap-2">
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
                        <Button type="button" size="sm" variant="secondary" onClick={() => openReset(p)}>
                          Reset password
                        </Button>
                        {currentProfile?.id !== p.id && (
                          <Button type="button" size="sm" variant="danger" onClick={() => openDelete(p)}>
                            Delete
                          </Button>
                        )}
                      </div>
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
              New users can sign in as soon as they are created and must change their temporary password.
            </p>
          </div>
        </Card>
      )}
      {deleteProfile && (
        <OccupancyModal title={`Delete ${deleteProfile.full_name}?`} onClose={() => {
          if (!deleteMut.isPending) setDeleteProfile(null)
        }}>
          <form className="space-y-4" onSubmit={submitDelete}>
            <p className="text-sm text-gray-700 dark:text-gray-200">
              They can no longer sign in. Their past requests, payments and notes stay in the system under their name. This cannot be undone. To stop access but keep the account, set them to Inactive instead.
            </p>
            <FormField>
              <Label htmlFor="delete-user-confirm-email" required>Type this user’s exact email: {deleteProfile.email}</Label>
              <Input
                id="delete-user-confirm-email"
                type="email"
                value={confirmEmail}
                onChange={event => setConfirmEmail(event.target.value)}
                autoComplete="off"
                required
              />
            </FormField>
            {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setDeleteProfile(null)} disabled={deleteMut.isPending}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="danger"
                disabled={deleteMut.isPending || confirmEmail !== deleteProfile.email}
              >
                {deleteMut.isPending ? 'Deleting…' : 'Delete'}
              </Button>
            </div>
          </form>
        </OccupancyModal>
      )}
      {resetProfile && (
        <OccupancyModal title={`Reset password for ${resetProfile.full_name}`} onClose={() => {
          if (!resetMut.isPending) setResetProfile(null)
        }}>
          <form className="space-y-4" onSubmit={submitPasswordReset}>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              Set a temporary password with at least 10 characters. The user will be asked to change it after signing in. Share the password privately.
            </p>
            <FormField>
              <Label htmlFor="reset-user-password" required>New temporary password</Label>
              <div className="relative">
                <Input
                  id="reset-user-password"
                  type={showTemporaryPassword ? 'text' : 'password'}
                  value={temporaryPassword}
                  onChange={event => setTemporaryPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={10}
                  required
                  className="pr-10"
                />
                <button
                  type="button"
                  aria-label={showTemporaryPassword ? 'Hide temporary password' : 'Show temporary password'}
                  onClick={() => setShowTemporaryPassword(value => !value)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-gray-500 hover:text-gray-700"
                >
                  {showTemporaryPassword ? <EyeOff size={16}/> : <Eye size={16}/>}
                </button>
              </div>
              {resetError && <p role="alert" className="mt-2 text-sm text-red-700">{resetError}</p>}
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setResetProfile(null)} disabled={resetMut.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={resetMut.isPending || temporaryPassword.length < 10}>
                {resetMut.isPending ? 'Resetting…' : 'Reset password'}
              </Button>
            </div>
          </form>
        </OccupancyModal>
      )}
    </div>
  )
}
