import type { Ability, StashedPhrase } from '../data/fixtures'
import { getPhraseUnit } from '../data/fixtures'
import { languageById, type LanguageId, type ScriptFamiliarity } from '../data/languages'
import {
  builtInLessons,
  extractLessonUnits,
  loadLessonPath,
  parseJourneyPack,
  type JourneyUnit,
  type LessonPath,
} from './journeyPack'
import { collectLearnerContext } from './tutorSnapshot'
import { registerBriefLine, type Register } from '../data/register'
import { languageLockLine, type TutorBriefInput } from './tutorPack'
import { loadWordBank, type BankWord, type WordBank } from './wordBank'

/** How many lessons one prompt asks for. Small enough to stay on target, big enough to last a few days. */
export const LESSONS_PER_PROMPT = 3
export const MAX_LESSONS_PER_PASTE = 5

export interface LessonBriefInput {
  learner: TutorBriefInput
  /** Lessons the learner finished, oldest first. */
  done: { title: string; sentence: string; gloss: string }[]
  /** Lessons already waiting on the path. */
  queued: { title: string; sentence: string }[]
  /** Words and interests from every feature. Without it, the learner's known list is used. */
  bank?: WordBank
  count?: number
}

function wordLine(word: BankWord): string {
  const read = word.reading && word.reading !== word.surface ? ` (${word.reading})` : ''
  const gloss = word.gloss ? ` = ${word.gloss}` : ''
  return `- ${word.surface}${read}${gloss}`
}

const SOURCE_NOTE: Record<BankWord['sources'][number], string> = {
  lesson: 'from a lesson',
  stash: 'they saved it',
  lookup: 'they looked it up',
  song: 'from a song they like',
  listening: 'from something they listen to',
}

function wantLine(word: BankWord): string {
  const source = word.sources.find((s) => s !== 'lesson') ?? word.sources[0]
  const from = word.from ? ` "${word.from}"` : ''
  return `${wordLine(word)} — ${SOURCE_NOTE[source]}${source === 'song' || source === 'listening' ? from : ''}`
}

function bankBlock(bank: WordBank): string {
  const by = (state: BankWord['state']) => bank.words.filter((w) => w.state === state)
  const list = (words: BankWord[], cap: number, line = wordLine) =>
    words.length ? words.slice(0, cap).map(line).join('\n') : '- none yet'
  const blocks = [
    `Words they know well (reuse freely)\n${list(by('known'), 30)}`,
    `Words they are still learning (reuse them to practice)\n${list(by('learning'), 20)}`,
    `Words they picked and want to learn (teach these first)\n${list(by('want'), 15, wantLine)}`,
  ]
  const interests: string[] = []
  if (bank.songs.length) interests.push(`- Songs: ${bank.songs.join(', ')}`)
  if (bank.listening.length) interests.push(`- Listens to: ${bank.listening.slice(0, 5).join(', ')}`)
  if (interests.length) blocks.push(`What they enjoy\n${interests.join('\n')}`)
  if (bank.journal.length) {
    blocks.push(
      `Sentences they wrote in their journal (match these topics; they may contain mistakes)\n${bank.journal.map((l) => `- ${l}`).join('\n')}`,
    )
  }
  if (bank.said.length) {
    blocks.push(`Sentences they have said aloud\n${bank.said.map((l) => `- ${l}`).join('\n')}`)
  }
  if (bank.writingSets.length) {
    blocks.push(`Writing they can read without help: ${bank.writingSets.join(', ')}`)
  }
  return blocks.join('\n\n')
}

const AID_RULE: Partial<Record<LanguageId, string>> = {
  ja: 'Japanese: every kanji needs furigana. Give "reading" for the ask word and "parts" for the whole sentence, e.g. [{"text":"駅","reading":"えき"},{"text":"はどこですか"}].',
  zh: 'Chinese: every character needs pinyin, one syllable per character. Give "reading" for the ask word (e.g. "chē zhàn") and "parts" with one span per character, e.g. [{"text":"车","reading":"chē"},{"text":"站","reading":"zhàn"}].',
  ar: 'Arabic: every word needs full vowel marks (tashkeel). Give a Latin "reading" for the ask word.',
}

