import { describe, expect, it } from 'vitest'
import { buildWordBank, type WordBankInput } from './wordBank'
import { buildLessonsBrief } from './nextLessons'
import {
  builtInLessons,
  lessonKey,
  parseJourneyPack,
  planLessonItems,
  sameLanguageName,
  toPhraseUnit,
} from './journeyPack'
import { languageById } from '../data/languages'
import type { TutorBriefInput } from './tutorPack'

const base: WordBankInput = {
  lessonWords: [{ surface: '仕事', reading: 'しごと', gloss: 'work' }],
  stash: [
    { id: 's1', surface: '水', reading: 'みず', gloss: 'water', source: 'user' },
    { id: 's2', surface: '電車', reading: 'でんしゃ', gloss: 'train', source: 'lookup' },
    { id: 's3', surface: '雨', reading: 'あめ', gloss: 'rain', source: 'import', sourceId: 'L1' },
  ],
  listeningTitles: new Map([['L1', 'Tokyo vlog']]),
  song: { title: 'Lemon', words: [{ surface: '夢', reading: 'ゆめ', gloss: 'dream' }, { surface: '水', gloss: 'water' }] },
  listens: [{ title: 'Tokyo vlog', listenFor: ['今日|きょう'] }],
  memory: new Map([
    ['仕事', { reps: 4, stability: 12 }],
    ['水', { reps: 1, stability: 2 }],
    ['電車', { reps: 3, stability: 9 }],
  ]),
  slipping: new Map([['電車', 'listening']]),
  journal: ['今日は雨です。'],
  said: ['今日は仕事をします。'],
  writingSets: ['あ row'],
}

describe('word bank', () => {
  const bank = buildWordBank(base)
  const word = (s: string) => bank.words.find((w) => w.surface === s)!

  it('sorts words by what the learner can really do', () => {
    expect(word('仕事').state).toBe('known')
    expect(word('水').state).toBe('learning')
    expect(word('電車').state).toBe('slipping')
    expect(word('電車').missed).toBe('listening')
    expect(word('夢').state).toBe('want')
  })

  it('merges a word picked in two places and remembers where it came from', () => {
    expect(word('水').sources).toEqual(['stash', 'song'])
    expect(word('雨').sources).toEqual(['listening'])
    expect(word('雨').from).toBe('Tokyo vlog')
    expect(word('今日').reading).toBe('きょう')
    expect(word('電車').sources).toEqual(['lookup'])
  })

  it('reaches the lessons prompt', () => {
    const learner: TutorBriefInput = {
      languageName: 'Japanese',
      writingSystem: 'kana & kanji',
      scriptFamiliarity: 'Some kana',
      goalTitle: 'Travel & get around',
      phraseReady: true,
      scriptWarmupNeeded: false,
      latinSounds: false,
      abilities: [],
      known: [],
      weakSpots: [],
    }
    const brief = buildLessonsBrief({ learner, done: [], queued: [], bank })
    expect(brief).toContain('Words they know well')
    expect(brief).toContain('- 仕事 (しごと) = work')
    expect(brief).toContain('夢 (ゆめ) = dream — from a song they like "Lemon"')
    expect(brief).toContain('雨 (あめ) = rain — from something they listen to "Tokyo vlog"')
    expect(brief).toContain('- Songs: Lemon')
    expect(brief).toContain('今日は雨です。')
    expect(brief).toContain('Sentences they have said aloud')
    expect(brief).toContain('Writing they can read without help: あ row')
  })
})

describe('lesson review cards', () => {
  it('gives every lesson its own item ids', () => {
    const lessons = builtInLessons('ja')
    const keys = new Set(lessons.map((l) => lessonKey(l.id)))
    expect(keys.size).toBe(lessons.length)
    const ids = lessons.flatMap((l) => toPhraseUnit(l, 'ja').items.map((i) => i.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('keeps spot chunks pointing at the lesson items', () => {
    const unit = toPhraseUnit(builtInLessons('zh')[0], 'zh')
    const itemIds = new Set(unit.items.map((i) => i.id))
    for (const chunk of unit.spotChunks ?? []) {
      if (chunk.itemId && !chunk.itemId.endsWith('-ctx')) expect(itemIds.has(chunk.itemId)).toBe(true)
    }
  })
})

describe('one review card per word', () => {
  const unit = toPhraseUnit(builtInLessons('ja')[3], 'ja') // 駅はどこですか
  const ask = unit.items[0]

  it('reuses the card of a word met before, preferring the stash copy', () => {
    const plan = planLessonItems(unit, [
      { id: 'ja:phrase:lesson-old-ask', surface: '駅' },
      { id: 'ja:user:stash-9', surface: '駅' },
      { id: 'zh:user:stash-1', surface: 'どこですか' },
    ])
    expect(plan.unit.items[0].id).toBe('user:stash-9')
    expect(plan.unit.spotChunks?.find((c) => c.target)?.itemId).toBe('user:stash-9')
    // Another language's item never counts.
    expect(plan.fresh.map((f) => f.surface)).toEqual(['どこですか'])
  })

  it('adds words seen for the first time', () => {
    const plan = planLessonItems(unit, [])
    expect(plan.unit).toBe(unit)
    expect(plan.fresh.map((f) => f.id)).toEqual([ask.id, unit.items[1].id])
  })

  it('matches the first lesson word even with punctuation or case', () => {
    const es = toPhraseUnit(builtInLessons('es')[2], 'es') // ¿Cuánto cuesta?
    const plan = planLessonItems(es, [{ id: 'es:phrase:cuesta', surface: 'Cuesta.' }])
    expect(plan.unit.items[1].id).toBe('phrase:cuesta')
  })
})

describe('casual built-in lessons', () => {
  it('keep the lesson id so credit survives a switch', () => {
    const polite = builtInLessons('ja', 'polite')
    const casual = builtInLessons('ja', 'casual')
    expect(casual.map((l) => l.id)).toEqual(polite.map((l) => l.id))
    expect(casual[0].sentence).toBe('学生だよ。')
    expect(builtInLessons('ko', 'casual')[1].sentence).toBe('커피 줘.')
  })

  it('stay the same where the language does not change', () => {
    expect(builtInLessons('es', 'casual')).toEqual(builtInLessons('es', 'polite'))
  })

  for (const id of ['ja', 'ko', 'id'] as const) {
    it(`${id} casual lessons pass the import rules`, () => {
      const lessons = builtInLessons(id, 'casual')
      const parsed = parseJourneyPack(
        JSON.stringify({ language: languageById(id).name, units: lessons }),
        languageById(id).name,
        id,
      )
      expect(parsed.units).toHaveLength(lessons.length)
      for (const lesson of lessons) {
        const phrase = toPhraseUnit(lesson, id)
        expect(phrase.spotChunks!.filter((c) => c.target)).toHaveLength(1)
        expect(phrase.spotChunks!.map((c) => c.parts.map((p) => p.text).join(''))).toEqual(lesson.chunks)
        if (lesson.parts) expect(lesson.parts.map((p) => p.text).join('')).toBe(lesson.sentence)
      }
    })
  }
})

describe('language names in replies', () => {
  it('accepts short and native names', () => {
    expect(sameLanguageName('Chinese', 'Mandarin Chinese')).toBe(true)
    expect(sameLanguageName('中文', 'Mandarin Chinese')).toBe(true)
    expect(sameLanguageName('Japanese (日本語)', 'Japanese')).toBe(true)
    expect(sameLanguageName('Español', 'Spanish')).toBe(true)
    expect(sameLanguageName('Korean', 'Japanese')).toBe(false)
  })
})
