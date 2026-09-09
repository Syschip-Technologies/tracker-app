// Template: Cloudflare runtime env → process.env mapping for Nitro/Nuxt modules
// Copy to: ./server/middleware/00.cloudflare-env.ts
//
// Why:
// - On Cloudflare, your secrets are available as `event.context.cloudflare.env`.
// - Some libraries/modules read config from `process.env.*`.
// - This keeps runtime config consistent.

export default defineEventHandler((event) => {
  const needsSupabaseUrl = !process.env.SUPABASE_URL
  const needsSupabaseKey = !process.env.SUPABASE_KEY && !process.env.SUPABASE_ANON_KEY
  const needsSupabaseServiceKey = !process.env.SUPABASE_SERVICE_ROLE_KEY
  const needsAccountDataSecret = !process.env.ACCOUNT_DATA_OPERATIONS_SECRET
  const needsAccountDeletionHmacSecret = !process.env.ACCOUNT_DELETION_HMAC_SECRET
  const needsMediaUploadSecret = !process.env.MEDIA_UPLOAD_SESSION_SECRET
  const needsAccountExportsFlag = !process.env.NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED
  const needsAccountDeletionFlag = !process.env.NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED

  if (!needsSupabaseUrl && !needsSupabaseKey && !needsSupabaseServiceKey
    && !needsAccountDataSecret && !needsAccountDeletionHmacSecret && !needsMediaUploadSecret
    && !needsAccountExportsFlag && !needsAccountDeletionFlag) {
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
  const supabaseServiceRoleKey = platformEnv.SUPABASE_SERVICE_ROLE_KEY
  const accountDataOperationsSecret = platformEnv.ACCOUNT_DATA_OPERATIONS_SECRET
  const accountDeletionHmacSecret = platformEnv.ACCOUNT_DELETION_HMAC_SECRET
  const mediaUploadSessionSecret = platformEnv.MEDIA_UPLOAD_SESSION_SECRET
  const accountExportsFlag = platformEnv.NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED
  const accountDeletionFlag = platformEnv.NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED

  if (needsSupabaseUrl && typeof supabaseUrl === 'string' && supabaseUrl) {
    process.env.SUPABASE_URL = supabaseUrl
  }

  if (needsSupabaseKey && typeof supabaseKey === 'string' && supabaseKey) {
    process.env.SUPABASE_KEY = supabaseKey
    process.env.SUPABASE_ANON_KEY = supabaseKey
  }
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && typeof supabaseServiceRoleKey === 'string' && supabaseServiceRoleKey) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = supabaseServiceRoleKey
  }
  if (!process.env.ACCOUNT_DATA_OPERATIONS_SECRET && typeof accountDataOperationsSecret === 'string' && accountDataOperationsSecret) {
    process.env.ACCOUNT_DATA_OPERATIONS_SECRET = accountDataOperationsSecret
  }
  if (!process.env.ACCOUNT_DELETION_HMAC_SECRET && typeof accountDeletionHmacSecret === 'string' && accountDeletionHmacSecret) {
    process.env.ACCOUNT_DELETION_HMAC_SECRET = accountDeletionHmacSecret
  }
  if (needsMediaUploadSecret && typeof mediaUploadSessionSecret === 'string' && mediaUploadSessionSecret) {
    process.env.MEDIA_UPLOAD_SESSION_SECRET = mediaUploadSessionSecret
  }
  if (needsAccountExportsFlag && typeof accountExportsFlag === 'string' && accountExportsFlag) {
    process.env.NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED = accountExportsFlag
  }
  if (needsAccountDeletionFlag && typeof accountDeletionFlag === 'string' && accountDeletionFlag) {
    process.env.NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED = accountDeletionFlag
  }
})