/**
 * The prompt the learner copies into their own AI chat. It carries the
 * learner's real state so the lessons fit: what they finished, the words they
 * have, what keeps slipping, and their goal. It never mentions schedules.
 */
export function buildLessonsBrief(input: LessonBriefInput): string {
  const { learner } = input
  const count = input.count ?? LESSONS_PER_PROMPT
  const languageId = (Object.keys(AID_RULE) as LanguageId[]).find(
    (id) => languageById(id).name === learner.languageName,
  )
  const doneLines = input.done.length
    ? input.done.map((l) => `- ${l.title}: ${l.sentence} = ${l.gloss}`).join('\n')
    : '- none yet'
  const queuedLines = input.queued.length
    ? `\nAlready waiting (do not repeat)\n${input.queued.map((l) => `- ${l.title}: ${l.sentence}`).join('\n')}\n`
    : ''
  const knownLines = input.bank
    ? ''
    : learner.known.length
    ? learner.known
        .slice(0, 30)
        .map((k) => `- ${k.surface}${k.reading ? ` (${k.reading})` : ''} = ${k.gloss}`)
        .join('\n')
    : '- nothing yet'
  // With a word bank, slipping means the latest try was a miss, so a word is
  // never listed as both known and slipping.
  const weak = input.bank
    ? input.bank.words
        .filter((w) => w.state === 'slipping')
        .map((w) => ({ surface: w.surface, skill: w.missed ?? 'recognition' }))
    : learner.weakSpots
  const weakLines = weak.length
    ? weak
        .slice(0, 6)
        .map((w) => `- ${w.surface} (missed when trying to ${skillVerb(w.skill)} it)`)
        .join('\n')
    : '- nothing lately'
  const registerLine = registerBriefLine(learner.register)
  const tips = (learner.coachTips ?? []).filter(Boolean)
  const tipLines = tips.length ? `\nKeep these coaching rules\n${tips.map((t) => `- ${t}`).join('\n')}\n` : ''
  const aid = languageId && AID_RULE[languageId] ? `\n${AID_RULE[languageId]}` : ''

  return `You are a language coach writing the next lessons for one learner. Reply with ONLY JSON (no intro). I will paste it back into the Mandarina app.
${languageLockLine(learner.languageName)}

Learner
- Language: ${learner.languageName} (${learner.writingSystem})
- Reading the writing system: ${learner.scriptFamiliarity}
- Goal: ${learner.goalTitle}${registerLine ? `\n- ${registerLine}` : ''}

Lessons finished (do not repeat these sentences)
${doneLines}
${queuedLines}
${input.bank ? bankBlock(input.bank) : `Words they have (reuse them)\n${knownLines}`}

Slipping lately (bring one of these back in the first lesson)
${weakLines}
${tipLines}
What to write
Write ${count} lessons that follow on from the finished ones and move toward the goal "${learner.goalTitle}".
- Each lesson is one short sentence (under 8 words) a person really says in daily life.
- Each lesson adds ONE new useful word or pattern and reuses words they have. At most 2 new words per lesson.
- When a word they picked fits the goal, make it the new word (ask) of a lesson.
- Order them easiest first. Each one builds on the one before.
- Keep the level just above what they finished. No rare words or long grammar.${learner.register ? `\n- Write every lesson at the ${learner.register} speech level.` : ''}

Fields for each lesson
- title: a short can-do, like "Order a coffee"
- sentence: the sentence in ${learner.languageName}
- gloss: natural English
- chunks: the sentence split into 2–4 pieces that join back into the sentence
- ask: the new word; it appears inside exactly one chunk
- askGloss: the English meaning of ask (one or two words)
- partner: another word from the sentence to teach, {"surface","gloss","reading?"}
- lure: one of the other chunks
- boss: one line describing a real situation where they would say it
- reading: reading of ask (needed for Japanese, Chinese, Arabic)
- parts: the whole sentence as reading spans (Japanese and Chinese only)${aid}
A lesson missing a required reading is dropped.

{"language":"${learner.languageName}","units":[{"title","sentence","gloss","chunks":["..."],"ask","askGloss","partner":{"surface","gloss","reading?"},"lure","boss","reading?","parts?":[{"text","reading?"}]}]}`
}

