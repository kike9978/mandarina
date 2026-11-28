import { Mic } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { getSpeechRecognitionCtor, startLiveListen } from '../learning/speech'
import { SoftChoice } from './ui'

const GATE_KEY = 'mandarina-mic-gate-v1'

type Phase =
  | 'idle'
  | 'gate'
  | 'listening'
  | 'heard'
  | 'denied'
  | 'missed'
  | 'unavailable'

function gateAccepted(): boolean {
  try {
    return sessionStorage.getItem(GATE_KEY) === 'ok'
  } catch {
    return false
  }
}

function rememberGate(): void {
  try {
    sessionStorage.setItem(GATE_KEY, 'ok')
  } catch {
    /* ignore */
  }
}

export function MicListen({
  langHint,
  onHeard,
  disabled,
}: {
  /** Kept for callers; the mic never fills in the answer. */
  target?: string
  langHint?: string
  onHeard: (text: string) => void
  disabled?: boolean
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [partial, setPartial] = useState('')
  const [heard, setHeard] = useState('')
  const stopLive = useRef<(() => void) | null>(null)

  const stopAll = () => {
    stopLive.current?.()
    stopLive.current = null
  }

  useEffect(() => () => stopAll(), [])

  const startListen = () => {
    rememberGate()
    stopAll()
    if (!getSpeechRecognitionCtor()) {
      setPhase('unavailable')
      return
    }
    setPhase('listening')
    setPartial('')
    // start() itself asks for the mic, inside this tap.
    stopLive.current = startLiveListen({
      lang: langHint,
      onPartial: setPartial,
      onFinal: (text) => {
        stopLive.current = null
        setHeard(text)
        setPhase('heard')
      },
      onError: (kind) => {
        stopLive.current = null
        setPhase(
          kind === 'denied' ? 'denied' : kind === 'no-speech' ? 'missed' : 'unavailable',
        )
      },
    })
  }

  const askOrListen = () => {
    if (disabled) return
    if (gateAccepted()) startListen()
    else setPhase('gate')
  }

  const notice = (title: string, body: string, retry: boolean) => (
    <div
      className="animate-pop-in grid gap-2 rounded-[22px] border-[3px] border-ink bg-paper p-3.5 shadow-chunky"
      role="status"
    >
      <p className="font-extrabold">{title}</p>
      <p className="text-sm font-bold text-ink-soft">{body}</p>
      <div className="flex flex-wrap gap-2">
        {retry && (
          <button
            type="button"
            className="inline-flex w-fit min-h-11 items-center rounded-full border-[2.5px] border-ink bg-cyan px-3.5 py-2 font-extrabold"
            onClick={startListen}
          >
            Try again
          </button>
        )}
        <button
          type="button"
          className="inline-flex w-fit min-h-11 items-center rounded-full border-[2.5px] border-ink bg-grid px-3.5 py-2 font-extrabold"
          onClick={() => setPhase('idle')}
        >
          {retry ? "I'll type" : 'Got it'}
        </button>
      </div>
    </div>
  )

  if (phase === 'gate') {
    return (
      <div className="animate-pop-in grid gap-2 rounded-[22px] border-[3px] border-ink bg-paper p-3.5 shadow-chunky">
        <p className="font-extrabold">A listen, then you confirm</p>
        <p className="text-sm font-bold text-ink-soft">
          Your browser will ask to use the mic. It turns your speech into text,
          and you check it before it goes in. Some browsers (like Chrome) send
          the audio to their own speech service to do this.
        </p>
        <SoftChoice
          primaryLabel="Use the mic"
          secondaryLabel="I'll type instead"
          onPrimary={startListen}
          onSecondary={() => setPhase('idle')}
        />
      </div>
    )
  }

  if (phase === 'listening') {
    return (
      <div
        className="animate-pop-in grid gap-2 rounded-[22px] border-[3px] border-ink bg-paper p-3.5 shadow-chunky"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center gap-3">
          <span className="animate-mic-pulse grid size-11 place-items-center rounded-full border-[2.5px] border-ink bg-cyan">
            <Mic size={20} strokeWidth={2.25} aria-hidden />
          </span>
          <div className="grid gap-0.5">
            <p className="font-extrabold">Listening…</p>
            <p className="text-sm font-bold text-ink-soft">
              Say the line, then pause
            </p>
          </div>
        </div>
        <div className="flex h-8 items-end gap-1 px-1" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <span
              key={i}
              className="wave-bar w-2 rounded-sm bg-ink"
              style={{
                height: '100%',
                animationDelay: `${i * 90}ms`,
              }}
            />
          ))}
        </div>
        <p className="min-h-7 font-extrabold">{partial || '…'}</p>
        <button
          type="button"
          className="inline-flex w-fit min-h-11 items-center rounded-full border-[2.5px] border-ink bg-grid px-3.5 py-2 font-extrabold"
          onClick={() => {
            stopAll()
            setPhase('idle')
          }}
        >
          Cancel
        </button>
      </div>
    )
  }

  if (phase === 'heard') {
    return (
      <div
        className="animate-pop-in grid gap-2 rounded-[22px] border-[3px] border-ink bg-[#e8fff4] p-3.5 shadow-chunky"
        role="status"
      >
        <p className="text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75">
          Heard you say…
        </p>
        <p className="font-display text-xl font-bold">{heard}</p>
        <button
          type="button"
          className="cta-stripes min-h-12 cursor-pointer rounded-2xl border-[3px] border-ink px-4 py-3 font-extrabold shadow-chunky"
          onClick={() => {
            onHeard(heard)
            setPhase('idle')
          }}
        >
          Use this
        </button>
        <button
          type="button"
          className="min-h-11 rounded-2xl border-[2.5px] border-ink bg-grid font-extrabold"
          onClick={startListen}
        >
          Try again
        </button>
      </div>
    )
  }

  if (phase === 'denied') {
    return notice(
      'Mic stayed off',
      'The browser blocked the mic. Allow it in the site settings, or type the line instead. Same practice, no penalty.',
      false,
    )
  }

  if (phase === 'missed') {
    return notice("Didn't catch that", 'Nothing came through. Get close to the mic and try again.', true)
  }

  if (phase === 'unavailable') {
    return notice(
      "This browser can't listen",
      'Speech-to-text is missing or offline here. Type the line instead. Same practice, no penalty.',
      false,
    )
  }

  return (
    <button
      type="button"
      className="inline-flex w-fit min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border-[2.5px] border-ink bg-paper px-3.5 py-2 font-extrabold disabled:cursor-not-allowed disabled:opacity-60"
      disabled={disabled}
      onClick={askOrListen}
    >
      <Mic strokeWidth={2.25} aria-hidden />
      Try saying it
    </button>
  )
}
