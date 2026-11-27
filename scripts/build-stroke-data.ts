/**
 * Builds the stroke-order data the writing quiz checks against.
 *
 * Only the characters the app teaches are kept, so the bundle stays small and works offline.
 *   - Chinese: hanzi-writer-data (Make Me a Hanzi, Arphic Public License)
 *   - Japanese: animCJK graphicsJaKana.txt / graphicsJa.txt (Arphic Public License + LGPL)
 *
 * Usage:
 *   bun scripts/build-stroke-data.ts <dir with graphicsJaKana.txt and graphicsJa.txt>
 *
 * Get the animCJK files from https://github.com/parsimonhi/animCJK (top level of the repo).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FIRST_CHARACTERS,
  HIRAGANA_GRID,
  HIRAGANA_VOICED,
  HIRAGANA_YOON,
  KATAKANA_GRID,
  KATAKANA_VOICED,
  KATAKANA_YOON,
  writingSetsFor,
  type ChartCell,
} from '../src/data/writingCharts'
import { SCRIPT_GLYPHS } from '../src/data/languages'

interface CharData {
  strokes: string[]
  medians: number[][][]
}

const CJK = /[぀-ヿ㐀-鿿]/u

function charsOf(glyphs: string[]): string[] {
  const out = new Set<string>()
  for (const glyph of glyphs) for (const char of glyph) if (CJK.test(char)) out.add(char)
  return [...out].sort()
}

const cells = (items: (ChartCell | null)[]) =>
  items.filter((cell): cell is ChartCell => Boolean(cell)).map((cell) => cell.glyph)

const zhChars = charsOf([
  ...writingSetsFor('zh').flatMap((set) => set.marks.map((mark) => mark.glyph)),
  ...FIRST_CHARACTERS.map((cell) => cell.glyph),
  ...SCRIPT_GLYPHS.zh.map((glyph) => glyph.glyph),
])

const jaChars = charsOf([
  ...writingSetsFor('ja').flatMap((set) => set.marks.map((mark) => mark.glyph)),
  ...[HIRAGANA_GRID, KATAKANA_GRID, HIRAGANA_VOICED, KATAKANA_VOICED].flatMap((grid) =>
    grid.flatMap(cells),
  ),
  ...HIRAGANA_YOON.map((cell) => cell.glyph),
  ...KATAKANA_YOON.map((cell) => cell.glyph),
  ...SCRIPT_GLYPHS.ja.map((glyph) => glyph.glyph),
])

function pick({ strokes, medians }: CharData): CharData {
  return { strokes, medians }
}

const samePoint = (a: number[], b: number[]) => a[0] === b[0] && a[1] === b[1]

/**
 * animCJK cuts a stroke that loops over itself (あ, ぬ, る…) into two pieces so its own
 * animation can clip the overlap. The second piece repeats the first one's median tail.
 * A learner writes it as one stroke, so glue the pieces back together.
 */
function mergeSplitStrokes(data: CharData): CharData {
  const strokes: string[] = []
  const medians: number[][][] = []
  data.medians.forEach((median, i) => {
    const prev = medians[medians.length - 1]
    const tail = 4
    const continues =
      prev &&
      prev.length >= tail &&
      median.length >= tail &&
      median.slice(-tail).every((point, k) => samePoint(point, prev[prev.length - tail + k]))
    if (continues) {
      strokes[strokes.length - 1] += ` ${data.strokes[i]}`
    } else {
      strokes.push(data.strokes[i])
      medians.push(median)
    }
  })
  return { strokes, medians }
}

function buildZh(): Record<string, CharData> {
  const out: Record<string, CharData> = {}
  for (const char of zhChars) {
    const file = join('node_modules', 'hanzi-writer-data', `${char}.json`)
    if (!existsSync(file)) {
      console.warn(`zh: no stroke data for ${char}`)
      continue
    }
    out[char] = pick(JSON.parse(readFileSync(file, 'utf8')))
  }
  return out
}

function buildJa(dir: string): Record<string, CharData> {
  const wanted = new Set(jaChars)
  const out: Record<string, CharData> = {}
  for (const name of ['graphicsJaKana.txt', 'graphicsJa.txt']) {
    const file = join(dir, name)
    if (!existsSync(file)) throw new Error(`Missing ${file}`)
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!line.trim()) continue
      const entry = JSON.parse(line) as CharData & { character: string }
      if (wanted.has(entry.character) && !out[entry.character]) {
        out[entry.character] = mergeSplitStrokes(pick(entry))
      }
    }
  }
  for (const char of wanted) if (!out[char]) console.warn(`ja: no stroke data for ${char}`)
  return out
}

const animCjkDir = process.argv[2]
if (!animCjkDir) {
  console.error('Usage: bun scripts/build-stroke-data.ts <animCJK dir>')
  process.exit(1)
}

const zh = buildZh()
const ja = buildJa(animCjkDir)
writeFileSync('src/data/strokes/zh.json', JSON.stringify(zh))
writeFileSync('src/data/strokes/ja.json', JSON.stringify(ja))
console.log(`zh: ${Object.keys(zh).length} characters, ja: ${Object.keys(ja).length} characters`)
