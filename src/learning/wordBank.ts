import { getPhraseUnit, type StashedPhrase } from '../data/fixtures'
import type { LanguageId } from '../data/languages'
import type { Register } from '../data/register'
import { writingSetsFor } from '../data/writingCharts'
import { db } from '../db/mandarinaDb'
import { parseCard } from '../db/seed'
import { entrySentences, loadJournalEntries } from './journal'
import { loadLessonPath } from './journeyPack'
import { loadLyricsPack } from './lyricsPack'
import { splitAnnotatedLine } from './readingAid'
import { loadSaidSentences } from './saidSentences'
import { loadClearedSets } from './writingProgress'

/**
 * Every word the learner has met or picked, from every feature, in one place.
 * - want: they chose it (stash, look-up, a song, a listen) but have not practiced it
 * - learning: practiced, not yet recalled well after a gap
 * - known: recalled well after a gap
 * - slipping: missed recently
 */
export type WordState = 'want' | 'learning' | 'known' | 'slipping'
export type WordSource = 'lesson' | 'stash' | 'lookup' | 'song' | 'listening'

export interface BankWord {
  surface: string
  gloss?: string
  reading?: string
  state: WordState
  sources: WordSource[]
  /** Song or listen title the word came from. */
  from?: string
  /** For a slipping word: the skill it was missed on (recognition, listening, ...). */
  missed?: string
}

export interface WordBank {
  words: BankWord[]
  /** Latest sentences from the journal: what the learner wants to talk about. */
  journal: string[]
  /** Sentences the learner produced in Say It. */
  said: string[]
  songs: string[]
  listening: string[]
  /** Writing sets cleared, by title. */
  writingSets: string[]
}

/** Recalled after at least this many days of memory counts as known. */
export const KNOWN_STABILITY_DAYS = 7

export interface Memory {
  reps: number
  stability: number
}

export interface WordBankInput {
  lessonWords: { surface: string; gloss: string; reading?: string }[]
  stash: StashedPhrase[]
  listeningTitles: Map<string, string>
  song?: { title: string; words: { surface: string; gloss: string; reading?: string }[] }
  listens: { title: string; listenFor: string[] }[]
  /** Review memory per surface key. */
  memory: Map<string, Memory>
  /** Surface key -> the skill of the latest miss, when the latest try was a miss. */
  slipping: Map<string, string>
  journal: string[]
  said: string[]
  writingSets: string[]
}

export function surfaceKey(surface: string): string {
  return surface.trim().replace(/[\s。．.!?？！,，、]+$/g, '').replace(/\s+/g, ' ').toLowerCase()
}

function stateFor(key: string, input: WordBankInput): WordState {
  if (input.slipping.has(key)) return 'slipping'
  const memory = input.memory.get(key)
  if (!memory || memory.reps <= 0) return 'want'
  return memory.stability >= KNOWN_STABILITY_DAYS && memory.reps >= 2 ? 'known' : 'learning'
}

/** Pure merge, so it can be tested without a database. */
export function buildWordBank(input: WordBankInput): WordBank {
  const byKey = new Map<string, BankWord>()
  const add = (
    word: { surface: string; gloss?: string; reading?: string },
    source: WordSource,
    from?: string,
  ) => {
    const key = surfaceKey(word.surface)
    if (!key) return
    const existing = byKey.get(key)
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source)
      existing.gloss ??= word.gloss
      existing.reading ??= word.reading
      existing.from ??= from
      return
    }
    const state = stateFor(key, input)
    byKey.set(key, {
      surface: word.surface.trim(),
      gloss: word.gloss,
      reading: word.reading,
      state,
      sources: [source],
      from,
      ...(state === 'slipping' ? { missed: input.slipping.get(key) } : {}),
    })
  }

  for (const word of input.lessonWords) add(word, 'lesson')
  for (const row of input.stash) {
    const listen = row.sourceId ? input.listeningTitles.get(row.sourceId) : undefined
    add(row, listen ? 'listening' : row.source === 'lookup' ? 'lookup' : 'stash', listen)
  }
  if (input.song) for (const word of input.song.words) add(word, 'song', input.song.title)
  for (const listen of input.listens) {
    for (const raw of listen.listenFor) {
      const { text, reading } = splitAnnotatedLine(raw)
      add({ surface: text, reading }, 'listening', listen.title)
    }
  }

  return {
    words: [...byKey.values()],
    journal: input.journal,
    said: input.said,
    songs: input.song?.title ? [input.song.title] : [],
    listening: input.listens.map((l) => l.title),
    writingSets: input.writingSets,
  }
}

