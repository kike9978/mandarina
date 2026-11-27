import { describe, expect, it } from 'vitest'
import { getPhraseUnit } from '../data/fixtures'
import { saidTarget } from './templateBridge'

describe('saidTarget', () => {
  const ja = getPhraseUnit('ja')!
  const zh = getPhraseUnit('zh')!
  const es = getPhraseUnit('es')!

  it('passes the written sentence', () => {
    expect(saidTarget('今日は仕事をします。', ja)).toBe(true)
    expect(saidTarget('我今天上班', zh)).toBe(true)
    expect(saidTarget(es.targetSentence, es)).toBe(true)
  })

  it('passes Japanese typed in kana, or kana mixed with kanji', () => {
    expect(saidTarget('きょうはしごとをします', ja)).toBe(true)
    expect(saidTarget('きょう は しごと を します。', ja)).toBe(true)
    expect(saidTarget('今日はしごとをします', ja)).toBe(true)
  })

  it('still fails a wrong or partial Japanese line', () => {
    expect(saidTarget('きょうはしごとをしません', ja)).toBe(false)
    expect(saidTarget('しごとをします', ja)).toBe(false)
    expect(saidTarget('kyou wa shigoto wo shimasu', ja)).toBe(false)
    expect(saidTarget('', ja)).toBe(false)
  })

  it('passes pinyin with tones or with none, but not with wrong tones', () => {
    expect(saidTarget('wǒ jīntiān shàngbān', zh)).toBe(true)
    expect(saidTarget('wo jintian shangban', zh)).toBe(true)
    expect(saidTarget('我 jīntiān 上班', zh)).toBe(true)
    expect(saidTarget('wó jīntiān shàngbān', zh)).toBe(false)
    expect(saidTarget('wo shangban', zh)).toBe(false)
  })

  it('does not loosen languages without readings', () => {
    expect(saidTarget('hoy trabajo', es)).toBe(false)
  })
})
