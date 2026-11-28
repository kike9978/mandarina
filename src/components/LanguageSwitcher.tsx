import { Check, ChevronDown, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LANGUAGES, languageById, type LanguageId } from '../data/languages'
import { useAppState } from '../state/AppState'

const chip =
  'inline-flex min-h-11 items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-3.5 py-1.5 font-extrabold shadow-chunky-sm'

/**
 * The language you're learning, out in the open. Tap to hop between languages
 * already started on this device in one tap (their progress stays put), or
 * start another one.
 */
export function LanguageSwitcher() {
  const { profile, languagesOnDevice, switchLanguage } = useAppState()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<LanguageId | null>(null)
  const current = languageById(profile.languageId)
  const started = LANGUAGES.filter(
    (l) => l.id === profile.languageId || languagesOnDevice.includes(l.id),
  )
  const notStarted = started.length < LANGUAGES.length

  async function pick(id: LanguageId) {
    if (id === profile.languageId) {
      setOpen(false)
      return
    }
    setBusy(id)
    try {
      await switchLanguage(id)
      setOpen(false)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div
      className="grid justify-items-start gap-2"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setOpen(false)
      }}
    >
      <button
        type="button"
        className={chip}
        aria-expanded={open}
        aria-controls="language-switcher"
        onClick={() => setOpen((v) => !v)}
      >
        <span lang={current.id}>{current.nativeLabel}</span>
        <span className="text-ink-soft">{current.name}</span>
        <ChevronDown
          size={18}
          strokeWidth={2.5}
          aria-hidden
          className={`transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          id="language-switcher"
          className="animate-pop-in grid w-full gap-2 rounded-2xl border-[3px] border-ink bg-paper p-2.5 shadow-chunky-sm"
        >
          <p className="m-0 px-1 text-sm font-bold text-ink-soft">
            Each language keeps its own progress. Hop back anytime.
          </p>
          <div className="flex flex-wrap gap-2" role="list">
            {started.map((l) => {
              const on = l.id === profile.languageId
              return (
                <button
                  key={l.id}
                  type="button"
                  role="listitem"
                  aria-current={on ? 'true' : undefined}
                  disabled={busy !== null}
                  onClick={() => void pick(l.id)}
                  className={`${chip} ${on ? 'bg-cyan' : ''} disabled:opacity-60`}
                >
                  {on && <Check size={16} strokeWidth={3} aria-hidden />}
                  <span lang={l.id}>{l.nativeLabel}</span>
                  <span className="text-ink-soft">
                    {busy === l.id ? 'Switching…' : l.name}
                  </span>
                </button>
              )
            })}
          </div>
          {notStarted && (
            <Link
              to="/language"
              className={`${chip} w-fit bg-grid text-ink no-underline`}
            >
              <Plus size={18} strokeWidth={2.5} aria-hidden />
              Start another language
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
