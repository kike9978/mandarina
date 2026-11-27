import { Fragment, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getPhraseUnit } from '../data/fixtures'
import { hasWritingChart, writingSetsFor } from '../data/writingCharts'
import { loadClearedSets, writingSetSteps } from '../learning/writingProgress'
import { builtInLessons, loadLessonPath, type LessonPath } from '../learning/journeyPack'
import { LessonFlag } from '../components/LessonFlag'
import { GOALS, languageById, orthographyLabel } from '../data/languages'
import { useAppState, useGuideName } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'
import { ListeningPost } from '../components/ListeningPost'
import { PathMap } from '../components/PathMap'

export function JourneyPage() {
  const navigate = useNavigate()
  const {
    steps,
    profile,
    needsScriptFirst,
    activeUnit,
    sessionStarted,
    sessionCleared,
    startSession,
    abilities,
  } = useAppState()
  const guideName = useGuideName()
  const lang = languageById(profile.languageId)
  const seedUnit = getPhraseUnit(profile.languageId, profile.register)
  const unit = activeUnit ?? seedUnit
  const isLatin = lang.orthographyMode === 'latin-sounds'
  const ortho = orthographyLabel(lang)
  const canResume = sessionStarted && !!activeUnit && !sessionCleared
  const talkDone = abilities.find((a) => a.id === 'talk-today')?.status === 'done'
  const scriptDone =
    abilities.find((a) => a.id === 'script-basics')?.status === 'done'
  const [writingSteps, setWritingSteps] = useState<ReturnType<typeof writingSetSteps>>([])
  const [path, setPath] = useState<LessonPath>({ units: [], cleared: [] })
  const [flagging, setFlagging] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancel = false
    void loadLessonPath(profile.languageId, profile.register).then((found) => {
      // reloadKey re-reads the path after a lesson is removed.
      void reloadKey
      if (!cancel) setPath(found)
    })
    return () => {
      cancel = true
    }
  }, [profile.languageId, profile.register, talkDone, reloadKey])

  /** The first lesson, then the path. Exactly one lesson is "next". */
  const builtInIds = new Set(builtInLessons(profile.languageId).map((u) => u.id))
  const lessons = [
    ...(seedUnit
      ? [
          {
            id: seedUnit.id,
            title: seedUnit.title,
            gloss: seedUnit.targetGloss,
            sentence: seedUnit.targetSentence,
            done: talkDone,
            pasted: false,
          },
        ]
      : []),
    ...path.units.map((u) => ({
      id: u.id,
      title: u.title,
      gloss: u.gloss,
      sentence: u.sentence,
      done: path.cleared.includes(u.id),
      // Written by the learner's AI chat, so it can be removed.
      pasted: !builtInIds.has(u.id),
    })),
  ]
  const nextId = lessons.find((lesson) => !lesson.done)?.id

  useEffect(() => {
    let cancel = false
    void loadClearedSets(profile.languageId).then((cleared) => {
      if (cancel) return
      setWritingSteps(
        writingSetSteps(writingSetsFor(profile.languageId), cleared, profile.scriptFamiliarity),
      )
    })
    return () => {
      cancel = true
    }
  }, [profile.languageId, profile.scriptFamiliarity])

  return (
    <div className="atmosphere-split flex min-h-full w-full min-w-0 max-w-full flex-1 flex-col">
      <div className="page-pad">
        <p className="text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75">
          Your learning journey
        </p>
        <h1>{GOALS.find((goal) => goal.id === profile.goalId)?.title ?? 'Talk about daily life'}</h1>
        <p className="leading-snug font-bold text-ink-soft">
          Language: <strong className="text-ink">{lang.name}</strong> ·{' '}
          <Link to="/language" className="text-ink underline">
            Change
          </Link>
        </p>
        <GuideBubble name={guideName}>
          {isLatin ? (
            <>
              <strong>Phrases</strong> are the main rail. {ortho} stays a side
              path for digraphs and spelling — same Latin letters you already
              know.
            </>
          ) : (
            <>
              Two rails: <strong>{ortho.toLowerCase()}</strong> and{' '}
              <strong>phrase journey</strong>. Marks first when the script is
              new.
            </>
          )}
        </GuideBubble>

        {lessons.length > 0 && (
          <section className="grid gap-2 rounded-[22px] border-[3px] border-ink bg-paper/90 p-4" aria-label="Lessons">
            <p className="text-sm font-extrabold tracking-wide uppercase">
              Lessons · {lessons.filter((l) => l.done).length} of {lessons.length} done
            </p>
            <ol className="m-0 grid list-none gap-1.5 p-0">
              {lessons.map((lesson, index) => {
                const isNext = lesson.id === nextId
                return (
                  <Fragment key={lesson.id}>
                  <li
                    className={`flex items-center gap-3 rounded-2xl border-2 px-3 py-2 font-bold ${
                      isNext ? 'border-ink bg-cyan/30' : 'border-ink/25'
                    } ${!lesson.done && !isNext ? 'opacity-60' : ''}`}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink text-sm">
                      {lesson.done ? '✓' : index + 1}
                    </span>
                    <span className="grid">
                      <span>{lesson.title}</span>
                      <span className="text-sm text-ink-soft">“{lesson.gloss}”</span>
                    </span>
                    <span className="ml-auto grid justify-items-end gap-1 text-xs font-extrabold uppercase">
                      {lesson.done ? 'Done' : isNext ? 'Up next' : 'Later'}
                      {lesson.pasted && flagging !== lesson.id && (
                        <button
                          type="button"
                          className="min-h-8 normal-case underline decoration-2 underline-offset-2"
                          onClick={() => setFlagging(lesson.id)}
                        >
                          Remove
                        </button>
                      )}
                    </span>
                  </li>
                  {flagging === lesson.id && (
                    <li>
                      <LessonFlag
                        languageId={profile.languageId}
                        lesson={lesson}
                        onCancel={() => setFlagging(null)}
                        onRemoved={() => {
                          setFlagging(null)
                          setReloadKey((n) => n + 1)
                        }}
                      />
                    </li>
                  )}
                  </Fragment>
                )
              })}
            </ol>
            {!nextId && (
              <PrimaryCta onClick={() => navigate('/lessons/new')}>Get more lessons</PrimaryCta>
            )}
          </section>
        )}

        {!unit && (
          <div className="atmosphere-grid min-w-0 max-w-full rounded-[22px] border-[3px] border-ink p-3 shadow-chunky">
            <p className="mb-2 px-1 text-sm font-extrabold tracking-wide uppercase">
              Hear this in the wild
            </p>
            <ListeningPost />
          </div>
        )}

        {unit && (
          <div className="atmosphere-grid min-w-0 max-w-full rounded-[22px] border-[3px] border-ink p-3 shadow-chunky">
            <p className="mb-2 px-1 text-sm font-extrabold tracking-wide uppercase">
              Current focus:{' '}
              {activeUnit?.title ??
                lessons.find((lesson) => lesson.id === nextId)?.title ??
                unit.title}
            </p>
            <PathMap
              steps={steps}
              onSelect={
                canResume
                  ? () => navigate('/session')
                  : undefined
              }
              activeSlot={<ListeningPost />}
            />
            {seedUnit && (
              <PrimaryCta
                onClick={() => {
                  if (canResume) {
                    navigate('/session')
                    return
                  }
                  startSession()
                  navigate('/session')
                }}
              >
                {canResume ? 'Resume this path' : 'Walk this path'}
              </PrimaryCta>
            )}
          </div>
        )}

        <div className="atmosphere-grid min-w-0 max-w-full rounded-[22px] border-[3px] border-ink p-3 shadow-chunky">
          <p className="mb-2 px-1 text-sm font-extrabold tracking-wide uppercase">
            {lang.scriptTrackTitle}
            {isLatin ? ' (optional)' : ''}
            {scriptDone ? ' · warm-up done' : ''}
          </p>
          <PathMap
            steps={writingSteps}
            onSelect={(id) => {
              if (writingSteps.find((step) => step.id === id)?.state === 'active') {
                navigate('/script-set')
              }
            }}
          />
          {hasWritingChart(profile.languageId) && (
            <button
              type="button"
              className="mt-2 min-h-12 w-full rounded-2xl border-[3px] border-ink bg-paper px-4 font-extrabold shadow-chunky"
              onClick={() => navigate('/chart')}
            >
              Open the writing chart
            </button>
          )}
          {(needsScriptFirst || isLatin) && !scriptDone && (
            <button
              type="button"
              className="mt-2 min-h-12 w-full rounded-2xl border-[3px] border-ink bg-grid px-4 font-extrabold shadow-chunky"
              onClick={() => navigate('/script-set')}
            >
              {isLatin ? 'Warm up sounds' : 'Practice the writing system'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
