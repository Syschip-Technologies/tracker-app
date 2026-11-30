import type { PublicPage } from '../domain/publicFunnel'
import type { Source } from './apps'

/** Text with optional inline links written as [label](href): internal paths or https sources, and **bold**. */
export type Rich = string

export type ContentBlock =
  | { p: Rich }
  | { list: Rich[] }
  | { steps: { title: string, text: Rich }[] }

export type ContentSection = { id: string, title: string, blocks: ContentBlock[] }

/**
 * One comparison table, built to be scanned (owner, 2026-11-30). Rows are the reader's questions; every cell is a
 * short answer of a few words (tests cap the length), and a cell that opens with Yes, No or Not yet gets a mark.
 * Detail goes in the sections and sources, never in a cell. A dash means the app's own pages don't list it. On our
 * own comparisons All My Days is the first column, marked as ours. It follows the opening unless `after` names a
 * section.
 */
export type ContentTable = {
  after?: string
  caption: string
  columns: string[]
  /** The column that is All My Days (our own comparisons). */
  ours?: number
  rows: { label: string, cells: Rich[] }[]
  note?: Rich
}

/**
 * A worked example in steps: what someone does and what they get (a first chapter, a filled-in timeline). It sits
 * at the top of the page body ('opening'), after the table ('table') or after the named section.
 */
export type ContentExample = { after: 'opening' | 'table' | string, title: string, intro?: Rich, steps: { kicker: string, title: string, text: Rich }[] }

/**
 * A comparison or guide page.
 * - `ours` compares All My Days with one app: the opening answers with what All My Days does, beside the trial and
 *   the product, then the table puts All My Days first. Each material trade-off sits where it affects the choice.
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
  kicker: string
  title: string
  accent: string
  /** The opening answer, written to stand alone when quoted. */
  answer: Rich[]
  /** On `ours` pages, the caption of the product capture beside the opening. */
  heroCaption?: string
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
  sources: Source[]
  reviewed: string
  related: PublicPage[]
  /** The closing call to action ('ours' and 'guide' pages). */
  closing?: { title: string, accent: string }
}
