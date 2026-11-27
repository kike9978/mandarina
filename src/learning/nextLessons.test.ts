import { describe, expect, it } from 'vitest'
import { briefLeaksJargon, type TutorBriefInput } from './tutorPack'
import { buildLessonsBrief, parseLessonsReply } from './nextLessons'
import { toPhraseUnit } from './journeyPack'

const learner: TutorBriefInput = {
  languageName: 'Japanese',
  writingSystem: 'kana & kanji',
  scriptFamiliarity: 'Some kana',
  goalTitle: 'Travel & get around',
  phraseReady: true,
  scriptWarmupNeeded: false,
  latinSounds: false,
  abilities: [],
  known: [{ surface: '駅', reading: 'えき', gloss: 'station' }],
  weakSpots: [{ surface: '仕事', skill: 'writing' }],
}

describe('next lessons prompt', () => {
  const brief = buildLessonsBrief({
    learner,
    done: [{ title: 'Find the station', sentence: '駅はどこですか。', gloss: 'Where is the station?' }],
    queued: [{ title: 'Buy a ticket', sentence: '切符をください。' }],
  })

  it('carries the learner state', () => {
    expect(brief).toContain('Travel & get around')
    expect(brief).toContain('駅はどこですか。')
    expect(brief).toContain('切符をください。')
    expect(brief).toContain('駅 (えき) = station')
    expect(brief).toContain('仕事 (missed when trying to write it)')
    expect(brief).toContain('Write 3 lessons')
    expect(brief).toContain('furigana')
  })

  it('asks for the learner speech level', () => {
    const casual = buildLessonsBrief({ learner: { ...learner, register: 'casual' }, done: [], queued: [] })
    expect(casual).toContain('Speech level: casual')
    expect(casual).toContain('Write every lesson at the casual speech level.')
  })

  it('never lists a word as both known and slipping', () => {
    const bankBrief = buildLessonsBrief({
      learner,
      done: [],
      queued: [],
      bank: {
        words: [
          { surface: '駅', gloss: 'station', state: 'known', sources: ['lesson'] },
          { surface: '水', gloss: 'water', state: 'slipping', sources: ['stash'], missed: 'listening' },
        ],
        journal: [],
        said: [],
        songs: [],
        listening: [],
        writingSets: [],
      },
    })
    expect(bankBrief).toContain('- 水 (missed when trying to hear it)')
    // learner.weakSpots says 仕事, but the bank decides.
    expect(bankBrief).not.toContain('仕事 (missed')
  })

  it('never talks about schedules', () => {
    expect(briefLeaksJargon(brief)).toBe(false)
  })
})

describe('parsing a lessons reply', () => {
  const reply = `Sure! Here you go:
{"language":"Japanese","units":[
 {"title":"Buy a ticket","sentence":"切符をください。","gloss":"A ticket, please.","chunks":["切符を","ください"],"ask":"切符","askGloss":"ticket","reading":"きっぷ","lure":"ください","boss":"At the ticket window.","partner":{"surface":"ください","gloss":"please give me"},"parts":[{"text":"切符","reading":"きっぷ"},{"text":"をください。"}]},
 {"title":"Ask the time","sentence":"今何時ですか。","gloss":"What time is it now?","chunks":["今","何時ですか"],"ask":"何時","askGloss":"what time","lure":"今","boss":"You missed your watch."},
 {"title":"Find the station","sentence":"駅はどこですか。","gloss":"Where is the station?","chunks":["駅は","どこですか"],"ask":"駅","askGloss":"station","reading":"えき","lure":"どこですか","boss":"Lost."}
]}`

  it('keeps good lessons, drops ones without readings and repeats', () => {
    const parsed = parseLessonsReply(reply, 'Japanese', 'ja', [{ sentence: '駅はどこですか。' }])
    expect(parsed.error).toBeUndefined()
    expect(parsed.units.map((u) => u.title)).toEqual(['Buy a ticket'])
    expect(parsed.skipped).toBe(2)
    const unit = parsed.units[0]
    expect(unit.parts?.[0]).toEqual({ text: '切符', reading: 'きっぷ' })
    expect(unit.partner?.surface).toBe('ください')
    const phrase = toPhraseUnit(unit, 'ja')
    expect(phrase.sentenceParts).toEqual(unit.parts)
    expect(phrase.items[1].id).toMatch(/^lesson-[a-z0-9]+-partner$/)
  })

  it('accepts a single unit', () => {
    const one = parseLessonsReply(
      '{"language":"Spanish","unit":{"title":"Say hi","sentence":"Hola, ¿qué tal?","gloss":"Hi, how are you?","chunks":["Hola","¿qué tal?"],"ask":"Hola","askGloss":"hi","lure":"¿qué tal?","boss":"Meeting a neighbor."}}',
      'Spanish',
      'es',
      [],
    )
    expect(one.units).toHaveLength(1)
  })

  it('drops reading spans that do not match the sentence', () => {
    const bad = reply.replace('{"text":"をください。"}', '{"text":"を"}')
    const parsed = parseLessonsReply(bad, 'Japanese', 'ja', [])
    expect(parsed.units[0].parts).toBeUndefined()
  })

  it('accepts a reply that calls the language by another name', () => {
    const zh = parseLessonsReply(
      '{"language":"Chinese","units":[{"title":"Say thanks","sentence":"谢谢你。","gloss":"Thank you.","chunks":["谢谢","你"],"ask":"谢谢","askGloss":"thanks","reading":"xiè xie","lure":"你","boss":"A friend helps you."}]}',
      'Mandarin Chinese',
      'zh',
      [],
    )
    expect(zh.error).toBeUndefined()
    expect(zh.units).toHaveLength(1)
  })

  it('drops a repeat of the first lesson', () => {
    const one = parseLessonsReply(
      '{"language":"Japanese","units":[{"title":"Today","sentence":"今日は仕事をします。","gloss":"I work today.","chunks":["今日は","仕事を","します"],"ask":"仕事","askGloss":"work","reading":"しごと","lure":"します","boss":"x"}]}',
      'Japanese',
      'ja',
      [{ sentence: '今日は仕事をします。' }],
    )
    expect(one.units).toHaveLength(0)
    expect(one.error).toMatch(/already/)
  })

  it('explains a broken paste', () => {
    expect(parseLessonsReply('nope', 'Japanese', 'ja', []).error).toMatch(/not valid JSON/)
    expect(parseLessonsReply('{"language":"Korean","units":[]}', 'Japanese', 'ja', []).error).toBeTruthy()
  })

  it('never offers the right meaning as a wrong answer', () => {
    const parsed = parseLessonsReply(
      '{"language":"Spanish","units":[{"title":"Plan","sentence":"Hasta mañana.","gloss":"See you tomorrow.","chunks":["Hasta","mañana"],"ask":"mañana","askGloss":"tomorrow","lure":"Hasta","boss":"Leaving work."}]}',
      'Spanish',
      'es',
      [],
    )
    const options = toPhraseUnit(parsed.units[0], 'es').turnOptions
    expect(options.filter((o) => o.label === 'tomorrow')).toHaveLength(1)
  })
})
