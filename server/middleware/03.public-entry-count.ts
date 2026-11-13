import { analyticsPolicyFromRuntime } from '~~/lib/domain/analyticsTransport'
import {
  classifyPublicSource, currentPageVersion, isLikelyAutomatedRequest, PUBLIC_ENTRY_PAGES,
  type PublicEntry, type PublicPage
} from '~~/lib/domain/publicFunnel'
import { recordPublicEntry } from '~~/server/db/repositories/publicFunnel'

// Counts external-entry document requests to public pages in daily totals (lib/domain/publicFunnel.ts) and
// hands the classified entry to the page render (event.context.publicEntry), so its signup links carry it.
// Headers are read for this request only; nothing about the visitor is stored. Counting never blocks the page.
export default defineEventHandler((event) => {
  if (event.method !== 'GET') return
  const url = getRequestURL(event)
  const page = (PUBLIC_ENTRY_PAGES as Record<string, PublicPage>)[url.pathname]
  if (!page) return

  const dest = getHeader(event, 'sec-fetch-dest')
  const isDocument = dest ? dest === 'document' : String(getHeader(event, 'accept') || '').includes('text/html')
  if (!isDocument) return
  const automated = isLikelyAutomatedRequest({
    userAgent: getHeader(event, 'user-agent'),
    purpose: getHeader(event, 'sec-purpose') || getHeader(event, 'purpose')
  })

  const config = useRuntimeConfig(event)
  const source = classifyPublicSource({
    utmSource: url.searchParams.get('utm_source'),
    utmMedium: url.searchParams.get('utm_medium'),
    utmCampaign: url.searchParams.get('utm_campaign'),
    referrer: getHeader(event, 'referer'),
    ownHost: url.hostname
  }, analyticsPolicyFromRuntime(config), config.public.analytics?.referrerMap)
  if (!source) return // a reload or same-site hop: the entry already happened

  const entry: PublicEntry = { page, version: currentPageVersion(page), ...source }
  event.context.publicEntry = entry
  if (automated) return
  event.waitUntil(recordPublicEntry(entry).catch((error) => {
    // A visible signal, so a broken counter is not mistaken for zero traffic.
    console.error('[public-funnel] entry_count_failed', String((error as Error)?.message ?? error).slice(0, 200))
  }))
})
