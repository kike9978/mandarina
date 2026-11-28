import type { LanguageId } from '../data/languages'
import type { PhraseUnit, StashedPhrase, UnitItem } from '../data/fixtures'
import { toHiragana } from './kana'

const GLOSS_DECOYS = [
  'tomorrow',
  'friend',
  'water',
  'thank you',
  'goodbye',
  'please',
  'school',
  'food',
]

const MAX_STASH_PRACTICE = 3

/** Empty prompt. The box must not contain the sentence’s opening tokens. */
export function sentencePlaceholder(sentence: string): string {
  void sentence
  return '…'
}

/** Spaces and punctuation a learner may leave out, including Spanish ¿ ¡ and Arabic ؟ ،. */
const LOOSE = /[\s、。．.!?？！¿¡,，؟،;:"'“”«»]+/g

const normPhrase = (s: string) => s.normalize('NFC').toLowerCase().replace(LOOSE, '')

/** Compare learner text to a target, ignoring space and punctuation. */
export function samePhrase(a: string, b: string): boolean {
  const left = normPhrase(a)
  return left.length > 0 && left === normPhrase(b)
}

/** Latin accents and tildes off (café → cafe, mañana → manana). Kana and hangul keep their marks. */
const stripAccents = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')

/** Right letters, only an accent missing or wrong: worth a nudge, not a miss. */
export function accentOnlyMiss(typed: string, target: string): boolean {
  if (samePhrase(typed, target)) return false
  const left = stripAccents(normPhrase(typed))
  return left.length > 0 && left === stripAccents(normPhrase(target))
}

/** Pinyin tone marks off, so "wo jintian shangban" counts as the reading too. */
const stripTones = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')

/**
 * Say It / scene check. The written sentence always passes. When the unit has
 * readings (furigana, pinyin), each piece may also be typed as its reading, so a
 * beginner can answer in kana — or mix kana and kanji the way an IME leaves it.
 */
export function saidTarget(
  typed: string,
  unit: Pick<PhraseUnit, 'targetSentence' | 'sentenceParts'>,
): boolean {
  return matchesTarget(typed, unit, (s) => s)
}

/**
 * Same sounds, written a little off: hiragana for a katakana word (こーひー),
 * or a particle spelled the way it sounds (わ for は, え for へ, お for を).
 * Worth a nudge that shows the spelling, not a miss.
 */
export function soundsOnlyMiss(
  typed: string,
  unit: Pick<PhraseUnit, 'targetSentence' | 'sentenceParts'>,
): boolean {
  if (saidTarget(typed, unit)) return false
  return matchesTarget(typed, unit, foldSounds)
}

const foldSounds = (s: string) =>
  toHiragana(s).replace(/は/g, 'わ').replace(/へ/g, 'え').replace(/を/g, 'お')

function matchesTarget(
  typed: string,
  unit: Pick<PhraseUnit, 'targetSentence' | 'sentenceParts'>,
  fold: (s: string) => string,
): boolean {
  const norm = (s: string) => fold(normPhrase(s))
  const input = norm(typed)
  if (!input) return false
  if (input === norm(unit.targetSentence)) return true
  const parts = unit.sentenceParts
    ?.map((part) => {
      const forms = new Set([norm(part.text)])
      if (part.reading) {
        forms.add(norm(part.reading))
        forms.add(stripTones(norm(part.reading)))
      }
      return [...forms].filter(Boolean)
    })
    .filter((forms) => forms.length)
  if (!parts?.length || !parts.some((forms) => forms.length > 1)) return false
  // Each piece in order, as written or as read. A wrong tone matches neither form.
  const walk = (at: number, part: number): boolean => {
    if (part === parts.length) return at === input.length
    return parts[part].some(
      (form) => input.startsWith(form, at) && walk(at + form.length, part + 1),
    )
  }
  return walk(0, 0)
}

export type RecallResult = 'exact' | 'accent' | 'sounds' | 'miss'

/**
 * Bring back: did the learner type this word? The written form always counts.
 * Japanese and Chinese also take the reading (がくせい for 学生, xuesheng for
 * 学生), except when the step is about writing the script itself.
 */
export function checkRecall(
  typed: string,
  word: { surface: string; reading?: string },
  { languageId, writing = false }: { languageId: LanguageId; writing?: boolean },
): RecallResult {
  const readingCounts = !writing && (languageId === 'ja' || languageId === 'zh')
  const unit = {
    targetSentence: word.surface,
    sentenceParts:
      readingCounts && word.reading ? [{ text: word.surface, reading: word.reading }] : undefined,
  }
  if (saidTarget(typed, unit)) return 'exact'
  if (accentOnlyMiss(typed, word.surface)) return 'accent'
  if (languageId === 'ja' && soundsOnlyMiss(typed, unit)) return 'sounds'
  return 'miss'
}

/**
 * True when the learner said this line at the other speech level (する for
 * します, 해 for 해요, aku for saya). Right words, different register.
 */
export function saidAltRegister(
  typed: string,
  unit: Pick<PhraseUnit, 'targetSentence' | 'sentenceParts' | 'altRegister'>,
): boolean {
  const alt = unit.altRegister
  if (!alt || saidTarget(typed, unit)) return false
  return saidTarget(typed, alt)
}

/** Split a sentence into rebuildable chunks (spaces preferred; else whole string). */
export function chunkSentence(sentence: string): string[] {
  const trimmed = sentence.trim()
  if (!trimmed) return []
  const spaced = trimmed.split(/\s+/).filter(Boolean)
  if (spaced.length >= 2) return spaced

  // Light punctuation split for CJK-ish single blobs
  const punct = trimmed
    .split(/([、。！？,.!?])/u)
    .map((p) => p.trim())
    .filter(Boolean)
  if (punct.length >= 2) return punct

  return [trimmed]
}

function decoyGlosses(correct: string, extras: string[]): string[] {
  const pool = [
    ...extras.filter((g) => g.toLowerCase() !== correct.toLowerCase()),
    ...GLOSS_DECOYS.filter((g) => g.toLowerCase() !== correct.toLowerCase()),
  ]
  const unique: string[] = []
  for (const g of pool) {
    if (!unique.some((u) => u.toLowerCase() === g.toLowerCase())) unique.push(g)
    if (unique.length >= 2) break
  }
  while (unique.length < 2) unique.push(`not “${correct}”`)
  return unique.slice(0, 2)
}

/**
 * Build a playable PhraseUnit from learner stash rows.
 * Prefer phrases with example sentences so Build It / Say It unlock.
 */
export function buildUnitFromStash(
  phrases: StashedPhrase[],
  languageId: LanguageId,
): PhraseUnit | null {
  const picked = phrases.slice(0, MAX_STASH_PRACTICE)
  if (picked.length === 0) return null

  const primary =
    picked.find((p) => p.exampleSentence?.trim()) ?? picked[0]
  const sentence =
    primary.exampleSentence?.trim() || primary.surface.trim()
  const productionReady = Boolean(primary.exampleSentence?.trim())

  const items: UnitItem[] = picked.map((p) => ({
    id: p.id,
    surface: p.surface,
    reading: p.reading,
    gloss: p.gloss,
  }))

  // Spot needs two targets — pad with primary surface pieces if only one stash
  if (items.length === 1) {
    const chunks = chunkSentence(sentence)
    if (chunks.length >= 2) {
      items.push({
        id: `${primary.id}-ctx`,
        surface: chunks[0],
        gloss: 'part of the sentence',
      })
    } else {
      items.push({
        id: `${primary.id}-echo`,
        surface: primary.surface,
        gloss: primary.gloss,
      })
    }
  }

  const spotA = items[0]
  const spotB = items[1]
  const buildChunks = chunkSentence(sentence)
  const extras = picked.map((p) => p.gloss)
  const wrong = decoyGlosses(primary.gloss, extras)

  return {
    id: `unit-stash-${primary.id}`,
    abilityId: primary.abilityTag || 'stash-practice',
    title: 'Your stashed phrases',
    targetSentence: sentence,
    targetGloss: primary.gloss,
    estimatedMinutes: productionReady ? 12 : 8,
    activityCount: productionReady ? 7 : 5,
    focusWhy: productionReady
      ? 'Lock in phrases you brought aboard — same playful path as a lesson.'
      : 'Meet and recognize your stash. Add an example sentence later to unlock Build It.',
    languageId,
    items,
    buildChunks: buildChunks.length >= 2 ? buildChunks : [sentence],
    spotGlossA: spotA.gloss,
    spotGlossB: spotB.gloss,
    turnPromptSurface: primary.surface,
    turnAnswerId: 'ok',
    turnOptions: [
      { id: 'ok', label: primary.gloss, ok: true },
      { id: 'd1', label: wrong[0], ok: false },
      { id: 'd2', label: wrong[1], ok: false },
    ],
    productionReady,
    origin: 'stash',
  }
}

export function stashPracticeCap(): number {
  return MAX_STASH_PRACTICE
}
