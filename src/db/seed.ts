import { createEmptyCard, type Card } from 'ts-fsrs'
import { PHRASE_UNITS, SCRIPT_SESSION_STEPS, buildAbilities, type Ability } from '../data/fixtures'
import { LANGUAGES, SCRIPT_GLYPHS, type LanguageId } from '../data/languages'
import { CASUAL_VARIANTS, registerOnlyItems } from '../data/register'
import { db } from './mandarinaDb'
import type { DbFsrsCard, DbItem, Facet } from './types'
import { loadClearedSets } from '../learning/writingProgress'

const FACETS: Facet[] = [
  'recognition',
  'listening',
  'production',
  'writing',
  'contextualUse',
]

function cardRow(itemId: string, facet: Facet): DbFsrsCard {
  const empty = createEmptyCard(new Date())
  return {
    id: `${itemId}:${facet}`,
    itemId,
    facet,
    due: empty.due.toISOString(),
    fsrsState: JSON.stringify(empty),
    masteryHint: 0,
  }
}

/** Keep shipped phrase rows in sync when a language gains a first lesson. */
async function upsertPhraseItems(): Promise<void> {
  const items: DbItem[] = []
  const cards: DbFsrsCard[] = []
  for (const lang of LANGUAGES) {
    const languageId = lang.id as LanguageId
    const unit = PHRASE_UNITS[languageId]
    const polite = new Set(unit.items.map((it) => it.id))
    // Casual-only pieces (する, 해, aku) get rows too, so reviews can find them.
    const rows = [
      ...unit.items.map((it) => ({ it, sentence: unit.targetSentence })),
      ...registerOnlyItems(languageId)
        .filter((it) => !polite.has(it.id))
        .map((it) => ({
          it,
          sentence: CASUAL_VARIANTS[languageId]?.targetSentence ?? unit.targetSentence,
        })),
    ]
    for (const { it, sentence } of rows) {
      const id = `${lang.id}:phrase:${it.id}`
      items.push({
        id,
        languageId: lang.id,
        unitId: unit.id,
        surface: it.surface,
        reading: it.reading,
        gloss: it.gloss,
        type: 'word',
        source: 'seed',
        exampleSentence: sentence,
        abilityId: unit.abilityId,
      })
      const existing = await db.fsrsCards.get(`${id}:recognition`)
      if (!existing) {
        for (const facet of FACETS) cards.push(cardRow(id, facet))
      }
    }
  }
  await db.transaction('rw', db.items, db.fsrsCards, async () => {
    await db.items.bulkPut(items)
    if (cards.length) await db.fsrsCards.bulkPut(cards)
  })
}

export async function ensureSeeded(): Promise<void> {
  const flag = await db.settings.get('seeded-v1')
  if (flag?.value === '1') {
    await upsertPhraseItems()
    return
  }

  const items: DbItem[] = []
  const cards: DbFsrsCard[] = []

  for (const lang of LANGUAGES) {
    const unit = PHRASE_UNITS[lang.id as LanguageId]
    if (unit) {
      for (const it of unit.items) {
        const id = `${lang.id}:phrase:${it.id}`
        items.push({
          id,
          languageId: lang.id,
          unitId: unit.id,
          surface: it.surface,
          reading: it.reading,
          gloss: it.gloss,
          type: 'word',
          source: 'seed',
          exampleSentence: unit.targetSentence,
          abilityId: unit.abilityId,
        })
        for (const facet of FACETS) cards.push(cardRow(id, facet))
      }
    }

    for (const g of SCRIPT_GLYPHS[lang.id as LanguageId] ?? []) {
      const id = `${lang.id}:script:${g.id}`
      items.push({
        id,
        languageId: lang.id,
        surface: g.glyph,
        reading: g.reading,
        gloss: g.hint,
        type: 'sound',
        source: 'seed',
        abilityId: 'script-basics',
      })
      for (const facet of ['recognition', 'listening', 'writing'] as Facet[]) {
        cards.push(cardRow(id, facet))
      }
    }
  }

  // Touch SCRIPT_SESSION_STEPS so tree-shaking keeps labels available for UI
  void SCRIPT_SESSION_STEPS.length

  await db.transaction('rw', db.items, db.fsrsCards, db.settings, async () => {
    await db.items.bulkPut(items)
    await db.fsrsCards.bulkPut(cards)
    await db.settings.put({ key: 'seeded-v1', value: '1' })
  })
  // First run: add the rows only the casual lesson uses.
  await upsertPhraseItems()
}

