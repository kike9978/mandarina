import { getPhraseUnit, type PhraseUnit, type RubySpan, type SpotChunk, type UnitItem } from '../data/fixtures'
import { BUILT_IN_LESSONS } from '../data/lessonPath'
import { languageById, type LanguageId } from '../data/languages'
import { lessonRegisterNote, otherRegister, type Register } from '../data/register'
import { db } from '../db/mandarinaDb'
import { acceptsImportedWord } from './readingAid'
import { languageLockLine } from './tutorPack'

export interface JourneyUnit {
  id: string
  title: string
  sentence: string
  gloss: string
  chunks: string[]
  ask: string
  askGloss: string
  lure: string
  boss: string
  reading?: string
  /** Built-in lessons carry the whole sentence's reading. */
  parts?: RubySpan[]
  /** A second real word to teach instead of the lure. */
  partner?: Omit<UnitItem, 'id'>
}

export interface JourneyStored {
  languageName: string
  units: JourneyUnit[]
  cleared: string[]
}

function settingsKey(profileLanguageId: string): string {
  return `journey-v1:${profileLanguageId}`
}

export function unitId(sentence: string): string {
  return `journey:${sentence.replace(/\s/g, '').toLowerCase()}`
}

export function buildNextLessonBrief(
  languageName: string,
  goalTitle: string,
  known: string[],
): string {
  const knownLines = known.length
    ? known.map((line) => `- ${line}`).join('\n')
    : '- none yet'
  return `You are a language coach. Reply with ONLY JSON (no intro). I will paste it back into Mandarina.
${languageLockLine(languageName)}

Write one new move, not a whole path.
Language: ${languageName}
Goal: ${goalTitle}
Reuse words they already have.
${knownLines}

One unit: a sentence, an English gloss, chunks, the word the meaning question asks about, a lure, and a boss situation for that sentence's speech act.
Japanese kanji need furigana, each Chinese character needs its own pinyin syllable, and beginner Arabic needs vowel marks. A word without that aid is dropped.

{"language":"${languageName}","unit":{"title","sentence","gloss","chunks":["..."],"ask","askGloss","lure","boss","reading?"}}`
}

export function parseNextLesson(
  raw: string,
  languageName: string,
  aidLanguageId?: LanguageId,
): { unit?: JourneyUnit; error?: string } {
  const text = raw.trim()
  let wrapped = text
  try {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    const value = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text) as Record<string, unknown>
    if (value && typeof value === 'object' && !Array.isArray(value) && value.unit && !value.units) {
      wrapped = JSON.stringify({ language: value.language, units: [value.unit] })
    } else if (Array.isArray(value.units) && value.units.length > 1) {
      wrapped = JSON.stringify({ language: value.language, units: [value.units[0]] })
    }
  } catch {
    return { error: 'That paste is not valid JSON. Nothing was imported.' }
  }
  const parsed = parseJourneyPack(wrapped, languageName, aidLanguageId)
  if (parsed.error || !parsed.units[0]) return { error: parsed.error ?? 'Nothing was imported.' }
  return { unit: parsed.units[0] }
}

/** Normalize a reply to {"language","units":[...]}, accepting a single "unit" too. */
export function extractLessonUnits(
  raw: string,
  languageName: string,
): { json?: string; total: number; error?: string } {
  const text = raw.trim()
  if (!text) return { total: 0, error: 'Paste the reply first.' }
  let value: unknown
  try {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    value = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text)
  } catch {
    return { total: 0, error: 'That paste is not valid JSON. Copy the whole reply, including the { and }.' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { total: 0, error: 'That paste is not valid JSON. Nothing was imported.' }
  }
  const pack = value as Record<string, unknown>
  const units = Array.isArray(pack.units) ? pack.units : pack.unit ? [pack.unit] : null
  if (!units) return { total: 0, error: 'That reply has no lessons in it. Nothing was imported.' }
  return {
    json: JSON.stringify({ language: pack.language ?? languageName, units }),
    total: units.length,
  }
}

