import { db } from '../db/mandarinaDb'

/**
 * What happened in the running lesson that the clear page needs: the line the
 * learner produced in Say It, and whether they skipped the scene. Kept in the
 * database (not tab storage) so a reload or a resume later does not lose it.
 */
export interface SessionOutcome {
  unitId: string
  said?: string
  bossSkipped?: boolean
}

const KEY = 'session-outcome-v1'

async function load(): Promise<SessionOutcome | null> {
  const row = await db.settings.get(KEY)
  if (!row?.value) return null
  try {
    const parsed = JSON.parse(row.value) as SessionOutcome
    return typeof parsed?.unitId === 'string' ? parsed : null
  } catch {
    return null
  }
}

async function note(unitId: string, patch: Omit<SessionOutcome, 'unitId'>): Promise<void> {
  const current = await load()
  const base = current?.unitId === unitId ? current : { unitId }
  await db.settings.put({ key: KEY, value: JSON.stringify({ ...base, ...patch }) })
}

export function noteSaid(unitId: string, sentence: string): Promise<void> {
  return note(unitId, { said: sentence })
}

export function noteBossSkipped(unitId: string): Promise<void> {
  return note(unitId, { bossSkipped: true })
}

/** The outcome for this unit's lesson, or null if it belongs to another lesson. */
export async function loadOutcome(unitId: string): Promise<SessionOutcome | null> {
  const current = await load()
  return current?.unitId === unitId ? current : null
}

/** A new lesson starts clean, so an old Say It can't credit a later run. */
export async function clearOutcome(): Promise<void> {
  await db.settings.delete(KEY)
}