export async function syncAbilitiesForProfile(
  languageId: LanguageId,
  scriptFamiliarity: string,
): Promise<void> {
  const built = buildAbilities(
    languageId,
    scriptFamiliarity as 'new' | 'some' | 'comfortable',
  )
  const existing = await db.abilities
    .where('languageId')
    .equals(languageId)
    .toArray()
  const byId = new Map(existing.map((r) => [r.id, r]))

  await db.abilities.bulkPut(
    built.map((a, i) => {
      const id = `${languageId}:${a.id}`
      const prev = byId.get(id)
      return {
        id,
        languageId,
        title: a.title,
        sortOrder: i,
        // Keep learner unlocks across reloads / re-seeds
        status: prev?.status ?? a.status,
        kind: a.kind ?? 'speak',
        source: 'seed' as const,
      }
    }),
  )
}

/**
 * After the learner changes their writing level: open anything the new level
 * opens. Never re-locks — progress they already have stays.
 */
export async function relaxLocksForFamiliarity(
  languageId: LanguageId,
  scriptFamiliarity: 'new' | 'some' | 'comfortable',
): Promise<void> {
  await syncAbilitiesForProfile(languageId, scriptFamiliarity)
  for (const built of buildAbilities(languageId, scriptFamiliarity)) {
    if (built.status === 'locked') continue
    const id = `${languageId}:${built.id}`
    const row = await db.abilities.get(id)
    if (row?.status === 'locked') await db.abilities.update(id, { status: built.status })
  }
}

/** Merge seed shape with persisted status from Dexie. */
export async function loadAbilitiesForProfile(
  languageId: LanguageId,
  scriptFamiliarity: string,
): Promise<Ability[]> {
  await syncAbilitiesForProfile(languageId, scriptFamiliarity)
  // Before writing sets opened phrases, a learner could clear sets and stay
  // locked. A retrieved set means the warm-up is done.
  if ((await loadClearedSets(languageId)).length > 0) {
    const scriptId = `${languageId}:script-basics`
    const row = await db.abilities.get(scriptId)
    if (row && row.status !== 'done') {
      await db.abilities.update(scriptId, { status: 'done' })
    }
  }
  const built = buildAbilities(
    languageId,
    scriptFamiliarity as 'new' | 'some' | 'comfortable',
  )
  const rows = await db.abilities
    .where('languageId')
    .equals(languageId)
    .toArray()
  const byShort = new Map(
    rows.map((r) => [r.id.slice(languageId.length + 1), r]),
  )
  return built.map((a) => ({
    ...a,
    status: byShort.get(a.id)?.status ?? a.status,
  }))
}

export async function setAbilityStatus(
  languageId: LanguageId,
  abilityId: string,
  status: Ability['status'],
): Promise<void> {
  const id = `${languageId}:${abilityId}`
  const existing = await db.abilities.get(id)
  if (existing) {
    await db.abilities.update(id, { status })
    return
  }
  await db.abilities.put({
    id,
    languageId,
    title: abilityId,
    sortOrder: 99,
    status,
    kind: 'speak',
    source: 'seed',
  })
}

export function parseCard(json: string): Card {
  const raw = JSON.parse(json) as Card
  return {
    ...raw,
    due: new Date(raw.due),
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  }
}
