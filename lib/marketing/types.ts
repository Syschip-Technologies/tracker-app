import type { PublicPage } from '../domain/publicFunnel'
import type { Source } from './apps'

/** Text with optional inline links written as [label](href): internal paths or https sources. */
export type Rich = string

export type ContentBlock =
  | { p: Rich }
  | { list: Rich[] }
  | { steps: { title: string, text: Rich }[] }

export type ContentSection = { id: string, title: string, blocks: ContentBlock[] }

/**
 * One comparison table. The first column is the row label; a dash means the app's own pages don't list it.
 * It follows the verdict unless `after` names a section.
 */
export type ContentTable = {
  after?: string
  caption: string
  columns: string[]
  rows: { label: string, cells: Rich[] }[]
  note?: Rich
}

/**
 * A comparison or guide page. `ours` pages compare All My Days with one app and carry a trial CTA after the
 * verdict; `others` pages compare other apps and offer All My Days only in a separate panel; `guide` pages
 * teach a method and place the panel where the method meets the product.
 */
export type ContentPage = {
  id: PublicPage
  path: string
  kind: 'ours' | 'others' | 'guide'
  /** Short name in the hub and in related links. */
  label: string
  /** One line for the hub: who the page helps. */
  summary: string
  seoTitle: string
  description: string
  kicker: string
  title: string
  accent: string
  /** The opening answer, written to stand alone when quoted. */
  answer: Rich[]
  verdict?: { title: string, picks: { name: string, points: Rich[] }[] }
  table?: ContentTable
  sections: ContentSection[]
  /** The All My Days panel ('others' and 'guide' pages), shown after the verdict or after the named section. */
  panel?: { after: 'verdict' | string, title: string, text: Rich, links?: { label: string, to: string }[] }
  /** The product, shown with the landing's My Story capture (STORY_SCREENSHOT) after the named section. */
  figure?: { after: string, caption: string }
  /** A secondary, clearly labelled invitation by email to support (for example interest in a Day One import). */
  invite?: { title: string, text: Rich, subject: string, label: string }
  faqs: { q: string, a: Rich }[]
  sources: Source[]
  reviewed: string
  related: PublicPage[]
  closing: { title: string, accent: string }
}
