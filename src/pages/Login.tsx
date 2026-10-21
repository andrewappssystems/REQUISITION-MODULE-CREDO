import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileText } from 'lucide-react'
import { signIn } from '@/lib/api'
import { Button } from '@/components/ui/Button'
import { Input, Label, FormField } from '@/components/ui/Input'
import { Spinner } from '@/components/ui/Spinner'

export function Login() {
  const navigate  = useNavigate()
  const [email,   setEmail]   = useState('')
  const [password,setPassword]= useState('')
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      await signIn(email, password)
      navigate('/dashboard')
    } catch (err: any) {
      setError(err.message ?? 'Invalid email or password')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-14 h-14 bg-navy-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg">
            <FileText size={28} className="text-white"/>
          </div>
          <h1 className="text-2xl font-bold text-gray-900">Credo</h1>
          <p className="text-gray-500 text-sm mt-1">Requisition System</p>
        </div>

        {/* Form */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
          <h2 className="text-lg font-semibold text-gray-900 mb-6">Sign in</h2>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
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
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          Credo Management Limited · Property 360°
        </p>
      </div>
    </div>
  )
}