export function buildJourneyBrief(languageName: string): string {
  return `You are a language coach. Reply with ONLY JSON (no intro). I will paste it back into Mandarina.
${languageLockLine(languageName)}

Write a short path of lessons I can practice in this app.
Language: ${languageName}

Each unit needs a sentence, an English gloss, chunks of that sentence, the word the meaning question asks about, a lure chunk that is not the answer, and a boss situation for that sentence's speech act.
Japanese kanji need furigana, each Chinese character needs its own pinyin syllable, and beginner Arabic needs vowel marks. A word without that aid is dropped.

{"language":"${languageName}","units":[{"title","sentence","gloss","chunks":["..."],"ask","askGloss","lure","boss","reading?"}]}`
}

/** Other names a chat may use for each language: short forms and the language's own name. */
const LANGUAGE_ALIASES: Record<string, string[]> = {
  japanese: ['nihongo', '日本語'],
  'mandarin chinese': ['mandarin', 'chinese', 'simplified chinese', 'putonghua', '中文', '普通话', '汉语', '漢語'],
  korean: ['hangul', '한국어', '한국말'],
  arabic: ['modern standard arabic', 'msa', 'العربية', 'عربي'],
  indonesian: ['bahasa indonesia', 'bahasa', 'indonesia'],
  spanish: ['español', 'espanol', 'castellano'],
}

function normName(name: string): string {
  return name.trim().toLowerCase().replace(/\s*\(.*\)\s*$/, '').replace(/\s+/g, ' ')
}

/** True when a reply names the same language, in English or its own name. */
export function sameLanguageName(named: string, languageName: string): boolean {
  const a = normName(named)
  const b = normName(languageName)
  if (a === b) return true
  const aliases = LANGUAGE_ALIASES[b]
  if (aliases?.includes(a)) return true
  // A custom language typed by the learner matches its own aliases list too.
  return Object.entries(LANGUAGE_ALIASES).some(
    ([main, list]) => (main === a || list.includes(a)) && (main === b || list.includes(b)),
  )
}

