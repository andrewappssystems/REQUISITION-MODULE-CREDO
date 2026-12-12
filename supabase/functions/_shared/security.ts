// Shared by create-user, update-user and delete-user
const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',').map(origin => origin.trim()).filter(Boolean)

export function respond(request: Request, body: Record<string, string>, status = 200) {
  const origin = request.headers.get('Origin')
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  }
  if (origin) {
    if (!allowedOrigins.includes(origin)) {
      return new Response(JSON.stringify({ error: 'This website is not allowed to call this function.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json', 'Vary': 'Origin' },
      })
    }
    headers['Access-Control-Allow-Origin'] = origin
  }
  return new Response(JSON.stringify(body), { status, headers })
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
