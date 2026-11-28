import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LANGUAGES,
  languageById,
  scriptLevelsFor,
  type LanguageId,
  type ScriptFamiliarity,
} from '../data/languages'
import { useAppState } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'

const card =
  'grid min-h-11 gap-0.5 rounded-2xl border-[3px] border-ink bg-paper/95 px-3.5 py-3 text-left shadow-chunky-sm'
const picked = 'outline outline-4 outline-cyan outline-offset-2'

/**
 * Pick any language. Ones already started switch straight away (the header
 * switcher does that in one tap too); a new one asks how its writing feels.
 */
export function LanguagePage() {
  const { profile, languagesOnDevice, switchLanguage } = useAppState()
  const navigate = useNavigate()
  const onDevice = new Set<LanguageId>([...languagesOnDevice, profile.languageId])
  const firstNew = LANGUAGES.find((l) => !onDevice.has(l.id))?.id ?? profile.languageId
  const [choice, setChoice] = useState<LanguageId>(firstNew)
  const [familiarity, setFamiliarity] = useState<ScriptFamiliarity>('new')
  const [busy, setBusy] = useState(false)

  const lang = languageById(choice)
  const isNew = !onDevice.has(choice)
  const isCurrent = choice === profile.languageId

  async function go() {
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
          Languages
        </p>
        <h1 className="text-[clamp(1.45rem,6vw,1.9rem)] leading-tight">
          Which language today?
        </h1>
        <GuideBubble name={lang.guideName}>
          Learn as many as you like. Each keeps its own phrases, marks and
          reviews, so hopping back picks up where you left off.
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
                <span className="text-ink-soft" lang={option.id}>
                  · {option.nativeLabel}
                </span>
              </strong>
              <span className="text-sm font-bold text-ink-soft">
                {option.id === profile.languageId
                  ? 'Learning now'
                  : onDevice.has(option.id)
                    ? 'Started — your progress is waiting'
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
                  <span className="text-sm font-bold text-ink-soft">{level.blurb}</span>
                </button>
              ))}
            </div>
          </>
        )}

        <PrimaryCta disabled={busy} onClick={() => void go()}>
          {isCurrent
            ? 'Keep learning'
            : isNew
              ? `Start ${lang.name}`
              : `Back to ${lang.name}`}
        </PrimaryCta>
      </div>
    </div>
  )
}
