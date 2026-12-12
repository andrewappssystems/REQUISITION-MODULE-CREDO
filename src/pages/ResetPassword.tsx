import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/Card'
import { FormField, Input, Label } from '@/components/ui/Input'
import { PageLoader } from '@/components/ui/Spinner'
import { useAuth } from '@/context/AuthContext'
import { getCurrentProfile } from '@/lib/api'
import { validatePassword } from '@/lib/passwordRules'
import { markIdleActivity } from '@/lib/idleTimer'
import { supabase } from '@/lib/supabase'

function roleHome(role: string) {
  if (role === 'finance') return '/revenue'
  if (role === 'occupancy_manager') return '/occupancy'
  return '/dashboard'
}

export function ResetPassword() {
  const { refreshProfile } = useAuth()
  const navigate = useNavigate()
  const [checkingSession, setCheckingSession] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const validation = validatePassword(password, email)

  useEffect(() => {
    let active = true
    const checkSession = async () => {
      const { data, error: sessionError } = await supabase.auth.getSession()
      if (!active) return
      if (sessionError) setError(sessionError.message)
      setHasSession(!!data.session)
      setEmail(data.session?.user.email ?? '')
      setCheckingSession(false)
    }
    void checkSession()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(!!session)
      setEmail(session?.user.email ?? '')
      setCheckingSession(false)
    })
    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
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
      const profile = await getCurrentProfile()
      if (!profile) throw new Error('Your recovery session is no longer valid. Request a new reset link.')
      const { error: profileError } = await supabase
        .from('profiles')
        .update({ must_change_password: false })
        .eq('id', profile.id)
      if (profileError) throw profileError
      await refreshProfile()
      markIdleActivity()
      navigate(roleHome(profile.role), { replace: true })
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not reset your password.')
    } finally {
      setSaving(false)
    }
  }

  if (checkingSession) return <PageLoader/>

  return (
    <div className="min-h-screen bg-gray-50 px-4 py-10 dark:bg-gray-950">
      <div className="mx-auto max-w-md">
        <Card>
          <CardHeader><CardTitle>Set a new password</CardTitle></CardHeader>
          <CardBody>
            {hasSession ? (
              <form onSubmit={submit} className="space-y-4">
                <FormField>
                  <Label htmlFor="recovery-password" required>New password</Label>
                  <Input
                    id="recovery-password"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    required
                  />
                </FormField>
                <ul className="space-y-1 text-xs text-gray-600 dark:text-gray-300">
                  <li>At least 10 characters</li>
                  <li>Not your email address</li>
                  <li>Not the same character throughout</li>
                </ul>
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
                  <Label htmlFor="recovery-password-confirm" required>Confirm new password</Label>
                  <Input
                    id="recovery-password-confirm"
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
            ) : (
              <div className="space-y-4">
                <p role="alert" className="text-sm text-red-700">
                  {error || 'This password reset link is invalid or expired. Request a new link.'}
                </p>
                <Link to="/login" className="text-sm font-medium text-navy-700 hover:underline">
                  Return to sign in
                </Link>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}
