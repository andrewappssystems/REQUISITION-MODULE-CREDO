import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { respond, isUuid } from '../_shared/security.ts'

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
const MIN_PASSWORD = 10
const BAN_FOREVER = '876000h'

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

  let input: { id?: unknown; fullName?: unknown; role?: unknown; active?: unknown; newTemporaryPassword?: unknown }
  try {
    input = await request.json()
  } catch {
    return respond(request, { error: 'Request body must be valid JSON.' }, 400)
  }

  const id = typeof input.id === 'string' ? input.id : ''
  const fullName = typeof input.fullName === 'string' ? input.fullName.trim() : ''
  const newPassword = typeof input.newTemporaryPassword === 'string' ? input.newTemporaryPassword : ''
  if (!isUuid(id)) return respond(request, { error: 'Select a valid user.' }, 400)
  if (!fullName || fullName.length > 120) {
    return respond(request, { error: 'Enter a name between 1 and 120 characters.' }, 400)
  }
  if (typeof input.role !== 'string' || !roles.includes(input.role as typeof roles[number])) {
    return respond(request, { error: 'Select a valid access role.' }, 400)
  }
  if (typeof input.active !== 'boolean') {
    return respond(request, { error: 'Select whether the account is active.' }, 400)
  }
  if (newPassword && newPassword.length < MIN_PASSWORD) {
    return respond(request, { error: `The temporary password must be at least ${MIN_PASSWORD} characters.` }, 400)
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

  // Never leave the system without an active manager
  if (targetProfile.role === 'manager' && targetProfile.active && (!input.active || input.role !== 'manager')) {
    const { count, error: countError } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'manager').eq('active', true).neq('id', id)
    if (countError) return respond(request, { error: 'Could not check the other managers.' }, 500)
    if (!count) return respond(request, { error: 'This is the only active manager. Add or activate another manager first.' }, 400)
  }

  const { data: authUserData, error: authUserError } = await admin.auth.admin.getUserById(id)
  if (authUserError || !authUserData.user) {
    console.error('Could not load Auth user for profile sync:', authUserError?.message)
    return respond(request, { error: 'Could not load the user authentication record.' }, 500)
  }

  // Auth first: name + block or unblock sign-in (a deactivated user cannot sign in or refresh a session)
  const { error: metadataError } = await admin.auth.admin.updateUserById(id, {
    user_metadata: { ...authUserData.user.user_metadata, full_name: fullName },
    ban_duration: input.active ? 'none' : BAN_FOREVER,
  })
  if (metadataError) {
    return respond(request, { error: `Could not update the user's sign-in record: ${metadataError.message}` }, 400)
  }

  const { error: profileError } = await caller
    .from('profiles')
    .update({ full_name: fullName, role: input.role, active: input.active })
    .eq('id', id)
  if (profileError) {
    const { error: rollbackError } = await admin.auth.admin.updateUserById(id, {
      user_metadata: authUserData.user.user_metadata,
      ban_duration: targetProfile.active ? 'none' : BAN_FOREVER,
    })
    if (rollbackError) {
      console.error('Profile update and Auth rollback failed:', rollbackError.message)
      return respond(request, {
        error: 'Profile update failed and the sign-in record could not be rolled back. Contact your Supabase administrator.',
      }, 500)
    }
    return respond(request, { error: `Could not update the user profile: ${profileError.message}` }, 400)
  }

  if (newPassword) {
    const { error: passwordError } = await admin.auth.admin.updateUserById(id, { password: newPassword })
    if (passwordError) {
      return respond(request, { error: `Details were saved, but the password was not reset: ${passwordError.message}` }, 400)
    }
    const { error: flagError } = await admin.from('profiles').update({ must_change_password: true }).eq('id', id)
    if (flagError) console.error('Password reset but could not set must_change_password:', flagError.message)
  }

  return respond(request, { message: newPassword ? 'User updated and password reset.' : 'User updated.' })
})
