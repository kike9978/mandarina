import { describe, expect, it } from 'vitest'
import { getPhraseUnit } from './fixtures'
import { CASUAL_VARIANTS, REGISTER_NOTES, defaultRegisterFor } from './register'
import { saidAltRegister, saidTarget } from '../learning/templateBridge'
import { MockConversationProvider } from '../learning/conversation'
import { buildTutorBrief } from '../learning/tutorPack'
import { buildSceneBrief } from '../learning/scenePaste'
import { LANGUAGES } from './languages'

describe('speech level on the first lesson', () => {
  it('defaults to polite and keeps the shipped line', () => {
    const ja = getPhraseUnit('ja')!
    expect(ja.register).toBe('polite')
    expect(ja.targetSentence).toBe('今日は仕事をします。')
    expect(ja.altRegister?.targetSentence).toBe('今日は仕事する。')
  })

  it('swaps the line, chunks and items for casual but keeps the unit id', () => {
    const polite = getPhraseUnit('ja', 'polite')!
    const casual = getPhraseUnit('ja', 'casual')!
    expect(casual.id).toBe(polite.id)
    expect(casual.targetSentence).toBe('今日は仕事する。')
    expect(casual.buildChunks.join('')).toBe('今日は仕事する')
    expect(casual.items.map((i) => i.surface)).toContain('する')
    expect(casual.altRegister?.register).toBe('polite')
  })

  it('has no alternate where both levels say the same line', () => {
    for (const id of ['zh', 'es', 'ar'] as const) {
      expect(REGISTER_NOTES[id].sameLine).toBe(true)
      const unit = getPhraseUnit(id, 'casual')!
      expect(unit.altRegister).toBeUndefined()
      expect(unit.targetSentence).toBe(getPhraseUnit(id, 'polite')!.targetSentence)
    }
  })

  it('every casual variant rebuilds into its own sentence', () => {
    for (const [id, v] of Object.entries(CASUAL_VARIANTS)) {
      const strip = (s: string) => s.replace(/[\s。.]/g, '')
      expect(strip(v!.buildChunks.join('')), id).toBe(strip(v!.targetSentence))
    }
  })

  it('every language has notes for both levels', () => {
    for (const lang of LANGUAGES) {
      expect(REGISTER_NOTES[lang.id].polite).toBeTruthy()
      expect(REGISTER_NOTES[lang.id].casual).toBeTruthy()
    }
  })

  it('suggests casual only for the fun goal', () => {
    expect(defaultRegisterFor('fun')).toBe('casual')
    expect(defaultRegisterFor('work')).toBe('polite')
    expect(defaultRegisterFor('daily')).toBe('polite')
  })
})

describe('saying it at the other level', () => {
  it('spots the casual form while practicing polite', () => {
    const ja = getPhraseUnit('ja', 'polite')!
    expect(saidTarget('きょうはしごとする', ja)).toBe(false)
    expect(saidAltRegister('きょうはしごとする', ja)).toBe(true)
    expect(saidAltRegister('今日は仕事をします', ja)).toBe(false)
  })

  it('spots polite forms while practicing casual', () => {
    const ko = getPhraseUnit('ko', 'casual')!
    expect(saidTarget('오늘은 일해', ko)).toBe(true)
    expect(saidAltRegister('오늘은 일해요.', ko)).toBe(true)
    const id = getPhraseUnit('id', 'casual')!
    expect(saidAltRegister('Hari ini saya kerja', id)).toBe(true)
  })

  it('a wrong line is not the other level', () => {
    const ja = getPhraseUnit('ja', 'polite')!
    expect(saidAltRegister('しごとする', ja)).toBe(false)
  })
})

describe('boss chat', () => {
  it('lets a casual learner pass with the polite line', async () => {
    const chat = new MockConversationProvider()
    const ko = getPhraseUnit('ko', 'casual')!
    await chat.start(ko)
    const first = await chat.reply(ko, '오늘은 일해요.')
    expect(first.correction).toBeUndefined()
    expect(first.usedTarget).toBe(true)
  })

  it('corrects casual speech to a coworker with a register note', async () => {
    const chat = new MockConversationProvider()
    const ja = getPhraseUnit('ja', 'polite')!
    await chat.start(ja)
    const first = await chat.reply(ja, '今日は仕事する。')
    expect(first.correction?.why).toMatch(/casual form/)
    expect(first.correction?.expected).toBe('今日は仕事をします。')
  })
})

