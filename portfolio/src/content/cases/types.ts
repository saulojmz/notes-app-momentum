import type { ReactNode } from 'react'

export type CaseImage = {
  src: string
  alt: string
  /** Pixel size of the file. */
  width: number
  height: number
}

/**
 * One piece of a case-study story. Blocks are spaced automatically by type;
 * use `blankBefore` / `blankAfter` / `spacer` (counted in lines) for anything extra.
 */
export type CaseBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string; blankBefore?: number }
  /** `text` takes inline <strong>, <em> and <br />. */
  | { type: 'paragraph'; text: ReactNode; blankBefore?: number; blankAfter?: number }
  /** Exports are 2x, so an image shows at half its pixel width, or `maxWidth` when given, and never wider than the column. */
  | ({ type: 'image'; maxWidth?: number } & CaseImage)
  /** Silent autoplaying loop, always as wide as the column. */
  | { type: 'video'; src: string; label: string; width: number; height: number }
  | { type: 'list'; items: { lead: string; text: string }[] }
  | { type: 'spacer'; lines?: number; size?: 'body' | 'h2' }

/** Title, color, cover, summary, year and category come from the project with the same slug in projects.ts. */
export type CaseStudy = {
  slug: string
  /** Browser tab title. */
  pageTitle: string
  coverAlt: string
  problem: string
  solution: string
  timeframe: string
  tools: string
  body: CaseBlock[]
  /** Full-height images after the story, numbered 01, 02, ... */
  gallery?: CaseImage[]
}
