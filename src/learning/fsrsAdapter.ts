import {
  FSRS,
  Rating,
  createEmptyCard,
  generatorParameters,
  type Card,
  type Grade,
} from 'ts-fsrs'
import { db } from '../db/mandarinaDb'
import { parseCard } from '../db/seed'
import type { AttemptOutcome, Facet } from '../db/types'

const fsrs = new FSRS(generatorParameters({ enable_fuzz: false }))

export type OutcomeRating = AttemptOutcome

export function outcomeToRating(outcome: OutcomeRating): Grade {
  switch (outcome) {
    case 'success':
      return Rating.Good
    case 'hint':
      return Rating.Hard
    case 'fail':
      return Rating.Again
    case 'reveal':
      return Rating.Again
    default:
      return Rating.Good
  }
}

export function masteryFromCard(card: Card): number {
  // Heuristic 0–100 from stability + state for optional UI
  const s = Math.min(card.stability ?? 0, 30)
  const base = (s / 30) * 80
  const reps = Math.min(card.reps ?? 0, 10) * 2
  return Math.round(Math.min(100, base + reps))
}

export async function ensureFsrsCard(
  itemId: string,
  facet: Facet,
): Promise<{ id: string; card: Card }> {
  const id = `${itemId}:${facet}`
  const existing = await db.fsrsCards.get(id)
  if (existing) {
    return { id, card: parseCard(existing.fsrsState) }
  }
  const empty = createEmptyCard(new Date())
  await db.fsrsCards.put({
    id,
    itemId,
    facet,
    due: empty.due.toISOString(),
    fsrsState: JSON.stringify(empty),
    masteryHint: 0,
  })
  return { id, card: empty }
}

export async function rateFacet(
  itemId: string,
  facet: Facet,
  outcome: OutcomeRating,
  now = new Date(),
): Promise<{ due: Date; masteryHint: number }> {
  const { id, card } = await ensureFsrsCard(itemId, facet)
  const rating = outcomeToRating(outcome)
  const record = fsrs.next(card, now, rating)
  const next = record.card
  const masteryHint = masteryFromCard(next)
  await db.fsrsCards.put({
    id,
    itemId,
    facet,
    due: next.due.toISOString(),
    fsrsState: JSON.stringify(next),
    masteryHint,
  })
  return { due: next.due, masteryHint }
}

export async function countDueFacets(
  languageId: string,
  now = new Date(),
  skip?: (surface: string) => boolean,
): Promise<number> {
  const dues = await listDueFacets(languageId, Infinity, now, { skip })
  return dues.length
}

/** Words (not writing marks) due for review, one per word. */
export async function countDueWords(
  languageId: string,
  now = new Date(),
  skip?: (surface: string) => boolean,
): Promise<number> {
  return (await listDueFacets(languageId, Infinity, now, { wordsOnly: true, skip })).length
}

/** Writing facets that have been practiced and are due again. */
export async function countDueWritingFacets(
  languageId: string,
  now = new Date(),
): Promise<number> {
  const cards = await db.fsrsCards
    .where('due')
    .belowOrEqual(now.toISOString())
    .toArray()
  if (!cards.length) return 0
  const items = await db.items.where('languageId').equals(languageId).toArray()
  const ids = new Set(items.map((i) => i.id))
  let n = 0
  for (const c of cards) {
    if (c.facet !== 'writing' || !ids.has(c.itemId)) continue
    try {
      const card = parseCard(c.fsrsState)
      if ((card.reps ?? 0) > 0) n += 1
    } catch {
      /* skip broken card */
    }
  }
  return n
}

export interface DueFacetRow {
  itemId: string
  facet: Facet
  surface: string
  gloss: string
  reading?: string
  exampleSentence?: string
  source: string
}

const FACET_PRIORITY: Record<Facet, number> = {
  recognition: 0,
  listening: 1,
  production: 2,
  writing: 3,
  contextualUse: 4,
}

const REST_MS = 12 * 60 * 60 * 1000

/** Writing marks have their own review on the writing page. */
export function isWritingMarkItem(itemId: string): boolean {
  return itemId.startsWith('script:') || itemId.includes(':script:')
}

