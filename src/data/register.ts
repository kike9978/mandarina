import type { GoalId, LanguageId } from './languages'
import type { PhraseUnit, RubySpan, SpotChunk, UnitItem } from './fixtures'

/**
 * Speech level the learner practices. Polite is the safe default with
 * strangers, staff and coworkers; casual is for friends and family.
 */
export type Register = 'polite' | 'casual'

export const REGISTERS: Register[] = ['polite', 'casual']

export const REGISTER_OPTIONS: Record<
  Register,
  { title: string; blurb: string }
> = {
  polite: {
    title: 'Polite',
    blurb: 'Strangers, shops, coworkers. Safe with anyone.',
  },
  casual: {
    title: 'Casual',
    blurb: 'Friends, family, people your age. Sounds like shows and chats.',
  },
}

export function isRegister(value: unknown): value is Register {
  return value === 'polite' || value === 'casual'
}

/** Suggested level for a goal. The learner can always switch. */
export function defaultRegisterFor(goalId: GoalId | string): Register {
  return goalId === 'fun' ? 'casual' : 'polite'
}

export function otherRegister(register: Register): Register {
  return register === 'polite' ? 'casual' : 'polite'
}

/** How a language marks politeness, in one line per level. */
export interface RegisterNote {
  /** True when the first lesson line is the same at both levels. */
  sameLine: boolean
  polite: string
  casual: string
}

export const REGISTER_NOTES: Record<LanguageId, RegisterNote> = {
  ja: {
    sameLine: false,
    polite: 'します is the polite ending. Use it with strangers, staff and coworkers.',
    casual: 'する is the plain form. Use it with friends and family, not your boss.',
  },
  ko: {
    sameLine: false,
    polite: 'The -요 ending (해요) is polite. It works with almost anyone.',
    casual: 'Dropping -요 (해) is 반말, for close friends or younger people only.',
  },
  id: {
    sameLine: false,
    polite: 'Saya is the neutral, polite “I”. Use it with anyone you just met.',
    casual: 'Aku is the casual “I”, for friends and family.',
  },
  zh: {
    sameLine: true,
    polite: 'Mandarin shows respect with 您 (nín) for “you” and 请 (qǐng) for “please”. A line about yourself stays the same.',
    casual: 'Mandarin verbs don’t change for friends. This line works with anyone.',
  },
  es: {
    sameLine: true,
    polite: 'Spanish politeness lives in usted vs tú. This line only talks about you, so it stays the same.',
    casual: 'With friends you say tú to them. This line only talks about you, so it stays the same.',
  },
  ar: {
    sameLine: true,
    polite: 'Arabic shows respect mostly with greetings and titles. This line works with anyone.',
    casual: 'This line works with friends too. Spoken dialects relax it further.',
  },
}

/**
 * Note for a lesson after the first. Languages that change the line get a
 * general note; the rest keep their language note (the line is the same).
 */
export function lessonRegisterNote(languageId: LanguageId, register: Register): string {
  const note = REGISTER_NOTES[languageId]
  if (note?.sameLine) return note[register]
  return register === 'casual'
    ? 'The casual way — for friends and family.'
    : 'The polite way — safe with strangers, staff and coworkers.'
}

/** Fields a register can swap on the shipped first lesson. */
interface RegisterVariant {
  targetSentence: string
  items: UnitItem[]
  buildChunks: string[]
  sentenceParts?: RubySpan[]
  spotChunks?: SpotChunk[]
  turnPromptSurface?: string
}

/**
 * Casual forms of the shipped first lesson. Languages missing here say the
 * same line at both levels (see REGISTER_NOTES.sameLine).
 */
