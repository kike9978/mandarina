import { useEffect, useRef } from 'react'
import { useAppState } from '../state/AppState'
import { offRegisterSkip } from '../learning/journeyPack'
import { listWordDueTimes } from '../learning/fsrsAdapter'
import { syncReminders, useRemindersOn } from '../learning/reminders'

/** Keeps the app badge, due-word timer and service-worker data in step. */
export function ReviewReminders() {
  const { ready, onboarded, profile, reviewDueCount, refreshDue } = useAppState()
  const on = useRemindersOn()
  // refreshDue is re-created every render; read the latest without re-running effects.
  const refreshRef = useRef(refreshDue)
  useEffect(() => {
    refreshRef.current = refreshDue
  })

  useEffect(() => {
    if (!ready || !onboarded) return
    let cancelled = false
    void (async () => {
      const skip = offRegisterSkip(profile.languageId, profile.register)
      const dueAt = await listWordDueTimes(profile.languageId, skip)
      if (cancelled) return
      await syncReminders(dueAt, reviewDueCount, () => void refreshRef.current())
    })()
    return () => {
      cancelled = true
    }
  }, [ready, onboarded, on, profile.languageId, profile.register, reviewDueCount])

  // Coming back to the app (or leaving it): recount so the badge is current.
  useEffect(() => {
    if (!ready || !onboarded || !on) return
    const onVis = () => void refreshRef.current()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [ready, onboarded, on])

  return null
}