describe('briefs carry the speech level', () => {
  it('tutor brief names the level', () => {
    const brief = buildTutorBrief({
      languageName: 'Japanese',
      writingSystem: 'Kana',
      scriptFamiliarity: 'some',
      goalTitle: 'Just for fun / media',
      register: 'casual',
      phraseReady: true,
      scriptWarmupNeeded: false,
      latinSounds: false,
      abilities: [],
      known: [],
      weakSpots: [],
    })
    expect(brief).toMatch(/Speech level: casual/)
  })

  it('scene brief names who you are talking to', () => {
    const brief = buildSceneBrief({
      languageName: 'Korean',
      sentence: '오늘은 일해요.',
      gloss: "I'm working today.",
      register: 'polite',
    })
    expect(brief).toMatch(/coworker/)
  })
})

describe('later built-in lessons', () => {
  it('carry their style and the other-style line', async () => {
    const { builtInLessons, toPhraseUnit } = await import('../learning/journeyPack')
    const [casualIntro] = builtInLessons('ja', 'casual')
    const unit = toPhraseUnit(casualIntro, 'ja', 'casual')
    expect(unit.targetSentence).toBe('学生だよ。')
    expect(unit.register).toBe('casual')
    expect(unit.altRegister?.targetSentence).toBe('学生です。')
    expect(saidAltRegister('がくせいです', unit)).toBe(true)
    // Same id at both levels, so lesson credit survives a switch.
    expect(builtInLessons('ja', 'polite')[0].id).toBe(casualIntro.id)
  })

  it('pasted lessons get no style fields', async () => {
    const { toPhraseUnit } = await import('../learning/journeyPack')
    const unit = toPhraseUnit(
      { id: 'journey:x', title: 'x', sentence: '水です。', gloss: 'Water.', chunks: ['水', 'です'], ask: '水', askGloss: 'water', lure: 'です', boss: 'b' },
      'ja',
      'casual',
    )
    expect(unit.register).toBeUndefined()
    expect(unit.altRegister).toBeUndefined()
  })
})

describe('reviews follow the speech level', () => {
  it('a casual Indonesian learner is not asked for saya', async () => {
    const { offRegisterSkip, offRegisterWords } = await import('../learning/journeyPack')
    const skip = offRegisterSkip('id', 'casual')
    expect(skip('saya')).toBe(true)
    expect(skip('Saya')).toBe(true)
    expect(skip('aku')).toBe(false)
    // Words both levels share stay in reviews.
    expect(skip('kerja')).toBe(false)
    expect(skip('mahasiswa')).toBe(false)
    expect(offRegisterWords('id', 'polite').has('aku')).toBe(true)
  })

  it('Japanese casual skips the polite endings only', async () => {
    const { offRegisterSkip } = await import('../learning/journeyPack')
    const skip = offRegisterSkip('ja', 'casual')
    expect(skip('します')).toBe(true)
    expect(skip('です')).toBe(true)
    expect(skip('仕事')).toBe(false)
  })

  it('languages with one line at both levels skip nothing', async () => {
    const { offRegisterWords } = await import('../learning/journeyPack')
    expect(offRegisterWords('zh', 'casual').size).toBe(0)
  })

  it('a casual partner word gets its own id', async () => {
    const { builtInLessons, toPhraseUnit } = await import('../learning/journeyPack')
    const polite = toPhraseUnit(builtInLessons('id', 'polite')[0], 'id', 'polite')
    const casual = toPhraseUnit(builtInLessons('id', 'casual')[0], 'id', 'casual')
    const partner = (u: typeof polite, word: string) =>
      u.items.find((i) => i.surface === word)?.id
    expect(partner(casual, 'Aku')).toMatch(/-partner-casual$/)
    expect(partner(polite, 'Saya')).toMatch(/-partner$/)
  })
})
