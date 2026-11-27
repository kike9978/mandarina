import { describe, expect, it } from 'vitest'
import { buildReviewUnit, REVIEW_ORDER, reviewMinutes } from './orchestrator'
import { isWritingMarkItem, type DueFacetRow } from './fsrsAdapter'

const row = (id: string, surface: string, gloss: string, facet: DueFacetRow['facet']): DueFacetRow => ({
  itemId: id,
  facet,
  surface,
  gloss,
  source: 'seed',
})

describe('review session', () => {
  it('holds only the due words, keyed for logging', () => {
    const unit = buildReviewUnit('es', [
      row('es:phrase:lesson-abc-ask', 'estudiante', 'student', 'production'),
      row('es:user:stash-1', 'agua', 'water', 'listening'),
    ])
    expect(unit.comebackItems?.map((i) => i.itemKey)).toEqual(['phrase:lesson-abc-ask', 'user:stash-1'])
    expect(unit.comebackItems?.map((i) => i.facet)).toEqual(['production', 'listening'])
    expect(unit.items).toEqual([])
    expect(REVIEW_ORDER).toEqual(['comeback', 'clear'])
  })

  it('estimates time at about 20 seconds a word, one round at most', () => {
    expect(reviewMinutes(1)).toBe(1)
    expect(reviewMinutes(9)).toBe(3)
    expect(reviewMinutes(40)).toBe(3)
  })

  it('leaves writing marks to the writing review', () => {
    expect(isWritingMarkItem('script:ja:あ')).toBe(true)
    expect(isWritingMarkItem('ja:script:a')).toBe(true)
    expect(isWritingMarkItem('ja:phrase:kyo')).toBe(false)
    expect(isWritingMarkItem('ja:user:stash-1')).toBe(false)
  })
})
