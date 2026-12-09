import type { PublicPage } from '../domain/publicFunnel'
import type { Source } from './apps'
import type { BrandId } from './brands'

/** Text with optional inline links written as [label](href): internal paths or https sources, and **bold**. */
export type Rich = string

export type ContentBlock =
  | { p: Rich }
  | { list: Rich[] }
  | { steps: { title: string, text: Rich }[] }
  /** Short lines with a green tick each (owner, 2026-12-03: scannable, as "Where All My Days is stronger"). */
  | { ticks: Rich[] }
  /** Short prompts as chips, read at a glance, under a small label of their own. */
  | { chips: string[], label?: string }

export type ContentSection = { id: string, title: string, blocks: ContentBlock[] }

/**
 * One answer in a table (owner, 2026-12-03: ticks, not prose). A `mark` answers yes (green tick), partly (yellow
 * dash: only part of it, or only on a paid plan) or no (grey cross); a cross is a plain no, never hedged as "not listed". Words beside a mark are few and only where they sell or decide
 * (more for All My Days, sparse for other apps). Facts that aren't yes or no (devices, price) are a short `title` with
 * an optional line below it (`sub`); where an app runs is a pill per platform (`pills`). Prices lead with the paid
 * plan, a free plan in the line below (owner, 2026-12-03). Tests cap the lengths.
 */
export type TableCell = {
  title?: Rich
  sub?: Rich
  mark?: 'yes' | 'partly' | 'no'
  pills?: string[]
  /** An answer that names an app (an alternatives table's pick) shows that app's icon before its name. */
  app?: BrandId
}

/**
 * One comparison table, built to be scanned (owner, 2026-11-30; 2026-12-02; 2026-12-03): rows are the reader's
 * questions and every cell a short answer (TableCell). A column that names an app carries that app's icon
 * (lib/marketing/brands.ts). The table has no notes and the page lists no sources (owner, 2026-12-02): one line under
 * it says when the details were gathered, so any qualifier a reader needs fits in its cell, a section or an answer.
 * On our own comparisons All My Days is the first column, marked as ours, and the last row offers the trial beside a
 * link to the other app's own site. It follows the opening unless `after` names a section.
 */
export type ContentTable = {
  after?: string
  caption: string
  columns: string[]
  /**
   * The column that is All My Days: our own comparisons, and alternatives pages that list us beside the other apps
   * (owner, 2026-12-03). A table with our column has no encryption, export or import-only rows beyond what decides it.
   */
  ours?: number
  /**
   * `only`: the column of the one app that has this row's feature (owner, 2026-12-03); the row's name says so in a
   * small green line, and the row itself isn't banded. `ours`: the row recommends All My Days (an alternatives table
   * by reason); it is labelled as ours.
   */
  rows: { label: string, cells: TableCell[], only?: number, ours?: boolean }[]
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
 *   only one app has marked, and "Where All My Days is stronger" lists what it adds. No encryption, export or
 *   import rows (owner, 2026-12-02 and 2026-12-03); no end-to-end encryption is answered in the FAQ.
 * - `others` compares other apps: the answer and verdict first; All My Days appears in the labelled panel and, on the
 *   alternatives pages, in the table as one labelled option (owner, 2026-12-03), never in the other copy.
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
  /** On guides, the opening's trial button, named for what the reader came to do ("Make my timeline free"). */
  action?: string
  /** The opening answer, written to stand alone when quoted. */
  answer: Rich[]
  /**
   * On `ours` pages, "Where All My Days is stronger": a few ticked lines beside the product, after the table (owner,
   * 2026-12-03: no text blocks). Each names something All My Days does that the other app doesn't.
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
    /** Three ticked lines of a few words (comparison pages, owner 2026-12-03: scannable), or one short `text` (guides). */
    points?: Rich[]
    text?: Rich
    /** Our own comparisons to read next (`ours` pages), shown as small "vs <app>" links under the trial. */
    compare?: PublicPage[]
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
