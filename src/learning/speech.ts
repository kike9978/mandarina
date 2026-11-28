/** Device speech-to-text through the Web Speech API, when the browser has it. */

export type MicCapability = 'speech' | 'mock'

export interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  maxAlternatives: number
  continuous: boolean
  onresult: ((ev: SpeechRecognitionResultEvent) => void) | null
  onerror: ((ev: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

export interface SpeechRecognitionResultEvent {
  resultIndex: number
  results: ArrayLike<{
    isFinal: boolean
    0: { transcript: string }
  }>
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike
  webkitSpeechRecognition?: new () => SpeechRecognitionLike
}

export function getSpeechRecognitionCtor():
  | (new () => SpeechRecognitionLike)
  | null {
  if (typeof window === 'undefined') return null
  const w = window as SpeechWindow
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function detectMicCapability(): MicCapability {
  return getSpeechRecognitionCtor() ? 'speech' : 'mock'
}

export type ListenError = 'denied' | 'no-speech' | 'unavailable'

/** Map a Web Speech error code to what the learner can act on. */
export function classifyListenError(code: string): ListenError {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'denied'
  if (code === 'no-speech' || code === 'aborted') return 'no-speech'
  return 'unavailable'
}

/**
 * Start one utterance of device STT. Calling start() is what asks for the mic,
 * so only call this from the learner's tap. Exactly one of onFinal/onError
 * fires, unless the returned stop function runs first.
 */
export function startLiveListen(opts: {
  lang?: string
  onPartial: (text: string) => void
  onFinal: (text: string) => void
  onError: (kind: ListenError) => void
}): () => void {
  const Ctor = getSpeechRecognitionCtor()
  if (!Ctor) {
    opts.onError('unavailable')
    return () => {}
  }

  const rec = new Ctor()
  rec.lang = opts.lang ?? 'en-US'
  rec.interimResults = true
  rec.maxAlternatives = 1
  rec.continuous = false
  let finished = false
  let latest = ''

  const finish = (fn: () => void) => {
    if (finished) return
    finished = true
    fn()
  }

  rec.onresult = (ev) => {
    // Rebuild the whole utterance: a phrase can arrive in several segments.
    let text = ''
    let allFinal = ev.results.length > 0
    for (let i = 0; i < ev.results.length; i++) {
      const row = ev.results[i]
      const piece = row[0]?.transcript ?? ''
      text += piece
      if (!row.isFinal) allFinal = false
    }
    latest = text.trim()
    if (!latest || finished) return
    if (allFinal) finish(() => opts.onFinal(latest))
    else opts.onPartial(latest)
  }

  rec.onerror = (ev) => {
    finish(() => opts.onError(classifyListenError(ev.error)))
  }

  rec.onend = () => {
    // Some engines end without marking the last segment final.
    if (latest) finish(() => opts.onFinal(latest))
    else finish(() => opts.onError('no-speech'))
  }

  try {
    rec.start()
  } catch {
    finish(() => opts.onError('unavailable'))
    return () => {}
  }

  return () => {
    finished = true
    try {
      rec.stop()
    } catch {
      /* ignore */
    }
  }
}
