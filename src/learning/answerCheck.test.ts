import { describe, expect, it } from 'vitest'
import { getPhraseUnit } from '../data/fixtures'
import { accentOnlyMiss, checkRecall, saidTarget, samePhrase, soundsOnlyMiss } from './templateBridge'

describe('typed answers', () => {
  it('ignores Spanish and Arabic question marks and commas', () => {
    expect(samePhrase('Cuánto cuesta', '¿Cuánto cuesta?')).toBe(true)
    expect(samePhrase('Un café por favor', 'Un café, por favor.')).toBe(true)
    expect(samePhrase('أَيْنَ الْمَحَطَّةُ', 'أَيْنَ الْمَحَطَّةُ؟')).toBe(true)
  })

  it('treats a missing accent as a nudge, not a miss', () => {
    expect(samePhrase('cafe', 'café')).toBe(false)
    expect(accentOnlyMiss('cafe', 'café')).toBe(true)
    expect(accentOnlyMiss('manana', 'mañana')).toBe(true)
    expect(accentOnlyMiss('Donde esta la estacion', '¿Dónde está la estación?')).toBe(true)
  })

  it('still misses a wrong word', () => {
    expect(accentOnlyMiss('cafe', 'café')).toBe(true)
    expect(accentOnlyMiss('te', 'café')).toBe(false)
    expect(accentOnlyMiss('café', 'café')).toBe(false)
    expect(accentOnlyMiss('', 'café')).toBe(false)
  })

  it('keeps kana voicing marks: か is not が', () => {
    expect(accentOnlyMiss('かくせい', 'がくせい')).toBe(false)
  })
})

describe('Japanese sounds-only misses', () => {
  const ja = getPhraseUnit('ja')!

  it('nudges a particle typed the way it sounds', () => {
    expect(saidTarget('きょうわしごとおします', ja)).toBe(false)
    expect(soundsOnlyMiss('きょうわしごとおします', ja)).toBe(true)
    expect(soundsOnlyMiss('今日はしごとをします', ja)).toBe(false)
  })

  it('nudges a katakana word typed in hiragana', () => {
    expect(soundsOnlyMiss('こーひー', { targetSentence: 'コーヒー' })).toBe(true)
    expect(soundsOnlyMiss('こーひ', { targetSentence: 'コーヒー' })).toBe(false)
  })
})

describe('checkRecall', () => {
  it('takes the kana reading for a kanji word', () => {
    const word = { surface: '学生', reading: 'がくせい' }
    expect(checkRecall('学生', word, { languageId: 'ja' })).toBe('exact')
    expect(checkRecall('がくせい', word, { languageId: 'ja' })).toBe('exact')
    expect(checkRecall('かくせい', word, { languageId: 'ja' })).toBe('miss')
  })

  it('keeps the script when the step is about writing', () => {
    const word = { surface: '学生', reading: 'がくせい' }
    expect(checkRecall('がくせい', word, { languageId: 'ja', writing: true })).toBe('miss')
  })

  it('takes pinyin with or without tones for Chinese', () => {
    const word = { surface: '学生', reading: 'xuéshēng' }
    expect(checkRecall('xuesheng', word, { languageId: 'zh' })).toBe('exact')
    expect(checkRecall('xuéshēng', word, { languageId: 'zh' })).toBe('exact')
  })

  it('does not take romanization for other scripts', () => {
    expect(checkRecall('oneul', { surface: '오늘', reading: 'oneul' }, { languageId: 'ko' })).toBe('miss')
  })

  it('still nudges accents and katakana', () => {
    expect(checkRecall('cafe', { surface: 'café' }, { languageId: 'es' })).toBe('accent')
    expect(checkRecall('こーひー', { surface: 'コーヒー' }, { languageId: 'ja' })).toBe('sounds')
  })
})
