import { describe, expect, it } from 'vitest'
import { accentOnlyMiss, samePhrase } from './templateBridge'

describe('typed answers', () => {
  it('ignores Spanish and Arabic question marks and commas', () => {
    expect(samePhrase('Cuánto cuesta', '¿Cuánto cuesta?')).toBe(true)
    expect(samePhrase('Un café por favor', 'Un café, por favor.')).toBe(true)
    expect(samePhrase('أَيْنَ الْمَحَطَّةُ', 'أَيْنَ الْمَحَطَّةُ؟')).toBe(true)
  })

  it('treats a missing accent as a nudge, not a miss', () => {
    expect(samePhrase('cafe', 'café')).toBe(false)
    expect(accentOnlyMiss('cafe', 'café')).toBe(true)
    expect(accentOnlyMiss('manana', 'mañana')).toBe(true)
    expect(accentOnlyMiss('Donde esta la estacion', '¿Dónde está la estación?')).toBe(true)
  })

  it('still misses a wrong word', () => {
    expect(accentOnlyMiss('cafe', 'café')).toBe(true)
    expect(accentOnlyMiss('te', 'café')).toBe(false)
    expect(accentOnlyMiss('café', 'café')).toBe(false)
    expect(accentOnlyMiss('', 'café')).toBe(false)
  })

  it('keeps kana voicing marks: か is not が', () => {
    expect(accentOnlyMiss('かくせい', 'がくせい')).toBe(false)
  })
})
