import { describe, expect, it } from 'vitest'
import { kanaAnswer, kanaTiles, romajiToKana, toHiragana, toKatakana } from './kana'

const done = (s: string) => romajiToKana(s, { final: true })

describe('romajiToKana', () => {
  it('turns plain syllables into hiragana', () => {
    expect(done('gakusei')).toBe('がくせい')
    expect(done('kyou wa shigoto wo shimasu')).toBe('きょう わ しごと を します')
    expect(done('ikura desuka')).toBe('いくら ですか')
  })

  it('takes Hepburn and kunrei spellings', () => {
    expect(done('shi')).toBe(done('si'))
    expect(done('chi')).toBe(done('ti'))
    expect(done('tsu')).toBe(done('tu'))
    expect(done('fu')).toBe(done('hu'))
    expect(done('ja')).toBe(done('zya'))
  })

  it('handles ん before consonants, at the end, and as nn', () => {
    expect(done('konnichiha')).toBe('こんにちは')
    expect(done('konnnichiha')).toBe('こんにちは')
    expect(done('sensei')).toBe('せんせい')
    expect(done("kin'en")).toBe('きんえん')
    expect(done('hon')).toBe('ほん')
    expect(done('nn')).toBe('ん')
  })

  it('doubles consonants with a small っ', () => {
    expect(done('kitte')).toBe('きって')
    expect(done('matcha')).toBe('まっちゃ')
    expect(done('zasshi')).toBe('ざっし')
  })

  it('gives katakana for uppercase or katakana mode', () => {
    expect(done('KO-HI-')).toBe('コーヒー')
    expect(romajiToKana('ko-hi-', { mode: 'katakana', final: true })).toBe('コーヒー')
  })

  it('waits on a syllable that is still being typed', () => {
    expect(romajiToKana('k')).toBe('k')
    expect(romajiToKana('gakuse')).toBe('がくせ')
    expect(romajiToKana('ky')).toBe('ky')
    expect(romajiToKana('hon')).toBe('hon'.replace('ho', 'ほ'))
    expect(romajiToKana('ほn')).toBe('ほn')
  })

  it('leaves kana and kanji alone, so it can run on every keystroke', () => {
    expect(done('学生です')).toBe('学生です')
    expect(done(done('gakusei'))).toBe('がくせい')
    expect(done('学生desu')).toBe('学生です')
  })
})

describe('kana helpers', () => {
  it('folds between hiragana and katakana', () => {
    expect(toHiragana('コーヒー')).toBe('こーひー')
    expect(toKatakana('こーひー')).toBe('コーヒー')
  })

  it('finds the kana answer, ignoring punctuation', () => {
    expect(kanaAnswer('いくら')).toBe('いくら')
    expect(kanaAnswer('これはいくらですか。')).toBe('これはいくらですか')
    expect(kanaAnswer('学生')).toBeNull()
  })

  it('builds tiles with every answer kana plus lures in the same script', () => {
    const tiles = kanaTiles('コーヒー', { lures: 3, rng: () => 0.3 })
    expect(tiles).toEqual(expect.arrayContaining(['コ', 'ー', 'ヒ']))
    expect(tiles).toHaveLength(6)
    expect(tiles.every((t) => !/[ぁ-ゖ]/.test(t))).toBe(true)
    expect(kanaTiles('学生')).toEqual([])
  })
})
