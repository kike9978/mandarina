import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SPEECH_RATES,
  asReadingHelp,
  asSpeechSpeed,
  cleanDisplayName,
  MAX_NAME_LENGTH,
} from './preferences'
import { setSpeechRate, speakText } from '../learning/tts'
import { buildAbilities } from './fixtures'

describe('stored preference values', () => {
  it('fall back to defaults for missing or odd values', () => {
    expect(asSpeechSpeed(undefined)).toBe('normal')
    expect(asSpeechSpeed('slow')).toBe('slow')
    expect(asSpeechSpeed('turbo')).toBe('normal')
    expect(asReadingHelp(undefined)).toBe('on')
    expect(asReadingHelp('off')).toBe('off')
  })

  it('names are trimmed, capped, and never empty', () => {
    expect(cleanDisplayName('  Kike  ')).toBe('Kike')
    expect(cleanDisplayName('   ')).toBe('Traveler')
    expect(cleanDisplayName('x'.repeat(99))).toHaveLength(MAX_NAME_LENGTH)
  })
})

describe('speech speed', () => {
  afterEach(() => {
    setSpeechRate(SPEECH_RATES.normal)
    vi.unstubAllGlobals()
  })

  it('plays at the chosen rate', () => {
    const spoken: { rate: number }[] = []
    vi.stubGlobal('SpeechSynthesisUtterance', class {
      rate = 1
      lang = ''
      text: string
      constructor(text: string) {
        this.text = text
      }
    })
    vi.stubGlobal('window', {
      speechSynthesis: { cancel() {}, speak: (u: { rate: number }) => spoken.push(u) },
    })
    setSpeechRate(SPEECH_RATES.slow)
    speakText('今日は', 'ja-JP')
    expect(spoken[0].rate).toBe(SPEECH_RATES.slow)
    expect(SPEECH_RATES.slow).toBeLessThan(SPEECH_RATES.normal)
  })
})

describe('writing level', () => {
  it('a higher level opens what a lower one locks', () => {
    const locked = (level: 'new' | 'some' | 'comfortable') =>
      buildAbilities('ja', level).filter((a) => a.status === 'locked').map((a) => a.id)
    // relaxLocksForFamiliarity relies on this: moving up only removes locks.
    for (const id of locked('comfortable')) expect(locked('new')).toContain(id)
    expect(locked('new')).toContain('talk-today')
    expect(locked('comfortable')).not.toContain('talk-today')
  })
})