const HAN = /[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/

/** The sentence's reading spans, kept only when they rebuild the sentence and every kanji/hanzi has a reading. */
function parseParts(value: unknown, sentence: string, aidLanguageId?: LanguageId): RubySpan[] | undefined {
  if (!Array.isArray(value) || !value.length) return undefined
  const parts: RubySpan[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') return undefined
    const span = entry as Record<string, unknown>
    if (typeof span.text !== 'string' || !span.text) return undefined
    const reading = typeof span.reading === 'string' && span.reading.trim() ? span.reading.trim() : undefined
    parts.push(reading ? { text: span.text, reading } : { text: span.text })
  }
  if (parts.map((part) => part.text).join('') !== sentence) return undefined
  if (aidLanguageId === 'ja' || aidLanguageId === 'zh') {
    if (parts.some((part) => HAN.test(part.text) && !part.reading)) return undefined
  }
  if (aidLanguageId === 'zh') {
    // One pinyin syllable per character.
    const ok = parts.every(
      (part) =>
        !part.reading ||
        part.reading.split(/\s+/).length === [...part.text].filter((ch) => HAN.test(ch)).length,
    )
    if (!ok) return undefined
  }
  return parts
}

function parsePartner(value: unknown, aidLanguageId?: LanguageId): JourneyUnit['partner'] {
  if (!value || typeof value !== 'object') return undefined
  const row = value as Record<string, unknown>
  const surface = typeof row.surface === 'string' ? row.surface.trim() : ''
  const gloss = typeof row.gloss === 'string' ? row.gloss.trim() : ''
  const reading = typeof row.reading === 'string' && row.reading.trim() ? row.reading.trim() : undefined
  if (!surface || !gloss) return undefined
  if (aidLanguageId && !acceptsImportedWord(aidLanguageId, surface, reading)) return undefined
  return reading ? { surface, gloss, reading } : { surface, gloss }
}

export function parseJourneyPack(
  raw: string,
  languageName: string,
  aidLanguageId?: LanguageId,
): { units: JourneyUnit[]; error?: string } {
  const text = raw.trim()
  if (!text) return { units: [], error: 'That paste is not valid JSON. Nothing was imported.' }
  let value: unknown
  try {
    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    value = JSON.parse(start >= 0 && end > start ? text.slice(start, end + 1) : text)
  } catch {
    return { units: [], error: 'That paste is not valid JSON. Nothing was imported.' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { units: [], error: 'That paste is not valid JSON. Nothing was imported.' }
  }
  const pack = value as Record<string, unknown>
  const named = typeof pack.language === 'string' ? pack.language.trim() : languageName
  if (!sameLanguageName(named, languageName)) {
    return {
      units: [],
      error: `That pack is for ${named}. Nothing was imported into ${languageName}.`,
    }
  }
  if (!Array.isArray(pack.units)) {
    return { units: [], error: 'That paste has no units. Nothing was imported.' }
  }
  const units: JourneyUnit[] = []
  for (const item of pack.units) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const sentence = typeof row.sentence === 'string' ? row.sentence.trim() : ''
    const gloss = typeof row.gloss === 'string' ? row.gloss.trim() : ''
    const ask = typeof row.ask === 'string' ? row.ask.trim() : ''
    const askGloss = typeof row.askGloss === 'string' ? row.askGloss.trim() : ''
    if (!sentence || !gloss || !ask || !askGloss) continue
    const reading = typeof row.reading === 'string' ? row.reading.trim() : undefined
    if (aidLanguageId && !acceptsImportedWord(aidLanguageId, ask, reading)) continue
    const chunks = Array.isArray(row.chunks)
      ? row.chunks.filter((chunk): chunk is string => typeof chunk === 'string' && chunk.trim().length > 0)
      : [sentence]
    const parts = parseParts(row.parts, sentence, aidLanguageId)
    const partner = parsePartner(row.partner, aidLanguageId)
    units.push({
      id: unitId(sentence),
      title: typeof row.title === 'string' && row.title.trim() ? row.title.trim() : gloss,
      sentence,
      gloss,
      chunks: chunks.length ? chunks : [sentence],
      ask,
      askGloss,
      lure: typeof row.lure === 'string' && row.lure.trim() ? row.lure.trim() : '…',
      boss: typeof row.boss === 'string' ? row.boss.trim() : gloss,
      reading,
      ...(parts ? { parts } : {}),
      ...(partner ? { partner } : {}),
    })
  }
  if (!units.length) {
    return { units: [], error: 'No playable units in that paste. Nothing was imported.' }
  }
  return { units }
}

/**
 * Lessons that ship with the app, after the first one, at the learner's
 * register. The id comes from the polite line so credit survives a switch.
 */
export function builtInLessons(
  languageId: LanguageId | string,
  register: Register = 'polite',
): JourneyUnit[] {
  const rows = BUILT_IN_LESSONS[languageId as LanguageId] ?? []
  return rows.map(({ casual, ...row }) => ({
    ...row,
    ...(register === 'casual' && casual ? casual : {}),
    id: unitId(row.sentence),
  }))
}

export interface LessonPath {
  units: JourneyUnit[]
  cleared: string[]
}

/** Built-in lessons first, then any the learner pasted in. */
export async function loadLessonPath(
  languageId: LanguageId | string,
  register: Register = 'polite',
): Promise<LessonPath> {
  const stored = await loadJourney(languageId)
  const builtIn = builtInLessons(languageId, register)
  const seen = new Set(builtIn.map((unit) => unit.id))
  const pasted = (stored?.units ?? []).filter((unit) => !seen.has(unit.id))
  return { units: [...builtIn, ...pasted], cleared: stored?.cleared ?? [] }
}

export function openJourneyUnit(stored: LessonPath): JourneyUnit | null {
  return stored.units.find((unit) => !stored.cleared.includes(unit.id)) ?? null
}

export function lockedJourneyTitle(stored: LessonPath): string | null {
  const open = openJourneyUnit(stored)
  if (!open) return null
  const index = stored.units.findIndex((unit) => unit.id === open.id)
  return stored.units[index + 1]?.title ?? null
}

/** Split the sentence reading along chunk lines. Null when a chunk does not end on a span edge. */
function chunkSpans(chunks: string[], parts?: RubySpan[]): RubySpan[][] | null {
  if (!parts?.length) return null
  const out: RubySpan[][] = []
  let index = 0
  for (const chunk of chunks) {
    const spans: RubySpan[] = []
    let text = ''
    while (text.length < chunk.length && index < parts.length) {
      spans.push(parts[index])
      text += parts[index].text
      index += 1
    }
    if (text !== chunk) return null
    out.push(spans)
  }
  return out
}

/** A short stable key per lesson, so each lesson's words get their own review cards. */
export function lessonKey(id: string): string {
  let hash = 5381
  for (const ch of id) hash = ((hash * 33) ^ ch.codePointAt(0)!) >>> 0
  return `lesson-${hash.toString(36)}`
}

const WRONG_MEANINGS = ['tomorrow', 'friend', 'water', 'yesterday', 'station', 'coffee']

/** Two wrong answers for the meaning question, never the right one. */
function wrongMeanings(answer: string): string[] {
  const key = answer.trim().toLowerCase()
  return WRONG_MEANINGS.filter((word) => word !== key).slice(0, 2)
}

/**
 * Style fields for a built-in lesson: which level it is in and, when the other
 * level says it differently, that line. Pasted lessons get none.
 */
function lessonRegister(
  id: string,
  languageId: LanguageId,
  register: Register | undefined,
): Pick<PhraseUnit, 'register' | 'registerNote' | 'altRegister'> {
  if (!register) return {}
  const mine = builtInLessons(languageId, register).find((u) => u.id === id)
  if (!mine) return {}
  const other = otherRegister(register)
  const theirs = builtInLessons(languageId, other).find((u) => u.id === id)
  return {
    register,
    registerNote: lessonRegisterNote(languageId, register),
    altRegister:
      theirs && theirs.sentence !== mine.sentence
        ? {
            register: other,
            targetSentence: theirs.sentence,
            sentenceParts: theirs.parts,
            note: lessonRegisterNote(languageId, other),
          }
        : undefined,
  }
}

export function toPhraseUnit(
  unit: JourneyUnit,
  languageId: LanguageId,
  register?: Register,
): PhraseUnit {
  const aligned = chunkSpans(unit.chunks, unit.parts)
  const partner = unit.partner
  const key = lessonKey(unit.id)
  const askId = `${key}-ask`
  // A casual partner word (Aku, だよ) gets its own id, so it never overwrites
  // the polite one (Saya, です) in the word list or its review cards.
  const casualPartner =
    register === 'casual' &&
    BUILT_IN_LESSONS[languageId]?.some(
      (row) => unitId(row.sentence) === unit.id && row.casual?.partner,
    )
  const partnerId = casualPartner ? `${key}-partner-casual` : `${key}-partner`
  // The lure is a distractor, not a word to learn: the -ctx suffix keeps it out of reviews.
  const lureId = `${key}-lure-ctx`
  const spot: SpotChunk[] = unit.chunks.map((text, index) => {
    const target = text.includes(unit.ask)
    return {
      id: `c${index}`,
      itemId: target ? askId : partner && text.includes(partner.surface) ? partnerId : lureId,
      target,
      parts: aligned?.[index] ?? [{ text, reading: target ? unit.reading : undefined }],
    }
  })
  if (!spot.some((chunk) => !chunk.target)) {
    spot.push({
      id: 'lure',
      itemId: lureId,
      target: false,
      parts: [{ text: unit.lure }],
    })
  }
  return {
    id: unit.id,
    abilityId: 'talk-today',
    title: unit.title,
    targetSentence: unit.sentence,
    targetGloss: unit.gloss,
    estimatedMinutes: 8,
    activityCount: 7,
    focusWhy: unit.boss,
    languageId,
    sentenceParts: unit.parts,
    items: [
      { id: askId, surface: unit.ask, gloss: unit.askGloss, reading: unit.reading },
      partner
        ? { id: partnerId, ...partner }
        : { id: lureId, surface: unit.lure, gloss: 'not this one' },
    ],
    buildChunks: unit.chunks,
    spotChunks: spot,
    spotGlossA: unit.askGloss,
    spotGlossB: unit.gloss,
    turnPromptSurface: unit.ask,
    turnAnswerId: 'ask',
    turnOptions: [
      { id: 'ask', label: unit.askGloss, ok: true },
      ...wrongMeanings(unit.askGloss).map((label, index) => ({
        id: index === 0 ? 'no' : 'other',
        label,
        ok: false,
      })),
    ],
    productionReady: true,
    origin: 'seed',
    ...lessonRegister(unit.id, languageId, register),
  }
}

export async function loadJourney(profileLanguageId: string): Promise<JourneyStored | null> {
  const row = await db.settings.get(settingsKey(profileLanguageId))
  if (!row?.value) return null
  try {
    const parsed = JSON.parse(row.value) as JourneyStored
    if (!parsed?.languageName || !Array.isArray(parsed.units)) return null
    return {
      languageName: parsed.languageName,
      units: parsed.units,
      cleared: Array.isArray(parsed.cleared) ? parsed.cleared : [],
    }
  } catch {
    return null
  }
}

export async function appendJourney(
  profileLanguageId: string,
  languageName: string,
  units: JourneyUnit[],
): Promise<JourneyStored> {
  const existing = await loadJourney(profileLanguageId)
  const same = existing && sameLanguageName(existing.languageName, languageName)
  const builtIn = new Set(builtInLessons(profileLanguageId).map((unit) => unit.id))
  const base = same
    ? existing
    : {
        languageName,
        units: [],
        cleared: (existing?.cleared ?? []).filter((id) => builtIn.has(id)),
      }
  const seen = new Set(base.units.map((unit) => unit.id))
  const next = [...base.units]
  for (const unit of units) {
    if (seen.has(unit.id)) continue
    seen.add(unit.id)
    next.push(unit)
  }
  const stored: JourneyStored = {
    languageName,
    units: next,
    cleared: base.cleared.filter(
      (id) => builtIn.has(id) || next.some((unit) => unit.id === id),
    ),
  }
  await db.settings.put({ key: settingsKey(profileLanguageId), value: JSON.stringify(stored) })
  return stored
}

export async function clearJourneyUnit(
  profileLanguageId: string,
  unitId: string,
): Promise<void> {
  const existing = (await loadJourney(profileLanguageId)) ?? {
    languageName: languageById(profileLanguageId as LanguageId).name,
    units: [],
    cleared: [],
  }
  if (existing.cleared.includes(unitId)) return
  const stored: JourneyStored = {
    ...existing,
    cleared: [...existing.cleared, unitId],
  }
  await db.settings.put({ key: settingsKey(profileLanguageId), value: JSON.stringify(stored) })
}

function wordKey(surface: string): string {
  return surface.trim().replace(/[\s。．.!?？！,，、]+$/g, '').replace(/\s+/g, ' ').toLowerCase()
}

function registerWords(languageId: LanguageId, register: Register): Set<string> {
  const words = new Set<string>()
  for (const item of getPhraseUnit(languageId, register)?.items ?? []) words.add(wordKey(item.surface))
  for (const lesson of builtInLessons(languageId, register)) {
    words.add(wordKey(lesson.ask))
    if (lesson.partner) words.add(wordKey(lesson.partner.surface))
  }
  return words
}

/**
 * Words only the other speech level uses (saya for a casual learner, aku for a
 * polite one). Reviews skip these, so switching style stops asking for them.
 */
export function offRegisterWords(languageId: LanguageId, register: Register): Set<string> {
  const mine = registerWords(languageId, register)
  const theirs = registerWords(languageId, otherRegister(register))
  return new Set([...theirs].filter((word) => !mine.has(word)))
}

/** True when a review surface belongs only to the other speech level. */
export function offRegisterSkip(
  languageId: LanguageId,
  register: Register,
): (surface: string) => boolean {
  const off = offRegisterWords(languageId, register)
  return (surface) => off.has(wordKey(surface))
}

export interface LessonItemPlan {
  unit: PhraseUnit
  /** Words seen for the first time, to add to the word list. */
  fresh: { id: string; surface: string; reading?: string; gloss: string }[]
}

/**
 * One review card per word. A lesson word that already exists in this
 * language (stash, the first lesson, an earlier lesson) reuses that item's
 * key; a stash copy wins so saved words and lesson words stay one card.
 * Pure, so it can be tested without a database.
 */
export function planLessonItems(
  unit: PhraseUnit,
  existing: { id: string; surface: string }[],
): LessonItemPlan {
  const prefix = `${unit.languageId}:`
  const known = new Map<string, string>()
  for (const row of existing) {
    if (!row.id.startsWith(prefix)) continue
    const key = wordKey(row.surface)
    const id = row.id.slice(prefix.length)
    const current = known.get(key)
    if (!current || (id.startsWith('user:') && !current.startsWith('user:'))) known.set(key, id)
  }
  const rename = new Map<string, string>()
  const fresh: LessonItemPlan['fresh'] = []
  for (const item of unit.items) {
    if (item.id.endsWith('-ctx')) continue
    const found = known.get(wordKey(item.surface))
    if (found) {
      rename.set(item.id, found)
      continue
    }
    fresh.push({ id: item.id, surface: item.surface, reading: item.reading, gloss: item.gloss })
    known.set(wordKey(item.surface), `phrase:${item.id}`)
  }
  if (!rename.size) return { unit, fresh }
  const swap = (id?: string) => (id && rename.get(id)) || id
  return {
    fresh,
    unit: {
      ...unit,
      items: unit.items.map((item) => ({ ...item, id: swap(item.id)! })),
      spotChunks: unit.spotChunks?.map((chunk) => ({ ...chunk, itemId: swap(chunk.itemId) })),
    },
  }
}

/** Make a lesson's words reviewable: reuse existing cards, add new words to the word list. */
export async function registerLessonItems(unit: PhraseUnit, builtIn: boolean): Promise<PhraseUnit> {
  const existing = await db.items.where('languageId').equals(unit.languageId).toArray()
  const plan = planLessonItems(unit, existing)
  for (const item of plan.fresh) {
    await db.items.put({
      id: `${unit.languageId}:phrase:${item.id}`,
      languageId: unit.languageId,
      unitId: unit.id,
      surface: item.surface,
      reading: item.reading,
      gloss: item.gloss,
      type: 'word',
      source: builtIn ? 'seed' : 'import',
      exampleSentence: unit.targetSentence,
    })
  }
  return plan.unit
}

/** Reasons a learner can give for removing a lesson the AI chat wrote. */
export const LESSON_FLAGS = [
  { id: 'unnatural', label: 'Sounds unnatural', rule: 'sounded unnatural; use everyday phrasing' },
  { id: 'wrong', label: 'Wrong meaning or reading', rule: 'had a wrong meaning or reading; double-check both' },
  { id: 'hard', label: 'Too hard for me', rule: 'was too hard; stay closer to words they know' },
  { id: 'useless', label: 'Not useful for me', rule: 'was not useful; stick to their goal' },
] as const

export type LessonFlagId = (typeof LESSON_FLAGS)[number]['id']

/** A coaching rule the next lessons prompt carries, so the AI chat learns from the flag. */
export function flagRule(sentence: string, flag: LessonFlagId): string {
  const reason = LESSON_FLAGS.find((f) => f.id === flag)?.rule ?? 'was not right'
  const quoted = sentence.length > 40 ? `${sentence.slice(0, 39)}…` : sentence
  return `A lesson like "${quoted}" ${reason}.`
}

/**
 * Take a pasted lesson off the path, with the words only it introduced.
 * Words shared with other lessons or the stash keep their review history.
 */
export async function removeJourneyUnit(profileLanguageId: string, id: string): Promise<void> {
  const existing = await loadJourney(profileLanguageId)
  if (existing) {
    await db.settings.put({
      key: settingsKey(profileLanguageId),
      value: JSON.stringify({
        ...existing,
        units: existing.units.filter((unit) => unit.id !== id),
        cleared: existing.cleared.filter((cleared) => cleared !== id),
      }),
    })
  }
  const prefix = `${profileLanguageId}:phrase:${lessonKey(id)}-`
  const own = await db.items.where('unitId').equals(id).toArray()
  const itemIds = own.filter((item) => item.id.startsWith(prefix)).map((item) => item.id)
  if (!itemIds.length) return
  await db.transaction('rw', db.items, db.fsrsCards, async () => {
    await db.fsrsCards.where('itemId').anyOf(itemIds).delete()
    await db.items.bulkDelete(itemIds)
  })
}
