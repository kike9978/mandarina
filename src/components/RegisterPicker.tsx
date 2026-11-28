import { Coffee, Handshake } from 'lucide-react'
import { getPhraseUnit } from '../data/fixtures'
import type { LanguageId } from '../data/languages'
import {
  REGISTERS,
  REGISTER_NOTES,
  REGISTER_OPTIONS,
  type Register,
} from '../data/register'

const ICONS = { polite: Handshake, casual: Coffee } as const

/**
 * Polite vs casual, with the first lesson line at each level so the learner
 * sees what actually changes. Languages that say it the same way say so.
 */
export function RegisterPicker({
  languageId,
  value,
  onChange,
  compact = false,
  lines,
}: {
  languageId: LanguageId
  value: Register
  onChange: (register: Register) => void
  compact?: boolean
  /** Example line per level. Defaults to the first lesson's sentence. */
  lines?: Partial<Record<Register, string>>
}) {
  const note = REGISTER_NOTES[languageId]
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Speaking style">
      <div className={compact ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
        {REGISTERS.map((register) => {
          const Icon = ICONS[register]
          const line =
            lines?.[register] ?? getPhraseUnit(languageId, register)?.targetSentence
          const on = value === register
          return (
            <button
              key={register}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(register)}
              className={`grid min-h-11 gap-0.5 rounded-2xl border-[3px] border-ink bg-paper/95 px-3.5 py-2.5 text-left shadow-chunky-sm ${
                on ? 'outline outline-4 outline-cyan outline-offset-2' : ''
              }`}
            >
              <strong className="inline-flex items-center gap-1.5">
                <Icon strokeWidth={2.25} size={18} aria-hidden />
                {REGISTER_OPTIONS[register].title}
              </strong>
              {!compact && (
                <span className="text-sm font-bold text-ink-soft">
                  {REGISTER_OPTIONS[register].blurb}
                </span>
              )}
              {line && (lines || !note.sameLine) && (
                <span className="text-base font-extrabold" lang={languageId}>
                  {line}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {/* In a lesson the note already sits above the picker. */}
      {!compact && <p className="text-sm font-bold text-ink-soft">{note[value]}</p>}
    </div>
  )
}
