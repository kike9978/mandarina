import { Delete, Keyboard } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { LanguageId } from '../data/languages'
import { kanaTiles, romajiToKana } from '../learning/kana'
import { finishAnswer, readTypeMode, saveTypeMode, type TypeMode } from '../learning/answerInput'

const MODE_LABEL: Record<TypeMode, string> = {
  hiragana: 'Romaji → あ',
  katakana: 'Romaji → ア',
  off: 'Romaji off',
}
const NEXT_MODE: Record<TypeMode, TypeMode> = {
  hiragana: 'katakana',
  katakana: 'off',
  off: 'hiragana',
}

/**
 * Answer textarea. For Japanese, romaji turns into kana as you type, so no
 * Japanese keyboard is needed, and a learner who is stuck can tap the kana
 * of `tileAnswer` instead. Other languages get a plain box.
 */
export function AnswerBox({
  value,
  onChange,
  languageId,
  label,
  rows = 2,
  disabled,
  tileAnswer,
  onTilesOpened,
  className = 'text-[1.15rem]',
}: {
  value: string
  onChange: (value: string) => void
  languageId: LanguageId
  label: string
  rows?: number
  disabled?: boolean
  /** Kana answer for the tap-it fallback. No tiles when it is not all kana. */
  tileAnswer?: string
  /** Called once when the learner opens the tiles (counts as a hint). */
  onTilesOpened?: () => void
  className?: string
}) {
  const japanese = languageId === 'ja'
  const [mode, setMode] = useState<TypeMode>(readTypeMode)
  const [tilesOpen, setTilesOpen] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  const tiles = useMemo(() => (japanese && tileAnswer ? kanaTiles(tileAnswer) : []), [japanese, tileAnswer])

  useLayoutEffect(() => {
    if (caret.current === null || !ref.current) return
    ref.current.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [value])

  const convert = (text: string, at: number, final = false) => {
    if (!japanese || mode === 'off') return { text, at }
    const before = romajiToKana(text.slice(0, at), { mode, final })
    return { text: before + text.slice(at), at: before.length }
  }

  const area = (
    <textarea
      ref={ref}
      className={`w-full resize-y rounded-2xl border-[3px] border-ink bg-paper p-3.5 font-bold ${className}`}
      rows={rows}
      value={value}
      disabled={disabled}
      lang={japanese ? 'ja' : undefined}
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      onChange={(e) => {
        // A Japanese keyboard is mid-word: leave its text alone.
        if ((e.nativeEvent as InputEvent).isComposing) {
          onChange(e.target.value)
          return
        }
        const at = e.target.selectionStart ?? e.target.value.length
        const next = convert(e.target.value, at)
        if (next.text !== e.target.value) caret.current = next.at
        onChange(next.text)
      }}
      onBlur={(e) => {
        const next = convert(e.target.value, e.target.value.length, true)
        if (next.text !== e.target.value) onChange(next.text)
      }}
      placeholder={japanese && mode !== 'off' ? 'Type romaji: kyou → きょう' : '…'}
    />
  )

  if (!japanese) {
    return (
      <label>
        <span className="sr-only">{label}</span>
        {area}
      </label>
    )
  }

  return (
    <div className="grid gap-2">
      <label>
        <span className="sr-only">{label}</span>
        {area}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border-[2.5px] border-ink bg-paper px-3 text-sm font-extrabold"
          aria-label={`Typing mode: ${MODE_LABEL[mode]}. Tap to change.`}
          onClick={() => {
            const next = NEXT_MODE[mode]
            setMode(next)
            saveTypeMode(next)
          }}
        >
          <Keyboard size={16} strokeWidth={2.25} aria-hidden />
          {MODE_LABEL[mode]}
        </button>
        {tiles.length > 0 && !tilesOpen && (
          <button
            type="button"
            className="min-h-10 cursor-pointer rounded-full border-[2.5px] border-ink bg-grid px-3 text-sm font-extrabold"
            disabled={disabled}
            onClick={() => {
              setTilesOpen(true)
              onTilesOpened?.()
            }}
          >
            Can&apos;t type it? Tap the kana
          </button>
        )}
      </div>
      {mode !== 'off' && !value && (
        <p className="m-0 text-xs font-bold text-ink-soft">
          Capitals give katakana (KO-HI- → コーヒー). Type nn for ん, a dash for ー. A Japanese
          keyboard works too.
        </p>
      )}
      {tilesOpen && tiles.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Kana tiles">
          {tiles.map((tile) => (
            <button
              key={tile}
              type="button"
              lang="ja"
              disabled={disabled}
              className="min-h-11 min-w-11 cursor-pointer rounded-xl border-[2.5px] border-ink bg-paper px-2 text-xl font-bold shadow-chunky-sm"
              onClick={() => onChange(finishAnswer(value, languageId) + tile)}
            >
              {tile}
            </button>
          ))}
          <button
            type="button"
            disabled={disabled || !value}
            aria-label="Delete the last character"
            className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border-[2.5px] border-ink bg-grid px-2 disabled:opacity-50"
            onClick={() => onChange([...value].slice(0, -1).join(''))}
          >
            <Delete size={18} strokeWidth={2.25} aria-hidden />
          </button>
        </div>
      )}
    </div>
  )
}
