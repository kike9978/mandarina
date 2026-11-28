/**
 * Romaji → kana as the learner types, so a Japanese answer needs no Japanese
 * keyboard. Hepburn and kunrei spellings both work (shi/si, chi/ti, tsu/tu).
 * Lowercase gives hiragana; uppercase, or katakana mode, gives katakana.
 */

export type KanaMode = 'hiragana' | 'katakana'

const BASE: Record<string, string> = {
  a: 'あ', i: 'い', u: 'う', e: 'え', o: 'お',
  ka: 'か', ki: 'き', ku: 'く', ke: 'け', ko: 'こ',
  sa: 'さ', shi: 'し', si: 'し', su: 'す', se: 'せ', so: 'そ',
  ta: 'た', chi: 'ち', ti: 'ち', tsu: 'つ', tu: 'つ', te: 'て', to: 'と',
  na: 'な', ni: 'に', nu: 'ぬ', ne: 'ね', no: 'の',
  ha: 'は', hi: 'ひ', fu: 'ふ', hu: 'ふ', he: 'へ', ho: 'ほ',
  ma: 'ま', mi: 'み', mu: 'む', me: 'め', mo: 'も',
  ya: 'や', yu: 'ゆ', yo: 'よ', ye: 'いぇ',
  ra: 'ら', ri: 'り', ru: 'る', re: 'れ', ro: 'ろ',
  wa: 'わ', wo: 'を', wi: 'うぃ', we: 'うぇ',
  ga: 'が', gi: 'ぎ', gu: 'ぐ', ge: 'げ', go: 'ご',
  za: 'ざ', ji: 'じ', zi: 'じ', zu: 'ず', ze: 'ぜ', zo: 'ぞ',
  da: 'だ', di: 'ぢ', du: 'づ', de: 'で', do: 'ど',
  ba: 'ば', bi: 'び', bu: 'ぶ', be: 'べ', bo: 'ぼ',
  pa: 'ぱ', pi: 'ぴ', pu: 'ぷ', pe: 'ぺ', po: 'ぽ',
  vu: 'ゔ', va: 'ゔぁ', vi: 'ゔぃ', ve: 'ゔぇ', vo: 'ゔぉ',
  fa: 'ふぁ', fi: 'ふぃ', fe: 'ふぇ', fo: 'ふぉ',
  she: 'しぇ', che: 'ちぇ', je: 'じぇ',
  tsa: 'つぁ', thi: 'てぃ', dhi: 'でぃ',
  sha: 'しゃ', shu: 'しゅ', sho: 'しょ',
  cha: 'ちゃ', chu: 'ちゅ', cho: 'ちょ',
  ja: 'じゃ', ju: 'じゅ', jo: 'じょ',
  xa: 'ぁ', xi: 'ぃ', xu: 'ぅ', xe: 'ぇ', xo: 'ぉ',
  la: 'ぁ', li: 'ぃ', lu: 'ぅ', le: 'ぇ', lo: 'ぉ',
  xya: 'ゃ', xyu: 'ゅ', xyo: 'ょ', lya: 'ゃ', lyu: 'ゅ', lyo: 'ょ',
  xtsu: 'っ', xtu: 'っ', ltsu: 'っ', ltu: 'っ', xwa: 'ゎ', lwa: 'ゎ',
  '-': 'ー', '.': '。', ',': '、', '?': '？', '!': '！', '~': '〜',
}

// ky- gy- sy- zy- jy- ty- cy- dy- ny- hy- by- py- my- ry- → き + small や…
const YOON: Record<string, string> = {
  k: 'き', g: 'ぎ', s: 'し', z: 'じ', j: 'じ', t: 'ち', c: 'ち', d: 'ぢ',
  n: 'に', h: 'ひ', b: 'び', p: 'ぴ', m: 'み', r: 'り',
}
const SMALL_Y: Record<string, string> = { a: 'ゃ', u: 'ゅ', o: 'ょ' }
for (const [head, kana] of Object.entries(YOON)) {
  for (const [vowel, small] of Object.entries(SMALL_Y)) {
    BASE[`${head}y${vowel}`] ??= kana + small
  }
}

const TABLE = BASE
const KEYS = Object.keys(TABLE)
const MAX_KEY = Math.max(...KEYS.map((k) => k.length))
const VOWELS = 'aeiou'
const isLetter = (c: string | undefined) => !!c && /[a-z]/i.test(c)
const isConvertible = (c: string) => isLetter(c) || c in TABLE || c === "'"

