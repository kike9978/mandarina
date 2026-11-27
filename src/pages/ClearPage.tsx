import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { clearJourneyUnit } from '../learning/journeyPack'
import { loadOutcome, type SessionOutcome } from '../learning/sessionOutcome'
import { useAppState } from '../state/AppState'
import { CheckpointBadge, PrimaryCta } from '../components/ui'

export function ClearPage() {
  const navigate = useNavigate()
  const { resetSession, profile, activeUnit, sessionKind } = useAppState()
  const today = new Date().toLocaleDateString()
  const isStash = sessionKind === 'stash' || sessionKind === 'listen'
  const unitId = activeUnit?.id ?? null
  // undefined while loading, so the page never flashes the wrong line.
  const [outcome, setOutcome] = useState<SessionOutcome | null | undefined>(undefined)

  useEffect(() => {
    if (!unitId) return
    let cancel = false
    void loadOutcome(unitId).then((found) => {
      if (!cancel) setOutcome(found)
    })
    return () => {
      cancel = true
    }
  }, [unitId])

  const said = outcome?.said ?? null
  const bossSkipped = Boolean(outcome?.bossSkipped)

  useEffect(() => {
    if (!said) return
    if (activeUnit?.id.startsWith('journey:') && said === activeUnit.targetSentence) {
      void clearJourneyUnit(profile.languageId, activeUnit.id)
    }
  }, [activeUnit, profile.languageId, said])

  const produced = said && !bossSkipped ? said : null
  if (unitId && outcome === undefined) return null

  return (
    <div className="atmosphere-mint flex min-h-full flex-1 flex-col">
      <div className="page-pad grid flex-1 content-center gap-3 text-center">
        <CheckpointBadge
          title={produced ?? 'Lesson done'}
          subtitle={produced ? 'I can say this' : activeUnit?.title ?? 'Lesson'}
        />
        <p className="animate-pop-in leading-snug font-bold">
          {today} · Traveler: {profile.displayName}
        </p>
        <p className="animate-pop-in leading-snug font-bold">
          {bossSkipped
            ? 'You left the scene. Skipping is not using the line.'
            : produced
              ? `I can say ${produced}`
              : sessionKind === 'listen'
                ? 'Those lines got a practice pass. Saying one yourself is what earns “I can.”'
                : isStash
                  ? 'Those stashed lines got a practice pass. Saying one yourself is what earns “I can.”'
                  : 'You met the sentence. Saying it yourself is what earns “I can.”'}
        </p>
        <PrimaryCta
          onClick={() => {
            resetSession()
            navigate(isStash ? '/stash' : '/')
          }}
        >
          {isStash ? 'Back to stash' : 'Back to Home'}
        </PrimaryCta>
        <button
          type="button"
          className="min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4"
          onClick={() => {
            resetSession()
            navigate('/stash#tutor')
          }}
        >
          Want more phrases?
        </button>
      </div>
    </div>
  )
}
