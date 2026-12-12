import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { FormField, Input, Label } from '@/components/ui/Input'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { validatePassword } from '@/lib/passwordRules'
import { markIdleActivity } from '@/lib/idleTimer'

function roleHome(role: string) {
  if (role === 'finance') return '/revenue'
  if (role === 'occupancy_manager') return '/occupancy'
  return '/dashboard'
}

export function ChangePassword() {
  const { profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const validation = validatePassword(password, profile?.email ?? '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (!profile) {
      setError('Your profile could not be loaded. Sign in again and retry.')
      return
    }
    if (validation.problems.length > 0) {
      setError(validation.problems.join(' '))
      return
    }
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }

    setSaving(true)
    try {
      const { error: passwordError } = await supabase.auth.updateUser({ password })
      if (passwordError) throw passwordError
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ must_change_password: false })
        .eq('id', profile.id)
      if (profileError) {
        throw new Error(`Your password changed, but the password-change requirement could not be cleared: ${profileError.message}`)
      }
      await refreshProfile()
      markIdleActivity()
      navigate(roleHome(profile.role), { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change your password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto max-w-xl p-6">
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
        </CardHeader>
        <CardBody>
          <p className="mb-5 text-sm text-gray-600 dark:text-gray-300">
            {profile?.must_change_password
              ? 'Please set your own password to continue'
              : 'Choose a new password for your account.'}
          </p>
          <form onSubmit={submit} className="space-y-4">
            <FormField>
              <Label htmlFor="change-password-new" required>New password</Label>
              <Input
                id="change-password-new"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
              />
            </FormField>
            <div aria-live="polite" className="space-y-1 text-xs">
              <p className={password.length >= 10 ? 'text-green-700' : 'text-gray-500'}>
                At least 10 characters
              </p>
              <p className={password.trim().toLowerCase() !== (profile?.email ?? '').trim().toLowerCase() ? 'text-green-700' : 'text-gray-500'}>
                Must not be your email address
              </p>
              <p className={password.length > 0 && ![...password].every(character => character === password[0]) ? 'text-green-700' : 'text-gray-500'}>
                Must not be the same character throughout
              </p>
            </div>
            <div aria-label={`Password strength: ${validation.strength} of 4`} className="flex gap-1">
              {[1, 2, 3, 4].map(level => (
                <span
                  key={level}
                  className={`h-1.5 flex-1 rounded ${validation.strength >= level ? 'bg-green-600' : 'bg-gray-200 dark:bg-gray-700'}`}
                />
              ))}
            </div>
            <p className="text-xs text-gray-500">Password strength: {validation.strength} of 4</p>
            <FormField>
              <Label htmlFor="change-password-confirm" required>Confirm new password</Label>
              <Input
                id="change-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmation}
                onChange={event => setConfirmation(event.target.value)}
                required
              />
            </FormField>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Button type="submit" className="w-full" disabled={saving || validation.problems.length > 0 || password !== confirmation}>
              {saving ? 'Saving password…' : 'Set password'}
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  )
}
