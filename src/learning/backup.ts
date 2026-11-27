import { db } from '../db/mandarinaDb'

/**
 * Everything the app keeps lives in this browser's database. A backup is a
 * plain JSON file of every table, so progress survives a cleared browser,
 * a new phone, or a reinstall.
 */

export const BACKUP_APP = 'mandarina'
export const BACKUP_FORMAT = 1
const LAST_BACKUP_KEY = 'last-backup-at'

/** Every table, keyed by its name in the database. */
export const BACKUP_TABLES = [
  'profiles',
  'abilities',
  'items',
  'fsrsCards',
  'sessions',
  'attempts',
  'signals',
  'stash',
  'packs',
  'settings',
  'listeningSources',
] as const

export type BackupTable = (typeof BACKUP_TABLES)[number]

/** Each table's key field, used to check rows before anything is replaced. */
const KEY_FIELD: Record<BackupTable, string> = {
  profiles: 'id',
  abilities: 'id',
  items: 'id',
  fsrsCards: 'id',
  sessions: 'id',
  attempts: 'id',
  signals: 'id',
  stash: 'id',
  packs: 'id',
  settings: 'key',
  listeningSources: 'id',
}

export interface BackupFile {
  app: typeof BACKUP_APP
  format: number
  exportedAt: string
  tables: Record<BackupTable, Record<string, unknown>[]>
}

export interface BackupSummary {
  exportedAt: string
  learner?: string
  languages: string[]
  attempts: number
  words: number
}

export function buildBackup(
  tables: Record<BackupTable, Record<string, unknown>[]>,
  now = new Date(),
): BackupFile {
  return { app: BACKUP_APP, format: BACKUP_FORMAT, exportedAt: now.toISOString(), tables }
}

export function summarizeBackup(file: BackupFile): BackupSummary {
  const profile = file.tables.profiles.find((row) => row.id === 'local')
  const languages = [
    ...new Set(
      file.tables.sessions
        .map((row) => row.languageId)
        .concat(profile?.languageId)
        .filter((id): id is string => typeof id === 'string'),
    ),
  ]
  return {
    exportedAt: file.exportedAt,
    learner: typeof profile?.displayName === 'string' ? profile.displayName : undefined,
    languages,
    attempts: file.tables.attempts.length,
    words: file.tables.stash.length,
  }
}

/** Check a backup file before it can replace anything. */
export function parseBackup(text: string): { file?: BackupFile; error?: string } {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    return { error: 'That file is not a Mandarina backup (it is not valid JSON).' }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { error: 'That file is not a Mandarina backup.' }
  }
  const raw = value as Record<string, unknown>
  if (raw.app !== BACKUP_APP || typeof raw.tables !== 'object' || !raw.tables) {
    return { error: 'That file is not a Mandarina backup.' }
  }
  if (typeof raw.format !== 'number' || raw.format > BACKUP_FORMAT) {
    return { error: 'That backup comes from a newer version of the app. Update the app first.' }
  }
  const source = raw.tables as Record<string, unknown>
  const tables = {} as BackupFile['tables']
  for (const name of BACKUP_TABLES) {
    const rows = source[name] ?? []
    if (!Array.isArray(rows)) return { error: `The backup's ${name} part is damaged. Nothing was changed.` }
    const key = KEY_FIELD[name]
    for (const row of rows) {
      if (!row || typeof row !== 'object' || typeof (row as Record<string, unknown>)[key] !== 'string') {
        return { error: `The backup's ${name} part is damaged. Nothing was changed.` }
      }
    }
    tables[name] = rows as Record<string, unknown>[]
  }
  if (!tables.profiles.some((row) => row.id === 'local')) {
    return { error: 'That backup has no learner profile. Nothing was changed.' }
  }
  return {
    file: {
      app: BACKUP_APP,
      format: raw.format,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : '',
      tables,
    },
  }
}

/** Read every table into one backup file. */
export async function exportBackup(now = new Date()): Promise<BackupFile> {
  const tables = {} as BackupFile['tables']
  for (const name of BACKUP_TABLES) {
    tables[name] = (await db.table(name).toArray()) as Record<string, unknown>[]
  }
  // The backup records itself, so the restored device knows when it was made.
  tables.settings = [
    ...tables.settings.filter((row) => row.key !== LAST_BACKUP_KEY),
    { key: LAST_BACKUP_KEY, value: now.toISOString() },
  ]
  await db.settings.put({ key: LAST_BACKUP_KEY, value: now.toISOString() })
  return buildBackup(tables, now)
}

/** Replace everything on this device with the backup, in one transaction. */
export async function restoreBackup(file: BackupFile): Promise<void> {
  const tables = BACKUP_TABLES.map((name) => db.table(name))
  await db.transaction('rw', tables, async () => {
    for (const name of BACKUP_TABLES) {
      const table = db.table(name)
      await table.clear()
      if (file.tables[name].length) await table.bulkPut(file.tables[name])
    }
  })
}

export async function lastBackupAt(): Promise<string | null> {
  const row = await db.settings.get(LAST_BACKUP_KEY)
  return row?.value ?? null
}

export function backupFileName(now = new Date()): string {
  return `mandarina-backup-${now.toISOString().slice(0, 10)}.json`
}

/** Hand the backup to the browser as a file download. */
export function downloadBackup(file: BackupFile): void {
  const blob = new Blob([JSON.stringify(file)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = backupFileName(new Date(file.exportedAt || Date.now()))
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Ask the browser not to clear this app's data when space runs low.
 * Returns whether storage is now kept, or null when the browser can't say.
 */
export async function keepStorage(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null
  if (await navigator.storage.persisted?.()) return true
  try {
    return await navigator.storage.persist()
  } catch {
    return null
  }
}
