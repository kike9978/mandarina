import { useSyncExternalStore } from 'react'
import { db } from '../db/mandarinaDb'

/**
 * Review reminders without a server:
 * - the app icon badge shows how many words are due,
 * - a notification when words come due while the app is open or backgrounded,
 * - Android Chrome only: a periodic background check (public/review-sw.js)
 *   that reads the due times saved here, even with the app closed.
 */

/** Settings row the service worker reads. Keep in sync with public/review-sw.js. */
export const REMINDER_KEY = 'review-reminders'
/** Day (YYYY-MM-DD) of the last reminder, shared with the service worker. */
export const REMINDER_SENT_KEY = 'review-reminders-sent'
const PERIODIC_TAG = 'review-reminders'
const PERIODIC_MIN_MS = 6 * 60 * 60 * 1000
/** Timers longer than this are re-armed on the next refresh instead. */
const MAX_TIMER_MS = 6 * 60 * 60 * 1000

export interface ReminderState {
  on: boolean
  /** ISO due time per practiced word, soonest first. */
  dueAt: string[]
}

export type EnableResult = 'on' | 'denied' | 'unsupported'

export function remindersSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator
  )
}

/** iOS only allows notifications once the app is added to the home screen. */
export function needsInstallFirst(): boolean {
  if (typeof window === 'undefined') return false
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent)
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  return ios && !standalone
}

// --- on/off store (shared by the Setup toggle and the background syncer) ---

let on = false
let loaded = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

async function loadOn(): Promise<void> {
  if (loaded) return
  loaded = true
  const row = await db.settings.get(REMINDER_KEY)
  const saved = row ? (JSON.parse(row.value) as Partial<ReminderState>) : null
  // Permission revoked in the browser settings: treat as off.
  on = !!saved?.on && remindersSupported() && Notification.permission === 'granted'
  emit()
}

export function useRemindersOn(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      void loadOn()
      return () => listeners.delete(l)
    },
    () => on,
    () => false,
  )
}

async function saveState(state: ReminderState): Promise<void> {
  await db.settings.put({ key: REMINDER_KEY, value: JSON.stringify(state) })
}

async function readState(): Promise<ReminderState> {
  const row = await db.settings.get(REMINDER_KEY)
  const saved = row ? (JSON.parse(row.value) as Partial<ReminderState>) : {}
  return { on: !!saved.on, dueAt: saved.dueAt ?? [] }
}

type PeriodicSyncRegistration = ServiceWorkerRegistration & {
  periodicSync?: {
    register: (tag: string, opts: { minInterval: number }) => Promise<void>
    unregister: (tag: string) => Promise<void>
  }
}

async function swRegistration(): Promise<PeriodicSyncRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  // Dev builds have no service worker; don't wait forever for one.
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((r) => setTimeout(() => r(null), 3000)),
  ])
  return reg as PeriodicSyncRegistration | null
}

/** Ask permission (call from a tap) and turn reminders on. */
export async function enableReminders(): Promise<EnableResult> {
  if (!remindersSupported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return 'denied'
  await saveState({ ...(await readState()), on: true })
  on = true
  emit()
  const reg = await swRegistration()
  try {
    // Android Chrome, installed app only. Elsewhere this throws or is missing.
    await reg?.periodicSync?.register(PERIODIC_TAG, { minInterval: PERIODIC_MIN_MS })
  } catch {
    /* not available: open-app reminders and the badge still work */
  }
  return 'on'
}

export async function disableReminders(): Promise<void> {
  await saveState({ ...(await readState()), on: false })
  on = false
  emit()
  clearTimer()
  await setBadge(0)
  const reg = await swRegistration()
  try {
    await reg?.periodicSync?.unregister(PERIODIC_TAG)
  } catch {
    /* nothing registered */
  }
}

// --- badge + notification ---

async function setBadge(count: number): Promise<void> {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>
    clearAppBadge?: () => Promise<void>
  }
  try {
    if (count > 0) await nav.setAppBadge?.(count)
    else await nav.clearAppBadge?.()
  } catch {
    /* badging not allowed here */
  }
}

const today = (now = new Date()) => now.toLocaleDateString('en-CA')

export function reminderText(count: number): { title: string; body: string } {
  return {
    title: 'Mandarina',
    body:
      count === 1
        ? '1 word is ready for review. A quick round keeps it fresh!'
        : `${count} words are ready for review. A quick round keeps them fresh!`,
  }
}

/** At most one reminder a day, and only while the app is out of sight. */
async function notifyIfDue(count: number): Promise<void> {
  if (!on || count <= 0 || document.visibilityState === 'visible') return
  if (Notification.permission !== 'granted') return
  const sent = await db.settings.get(REMINDER_SENT_KEY)
  if (sent?.value === today()) return
  const reg = await swRegistration()
  if (!reg) return
  const { title, body } = reminderText(count)
  await reg.showNotification(title, {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-64x64.png',
    tag: 'review-reminder',
    data: { url: '/' },
  })
  await db.settings.put({ key: REMINDER_SENT_KEY, value: today() })
}

let timer: ReturnType<typeof setTimeout> | null = null
function clearTimer() {
  if (timer) clearTimeout(timer)
  timer = null
}

/**
 * Save due times for the service worker, update the badge, and arm a timer
 * for the next word to come due. `onDue` should refresh counts (which calls
 * back into this with the new count).
 */
export async function syncReminders(
  dueAt: string[],
  dueNow: number,
  onDue: () => void,
): Promise<void> {
  await loadOn()
  await saveState({ on, dueAt })
  clearTimer()
  if (!on) return
  await setBadge(dueNow)
  await notifyIfDue(dueNow)
  const nowIso = new Date().toISOString()
  const next = dueAt.find((d) => d > nowIso)
  if (!next) return
  const wait = new Date(next).getTime() - Date.now() + 1000
  if (wait > MAX_TIMER_MS) return
  timer = setTimeout(onDue, wait)
}