/** Hiragana → katakana. Other characters pass through. */
export function toKatakana(s: string): string {
  return s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60))
}

/** Katakana → hiragana, so コーヒー and こーひー compare as the same sounds. */
export function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
}

/**
 * Turn romaji into kana. Text already in kana or kanji is left alone, so it is
 * safe to run on every keystroke. Unless `final`, a trailing piece that could
 * still become a syllable ("k", "ky", "n") stays as typed.
 */
export function romajiToKana(
  text: string,
  { mode = 'hiragana', final = false }: { mode?: KanaMode; final?: boolean } = {},
): string {
  let out = ''
  let i = 0
  const emit = (kana: string, upper: boolean) => {
    out += mode === 'katakana' || upper ? toKatakana(kana) : kana
  }
  while (i < text.length) {
    const c = text[i]
    if (!isConvertible(c)) {
      out += c
      i += 1
      continue
    }
    const rest = text.slice(i).toLowerCase()
    const upper = c !== c.toLowerCase()
    const next = rest[1]

    if (rest[0] === 'n') {
      // n' and n before a consonant are ん. "nn" is ん unless it starts the
      // next syllable: konnichiha → こんにちは, and konnnichiha works too.
      if (next === "'") {
        emit('ん', upper)
        i += 2
        continue
      }
      if (next === 'n') {
        const after = rest[2]
        const startsSyllable = !!after && (VOWELS.includes(after) || after === 'y')
        emit('ん', upper)
        i += startsSyllable ? 1 : 2
        continue
      }
      if (next !== undefined && (!isLetter(next) || (!VOWELS.includes(next) && next !== 'y'))) {
        emit('ん', upper)
        i += 1
        continue
      }
      if (next === undefined && final) {
        emit('ん', upper)
        i += 1
        continue
      }
    }

    // Doubled consonant (kk, tt, pp, tch) is a small っ.
    if (
      isLetter(next) &&
      !VOWELS.includes(rest[0]) &&
      rest[0] !== 'n' &&
      (next === rest[0] || (rest[0] === 't' && next === 'c'))
    ) {
      emit('っ', upper)
      i += 1
      continue
    }

    let matched = false
    for (let len = Math.min(MAX_KEY, rest.length); len >= 1; len -= 1) {
      const kana = TABLE[rest.slice(0, len)]
      if (kana) {
        emit(kana, upper)
        i += len
        matched = true
        break
      }
    }
    if (matched) continue

    // Still typing a syllable at the end: wait for the next key.
    if (!final && KEYS.some((key) => key.startsWith(rest) && key !== rest)) {
      out += text.slice(i)
      break
    }
    out += c
    i += 1
  }
  return out
}

const HIRAGANA_POOL = [...'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだでどばびぶべぼぱぴぷぺぽ']

const isKana = (c: string) => /[ぁ-ゖァ-ヺー]/.test(c)
const LOOSE_CHAR = /[\s、。．.!?？！,，]/

/** The kana a learner would tap for this answer, or null when it is not all kana. */
export function kanaAnswer(answer: string): string | null {
  const kana = [...answer].filter((c) => !LOOSE_CHAR.test(c))
  return kana.length > 0 && kana.every(isKana) ? kana.join('') : null
}

/**
 * Tiles for "tap it instead": each kana in the answer once, plus a few lures
 * in the same script, shuffled. Punctuation is left out; checks ignore it.
 */
export function kanaTiles(
  answer: string,
  { lures = 3, rng = Math.random }: { lures?: number; rng?: () => number } = {},
): string[] {
  const kana = kanaAnswer(answer)
  if (!kana) return []
  const needed = [...new Set(kana)]
  const katakana = needed.some((c) => /[ァ-ヺ]/.test(c))
  const pool = HIRAGANA_POOL.map((c) => (katakana ? toKatakana(c) : c)).filter(
    (c) => !needed.includes(c),
  )
  const extra: string[] = []
  while (extra.length < lures && pool.length > 0) {
    extra.push(pool.splice(Math.floor(rng() * pool.length), 1)[0])
  }
  const tiles = [...needed, ...extra]
  for (let i = tiles.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[tiles[i], tiles[j]] = [tiles[j], tiles[i]]
  }
  return tiles
}
