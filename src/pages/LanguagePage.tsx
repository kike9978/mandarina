import { Volume2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPhraseUnit } from '../data/fixtures'
import {
  GOALS,
  LANGUAGES,
  languageById,
  scriptLevelsFor,
  type LanguageId,
  type ScriptFamiliarity,
} from '../data/languages'
import {
  MAX_NAME_LENGTH,
  READING_HELP_OPTIONS,
  SPEECH_SPEED_OPTIONS,
  type ReadingHelp,
  type SpeechSpeed,
} from '../data/preferences'
import { useAppState } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'
import { RegisterPicker } from '../components/RegisterPicker'
import { RubyText } from '../components/SessionBits'
import { speakText, ttsLangFor } from '../learning/tts'

const card =
  'grid min-h-11 gap-0.5 rounded-2xl border-[3px] border-ink bg-paper/95 px-3.5 py-3 text-left shadow-chunky-sm'
const picked = 'outline outline-4 outline-cyan outline-offset-2'
const sectionTitle = 'text-lg leading-tight'
const hint = 'm-0 text-sm font-bold text-ink-soft'

function Section({ id, title, note, children }: {
  id: string
  title: string
  note?: string
  children: ReactNode
}) {
  return (
    <section className="grid gap-2" aria-labelledby={id}>
      <h2 id={id} className={sectionTitle}>{title}</h2>
      {note && <p className={hint}>{note}</p>}
      {children}
    </section>
  )
}

/** Two-up choice buttons that save on tap. */
function Choice<T extends string>({ value, options, onChange, label }: {
  value: T
  options: Record<T, { title: string; blurb: string }>
  onChange: (next: T) => void
  label: string
}) {
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={label}>
      {(Object.keys(options) as T[]).map((key) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={`${card} ${value === key ? picked : ''}`}
        >
          <strong>{options[key].title}</strong>
          <span className="text-sm font-bold text-ink-soft">{options[key].blurb}</span>
        </button>
      ))}
    </div>
  )
}

/**
 * Your setup: name, goal, language, writing level, speaking style, speech
 * speed and reading help. Everything but a language switch saves on tap.
 */
