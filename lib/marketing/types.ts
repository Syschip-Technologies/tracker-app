import type { PublicPage } from '../domain/publicFunnel'
import type { Source } from './apps'
import type { BrandId } from './brands'

/** Text with optional inline links written as [label](href): internal paths or https sources, and **bold**. */
export type Rich = string

export type ContentBlock =
  | { p: Rich }
  | { list: Rich[] }
  | { steps: { title: string, text: Rich }[] }

export type ContentSection = { id: string, title: string, blocks: ContentBlock[] }

/**
 * One comparison table, built to be scanned (owner, 2026-11-30; 2026-12-02): rows are the reader's questions, and
 * every cell is a short answer of a few words (tests cap the length); a cell that opens with Yes, No, Not yet or None
 * listed gets a mark. A column that names an app carries that app's icon (lib/marketing/brands.ts). The table has no
 * notes and the page lists no sources (owner, 2026-12-02): one line under it says when the details were gathered,
 * so any qualifier a reader needs fits in its cell, a section or an answer. On our own comparisons All My Days is
 * the first column, marked as ours. It follows the opening unless `after` names a section.
 */
export type ContentTable = {
  after?: string
  caption: string
  columns: string[]
  /** The column that is All My Days (our own comparisons). */
  ours?: number
  /**
   * `only`: the column of the one app that has this row's feature (owner, 2026-12-03); the row is highlighted and
   * names that app.
   */
  rows: { label: string, cells: Rich[], only?: number }[]
}

/**
 * A worked example in steps: what someone does and what they get (a first chapter, a filled-in timeline). It sits
 * at the top of the page body ('opening'), after the table ('table') or after the named section.
 */
export type ContentExample = { after: 'opening' | 'table' | string, title: string, intro?: Rich, steps: { kicker: string, title: string, text: Rich }[] }

/**
 * A comparison or guide page.
 * - `ours` compares All My Days with one app: the opening answers with what All My Days does, beside the trial,
 *   then the table puts All My Days first, in rows for what a reader choosing a journal looks for, the features
 *   only one app has highlighted, and "Where All My Days is stronger" shows the product. No encryption, export or
 *   import rows (owner, 2026-12-02 and 2026-12-03); no end-to-end encryption is answered in the FAQ.
 * - `others` compares other apps: the answer and verdict first; All My Days appears only in the labelled panel.
 * - `guide` teaches a method and places the panel where the reader would otherwise start by hand.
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
  /**
   * Two apps face to face: the opening is split between their colours, with both names and a VS between them as
   * the title. All My Days comes first on our own comparisons.
   */
  matchup?: [BrandId, BrandId]
  /** The one app a page without a matchup is about (alternatives, pricing): its colour lights the opening. */
  brand?: BrandId
  /** Every app whose details the page gives, when its table doesn't name them in its columns (the line under it). */
  covers?: BrandId[]
  /** The title of a page without a matchup, and the line under it. */
  title?: string
  accent?: string
  /** The opening answer, written to stand alone when quoted. */
  answer: Rich[]
  /**
   * On `ours` pages, "Where All My Days is stronger": two short paragraphs beside the product, after the table.
   * Each names something All My Days does that the other app doesn't.
   */
  strengths?: Rich[]
  /** On `others` pages, the quick verdict that follows the opening. */
  verdict?: { title: string, picks: { name: string, points: Rich[] }[] }
  table?: ContentTable
  example?: ContentExample
  sections: ContentSection[]
  /**
   * The All My Days panel ('others' and 'guide' pages), after the table or the named section. On pages about other
   * apps it is the page's one product pitch; they have no closing call to action.
   */
  panel?: {
    after: 'table' | string
    title: string
    text: Rich
    /** The trade-offs a reader of this page would weigh, shown beside the trial (no end-to-end encryption, no import). */
    caveat?: string
    links?: { label: string, to: string }[]
  }
  /** The product, shown with the landing's My Story capture (STORY_SCREENSHOT) after the named section. */
  figure?: { after: string, caption: string }
  /** A secondary invitation by email to support (for example interest in a Day One import), one line at the end of the named section. */
  invite?: { after: string, text: Rich, subject: string, label: string }
  faqs: { q: string, a: Rich }[]
  /** Where each claim about another app was read, for checking them; not shown on the page (owner, 2026-12-02). */
  sources: Source[]
  reviewed: string
  related: PublicPage[]
  /** The closing call to action ('ours' and 'guide' pages). */
  closing?: { title: string, accent: string }
}
