import { defineEventHandler, setResponseHeader } from 'h3'
import { OURS } from '~~/lib/marketing/apps'
import { CONTENT_PAGES, HUB } from '~~/lib/marketing/pages'
import { SITE_NAME, SITE_SUMMARY, siteUrl } from '~~/lib/marketing/site'

// llms.txt (llmstxt.org): what All My Days is, in the facts an AI answer needs, with links to the pages that hold
// the detail. Prices and platforms come from the same code as the pages, so the two never disagree.
export default defineEventHandler((event) => {
  const link = (title: string, path: string, note: string) => `- [${title}](${siteUrl(path)}): ${note}`
  const byKind = (kind: 'ours' | 'others' | 'guide') => CONTENT_PAGES
    .filter(page => page.kind === kind)
    .map(page => link(page.label, page.path, page.description))
  const body = [
    `# ${SITE_NAME}`,
    '',
    `> ${SITE_SUMMARY}`,
    '',
    `- Price: one plan, Pro, ${OURS.price}, after a ${OURS.trial}. If you don't buy, nothing is charged or deleted; the archive stays viewable and exportable.`,
    `- Platforms: ${OURS.platforms}.`,
    '- Getting started: Life Setup drafts first chapters and memories from a few memories spoken or typed; each item is reviewed before it is added.',
    `- Storage on Pro: memories, journal entries and habits are unlimited; photos and video share ${OURS.media}. The trial has every Pro feature with ${OURS.trialMedia} for photos and video.`,
    '- Privacy: private to your account and encrypted in transit, but not end-to-end encrypted. Data is never sold, never used for ads and never used to train AI models.',
    '- Export: everything in one ZIP (data as JSON, the journal as Markdown, original photos and videos). There is no import from other journal apps yet.',
    '',
    '## Main pages',
    link('Home', '/', 'what All My Days is and how it works'),
    link('Pricing', '/pricing', 'the plan, prices in local currencies and how the free trial works'),
    link('Compare journal apps', HUB.path, HUB.description),
    '',
    '## All My Days compared',
    ...byKind('ours'),
    '',
    '## Other journal apps compared',
    ...byKind('others'),
    '',
    '## Guides',
    ...byKind('guide'),
    '',
    '## Optional',
    link('Privacy Policy', '/privacy', 'what is collected, why, and the service providers involved'),
    link('Terms of Service', '/terms', 'the terms of use'),
    ''
  ].join('\n')
  setResponseHeader(event, 'content-type', 'text/plain; charset=utf-8')
  setResponseHeader(event, 'cache-control', 'public, max-age=3600')
  return body
})
