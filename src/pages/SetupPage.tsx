import { Volume2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPhraseUnit } from '../data/fixtures'
import { GOALS, languageById, scriptLevelsFor } from '../data/languages'
import {
  MAX_NAME_LENGTH,
  READING_HELP_OPTIONS,
  SPEECH_SPEED_OPTIONS,
  type ReadingHelp,
  type SpeechSpeed,
} from '../data/preferences'
import { useAppState } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { RegisterPicker } from '../components/RegisterPicker'
import { RubyText } from '../components/SessionBits'
import { speakText, ttsLangFor } from '../learning/tts'
import {
  disableReminders,
  enableReminders,
  needsInstallFirst,
  remindersSupported,
  useRemindersOn,
} from '../learning/reminders'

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

type ReminderChoice = 'on' | 'off'
const REMINDER_OPTIONS: Record<ReminderChoice, { title: string; blurb: string }> = {
  on: { title: 'Remind me', blurb: 'A nudge when words are due, and a count on the app icon.' },
  off: { title: 'No reminders', blurb: 'I’ll check in on my own.' },
}

function ReminderSection() {
  const on = useRemindersOn()
  const [note, setNote] = useState<string | null>(null)
  const supported = remindersSupported()
  const installFirst = needsInstallFirst()

  const choose = async (next: ReminderChoice) => {
    setNote(null)
    if (next === 'off') return disableReminders()
    const result = await enableReminders()
    if (result === 'denied') {
      setNote('Notifications are blocked. Allow them for Mandarina in your phone or browser settings, then try again.')
    } else if (result === 'unsupported') {
      setNote('This browser can’t show notifications.')
    }
  }

  return (
    <Section
      id="setup-reminders"
      title="Review reminders"
      note="At most one a day. Works best with Mandarina added to your home screen."
    >
      {installFirst ? (
        <p className={hint}>
          On iPhone and iPad, add Mandarina to your home screen first (Share → Add to Home
          Screen), then open it from there to turn reminders on.
        </p>
      ) : !supported ? (
        <p className={hint}>This browser can’t show notifications.</p>
      ) : (
        <Choice<ReminderChoice>
          label="Review reminders"
          value={on ? 'on' : 'off'}
          options={REMINDER_OPTIONS}
          onChange={(next) => void choose(next)}
        />
      )}
      {note && <p className={hint} role="status">{note}</p>}
    </Section>
  )
}

/**
 * Your setup: name, goal, writing level, speaking style, speech speed,
 * reading help and review reminders. Everything saves on tap. Language
 * lives in the header switcher.
 */
export function SetupPage() {
  const {
    profile,
    setRegister,
    updateProfile,
    setScriptFamiliarity,
  } = useAppState()
  const navigate = useNavigate()
  const [name, setName] = useState(profile.displayName)
  const current = languageById(profile.languageId)
  const sample = getPhraseUnit(profile.languageId, profile.register)
  const sampleParts = sample?.sentenceParts ?? sample?.spotChunks?.flatMap((c) => c.parts)
  const hasReadings = Boolean(sampleParts?.some((part) => part.reading))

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
          Everything here saves the moment you tap it. Writing level and
          style follow the language you&apos;re learning now.
        </GuideBubble>
        <LanguageSwitcher />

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

        <ReminderSection />

        <PrimaryCta onClick={() => navigate('/')}>Done</PrimaryCta>
      </div>
    </div>
  )
}
