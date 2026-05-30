function requireEnv(name: string, value: string | undefined) {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

export function getSupabaseUrl() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  return requireEnv('NEXT_PUBLIC_SUPABASE_URL', supabaseUrl)
}

export function getSupabasePublishableKey() {
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  return requireEnv(
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or fallback NEXT_PUBLIC_SUPABASE_ANON_KEY)',
    publishableKey
  )
}

export function getSupabaseServiceRoleKey() {
  if (typeof window !== 'undefined') {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY can only be used on the server.')
  }

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  return requireEnv('SUPABASE_SERVICE_ROLE_KEY', serviceRoleKey)
}