function skillVerb(skill: string): string {
  const map: Record<string, string> = {
    recognition: 'recognize',
    listening: 'hear',
    production: 'say',
    writing: 'write',
    contextualUse: 'use',
  }
  return map[skill] ?? 'recognize'
}

export interface LessonsParseResult {
  units: JourneyUnit[]
  skipped: number
  error?: string
}

/** Accepts {"units":[...]} or {"unit":{...}}; drops lessons already on the path. */
export function parseLessonsReply(
  raw: string,
  languageName: string,
  languageId: LanguageId,
  existing: { sentence: string }[],
): LessonsParseResult {
  const wrapped = extractLessonUnits(raw, languageName)
  if (wrapped.error || !wrapped.json) return { units: [], skipped: 0, error: wrapped.error }
  const parsed = parseJourneyPack(wrapped.json, languageName, languageId)
  if (parsed.error) return { units: [], skipped: wrapped.total, error: parsed.error }
  const have = new Set(existing.map((e) => e.sentence.replace(/\s/g, '')))
  const fresh = parsed.units
    .filter((unit) => !have.has(unit.sentence.replace(/\s/g, '')))
    .slice(0, MAX_LESSONS_PER_PASTE)
  if (!fresh.length) {
    return {
      units: [],
      skipped: wrapped.total,
      error: 'Those lessons are already in the app. Nothing new was added.',
    }
  }
  return { units: fresh, skipped: wrapped.total - fresh.length }
}

export interface LessonsStats {
  done: number
  known: number
  learning: number
  want: number
  shaky: number
  journal: number
  songs: number
}

/** Everything the prompt needs, read fresh from the device. */
export async function snapshotLessonsBrief(input: {
  languageId: LanguageId
  scriptFamiliarity: ScriptFamiliarity
  goalId: string
  register?: Register
  abilities: Ability[]
  stash: StashedPhrase[]
}): Promise<{
  brief: string
  path: LessonPath
  stats: LessonsStats
  /** Every sentence already in the app, so a reply can't add a repeat. */
  existing: { sentence: string }[]
}> {
  const register = input.register ?? 'polite'
  const firstDone = input.abilities.find((a) => a.id === 'talk-today')?.status === 'done'
  const [learner, path, bank] = await Promise.all([
    collectLearnerContext(input),
    loadLessonPath(input.languageId, register),
    loadWordBank(input.languageId, input.stash, firstDone, register),
  ])
  const seed = getPhraseUnit(input.languageId, register)
  const finishedUnits = path.units.filter((u) => path.cleared.includes(u.id))
  const done = [
    ...(seed && firstDone
      ? [{ title: seed.title, sentence: seed.targetSentence, gloss: seed.targetGloss }]
      : []),
    ...finishedUnits.map((u) => ({ title: u.title, sentence: u.sentence, gloss: u.gloss })),
  ]
  const queued = path.units
    .filter((u) => !path.cleared.includes(u.id))
    .map((u) => ({ title: u.title, sentence: u.sentence }))
  const brief = buildLessonsBrief({ learner, done, queued, bank })
  const count = (state: string) => bank.words.filter((w) => w.state === state).length
  const existing = [
    ...path.units.map((u) => ({ sentence: u.sentence })),
    // The first lesson at both speech levels, and the polite built-ins under a casual path.
    ...(['polite', 'casual'] as const).flatMap((level) => {
      const first = getPhraseUnit(input.languageId, level)
      return first ? [{ sentence: first.targetSentence }] : []
    }),
    ...builtInLessons(input.languageId, 'polite').map((u) => ({ sentence: u.sentence })),
    ...builtInLessons(input.languageId, 'casual').map((u) => ({ sentence: u.sentence })),
  ]
  return {
    brief,
    path,
    existing,
    stats: {
      done: done.length,
      known: count('known'),
      learning: count('learning'),
      want: count('want'),
      shaky: count('slipping'),
      journal: bank.journal.length,
      songs: bank.songs.length + bank.listening.length,
    },
  }
}
