import HanziWriter from 'hanzi-writer'
import { Eye, EyeOff, Play, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { LanguageId } from '../data/languages'
import {
  finishMessage,
  loadStrokeTable,
  mistakeMessage,
  quizChars,
  strokeLanguage,
  type StrokeTable,
} from '../learning/strokeData'
import { WriteCanvas } from './WriteCanvas'

const SIZE = 260

const COLORS = {
  strokeColor: '#1f1a14',
  outlineColor: '#e2d8c3',
  drawingColor: '#1f1a14',
  highlightColor: '#2ec4d6',
  highlightCompleteColor: '#2bb673',
}

type Mode = 'write' | 'watch'

/** Square writing grid (田字格) drawn behind the character. */
function GuideGrid() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 100 100"
      aria-hidden
    >
      <g stroke="#d9cdb4" strokeWidth="0.5" strokeDasharray="2 2" fill="none">
        <line x1="50" y1="0" x2="50" y2="100" />
        <line x1="0" y1="50" x2="100" y2="50" />
        <line x1="0" y1="0" x2="100" y2="100" />
        <line x1="100" y1="0" x2="0" y2="100" />
      </g>
    </svg>
  )
}

/**
 * Checks each stroke against the character's stroke order as the learner writes:
 * wrong stroke, wrong direction or wrong place is rejected, and after three misses
 * the expected stroke glows.
 */
function StrokeQuizPad({
  chars,
  table,
}: {
  chars: string[]
  table: StrokeTable
}) {
  const target = useRef<HTMLDivElement>(null)
  const [charIndex, setCharIndex] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [mode, setMode] = useState<Mode>('write')
  const [outline, setOutline] = useState(true)
  const [strokesDone, setStrokesDone] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [finished, setFinished] = useState<number | null>(null)

  const char = chars[charIndex]
  const total = table[char]?.strokes.length ?? 0
  const lastChar = charIndex + 1 >= chars.length

  useEffect(() => {
    const el = target.current
    if (!el || !char) return
    el.innerHTML = ''
    let live = true
    const writer = HanziWriter.create(el, char, {
      width: SIZE,
      height: SIZE,
      padding: 14,
      showCharacter: false,
      showOutline: mode === 'watch' || outline,
      strokeAnimationSpeed: 1.2,
      delayBetweenStrokes: 250,
      drawingWidth: 18,
      showHintAfterMisses: 3,
      charDataLoader: (c, onLoad, onError) => {
        const data = table[c]
        if (data) onLoad(data)
        else onError(`No stroke data for ${c}`)
      },
      ...COLORS,
    })

    if (mode === 'watch') {
      void writer.animateCharacter({
        onComplete: () => {
          if (!live) return
          setMode('write')
          setAttempt((n) => n + 1)
        },
      })
    } else {
      void writer.quiz({
        onCorrectStroke: (data) => {
          if (!live) return
          setStrokesDone(data.strokeNum + 1)
          setMessage(null)
        },
        onMistake: (data) => {
          if (!live) return
          setMessage(mistakeMessage(data, total))
        },
        onComplete: ({ totalMistakes }) => {
          if (!live) return
          setFinished(totalMistakes)
          setMessage(finishMessage(totalMistakes))
        },
      })
    }

    return () => {
      live = false
      writer.cancelQuiz()
      el.innerHTML = ''
    }
  }, [char, table, total, mode, outline, attempt])

  const restart = (next: Partial<{ mode: Mode; outline: boolean }> = {}) => {
    setStrokesDone(0)
    setFinished(null)
    setMessage(null)
    if (next.mode) setMode(next.mode)
    if (next.outline !== undefined) setOutline(next.outline)
    setAttempt((n) => n + 1)
  }

  const pill =
    'inline-flex min-h-11 items-center gap-1.5 rounded-full border-[2.5px] border-ink px-3 py-2 font-extrabold'

  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-2 text-sm font-extrabold text-ink-soft">
        <span>
          {chars.length > 1 ? `${char} · character ${charIndex + 1} of ${chars.length} · ` : ''}
          {mode === 'watch'
            ? 'Watch the order'
            : `Stroke ${Math.min(strokesDone + (finished === null ? 1 : 0), total)} of ${total}`}
        </span>
        {!outline && mode === 'write' && <span>From memory</span>}
      </div>
      <div
        className="relative mx-auto overflow-hidden rounded-[22px] border-4 border-ink bg-paper shadow-chunky"
        style={{ width: SIZE + 8, height: SIZE + 8 }}
      >
        <GuideGrid />
        <div
          ref={target}
          className="relative z-10 touch-none"
          style={{ width: SIZE, height: SIZE }}
          aria-label={`Write ${char} stroke by stroke`}
        />
      </div>
      <p
        className={`min-h-6 text-center font-extrabold ${
          finished === 0 ? 'text-success' : message && finished === null ? 'text-orange-deep' : ''
        }`}
        aria-live="polite"
      >
        {message ?? (mode === 'watch' ? '' : 'Write each stroke in order.')}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          className={`${pill} bg-cyan`}
          onClick={() => restart({ mode: 'watch' })}
          disabled={mode === 'watch'}
        >
          <Play size={16} strokeWidth={2.25} aria-hidden />
          Show me
        </button>
        <button type="button" className={`${pill} bg-paper`} onClick={() => restart()}>
          <RotateCcw size={16} strokeWidth={2.25} aria-hidden />
          Again
        </button>
        <button
          type="button"
          className={`${pill} bg-grid`}
          onClick={() => restart({ outline: !outline, mode: 'write' })}
        >
          {outline ? (
            <EyeOff size={16} strokeWidth={2.25} aria-hidden />
          ) : (
            <Eye size={16} strokeWidth={2.25} aria-hidden />
          )}
          {outline ? 'Hide outline' : 'Show outline'}
        </button>
        {finished !== null && !lastChar && (
          <button
            type="button"
            className={`${pill} bg-mint`}
            onClick={() => {
              setCharIndex(charIndex + 1)
              restart({ mode: 'write' })
            }}
          >
            Next: {chars[charIndex + 1]}
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * The writing pad for a mark. Chinese characters and Japanese kana are checked
 * stroke by stroke; anything without stroke data (pinyin, other scripts) gets
 * the free tracing canvas.
 */
export function WritePad({
  glyph,
  languageId,
  ghostOpacity = 0.28,
}: {
  glyph: string
  languageId: LanguageId
  ghostOpacity?: number
}) {
  const lang = strokeLanguage(languageId)
  const chars = lang ? quizChars(glyph) : null
  const [table, setTable] = useState<StrokeTable | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!lang || !chars) return
    let live = true
    loadStrokeTable(lang).then(
      (t) => live && setTable(t),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
    // chars is derived from glyph; depend on the string, not the array.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, glyph])

  if (!lang || !chars || failed || (table && !chars.every((c) => table[c]))) {
    return <WriteCanvas ghost={glyph} ghostOpacity={ghostOpacity} />
  }
  if (!table) return <div style={{ height: SIZE + 120 }} aria-busy />
  return <StrokeQuizPad key={glyph} chars={chars} table={table} />
}
