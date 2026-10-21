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

const roles = ['field_officer', 'office_staff', 'manager'] as const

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

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return respond(request, {})
  if (request.method !== 'POST') return respond(request, { error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return respond(request, { error: 'You must be signed in as a manager to invite users.' }, 401)
  }

  const caller = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await caller.auth.getUser()
  if (authError || !user) {
    return respond(request, { error: 'Your session is invalid or has expired. Please sign in again.' }, 401)
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, active, full_name')
    .eq('id', user.id)
    .maybeSingle()

  if (profileError) {
    console.error('Could not verify invite permission:', profileError.message)
    return respond(request, { error: 'Unable to verify your permission to invite users.' }, 500)
  }
  if (profile?.role !== 'manager' || !profile.active) {
    return respond(request, { error: 'Only active managers can invite users.' }, 403)
  }

  let input: { fullName?: unknown; email?: unknown; role?: unknown }
  try {
    input = await request.json()
  } catch {
    return respond(request, { error: 'Request body must be valid JSON.' }, 400)
  }

  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const role = input.role
  if (!fullName || fullName.length > 120) {
    return respond(request, { error: 'Enter a name between 1 and 120 characters.' }, 400)
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return respond(request, { error: 'Enter a valid email address.' }, 400)
  }
  if (typeof role !== 'string' || !roles.includes(role as typeof roles[number])) {
    return respond(request, { error: 'Select a valid access role.' }, 400)
  }

  const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName },
  })
  if (inviteError) {
    return respond(request, { error: inviteError.message }, 400)
  }
  if (!data.user) {
    return respond(request, { error: 'The invitation was not created. Please try again.' }, 500)
  }

  const { error: updateError } = await admin
    .from('profiles')
    .update({ full_name: fullName, email, role })
    .eq('id', data.user.id)
    .select('id')
    .single()

  if (updateError) {
    console.error('Invitation sent but profile setup failed:', updateError.message)
    return respond(request, {
      error: 'The invitation was sent, but setting up the user profile failed. Check the Users list before retrying.',
    }, 500)
  }

  const { error: auditError } = await admin.from('app_audit_log').insert({
    actor_id: user.id,
    actor_name: profile.full_name,
    action: 'INSERT',
    entity_table: 'profiles',
    entity_id: data.user.id,
    new_data: { id: data.user.id, full_name: fullName, email, role },
  })
  if (auditError) {
    console.error('Invitation sent but invite audit entry failed:', auditError.message)
    return respond(request, {
      error: 'The invitation was sent and the profile was created, but recording the activity failed. Check the Activity Log.',
    }, 500)
  }

  return respond(request, { message: 'Invitation sent.' }, 201)
})
