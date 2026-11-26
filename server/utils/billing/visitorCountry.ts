import { getHeader, type H3Event } from 'h3';

/** The connection's country from Cloudflare: the `cf-ipcountry` header, else the Worker request's
 * `cf.country`. Empty when neither is present (local development). */
export function connectionCountryRaw(event: H3Event) {
  const header = String(getHeader(event, 'cf-ipcountry') || '').trim();
  if (header) return header;
  const platform = (event.context as { _platform?: { cloudflare?: { request?: Request & { cf?: { country?: unknown } } } } })._platform;
  const country = platform?.cloudflare?.request?.cf?.country;
  return typeof country === 'string' ? country.trim() : '';
}

export function requestCountry(event: H3Event) {
  const country = connectionCountryRaw(event).toUpperCase();
  return /^[A-Z]{2}$/.test(country) && country !== 'XX' && country !== 'T1' ? country : null;
}
