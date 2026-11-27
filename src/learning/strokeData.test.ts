import { describe, expect, it } from 'vitest'
import zh from '../data/strokes/zh.json'
import ja from '../data/strokes/ja.json'
import {
  FIRST_CHARACTERS,
  HIRAGANA_YOON,
  KATAKANA_YOON,
  writingSetsFor,
} from '../data/writingCharts'
import {
  finishMessage,
  mistakeMessage,
  quizChars,
  strokeLanguage,
  type StrokeTable,
} from './strokeData'

function missing(table: StrokeTable, glyphs: string[]): string[] {
  return glyphs.flatMap((glyph) => (quizChars(glyph) ?? []).filter((char) => !table[char]))
}

describe('stroke data', () => {
  it('covers every Chinese character the app teaches', () => {
    const glyphs = [
      ...writingSetsFor('zh').flatMap((set) => set.marks.map((mark) => mark.glyph)),
      ...FIRST_CHARACTERS.map((cell) => cell.glyph),
    ]
    expect(missing(zh as StrokeTable, glyphs)).toEqual([])
  })

  it('covers every kana the app teaches, including small-ya combos', () => {
    const glyphs = [
      ...writingSetsFor('ja').flatMap((set) => set.marks.map((mark) => mark.glyph)),
      ...HIRAGANA_YOON.map((cell) => cell.glyph),
      ...KATAKANA_YOON.map((cell) => cell.glyph),
    ]
    expect(missing(ja as StrokeTable, glyphs)).toEqual([])
  })

  it('counts looped kana strokes once, as a learner writes them', () => {
    const counts: Record<string, number> = {
      あ: 3, お: 3, な: 4, ぬ: 2, は: 3, ほ: 4, ま: 3, み: 2, む: 3, め: 2, よ: 2, る: 1,
      ア: 2, カ: 2, 人: 2, 日: 4, 木: 4,
    }
    const tables = { ...(ja as StrokeTable), ...(zh as StrokeTable) }
    for (const [char, n] of Object.entries(counts)) {
      expect(tables[char].strokes.length, char).toBe(n)
    }
  })

  it('keeps one median per stroke', () => {
    for (const table of [zh, ja] as StrokeTable[]) {
      for (const [char, data] of Object.entries(table)) {
        expect(data.medians.length, char).toBe(data.strokes.length)
      }
    }
  })
})

describe('quizChars', () => {
  it('splits kana combos into characters', () => {
    expect(quizChars('きゃ')).toEqual(['き', 'ゃ'])
    expect(quizChars('人')).toEqual(['人'])
  })

  it('leaves pinyin and Latin marks to free tracing', () => {
    expect(quizChars('ba')).toBeNull()
    expect(quizChars('nǚ')).toBeNull()
  })

  it('only checks strokes for Chinese and Japanese', () => {
    expect(strokeLanguage('zh')).toBe('zh')
    expect(strokeLanguage('ja')).toBe('ja')
    expect(strokeLanguage('ko')).toBeNull()
    expect(strokeLanguage('ar')).toBeNull()
  })
})

describe('messages', () => {
  it('names the direction when a stroke is backwards', () => {
    expect(mistakeMessage({ strokeNum: 1, isBackwards: true, mistakesOnStroke: 1 }, 4)).toMatch(
      /Stroke 2 of 4 goes the other way/,
    )
  })

  it('points at the hint after three misses', () => {
    expect(mistakeMessage({ strokeNum: 0, isBackwards: false, mistakesOnStroke: 3 }, 2)).toMatch(
      /glowing/,
    )
  })

  it('counts slips on finish', () => {
    expect(finishMessage(0)).toMatch(/Clean/)
    expect(finishMessage(1)).toMatch(/1 slip\./)
    expect(finishMessage(3)).toMatch(/3 slips/)
  })
})
