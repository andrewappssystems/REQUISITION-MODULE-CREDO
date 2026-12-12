import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { signIn } from '@/lib/api'
import { supabase } from '@/lib/supabase'
import { markIdleActivity } from '@/lib/idleTimer'
import { Button } from '@/components/ui/Button'
import { Input, Label, FormField } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'
import { BrandLogo } from '@/components/ui/BrandLogo'

export function Login() {
  const navigate  = useNavigate()
  const location = useLocation()
  const [email,   setEmail]   = useState('')
  const [password,setPassword]= useState('')
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)
  const [showForgotPassword, setShowForgotPassword] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [resetMessage, setResetMessage] = useState('')
  const [resetError, setResetError] = useState('')
  const inactivityMessage = (location.state as { message?: string } | null)?.message

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signIn(email, password)
      markIdleActivity()
      navigate('/')
    } catch (err: any) {
      setError(err.message ?? 'Invalid email or password')
    } finally {
      setLoading(false)
    }
  }

  async function handleResetRequest(e: FormEvent) {
    e.preventDefault()
    setResetMessage('')
    setResetError('')
    setResetLoading(true)
    try {
      const { error: resetRequestError } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + '/reset-password',
      })
      if (resetRequestError) throw resetRequestError
      setResetMessage('If that email has an account, a reset link has been sent.')
    } catch {
      setResetError('Could not send the reset link. Check your connection and try again.')
    } finally {
      setResetLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <BrandLogo variant="login"/>
          <p className="text-gray-500 text-sm mt-2">Requisition System</p>
        </div>

        {/* Form */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Sign in</h2>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}
          {inactivityMessage && (
            <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              {inactivityMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <FormField>
              <Label htmlFor="email" required>Email</Label>
              <Input
                id="email" type="email" autoComplete="email"
                placeholder="you@credomgt.com"
                value={email} onChange={e => setEmail(e.target.value)}
                required
              />
            </FormField>

            <FormField>
              <Label htmlFor="password" required>Password</Label>
              <Input
                id="password" type="password" autoComplete="current-password"
                placeholder="••••••••"
                value={password} onChange={e => setPassword(e.target.value)}
                required
              />
            </FormField>

            <Button
              type="submit" className="w-full mt-2" size="lg" disabled={loading}
            >
              {loading ? <><Spinner className="h-4 w-4"/>Signing in…</> : 'Sign in'}
            </Button>
          </form>
          <div className="mt-4 border-t border-gray-100 pt-4">
            {!showForgotPassword ? (
              <button
                type="button"
                onClick={() => {
                  setShowForgotPassword(true)
                  setResetMessage('')
                  setResetError('')
                }}
                className="text-sm font-medium text-navy-700 hover:underline"
              >
                Forgot password?
              </button>
            ) : (
              <form onSubmit={handleResetRequest} className="space-y-3">
                <FormField>
                  <Label htmlFor="reset-email" required>Email for password reset</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={event => setEmail(event.target.value)}
                    required
                  />
                </FormField>
                {resetMessage && <p role="status" className="text-sm text-green-700">{resetMessage}</p>}
                {resetError && <p role="alert" className="text-sm text-red-700">{resetError}</p>}
                <div className="flex items-center gap-3">
                  <Button type="submit" size="sm" disabled={resetLoading}>
                    {resetLoading ? 'Sending…' : 'Send reset link'}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setShowForgotPassword(false)}
                    className="text-sm text-gray-500 hover:text-gray-700"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          Credo Management Limited · Property 360°
        </p>
      </div>
    </div>
  )
}
