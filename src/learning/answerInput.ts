import type { LanguageId } from '../data/languages'
import { romajiToKana, type KanaMode } from './kana'

/** How Japanese answer boxes treat romaji. Kept across lessons. */
export type TypeMode = KanaMode | 'off'

const MODE_KEY = 'mandarina.kanaMode'

export function readTypeMode(): TypeMode {
  try {
    const saved = localStorage.getItem(MODE_KEY)
    return saved === 'katakana' || saved === 'off' ? saved : 'hiragana'
  } catch {
    return 'hiragana'
  }
}

export function saveTypeMode(mode: TypeMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode)
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/**
 * The text to check. A Japanese answer may end in a romaji piece still
 * waiting for its next key ("hon" → "ほn"); finish it before comparing.
 */
export function finishAnswer(value: string, languageId: LanguageId): string {
  if (languageId !== 'ja') return value
  const mode = readTypeMode()
  return mode === 'off' ? value : romajiToKana(value, { mode, final: true })
}
