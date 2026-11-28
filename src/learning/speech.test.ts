import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  classifyListenError,
  detectMicCapability,
  startLiveListen,
  type SpeechRecognitionLike,
  type SpeechRecognitionResultEvent,
} from './speech'

class FakeRec implements SpeechRecognitionLike {
  static last: FakeRec | null = null
  lang = ''
  interimResults = false
  maxAlternatives = 1
  continuous = false
  onresult: ((ev: SpeechRecognitionResultEvent) => void) | null = null
  onerror: ((ev: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  started = false
  start() {
    this.started = true
  }
  stop() {}
  constructor() {
    FakeRec.last = this
  }
  emit(rows: Array<[string, boolean]>) {
    this.onresult?.({
      resultIndex: rows.length - 1,
      results: rows.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })),
    })
  }
}

function listen() {
  const calls = { partial: [] as string[], final: [] as string[], error: [] as string[] }
  const stop = startLiveListen({
    lang: 'ja-JP',
    onPartial: (t) => calls.partial.push(t),
    onFinal: (t) => calls.final.push(t),
    onError: (k) => calls.error.push(k),
  })
  return { calls, stop, rec: FakeRec.last! }
}

describe('speech', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    FakeRec.last = null
  })

  it('reports mock capability without a SpeechRecognition ctor', () => {
    expect(detectMicCapability()).toBe('mock')
  })

  it('reports unavailable without a SpeechRecognition ctor', () => {
    const errors: string[] = []
    startLiveListen({ onPartial: () => {}, onFinal: () => {}, onError: (k) => errors.push(k) })
    expect(errors).toEqual(['unavailable'])
  })

  it('classifies errors the learner can act on', () => {
    expect(classifyListenError('not-allowed')).toBe('denied')
    expect(classifyListenError('service-not-allowed')).toBe('denied')
    expect(classifyListenError('no-speech')).toBe('no-speech')
    expect(classifyListenError('network')).toBe('unavailable')
  })

  describe('with a recognizer', () => {
    it('starts with the language and joins segments', () => {
      vi.stubGlobal('window', { webkitSpeechRecognition: FakeRec })
      const { calls, rec } = listen()
      expect(rec.started).toBe(true)
      expect(rec.lang).toBe('ja-JP')
      rec.emit([['元気', false]])
      rec.emit([['元気', true], ['ですか', false]])
      rec.emit([['元気', true], ['ですか', true]])
      rec.onend?.()
      expect(calls.partial).toEqual(['元気', '元気ですか'])
      expect(calls.final).toEqual(['元気ですか'])
      expect(calls.error).toEqual([])
    })

    it('uses the last interim text when the engine ends without a final', () => {
      vi.stubGlobal('window', { webkitSpeechRecognition: FakeRec })
      const { calls, rec } = listen()
      rec.emit([['hola', false]])
      rec.onend?.()
      expect(calls.final).toEqual(['hola'])
    })

    it('reports no-speech once when nothing was heard', () => {
      vi.stubGlobal('window', { webkitSpeechRecognition: FakeRec })
      const { calls, rec } = listen()
      rec.onerror?.({ error: 'no-speech' })
      rec.onend?.()
      expect(calls.error).toEqual(['no-speech'])
      expect(calls.final).toEqual([])
    })

    it('stays quiet after stop', () => {
      vi.stubGlobal('window', { webkitSpeechRecognition: FakeRec })
      const { calls, rec, stop } = listen()
      stop()
      rec.onerror?.({ error: 'aborted' })
      rec.onend?.()
      expect(calls).toEqual({ partial: [], final: [], error: [] })
    })
  })
})
