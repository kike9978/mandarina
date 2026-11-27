import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { GOALS, languageById } from '../data/languages'
import { appendJourney, type JourneyUnit } from '../learning/journeyPack'
import { parseLessonsReply, snapshotLessonsBrief } from '../learning/nextLessons'
import { useAppState, useGuideName } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'

type Snapshot = Awaited<ReturnType<typeof snapshotLessonsBrief>>

const card = 'grid gap-2.5 rounded-[22px] border-[3px] border-ink bg-paper/90 p-4'
const stepLabel = 'text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75'

/**
 * One place to get more lessons: copy a prompt built from the learner's real
 * progress into their own AI chat, paste the reply, start the next lesson.
 */
export function MoreLessonsPage() {
  const navigate = useNavigate()
  const { profile, abilities, stash, startSession } = useAppState()
  const guideName = useGuideName()
  const lang = languageById(profile.languageId)
  const goal = GOALS.find((g) => g.id === profile.goalId)?.title ?? 'Talk about daily life'
  const [snap, setSnap] = useState<Snapshot | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<{ units: JourneyUnit[]; skipped: number } | null>(null)

  useEffect(() => {
    let cancel = false
    void snapshotLessonsBrief({
      languageId: profile.languageId,
      scriptFamiliarity: profile.scriptFamiliarity,
      goalId: profile.goalId,
      register: profile.register,
      abilities,
      stash,
    }).then((found) => {
      if (!cancel) setSnap(found)
    })
    return () => {
      cancel = true
    }
  }, [
    profile.languageId,
    profile.scriptFamiliarity,
    profile.goalId,
    profile.register,
    abilities,
    stash,
    added,
  ])

  async function copy() {
    if (!snap) return
    try {
      await navigator.clipboard.writeText(snap.brief)
      setCopied('Copied. Paste it into your AI chat.')
    } catch {
      setCopied('Copy did not work here. Open “See the prompt”, select it, and copy.')
    }
  }

  async function save() {
    if (!snap) return
    setError(null)
    const parsed = parseLessonsReply(paste, lang.name, profile.languageId, snap.existing)
    if (parsed.error || !parsed.units.length) {
      setError(parsed.error ?? 'Nothing was imported.')
      return
    }
    await appendJourney(profile.languageId, lang.name, parsed.units)
    setAdded({ units: parsed.units, skipped: parsed.skipped })
    setPaste('')
  }

  const waiting = snap
    ? snap.path.units.filter((u) => !snap.path.cleared.includes(u.id)).length
    : 0

  return (
    <div className="atmosphere-split flex min-h-full flex-1 flex-col">
      <div className="page-pad">
        <p className={stepLabel}>{lang.name} · {goal}</p>
        <h1 className="text-[clamp(1.45rem,6vw,1.9rem)] leading-tight">Get your next lessons</h1>
        <GuideBubble name={guideName}>
          Your AI chat writes them, using what you've finished, the words you
          have, and what keeps slipping. You paste the answer here.
        </GuideBubble>

        {added ? (
          <section className={card}>
            <p className={stepLabel}>Added to your path</p>
            <ol className="m-0 grid gap-1.5 pl-5 font-bold">
              {added.units.map((unit) => (
                <li key={unit.id}>
                  {unit.title} · <span className="text-ink-soft">“{unit.gloss}”</span>
                </li>
              ))}
            </ol>
            {added.skipped > 0 && (
              <p className="text-sm font-bold text-ink-soft">
                {added.skipped} {added.skipped === 1 ? 'lesson was' : 'lessons were'} left
                out: already in the app, missing a reading for a kanji, character or Arabic
                word, or missing a part like the sentence, meaning or new word.
              </p>
            )}
            <PrimaryCta
              onClick={() => {
                void startSession()
                navigate('/session')
              }}
            >
              Start the next lesson
            </PrimaryCta>
            <button
              type="button"
              className="min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4"
              onClick={() => navigate('/journey')}
            >
              See all lessons
            </button>
          </section>
        ) : (
          <>
            <section className={card}>
              <p className={stepLabel}>Step 1 · Copy the prompt</p>
              {snap ? (
                <>
                  <p className="font-bold">It tells your AI chat:</p>
                  <ul className="m-0 grid gap-1 pl-5 font-bold">
                    <li>
                      {snap.stats.done} finished {snap.stats.done === 1 ? 'lesson' : 'lessons'}
                    </li>
                    <li>
                      {snap.stats.known} words you know, {snap.stats.learning} you're learning
                    </li>
                    {snap.stats.want > 0 && (
                      <li>{snap.stats.want} words you picked from your stash, songs and listens</li>
                    )}
                    {snap.stats.shaky > 0 && <li>{snap.stats.shaky} that keep slipping</li>}
                    {snap.stats.journal > 0 && (
                      <li>{snap.stats.journal} sentences from your journal</li>
                    )}
                  </ul>
                  {waiting > 0 && (
                    <p className="text-sm font-bold text-ink-soft">
                      You still have {waiting} {waiting === 1 ? 'lesson' : 'lessons'} waiting. The
                      new ones go after them.
                    </p>
                  )}
                </>
              ) : (
                <p className="font-bold text-ink-soft">Reading your progress…</p>
              )}
              <PrimaryCta disabled={!snap} onClick={() => void copy()}>
                Copy the prompt
              </PrimaryCta>
              {copied && <p className="font-bold">{copied}</p>}
              <details>
                <summary className="min-h-11 cursor-pointer font-extrabold">See the prompt</summary>
                <textarea
                  className="mt-2 min-h-48 w-full rounded-xl border-[2.5px] border-ink bg-paper p-3 text-sm font-bold"
                  readOnly
                  value={snap?.brief ?? ''}
                />
              </details>
            </section>

            <section className={card}>
              <p className={stepLabel}>Step 2 · Ask your AI chat</p>
              <p className="font-bold">
                Paste the prompt into any AI chat you use and send it. It answers with a block of
                text that starts with <code>{'{'}</code>.
              </p>
            </section>

            <section className={card}>
              <p className={stepLabel}>Step 3 · Paste the answer</p>
              <textarea
                className="min-h-32 rounded-xl border-[2.5px] border-ink bg-paper p-3 font-bold"
                value={paste}
                onChange={(event) => setPaste(event.target.value)}
                placeholder="Paste the whole answer here"
              />
              <PrimaryCta disabled={!paste.trim() || !snap} onClick={() => void save()}>
                Add these lessons
              </PrimaryCta>
              {error && <p className="font-bold">{error}</p>}
            </section>
          </>
        )}
      </div>
    </div>
  )
}
