import { drizzle } from 'drizzle-orm/sqlite-proxy';
import * as schema from './schema';

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || process.env.NUXT_HUB_CLOUDFLARE_ACCOUNT_ID;
const databaseId = process.env.CLOUDFLARE_DATABASE_ID || process.env.NUXT_HUB_CLOUDFLARE_DATABASE_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN || process.env.NUXT_HUB_CLOUDFLARE_API_TOKEN;

if (!accountId || !databaseId || !apiToken) {
  throw new Error(
    'Missing Cloudflare D1 HTTP env vars. Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, and CLOUDFLARE_DATABASE_ID.'
  );
}

const endpoint = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/raw`;

async function d1HttpDriver(sql: string, params: unknown[], method: string) {
  if (method === 'values') method = 'all';

  const { errors, success, result } = await $fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json'
    },
    async onResponseError({ request, response, options }) {
      console.error('D1 HTTP Error:', request, options.body, response.status, response._data);
    },
    body: { sql, params }
  });

  if (errors?.length > 0 || !success) {
    throw new Error(`D1 HTTP error: ${JSON.stringify({ errors, success, result })}`);
  }

  const queryResult = result?.[0];
  if (!queryResult?.success) {
    throw new Error(`D1 HTTP error: ${JSON.stringify({ errors, success, result })}`);
  }

  const rows = queryResult.results?.rows || [];

  if (method === 'get') {
    if (rows.length === 0) {
      return { rows: [] };
    }
    return { rows: rows[0] };
  }

  return { rows };
}

const db = drizzle(d1HttpDriver, { schema });

export { db, schema };