/** Reviewed facets that are due — unique by item, capped for soft comebacks. */
export async function listDueFacets(
  languageId: string,
  limit = 3,
  now = new Date(),
  opts: {
    wordsOnly?: boolean
    mostOverdueFirst?: boolean
    /** Leave out words the learner isn't practicing (the other speech level). */
    skip?: (surface: string) => boolean
  } = {},
): Promise<DueFacetRow[]> {
  const cards = await db.fsrsCards
    .where('due')
    .belowOrEqual(now.toISOString())
    .toArray()
  if (!cards.length) return []

  const items = await db.items.where('languageId').equals(languageId).toArray()
  const byId = new Map(items.map((i) => [i.id, i]))

  const reviewed = cards
    .map((c) => {
      try {
        const card = parseCard(c.fsrsState)
        if ((card.reps ?? 0) <= 0) return null
        const item = byId.get(c.itemId)
        if (!item) return null
        if (opts.skip?.(item.surface)) return null
        if (opts.wordsOnly && isWritingMarkItem(c.itemId)) return null
        return { row: c, card }
      } catch {
        return null
      }
    })
    .filter(Boolean) as { row: (typeof cards)[0]; card: Card }[]

  // A word reviewed in the last 12 hours waits: its other skills come back
  // tomorrow instead of right after, so one round clears each word once.
  if (opts.wordsOnly && reviewed.length) {
    const ids = [...new Set(reviewed.map((r) => r.row.itemId))]
    const siblings = await db.fsrsCards.where('itemId').anyOf(ids).toArray()
    const cutoff = now.getTime() - REST_MS
    const rested = new Set<string>()
    for (const c of siblings) {
      try {
        const last = parseCard(c.fsrsState).last_review
        if (last && last.getTime() > cutoff) rested.add(c.itemId)
      } catch {
        /* skip broken card */
      }
    }
    for (let i = reviewed.length - 1; i >= 0; i--) {
      if (rested.has(reviewed[i].row.itemId)) reviewed.splice(i, 1)
    }
  }

  reviewed.sort((a, b) => {
    if (opts.mostOverdueFirst) return a.row.due.localeCompare(b.row.due)
    const fa = FACET_PRIORITY[a.row.facet as Facet] ?? 9
    const fb = FACET_PRIORITY[b.row.facet as Facet] ?? 9
    if (fa !== fb) return fa - fb
    return a.row.due.localeCompare(b.row.due)
  })

  const seen = new Set<string>()
  const out: DueFacetRow[] = []
  for (const { row } of reviewed) {
    if (seen.has(row.itemId)) continue
    seen.add(row.itemId)
    const item = byId.get(row.itemId)!
    out.push({
      itemId: row.itemId,
      facet: row.facet as Facet,
      surface: item.surface,
      gloss: item.gloss,
      reading: item.reading,
      exampleSentence: item.exampleSentence,
      source: item.source,
    })
    if (out.length >= limit) break
  }
  return out
}

/** Dev helper: mark recognition facets reviewed + due now. */
export async function debugForceDue(
  languageId: string,
  limit = 3,
  now = new Date(),
): Promise<number> {
  const items = await db.items.where('languageId').equals(languageId).toArray()
  const itemIds = new Set(items.map((i) => i.id))
  const cards = await db.fsrsCards.toArray()
  const past = new Date(now.getTime() - 60 * 60 * 1000)
  let touched = 0
  for (const c of cards) {
    if (!itemIds.has(c.itemId)) continue
    if (c.facet !== 'recognition') continue
    const card = parseCard(c.fsrsState)
    card.reps = Math.max(card.reps ?? 0, 1)
    card.due = past
    await db.fsrsCards.put({
      ...c,
      due: past.toISOString(),
      fsrsState: JSON.stringify(card),
    })
    touched += 1
    if (touched >= limit) break
  }
  return touched
}

/**
 * When each practiced word next comes due, soonest first — one time per word.
 * Lets reminders and the app badge count due words without the app open.
 */
export async function listWordDueTimes(
  languageId: string,
  skip?: (surface: string) => boolean,
  cap = 500,
): Promise<string[]> {
  const items = await db.items.where('languageId').equals(languageId).toArray()
  const byId = new Map(items.map((i) => [i.id, i]))
  const cards = await db.fsrsCards.where('itemId').anyOf([...byId.keys()]).toArray()
  const soonest = new Map<string, string>()
  for (const c of cards) {
    if (isWritingMarkItem(c.itemId)) continue
    const item = byId.get(c.itemId)
    if (!item || skip?.(item.surface)) continue
    try {
      if ((parseCard(c.fsrsState).reps ?? 0) <= 0) continue
    } catch {
      continue
    }
    const prev = soonest.get(c.itemId)
    if (!prev || c.due < prev) soonest.set(c.itemId, c.due)
  }
  return [...soonest.values()].sort().slice(0, cap)
}
