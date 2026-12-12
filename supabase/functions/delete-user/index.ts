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

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return respond(request, {})
  if (request.method !== 'POST') return respond(request, { error: 'Method not allowed' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    return respond(request, { error: 'Sign in as an active manager to delete users.' }, 401)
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
    .select('role, active, full_name')
    .eq('id', user.id)
    .maybeSingle()
  if (managerError) {
    console.error('Could not verify user-delete permission:', managerError.message)
    return respond(request, { error: 'Unable to verify permission to delete users.' }, 500)
  }
  if (manager?.role !== 'manager' || !manager.active) {
    return respond(request, { error: 'Only active managers can delete users.' }, 403)
  }

  let input: { id?: unknown; confirmEmail?: unknown }
  try {
    input = await request.json()
  } catch {
    return respond(request, { error: 'Request body must be valid JSON.' }, 400)
  }
  const id = typeof input.id === 'string' ? input.id : ''
  const confirmEmail = typeof input.confirmEmail === 'string' ? input.confirmEmail.trim().toLowerCase() : ''
  if (!isUuid(id)) return respond(request, { error: 'Select a valid user.' }, 400)
  if (id === user.id) return respond(request, { error: 'You cannot delete your own account.' }, 400)

  const { data: target, error: targetError } = await admin
    .from('profiles')
    .select('id, full_name, email, role, active')
    .eq('id', id)
    .maybeSingle()
  if (targetError) {
    console.error('Could not load user to delete:', targetError.message)
    return respond(request, { error: 'Could not load the selected user.' }, 500)
  }
  if (!target) return respond(request, { error: 'The selected user does not exist.' }, 404)
  if (confirmEmail !== String(target.email).toLowerCase()) {
    return respond(request, { error: 'The email you typed does not match this user. Nothing was deleted.' }, 400)
  }

  if (target.role === 'manager' && target.active) {
    const { count, error: countError } = await admin
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'manager').eq('active', true).neq('id', id)
    if (countError) return respond(request, { error: 'Could not check the other managers.' }, 500)
    if (!count) return respond(request, { error: 'This is the only active manager and cannot be deleted.' }, 400)
  }

  // Deleting the sign-in record also removes the profile row (cascade). Their past requests,
  // payments and notes stay, with the name kept on each record (migration 017).
  const { error: deleteError } = await admin.auth.admin.deleteUser(id)
  if (deleteError) {
    console.error('Delete user failed:', deleteError.message)
    return respond(request, {
      error: `Could not delete this user: ${deleteError.message}. If it mentions a foreign key, run migration 017 first. You can still set the user to Inactive.`,
    }, 400)
  }

  const { error: auditError } = await admin.from('app_audit_log').insert({
    actor_id: user.id,
    actor_name: manager.full_name,
    action: 'DELETE',
    entity_table: 'profiles',
    entity_id: id,
    old_data: { full_name: target.full_name, email: target.email, role: target.role, active: target.active },
  })
  if (auditError) {
    console.error('User deleted but audit entry failed:', auditError.message)
    return respond(request, { message: 'User deleted. (The activity log entry could not be written.)' })
  }

  return respond(request, { message: 'User deleted.' })
})
