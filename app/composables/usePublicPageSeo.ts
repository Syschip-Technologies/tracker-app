import { siteUrl } from '~~/lib/marketing/site'

// Invariants: every indexable public page states its own title, description, share text and production
// canonical URL (no query, so tracked links collapse onto one page). Structured data is escaped so entry text
// can never close the script element.
export function usePublicPageSeo(input: {
  path: string
  title: string
  description: string
  ogTitle?: string
  ogType?: 'website' | 'article'
  jsonLd?: Record<string, unknown>[]
}) {
  const url = siteUrl(input.path)
  const ogTitle = input.ogTitle ?? input.title
  useSeoMeta({
    title: input.title,
    description: input.description,
    ogTitle,
    ogDescription: input.description,
    ogUrl: url,
    ogType: input.ogType ?? 'website',
    twitterTitle: ogTitle,
    twitterDescription: input.description
  })
  useHead({
    link: [{ rel: 'canonical', href: url }],
    script: (input.jsonLd ?? []).map(data => ({
      type: 'application/ld+json',
      innerHTML: JSON.stringify(data).replace(/</g, '\\u003c')
    }))
  })
}
