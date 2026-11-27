import { describe, expect, it } from 'vitest'
import { LESSON_FLAGS, flagRule } from './journeyPack'
import { sanitizeNoteTweaks } from './tutorPack'

describe('flagging a lesson', () => {
  it('turns the reason into a coaching rule the next prompt keeps', () => {
    const rule = flagRule('Un billete, por favor.', 'unnatural')
    expect(rule).toBe('A lesson like "Un billete, por favor." sounded unnatural; use everyday phrasing.')
    // Coaching rules are cleaned before saving; this one must survive.
    expect(sanitizeNoteTweaks([rule], 4)).toEqual([rule])
  })

  it('keeps long sentences short enough to store', () => {
    const long = 'Esta es una frase muy larga que nadie diría en una conversación normal.'
    for (const flag of LESSON_FLAGS) {
      const rule = flagRule(long, flag.id)
      expect(rule.length).toBeLessThanOrEqual(140)
      expect(sanitizeNoteTweaks([rule], 4)).toEqual([rule])
    }
  })
})
