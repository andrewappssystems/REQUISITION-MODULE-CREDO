import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const supabaseUrl = Deno.env.get('SUPABASE_URL')
const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')

if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
  throw new Error('SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY must be configured')
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const roles = ['field_officer', 'office_staff', 'manager', 'finance', 'occupancy_manager'] as const

function respond(request: Request, body: Record<string, string>, status = 200) {
  const origin = request.headers.get('Origin')
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': origin ?? '*',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Content-Type': 'application/json',
      'Vary': 'Origin',
    },
  })
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return respond(request, {})
  if (request.method !== 'POST') return respond(request, { error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return respond(request, { error: 'Sign in as an active manager to add users.' }, 401)
  }

  const caller = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await caller.auth.getUser()
  if (authError || !user) {
    return respond(request, { error: 'Your session is invalid or expired. Sign in again.' }, 401)
  }

  const { data: manager, error: managerError } = await admin
    .from('profiles')
    .select('role, active')
    .eq('id', user.id)
    .maybeSingle()
  if (managerError) {
    console.error('Could not verify user-creation permission:', managerError.message)
    return respond(request, { error: 'Unable to verify permission to add users.' }, 500)
  }
  if (manager?.role !== 'manager' || !manager.active) {
    return respond(request, { error: 'Only active managers can add users.' }, 403)
  }

  let input: { fullName?: unknown; email?: unknown; password?: unknown; role?: unknown }
  try {
    input = await request.json()
  } catch {
    return respond(request, { error: 'Request body must be valid JSON.' }, 400)
  }

  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const role = input.role

  if (!fullName || fullName.length > 120) {
    return respond(request, { error: 'Enter a name between 1 and 120 characters.' }, 400)
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond(request, { error: 'Enter a valid email address.' }, 400)
  }
  if (password.length < 8) {
    return respond(request, { error: 'The temporary password must be at least 8 characters.' }, 400)
  }
  if (typeof role !== 'string' || !roles.includes(role as typeof roles[number])) {
    return respond(request, { error: 'Select a valid access role.' }, 400)
  }

  const { data, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })
  if (createError) {
    return respond(request, { error: createError.message }, 400)
  }
  if (!data.user) {
    return respond(request, { error: 'The account was not created. Please try again.' }, 500)
  }

  const { error: profileError } = await admin
    .from('profiles')
    .update({ full_name: fullName, email, role })
    .eq('id', data.user.id)
  if (profileError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id)
    if (cleanupError) {
      console.error('Profile setup failed and new Auth user cleanup failed:', cleanupError.message)
      return respond(request, {
        error: 'Profile setup failed and the Auth account could not be removed. Do not retry yet; ask your system administrator to check Supabase Auth and profiles.',
      }, 500)
    }
    console.error('Profile setup failed; created Auth user was removed:', profileError.message)
    return respond(request, { error: 'Could not finish setting up the profile. The incomplete account was removed; please try again.' }, 500)
  }

  return respond(request, { message: 'User created and ready to sign in.' }, 201)
})
