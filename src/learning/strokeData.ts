import type { LanguageId } from '../data/languages'

/** One character's strokes as hanzi-writer reads them (SVG outlines + centre lines). */
export interface StrokeChar {
  strokes: string[]
  medians: number[][][]
}

export type StrokeTable = Record<string, StrokeChar>

export type StrokeLanguage = 'zh' | 'ja'

const CJK = /[぀-ヿ㐀-鿿]/u

/** Languages whose marks have stroke-order data (built by scripts/build-stroke-data.ts). */
export function strokeLanguage(languageId: LanguageId): StrokeLanguage | null {
  return languageId === 'zh' || languageId === 'ja' ? languageId : null
}

/**
 * The characters to check, in writing order, or null when the glyph is not
 * a character with strokes (pinyin like “ba” stays on the free tracing pad).
 */
export function quizChars(glyph: string): string[] | null {
  const chars = [...glyph]
  if (!chars.length || !chars.every((char) => CJK.test(char))) return null
  return chars
}

/** True when this mark gets a stroke-order check rather than free tracing. */
export function hasStrokeCheck(glyph: string, languageId: LanguageId): boolean {
  return Boolean(strokeLanguage(languageId) && quizChars(glyph))
}

const cache = new Map<StrokeLanguage, Promise<StrokeTable>>()

/** Loaded on first use so the data stays out of the main bundle. */
export function loadStrokeTable(lang: StrokeLanguage): Promise<StrokeTable> {
  let table = cache.get(lang)
  if (!table) {
    table =
      lang === 'zh'
        ? import('../data/strokes/zh.json').then((mod) => mod.default as StrokeTable)
        : import('../data/strokes/ja.json').then((mod) => mod.default as StrokeTable)
    cache.set(lang, table)
  }
  return table
}

export interface StrokeEvent {
  strokeNum: number
  isBackwards: boolean
  mistakesOnStroke: number
}

/** What to tell the learner after a stroke the checker rejected. */
export function mistakeMessage(event: StrokeEvent, totalStrokes: number): string {
  const which = `Stroke ${event.strokeNum + 1} of ${totalStrokes}`
  if (event.isBackwards) return `${which} goes the other way. Start from the other end.`
  if (event.mistakesOnStroke >= 3) return `${which} is glowing. Follow it.`
  return `${which} is not that one. Check the order and where it starts.`
}

/** How clean a finished character was, from its slip count. */
export function finishMessage(totalMistakes: number): string {
  if (totalMistakes === 0) return 'Clean. Every stroke in order.'
  if (totalMistakes === 1) return 'Done, with 1 slip.'
  return `Done, with ${totalMistakes} slips. Try it again for a clean one.`
}
