import { describe, expect, it } from 'vitest'
import { BACKUP_TABLES, backupFileName, buildBackup, parseBackup, summarizeBackup, type BackupFile } from './backup'
import { MockConversationProvider } from './conversation'
import { builtInLessons, toPhraseUnit } from './journeyPack'

function tables(): BackupFile['tables'] {
  const empty = Object.fromEntries(BACKUP_TABLES.map((name) => [name, []])) as unknown as BackupFile['tables']
  return {
    ...empty,
    profiles: [{ id: 'local', displayName: 'Ana', languageId: 'es', onboarded: true }],
    sessions: [{ id: 's1', languageId: 'es' }, { id: 's2', languageId: 'ja' }],
    attempts: [{ id: 'a1', sessionId: 's1' }],
    stash: [{ id: 'stash-1', surface: 'agua' }],
    settings: [{ key: 'journey-v1:es', value: '{}' }],
  }
}

describe('backup files', () => {
  it('round-trips through JSON and summarizes what is inside', () => {
    const file = buildBackup(tables(), new Date('2026-11-27T10:00:00Z'))
    const parsed = parseBackup(JSON.stringify(file))
    expect(parsed.error).toBeUndefined()
    expect(parsed.file?.tables.stash).toHaveLength(1)
    expect(summarizeBackup(parsed.file!)).toEqual({
      exportedAt: '2026-11-27T10:00:00.000Z',
      learner: 'Ana',
      languages: ['es', 'ja'],
      attempts: 1,
      words: 1,
    })
    expect(backupFileName(new Date('2026-11-27T10:00:00Z'))).toBe('mandarina-backup-2026-11-27.json')
  })

  it('treats a missing table as empty, for backups from before it existed', () => {
    const file = buildBackup(tables())
    const raw = JSON.parse(JSON.stringify(file))
    delete raw.tables.listeningSources
    expect(parseBackup(JSON.stringify(raw)).file?.tables.listeningSources).toEqual([])
  })

  it('refuses anything that is not a whole, readable backup', () => {
    expect(parseBackup('not json').error).toMatch(/not a Mandarina backup/)
    expect(parseBackup('{"app":"other","tables":{}}').error).toMatch(/not a Mandarina backup/)
    const newer = { ...buildBackup(tables()), format: 99 }
    expect(parseBackup(JSON.stringify(newer)).error).toMatch(/newer version/)
    const damaged = buildBackup({ ...tables(), stash: [{ surface: 'no id' }] })
    expect(parseBackup(JSON.stringify(damaged)).error).toMatch(/stash part is damaged/)
    const noProfile = buildBackup({ ...tables(), profiles: [] })
    expect(parseBackup(JSON.stringify(noProfile)).error).toMatch(/no learner profile/)
  })
})

describe('scene for a path lesson', () => {
  it('uses the lesson title and situation, not the first lesson', async () => {
    const unit = toPhraseUnit(builtInLessons('es')[1], 'es') // Order a coffee
    const provider = new MockConversationProvider()
    const brief = provider.brief(unit)
    expect(brief.title).toBe('Order a coffee')
    expect(brief.scene).toContain('barista')
    expect((await provider.start(unit)).npcMessage).toContain('barista')
    const done = await provider.reply(unit, 'Un café, por favor.')
    expect(done.usedTarget).toBe(true)
  })
})
