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
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Access-Control-Allow-Origin': request.headers.get('Origin') ?? '*',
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
    return respond(request, { error: 'Sign in as an active manager to edit users.' }, 401)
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
    console.error('Could not verify user-edit permission:', managerError.message)
    return respond(request, { error: 'Unable to verify permission to edit users.' }, 500)
  }
  if (manager?.role !== 'manager' || !manager.active) {
    return respond(request, { error: 'Only active managers can edit users.' }, 403)
  }

  let input: { id?: unknown; fullName?: unknown; role?: unknown; active?: unknown }
  try {
    input = await request.json()
  } catch {
    return respond(request, { error: 'Request body must be valid JSON.' }, 400)
  }

  const id = typeof input.id === 'string' ? input.id : ''
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return respond(request, { error: 'Select a valid user.' }, 400)
  }
  if (!fullName || fullName.length > 120) {
    return respond(request, { error: 'Enter a name between 1 and 120 characters.' }, 400)
  }
  if (typeof input.role !== 'string' || !roles.includes(input.role as typeof roles[number])) {
    return respond(request, { error: 'Select a valid access role.' }, 400)
  }
  if (typeof input.active !== 'boolean') {
    return respond(request, { error: 'Select whether the account is active.' }, 400)
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, full_name, email, role, active')
    .eq('id', id)
    .maybeSingle()
  if (targetError) {
    console.error('Could not load user to edit:', targetError.message)
    return respond(request, { error: 'Could not load the selected user.' }, 500)
  }
  if (!targetProfile) return respond(request, { error: 'The selected user does not exist.' }, 404)
  if (targetProfile.id === user.id && (!input.active || input.role !== 'manager')) {
    return respond(request, { error: 'You cannot deactivate or remove your own manager access.' }, 400)
  }

  const { data: authUserData, error: authUserError } = await admin.auth.admin.getUserById(id)
  if (authUserError || !authUserData.user) {
    console.error('Could not load Auth user for profile sync:', authUserError?.message)
    return respond(request, { error: 'Could not load the user authentication record.' }, 500)
  }

  const { error: metadataError } = await admin.auth.admin.updateUserById(id, {
    user_metadata: { ...authUserData.user.user_metadata, full_name: fullName },
  })
  if (metadataError) {
    return respond(request, { error: `Could not update the user's Auth name: ${metadataError.message}` }, 400)
  }

  const { error: profileError } = await caller
    .from('profiles')
    .update({ full_name: fullName, role: input.role, active: input.active })
    .eq('id', id)
  if (profileError) {
    const { error: rollbackError } = await admin.auth.admin.updateUserById(id, {
      user_metadata: authUserData.user.user_metadata,
    })
    if (rollbackError) {
      console.error('Profile update and Auth metadata rollback failed:', rollbackError.message)
      return respond(request, {
        error: 'Profile update failed and the Auth name could not be rolled back. Contact your Supabase administrator.',
      }, 500)
    }
    return respond(request, { error: `Could not update the user profile: ${profileError.message}` }, 400)
  }

  return respond(request, { message: 'User profile and Auth name updated.' })
})
