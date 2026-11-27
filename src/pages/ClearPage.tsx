import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { loadLessonPath, type JourneyUnit } from '../learning/journeyPack'
import { loadOutcome, type SessionOutcome } from '../learning/sessionOutcome'
import { useAppState } from '../state/AppState'
import { CheckpointBadge, PrimaryCta } from '../components/ui'

const quietLink =
  'min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4'

export function ClearPage() {
  const navigate = useNavigate()
  const { resetSession, startSession, profile, activeUnit, sessionKind } = useAppState()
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

  // The lesson after this one. Undefined while loading; null when the path is done.
  const [next, setNext] = useState<JourneyUnit | null | undefined>(undefined)
  useEffect(() => {
    if (isStash) return
    let cancel = false
    void loadLessonPath(profile.languageId).then((path) => {
      if (cancel) return
      const open = path.units.find(
        (unit) => unit.id !== unitId && !path.cleared.includes(unit.id),
      )
      setNext(open ?? null)
    })
    return () => {
      cancel = true
    }
  }, [isStash, profile.languageId, unitId])

  const produced = said && !bossSkipped ? said : null
  if (unitId && outcome === undefined) return null
  if (!isStash && next === undefined) return null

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
        {next ? (
          <>
            <p className="animate-pop-in leading-snug font-bold">
              Next lesson: <strong>{next.title}</strong> · “{next.gloss}”
            </p>
            <PrimaryCta
              onClick={() => {
                resetSession()
                void startSession()
                navigate('/session')
              }}
            >
              Start the next lesson
            </PrimaryCta>
            <button type="button" className={quietLink} onClick={() => {
              resetSession()
              navigate('/')
            }}>
              Back to Home
            </button>
          </>
        ) : (
          <>
            {!isStash && (
              <p className="animate-pop-in leading-snug font-bold">
                That was the last lesson on your path. Your AI chat can write the
                next ones from what you've learned so far.
              </p>
            )}
            <PrimaryCta
              onClick={() => {
                resetSession()
                navigate(isStash ? '/stash' : '/lessons/new')
              }}
            >
              {isStash ? 'Back to stash' : 'Get more lessons'}
            </PrimaryCta>
            <button type="button" className={quietLink} onClick={() => {
              resetSession()
              navigate(isStash ? '/stash#tutor' : '/')
            }}>
              {isStash ? 'Want more phrases?' : 'Back to Home'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
