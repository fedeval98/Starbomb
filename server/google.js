export function isGoogleConfigured(env) {
  return Boolean(
    env.GOOGLE_CLIENT_ID &&
      String(env.GOOGLE_CLIENT_ID).trim() &&
      env.GOOGLE_CLIENT_SECRET &&
      String(env.GOOGLE_CLIENT_SECRET).trim(),
  )
}

export function getGoogleRedirectUri(request) {
  const url = new URL(request.url)
  return `${url.origin}/api/auth/google/callback`
}

export function buildGoogleAuthUrl(request, env, state) {
  const params = new URLSearchParams({
    client_id: String(env.GOOGLE_CLIENT_ID).trim(),
    redirect_uri: getGoogleRedirectUri(request),
    response_type: 'code',
    scope: 'openid profile email',
    state,
    prompt: 'select_account',
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export async function exchangeGoogleCode(request, env, code) {
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: String(env.GOOGLE_CLIENT_ID).trim(),
      client_secret: String(env.GOOGLE_CLIENT_SECRET).trim(),
      redirect_uri: getGoogleRedirectUri(request),
      grant_type: 'authorization_code',
    }),
  })

  if (!tokenRes.ok) {
    const errText = await tokenRes.text().catch(() => '')
    throw new Error(`Google token exchange falló (${tokenRes.status}): ${errText.slice(0, 160)}`)
  }

  const tokens = await tokenRes.json()
  if (!tokens.access_token) {
    throw new Error('Google no devolvió access_token.')
  }

  const profileRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })

  if (!profileRes.ok) {
    throw new Error(`No se pudo obtener el perfil de Google (${profileRes.status}).`)
  }

  const profile = await profileRes.json()
  if (!profile.sub || !profile.email) {
    throw new Error('Perfil de Google incompleto.')
  }

  return {
    sub: String(profile.sub),
    email: String(profile.email).trim().toLowerCase(),
    name: String(profile.name || profile.given_name || 'Aventurero').trim(),
    picture: String(profile.picture || '').trim(),
  }
}

export function isConfiguredAdminEmail(email, env) {
  if (!email || !env.ADMIN_EMAILS) return false
  const allowed = String(env.ADMIN_EMAILS)
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
  return allowed.includes(email.trim().toLowerCase())
}
