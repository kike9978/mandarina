import { describe, expect, it } from 'vitest'
import { LANGUAGES } from './languages'
import { BUILT_IN_LESSONS } from './lessonPath'
import { builtInLessons, parseJourneyPack, toPhraseUnit } from '../learning/journeyPack'
import { acceptsImportedWord } from '../learning/readingAid'

describe('built-in lesson path', () => {
  for (const lang of LANGUAGES) {
    const rows = BUILT_IN_LESSONS[lang.id]

    it(`${lang.id} ships lessons that pass the import rules`, () => {
      expect(rows.length).toBeGreaterThanOrEqual(4)
      const parsed = parseJourneyPack(
        JSON.stringify({ language: lang.name, units: rows }),
        lang.name,
        lang.id,
      )
      expect(parsed.error).toBeUndefined()
      expect(parsed.units).toHaveLength(rows.length)
    })

    it(`${lang.id} lessons are playable`, () => {
      for (const lesson of builtInLessons(lang.id)) {
        const unit = toPhraseUnit(lesson, lang.id)
        // Exactly one chunk holds the asked word, and at least one does not.
        expect(unit.spotChunks!.filter((c) => c.target)).toHaveLength(1)
        expect(unit.spotChunks!.some((c) => !c.target)).toBe(true)
        // Spot chunks rebuild the build chunks.
        expect(unit.spotChunks!.map((c) => c.parts.map((p) => p.text).join(''))).toEqual(
          lesson.chunks,
        )
        // The meaning question never collides with a wrong option.
        expect(unit.turnOptions.filter((o) => o.label === lesson.askGloss)).toHaveLength(1)
        if (lesson.partner) {
          expect(acceptsImportedWord(lang.id, lesson.partner.surface, lesson.partner.reading)).toBe(
            true,
          )
        }
        if (lesson.parts) {
          expect(lesson.parts.map((p) => p.text).join('')).toBe(lesson.sentence)
        }
      }
    })
  }
})
