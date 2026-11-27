import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LANGUAGES,
  scriptLevelsFor,
  type LanguageId,
  type ScriptFamiliarity,
} from '../data/languages'
import { useAppState } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'

const card =
  'grid gap-0.5 rounded-2xl border-[3px] border-ink bg-paper/95 px-3.5 py-3 text-left shadow-chunky-sm'
const picked = 'outline outline-4 outline-cyan outline-offset-2'

/** Switch the active language. Progress for each language stays on the device. */
export function LanguagePage() {
  const { profile, languagesOnDevice, switchLanguage } = useAppState()
  const navigate = useNavigate()
  const [choice, setChoice] = useState<LanguageId>(profile.languageId)
  const [familiarity, setFamiliarity] = useState<ScriptFamiliarity>('new')
  const [busy, setBusy] = useState(false)

  const onDevice = new Set<LanguageId>([...languagesOnDevice, profile.languageId])
  const lang = LANGUAGES.find((l) => l.id === choice)!
  const isNew = !onDevice.has(choice)
  const isCurrent = choice === profile.languageId

  async function confirm() {
    if (isCurrent) {
      navigate('/')
      return
    }
    setBusy(true)
    try {
      await switchLanguage(choice, isNew ? familiarity : undefined)
      navigate('/', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="atmosphere-split flex min-h-full flex-1 flex-col">
      <div className="page-pad">
        <p className="text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75">
          Language
        </p>
        <h1 className="text-[clamp(1.45rem,6vw,1.9rem)] leading-tight">
          Which language today?
        </h1>
        <GuideBubble name={lang.guideName}>
          Each language keeps its own phrases, marks and reviews. Switching
          back picks up where you left off.
        </GuideBubble>

        <div className="grid gap-2">
          {LANGUAGES.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setChoice(option.id)
                setFamiliarity('new')
              }}
              className={`${card} ${choice === option.id ? picked : ''}`}
            >
              <strong className="text-lg">
                {option.name}{' '}
                <span className="text-ink-soft">· {option.nativeLabel}</span>
              </strong>
              <span className="text-sm font-bold text-ink-soft">
                {option.id === profile.languageId
                  ? 'Learning now'
                  : onDevice.has(option.id)
                    ? 'Started on this device'
                    : 'New'}
              </span>
            </button>
          ))}
        </div>

        {isNew && (
          <>
            <h2 className="text-lg leading-tight">
              {lang.orthographyMode === 'latin-sounds'
                ? `How new is ${lang.name} for you?`
                : `How's ${lang.writingSystem} for you?`}
            </h2>
            <div className="grid gap-2">
              {scriptLevelsFor(lang).map((level) => (
                <button
                  key={level.id}
                  type="button"
                  onClick={() => setFamiliarity(level.id)}
                  className={`${card} ${familiarity === level.id ? picked : ''}`}
                >
                  <strong>{level.title}</strong>
                </button>
              ))}
            </div>
          </>
        )}

        <PrimaryCta disabled={busy} onClick={() => void confirm()}>
          {isCurrent ? 'Keep learning' : `Switch to ${lang.name}`}
        </PrimaryCta>
      </div>
    </div>
  )
}
