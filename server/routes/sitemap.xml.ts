import { defineEventHandler, setResponseHeader } from 'h3'
import { INDEXABLE_PAGES } from '~~/lib/marketing/pages'
import { siteUrl } from '~~/lib/marketing/site'

// The sitemap: every indexable public page (lib/marketing/pages.ts), always at production URLs. Previews serve it
// too but are disallowed in robots.txt and marked noindex, so nothing here is crawled from them.
const escapeXml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export default defineEventHandler((event) => {
  const urls = INDEXABLE_PAGES.map(page => [
    '  <url>',
    `    <loc>${escapeXml(siteUrl(page.path))}</loc>`,
    ...(page.lastmod ? [`    <lastmod>${page.lastmod}</lastmod>`] : []),
    '  </url>'
  ].join('\n'))
  setResponseHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=3600')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
})