const FAIL = new Set(['fail', 'hint', 'reveal'])

/** Read every feature's words for one language. */
export async function loadWordBank(
  languageId: LanguageId,
  stash: StashedPhrase[],
  firstLessonDone: boolean,
  register: Register = 'polite',
): Promise<WordBank> {
  const [path, lyrics, listens, entries, said, cleared, items, cards, attempts] = await Promise.all([
    loadLessonPath(languageId, register),
    loadLyricsPack(languageId),
    db.listeningSources.where('languageId').equals(languageId).toArray(),
    loadJournalEntries(languageId),
    loadSaidSentences(languageId),
    loadClearedSets(languageId),
    db.items.where('languageId').equals(languageId).toArray(),
    db.fsrsCards.toArray(),
    db.attempts.orderBy('createdAt').reverse().limit(200).toArray(),
  ])

  const seed = getPhraseUnit(languageId, register)
  const finished = path.units.filter((u) => path.cleared.includes(u.id))
  const lessonWords = [
    ...(seed && firstLessonDone ? seed.items : []),
    ...finished.flatMap((u) => [
      { surface: u.ask, gloss: u.askGloss, reading: u.reading },
      ...(u.partner ? [u.partner] : []),
    ]),
  ]

  // Review memory, merged per surface across facets and duplicate items.
  const surfaceOf = new Map(items.map((item) => [item.id, surfaceKey(item.surface)]))
  const memory = new Map<string, Memory>()
  for (const row of cards) {
    const key = surfaceOf.get(row.itemId)
    if (!key) continue
    try {
      const card = parseCard(row.fsrsState)
      const prev = memory.get(key) ?? { reps: 0, stability: 0 }
      memory.set(key, {
        reps: prev.reps + (card.reps ?? 0),
        stability: Math.max(prev.stability, card.stability ?? 0),
      })
    } catch {
      /* skip a broken card */
    }
  }

  // Missed lately, unless the latest try at it was a success.
  const slipping = new Map<string, string>()
  const settled = new Set<string>()
  for (const attempt of attempts) {
    const key = attempt.itemId ? surfaceOf.get(attempt.itemId) : undefined
    if (!key || settled.has(key)) continue
    settled.add(key)
    if (FAIL.has(attempt.outcome)) slipping.set(key, attempt.facet ?? 'recognition')
  }

  // Lesson words with review history count too, even from a lesson not finished yet.
  const practiced = items
    .filter((item) => !item.id.includes(':user:'))
    .filter((item) => (memory.get(surfaceKey(item.surface))?.reps ?? 0) > 0)
    .map((item) => ({ surface: item.surface, gloss: item.gloss, reading: item.reading }))

  const journal = entries
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)
    .flatMap((entry) => entrySentences(entry.body))
    .slice(0, 6)

  const sets = writingSetsFor(languageId)
  return buildWordBank({
    lessonWords: [...lessonWords, ...practiced],
    stash,
    listeningTitles: new Map(listens.map((l) => [l.id, l.title])),
    song: lyrics ? { title: lyrics.title, words: lyrics.words } : undefined,
    listens: listens.map((l) => ({ title: l.title, listenFor: l.listenFor ?? [] })),
    memory,
    slipping,
    journal,
    said: said.slice(-8),
    writingSets: sets.filter((set) => cleared.includes(set.id)).map((set) => set.title),
  })
}
