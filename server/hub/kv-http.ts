import { createStorage } from 'unstorage'
import driver from 'unstorage/drivers/cloudflare-kv-http'

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID
const apiToken = process.env.CLOUDFLARE_API_TOKEN
// Default to preview namespace from `wrangler.staging.jsonc` for local dev.
const namespaceId = process.env.CLOUDFLARE_KV_NAMESPACE_ID || '00000000000000000000000000000026'

if (!accountId || !apiToken || !namespaceId) {
  throw new Error(
    'Missing Cloudflare KV HTTP env vars. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and CLOUDFLARE_KV_NAMESPACE_ID.'
  )
}

export const kv = createStorage({
  driver: driver({
    accountId,
    apiToken,
    namespaceId,
  }),
})

