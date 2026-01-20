export default defineEventHandler((event) => {
  const needsSupabaseUrl = !process.env.SUPABASE_URL && !process.env.SUPABASE_ANON_KEY
  const needsSupabaseKey = !process.env.SUPABASE_KEY && !process.env.SUPABASE_ANON_KEY

  if (!needsSupabaseUrl && !needsSupabaseKey) {
    return
  }

  const platformEnv =
    (globalThis as any).__env__ ??
    (event.context as any)?._platform?.cloudflare?.env ??
    (event.context as any)?.cloudflare?.env

  if (!platformEnv) {
    return
  }

  const supabaseUrl = platformEnv.SUPABASE_URL
  const supabaseKey = platformEnv.SUPABASE_KEY ?? platformEnv.SUPABASE_ANON_KEY

  if (needsSupabaseUrl && typeof supabaseUrl === 'string' && supabaseUrl) {
    process.env.SUPABASE_URL = supabaseUrl
  }

  if (needsSupabaseKey && typeof supabaseKey === 'string' && supabaseKey) {
    process.env.SUPABASE_KEY = supabaseKey
    process.env.SUPABASE_ANON_KEY = supabaseKey
  }
})
