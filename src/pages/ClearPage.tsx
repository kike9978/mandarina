import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { builtInLessons, loadLessonPath, type JourneyUnit } from '../learning/journeyPack'
import { LessonFlag } from '../components/LessonFlag'
import { loadOutcome, type SessionOutcome } from '../learning/sessionOutcome'
import { reviewMinutes } from '../learning/orchestrator'
import { db } from '../db/mandarinaDb'
import { useAppState } from '../state/AppState'
import { CheckpointBadge, PrimaryCta } from '../components/ui'

const quietLink =
  'min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4'

/** Right and missed words in the latest review round, one result per word. */
async function lastReviewResult(): Promise<{ right: number; missed: number }> {
  const sessions = await db.sessions.where('kind').equals('review').toArray()
  const latest = sessions.sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]
  if (!latest) return { right: 0, missed: 0 }
  const attempts = await db.attempts.where('sessionId').equals(latest.id).toArray()
  const missed = new Set<string>()
  const seen = new Set<string>()
  for (const attempt of attempts) {
    if (!attempt.itemId) continue
    seen.add(attempt.itemId)
    if (attempt.outcome !== 'success') missed.add(attempt.itemId)
  }
  return { right: seen.size - missed.size, missed: missed.size }
}

function ReviewDone() {
  const navigate = useNavigate()
  const { resetSession, startReviewSession, reviewDueCount, profile } = useAppState()
  const [result, setResult] = useState<{ right: number; missed: number } | null>(null)

  useEffect(() => {
    let cancel = false
    void lastReviewResult().then((found) => {
      if (!cancel) setResult(found)
    })
    return () => {
      cancel = true
    }
  }, [])

  if (!result) return null
  const total = result.right + result.missed
  return (
    <div className="atmosphere-mint flex min-h-full flex-1 flex-col">
      <div className="page-pad grid flex-1 content-center gap-3 text-center">
        <CheckpointBadge
          title="Review done"
          subtitle={`${total} ${total === 1 ? 'word' : 'words'} brought back`}
        />
        <p className="animate-pop-in leading-snug font-bold">
          {result.right} right{result.missed > 0 ? ` · ${result.missed} missed` : ''}
        </p>
        <p className="animate-pop-in leading-snug font-bold">
          {result.missed > 0
            ? 'Words you got right come back later. The ones you missed come back sooner.'
            : 'Each word now waits longer before it comes back.'}
        </p>
        {reviewDueCount > 0 ? (
          <>
            <p className="animate-pop-in leading-snug font-bold">
              {reviewDueCount} more {reviewDueCount === 1 ? 'word is' : 'words are'} due · about{' '}
              {reviewMinutes(reviewDueCount)} min
            </p>
            <PrimaryCta
              onClick={() => {
                resetSession()
                void startReviewSession()
                navigate('/session')
              }}
            >
              Review the next {Math.min(reviewDueCount, 10)}
            </PrimaryCta>
            <button
              type="button"
              className={quietLink}
              onClick={() => {
                resetSession()
                navigate('/')
              }}
            >
              Back to Home
            </button>
          </>
        ) : (
          <>
            <p className="animate-pop-in leading-snug font-bold">
              Nothing else is due today, {profile.displayName}.
            </p>
            <PrimaryCta
              onClick={() => {
                resetSession()
                navigate('/')
              }}
            >
              Back to Home
            </PrimaryCta>
          </>
        )}
      </div>
    </div>
  )
}

export function ClearPage() {
  const { sessionKind } = useAppState()
  return sessionKind === 'review' ? <ReviewDone /> : <LessonDone />
}

function LessonDone() {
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
  const [flagOpen, setFlagOpen] = useState(false)
  const [removed, setRemoved] = useState(false)
  useEffect(() => {
    if (isStash) return
    let cancel = false
    void loadLessonPath(profile.languageId, profile.register).then((path) => {
      if (cancel) return
      const open = path.units.find(
        (unit) => unit.id !== unitId && !path.cleared.includes(unit.id),
      )
      setNext(open ?? null)
    })
    return () => {
      cancel = true
    }
  }, [isStash, profile.languageId, profile.register, unitId])

  const produced = said && !bossSkipped ? said : null
  // A lesson the learner's AI chat wrote can be flagged and removed.
  const pasted =
    !!activeUnit?.id.startsWith('journey:') &&
    !builtInLessons(profile.languageId).some((u) => u.id === activeUnit.id)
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
        {pasted && !flagOpen && !removed && (
          <button type="button" className={quietLink} onClick={() => setFlagOpen(true)}>
            Something off with this lesson?
          </button>
        )}
        {pasted && flagOpen && activeUnit && (
          <LessonFlag
            languageId={profile.languageId}
            lesson={{ id: activeUnit.id, sentence: activeUnit.targetSentence }}
            onCancel={() => setFlagOpen(false)}
            onRemoved={() => {
              setFlagOpen(false)
              setRemoved(true)
            }}
          />
        )}
        {removed && (
          <p className="animate-pop-in leading-snug font-bold">
            Removed. Your next lessons prompt tells the AI chat what to avoid.
          </p>
        )}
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
