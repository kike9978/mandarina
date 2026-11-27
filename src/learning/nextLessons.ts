import type { Ability, StashedPhrase } from '../data/fixtures'
import { getPhraseUnit } from '../data/fixtures'
import { languageById, type LanguageId, type ScriptFamiliarity } from '../data/languages'
import {
  extractLessonUnits,
  loadLessonPath,
  parseJourneyPack,
  type JourneyUnit,
  type LessonPath,
} from './journeyPack'
import { collectLearnerContext } from './tutorSnapshot'
import { languageLockLine, type TutorBriefInput } from './tutorPack'

/** How many lessons one prompt asks for. Small enough to stay on target, big enough to last a few days. */
export const LESSONS_PER_PROMPT = 3
export const MAX_LESSONS_PER_PASTE = 5

export interface LessonBriefInput {
  learner: TutorBriefInput
  /** Lessons the learner finished, oldest first. */
  done: { title: string; sentence: string; gloss: string }[]
  /** Lessons already waiting on the path. */
  queued: { title: string; sentence: string }[]
  count?: number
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
  const knownLines = learner.known.length
    ? learner.known
        .slice(0, 30)
        .map((k) => `- ${k.surface}${k.reading ? ` (${k.reading})` : ''} = ${k.gloss}`)
        .join('\n')
    : '- nothing yet'
  const weakLines = learner.weakSpots.length
    ? learner.weakSpots
        .slice(0, 6)
        .map((w) => `- ${w.surface} (missed when trying to ${skillVerb(w.skill)} it)`)
        .join('\n')
    : '- nothing lately'
  const tips = (learner.coachTips ?? []).filter(Boolean)
  const tipLines = tips.length ? `\nKeep these coaching rules\n${tips.map((t) => `- ${t}`).join('\n')}\n` : ''
  const aid = languageId && AID_RULE[languageId] ? `\n${AID_RULE[languageId]}` : ''

  return `You are a language coach writing the next lessons for one learner. Reply with ONLY JSON (no intro). I will paste it back into the Mandarina app.
${languageLockLine(learner.languageName)}

Learner
- Language: ${learner.languageName} (${learner.writingSystem})
- Reading the writing system: ${learner.scriptFamiliarity}
- Goal: ${learner.goalTitle}

Lessons finished (do not repeat these sentences)
${doneLines}
${queuedLines}
Words they have (reuse them)
${knownLines}

Slipping lately (bring one of these back in the first lesson)
${weakLines}
${tipLines}
What to write
Write ${count} lessons that follow on from the finished ones and move toward the goal "${learner.goalTitle}".
- Each lesson is one short sentence (under 8 words) a person really says in daily life.
- Each lesson adds ONE new useful word or pattern and reuses words they have. At most 2 new words per lesson.
- Order them easiest first. Each one builds on the one before.
- Keep the level just above what they finished. No rare words or long grammar.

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
      error: 'Those lessons are already on your path. Nothing new was added.',
    }
  }
  return { units: fresh, skipped: wrapped.total - fresh.length }
}

/** Everything the prompt needs, read fresh from the device. */
export async function snapshotLessonsBrief(input: {
  languageId: LanguageId
  scriptFamiliarity: ScriptFamiliarity
  goalId: string
  abilities: Ability[]
  stash: StashedPhrase[]
}): Promise<{ brief: string; path: LessonPath; stats: { done: number; known: number; shaky: number } }> {
  const [learner, path] = await Promise.all([
    collectLearnerContext(input),
    loadLessonPath(input.languageId),
  ])
  const seed = getPhraseUnit(input.languageId)
  const firstDone = input.abilities.find((a) => a.id === 'talk-today')?.status === 'done'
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
  // Words from finished lessons count as words they have.
  const lessonWords = finishedUnits.flatMap((u) => [
    { surface: u.ask, gloss: u.askGloss, reading: u.reading },
    ...(u.partner ? [u.partner] : []),
  ])
  const known = [...learner.known, ...lessonWords]
  const brief = buildLessonsBrief({ learner: { ...learner, known }, done, queued })
  return {
    brief,
    path,
    stats: { done: done.length, known: known.length, shaky: learner.weakSpots.length },
  }
}