export function LanguagePage() {
  const {
    profile,
    languagesOnDevice,
    switchLanguage,
    setRegister,
    updateProfile,
    setScriptFamiliarity,
  } = useAppState()
  const navigate = useNavigate()
  const [choice, setChoice] = useState<LanguageId>(profile.languageId)
  const [familiarity, setFamiliarity] = useState<ScriptFamiliarity>('new')
  const [name, setName] = useState(profile.displayName)
  const [busy, setBusy] = useState(false)

  const onDevice = new Set<LanguageId>([...languagesOnDevice, profile.languageId])
  const lang = LANGUAGES.find((l) => l.id === choice)!
  const current = languageById(profile.languageId)
  const isNew = !onDevice.has(choice)
  const isCurrent = choice === profile.languageId
  const sample = getPhraseUnit(profile.languageId, profile.register)
  const sampleParts = sample?.sentenceParts ?? sample?.spotChunks?.flatMap((c) => c.parts)
  const hasReadings = Boolean(sampleParts?.some((part) => part.reading))

  async function switchTo() {
    setBusy(true)
    try {
      await switchLanguage(choice, isNew ? familiarity : undefined)
      navigate('/', { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const saveName = () => {
    if (name.trim() !== profile.displayName) void updateProfile({ displayName: name })
  }

  return (
    <div className="atmosphere-split flex min-h-full flex-1 flex-col">
      <div className="page-pad">
        <p className="text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75">
          Your setup
        </p>
        <h1 className="text-[clamp(1.45rem,6vw,1.9rem)] leading-tight">
          Make it yours
        </h1>
        <GuideBubble name={current.guideName}>
          Everything here saves the moment you tap it. Only switching language
          asks first.
        </GuideBubble>

        <Section id="setup-you" title="About you">
          <label className="grid gap-1.5 text-[0.85rem] font-extrabold">
            <span>What should I call you?</span>
            <input
              className="min-h-11 rounded-xl border-[2.5px] border-ink bg-white px-3 py-3"
              value={name}
              maxLength={MAX_NAME_LENGTH}
              onChange={(e) => setName(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
              placeholder="Your name"
            />
          </label>
          <p className={hint}>What are you aiming for? Lesson ideas and AI briefs follow this.</p>
          <div className="grid gap-2" role="radiogroup" aria-label="Goal">
            {GOALS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={profile.goalId === g.id}
                onClick={() => void updateProfile({ goalId: g.id })}
                className={`${card} font-extrabold ${profile.goalId === g.id ? picked : ''}`}
              >
                {g.title}
              </button>
            ))}
          </div>
        </Section>

        <Section
          id="setup-language"
          title="Language"
          note="Each language keeps its own phrases, marks and reviews. Switching back picks up where you left off."
        >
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
              <h3 className="text-base leading-tight">
                {lang.orthographyMode === 'latin-sounds'
                  ? `How new is ${lang.name} for you?`
                  : `How's ${lang.writingSystem} for you?`}
              </h3>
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
          {!isCurrent && (
            <PrimaryCta disabled={busy} onClick={() => void switchTo()}>
              Switch to {lang.name}
            </PrimaryCta>
          )}
        </Section>

        <Section
          id="setup-writing"
          title={
            current.orthographyMode === 'latin-sounds'
              ? `${current.name} sounds & spelling`
              : `Reading ${current.writingSystem}`
          }
          note="Moving up opens lessons sooner. Moving down never locks what you already opened."
        >
          <div className="grid gap-2" role="radiogroup" aria-label="Writing level">
            {scriptLevelsFor(current).map((level) => (
              <button
                key={level.id}
                type="button"
                role="radio"
                aria-checked={profile.scriptFamiliarity === level.id}
                onClick={() => void setScriptFamiliarity(level.id)}
                className={`${card} ${profile.scriptFamiliarity === level.id ? picked : ''}`}
              >
                <strong>{level.title}</strong>
                <span className="text-sm font-bold text-ink-soft">{level.blurb}</span>
              </button>
            ))}
          </div>
        </Section>

        <Section
          id="setup-style"
          title="How do you want to speak?"
          note="Lessons, the boss chat and AI briefs follow this."
        >
          <RegisterPicker
            languageId={profile.languageId}
            value={profile.register}
            onChange={(next) => void setRegister(next)}
          />
        </Section>

        <Section id="setup-speed" title="Speech speed" note="How fast “Hear it” plays.">
          <Choice<SpeechSpeed>
            label="Speech speed"
            value={profile.speechSpeed}
            options={SPEECH_SPEED_OPTIONS}
            onChange={(speechSpeed) => void updateProfile({ speechSpeed })}
          />
          {sample && (
            <button
              type="button"
              className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-3.5 font-extrabold"
              onClick={() => speakText(sample.targetSentence, ttsLangFor(profile.languageId))}
            >
              <Volume2 strokeWidth={2.25} aria-hidden />
              Hear a sample
            </button>
          )}
        </Section>

        {hasReadings && sampleParts && (
          <Section id="setup-reading" title="Reading help">
            <Choice<ReadingHelp>
              label="Reading help"
              value={profile.readingHelp}
              options={READING_HELP_OPTIONS}
              onChange={(readingHelp) => void updateProfile({ readingHelp })}
            />
            <p className="m-0 rounded-2xl border-[2.5px] border-ink bg-paper/90 p-3 text-center text-xl font-extrabold leading-[2.2]">
              <RubyText parts={sampleParts} />
            </p>
          </Section>
        )}

        <PrimaryCta onClick={() => navigate('/')}>Done</PrimaryCta>
      </div>
    </div>
  )
}