export const CASUAL_VARIANTS: Partial<Record<LanguageId, RegisterVariant>> = {
  ja: {
    targetSentence: '今日は仕事する。',
    items: [
      { id: 'kyo', surface: '今日', reading: 'きょう', gloss: 'today' },
      { id: 'shigoto', surface: '仕事', reading: 'しごと', gloss: 'work' },
      { id: 'suru', surface: 'する', gloss: 'do (casual)' },
    ],
    buildChunks: ['今日は', '仕事', 'する'],
    sentenceParts: [
      { text: '今日', reading: 'きょう' },
      { text: 'は' },
      { text: '仕事', reading: 'しごと' },
      { text: 'する' },
      { text: '。' },
    ],
    spotChunks: [
      {
        id: 'kyo',
        itemId: 'kyo',
        target: true,
        parts: [{ text: '今日', reading: 'きょう' }, { text: 'は' }],
      },
      {
        id: 'shigoto',
        itemId: 'shigoto',
        target: true,
        parts: [{ text: '仕事', reading: 'しごと' }],
      },
      { id: 'suru', itemId: 'suru', target: false, parts: [{ text: 'する' }] },
    ],
  },
  ko: {
    targetSentence: '오늘은 일해.',
    items: [
      { id: 'oneul', surface: '오늘', reading: 'oneul', gloss: 'today' },
      { id: 'il', surface: '일', reading: 'il', gloss: 'work' },
      { id: 'hae', surface: '해', reading: 'hae', gloss: 'do (casual)' },
    ],
    buildChunks: ['오늘은', '일해'],
    spotChunks: [
      { id: 'oneul', itemId: 'oneul', target: true, parts: [{ text: '오늘은' }] },
      { id: 'il', itemId: 'il', target: true, parts: [{ text: '일' }] },
      { id: 'hae', itemId: 'hae', target: false, parts: [{ text: '해' }] },
    ],
  },
  id: {
    targetSentence: 'Hari ini aku kerja.',
    items: [
      { id: 'hari-ini', surface: 'Hari ini', gloss: 'today' },
      { id: 'kerja', surface: 'kerja', gloss: 'work' },
      { id: 'aku', surface: 'aku', gloss: 'I (casual)' },
    ],
    buildChunks: ['Hari', 'ini', 'aku', 'kerja'],
    spotChunks: [
      {
        id: 'hari-ini',
        itemId: 'hari-ini',
        target: true,
        parts: [{ text: 'Hari ini' }],
      },
      { id: 'aku', itemId: 'aku', target: false, parts: [{ text: 'aku' }] },
      { id: 'kerja', itemId: 'kerja', target: true, parts: [{ text: 'kerja' }] },
    ],
  },
}

/** Items that exist only in a register variant, so reviews can track them. */
export function registerOnlyItems(languageId: LanguageId): UnitItem[] {
  return CASUAL_VARIANTS[languageId]?.items ?? []
}

function variantFields(
  polite: PhraseUnit,
  register: Register,
): RegisterVariant & { sentenceParts?: RubySpan[] } {
  const casual = register === 'casual' ? CASUAL_VARIANTS[polite.languageId] : undefined
  if (!casual) {
    return {
      targetSentence: polite.targetSentence,
      items: polite.items,
      buildChunks: polite.buildChunks,
      sentenceParts: polite.sentenceParts,
      spotChunks: polite.spotChunks,
      turnPromptSurface: polite.turnPromptSurface,
    }
  }
  return casual
}

/**
 * The shipped lesson at the learner's level. Keeps the unit id so lesson
 * credit carries over when they switch. Adds `altRegister` when the other
 * level says the line differently, so checks can accept it and the guide can
 * show both.
 */
export function applyRegister(polite: PhraseUnit, register: Register): PhraseUnit {
  const note = REGISTER_NOTES[polite.languageId]
  const mine = variantFields(polite, register)
  const other = otherRegister(register)
  const theirs = variantFields(polite, other)
  const differs = theirs.targetSentence !== mine.targetSentence
  return {
    ...polite,
    targetSentence: mine.targetSentence,
    items: mine.items,
    buildChunks: mine.buildChunks,
    sentenceParts: mine.sentenceParts,
    spotChunks: mine.spotChunks,
    turnPromptSurface: mine.turnPromptSurface ?? polite.turnPromptSurface,
    register,
    registerNote: note?.[register],
    altRegister: differs
      ? {
          register: other,
          targetSentence: theirs.targetSentence,
          sentenceParts: theirs.sentenceParts,
          note: note?.[other] ?? '',
        }
      : undefined,
  }
}

/** Brief line telling a chat model which speech level to write in. */
export function registerBriefLine(register: Register | undefined): string {
  if (!register) return ''
  return register === 'casual'
    ? 'Speech level: casual (friends and family). Use the casual forms the language has, and add a gloss note like “(casual)” when a form would be rude with strangers.'
    : 'Speech level: polite (strangers, shops, work). Use polite forms, not slang or casual endings.'
}
