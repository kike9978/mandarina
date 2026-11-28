import {
  BookmarkPlus,
  Headphones,
  MessageCircle,
  Music,
  NotebookPen,
  Download,
  Pencil,
  RotateCcw,
  Settings2,
  Sparkles,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getPhraseUnit, hasPhraseUnit, HOME_SOFT, phrasePathOpen } from '../data/fixtures'
import { writingSetsFor } from '../data/writingCharts'
import { loadClearedSets, lockedWritingSets, nextWritingSet } from '../learning/writingProgress'
import { languageById, orthographyLabel } from '../data/languages'
import { loadLessonPath, lockedJourneyTitle, openJourneyUnit, toPhraseUnit } from '../learning/journeyPack'
import { lastBackupAt } from '../learning/backup'
import { decideDailyPlan, REVIEW_GATE, REVIEW_ROUND, reviewMinutes } from '../learning/orchestrator'
import { useAppState, useGuideName } from '../state/AppState'
import { GuideBubble, PrimaryCta } from '../components/ui'
import { REGISTER_OPTIONS } from '../data/register'
import { LanguageSwitcher } from '../components/LanguageSwitcher'

const BACKUP_EVERY_MS = 14 * 24 * 60 * 60 * 1000

export function HomePage() {
  const navigate = useNavigate()
  const {
    startSession,
    sessionCleared,
    scriptCleared,
    sessionStarted,
    abilities,
    profile,
    needsScriptFirst,
    dueCount,
    writingDueCount,
    lastActiveAt,
    stash,
    activeUnit,
    listeningSources,
    startBossSession,
    bossReady,
    currentActivity,
    refreshDue,
    reviewDueCount,
    startReviewSession,
  } = useAppState()
  const guideName = useGuideName()
  const lang = languageById(profile.languageId)
  const seedUnit = getPhraseUnit(profile.languageId, profile.register)
  const [journeyUnit, setJourneyUnit] = useState<ReturnType<typeof getPhraseUnit>>(null)
  const [journeyLocked, setJourneyLocked] = useState<string | null>(null)
  /** Lesson numbers count the first lesson as lesson 1. */
  const [lessonCount, setLessonCount] = useState({ total: 1, done: 0 })
  const [backupDue, setBackupDue] = useState(false)

  useEffect(() => {
    let cancel = false
    void lastBackupAt().then((at) => {
      if (cancel) return
      // Never backed up, or not for two weeks.
      setBackupDue(!at || Date.now() - new Date(at).getTime() > BACKUP_EVERY_MS)
    })
    return () => {
      cancel = true
    }
  }, [])
  const unit = journeyUnit ?? seedUnit
  const focusAbility = abilities.find((a) => a.id === 'talk-today')
  const scriptAbility = abilities.find((a) => a.id === 'script-basics')
  const isLatin = lang.orthographyMode === 'latin-sounds'
  const scriptDone =
    scriptCleared || scriptAbility?.status === 'done'
  const phraseReady = phrasePathOpen(
    profile.languageId,
    profile.scriptFamiliarity,
    scriptDone,
  )
  const lessonCleared = focusAbility?.status === 'done'
  const ortho = orthographyLabel(lang)
  const canResume =
    sessionStarted && !!activeUnit && !sessionCleared
  const listenWaiting = listeningSources.some(
    (s) => s.status === 'suggested' || s.status === 'listening',
  )
  const [writingTitle, setWritingTitle] = useState<string | null>(null)
  const [writingLocked, setWritingLocked] = useState<string | null>(null)

  useEffect(() => {
    let cancel = false
    void loadLessonPath(profile.languageId, profile.register).then((path) => {
      if (cancel) return
      // The path opens after the first lesson.
      const open = lessonCleared ? openJourneyUnit(path) : null
      setJourneyUnit(open ? toPhraseUnit(open, profile.languageId, profile.register) : null)
      setJourneyLocked(lessonCleared ? lockedJourneyTitle(path) : path.units[0]?.title ?? null)
      setLessonCount({
        total: path.units.length + 1,
        done:
          (lessonCleared ? 1 : 0) +
          path.units.filter((u) => path.cleared.includes(u.id)).length,
      })
    })
    return () => {
      cancel = true
    }
  }, [profile.languageId, profile.register, lessonCleared])

  useEffect(() => {
    let cancel = false
    void refreshDue()
    void (async () => {
      const rows = writingSetsFor(profile.languageId)
      const cleared = await loadClearedSets(profile.languageId)
      const next = nextWritingSet(rows, cleared, profile.scriptFamiliarity)
      const locked = lockedWritingSets(rows, cleared, profile.scriptFamiliarity)
      if (cancel) return
      setWritingTitle(next?.set.title ?? null)
      setWritingLocked(locked[0]?.title ?? null)
    })()
    return () => {
      cancel = true
    }
  }, [profile.languageId, profile.scriptFamiliarity, writingDueCount])

  const writingLabel = writingDueCount > 0
    ? 'A few marks are ready'
    : writingTitle
      ? writingTitle
      : isLatin
        ? HOME_SOFT.script
        : HOME_SOFT.scriptNew

  const plan = useMemo(
    () =>
      decideDailyPlan({
        needsScriptFirst: needsScriptFirst && !scriptDone,
        scriptOptional: isLatin,
        phraseReady,
        dueCount,
        stashCount: stash.length,
        lastActiveAt,
        writingDue: writingDueCount,
        bossReady,
        writingNoun: isLatin ? 'spellings' : 'characters',
        lessonCleared,
      }),
    [
      needsScriptFirst,
      scriptDone,
      isLatin,
      phraseReady,
      dueCount,
      writingDueCount,
      stash.length,
      lastActiveAt,
      bossReady,
      lessonCleared,
    ],
  )

  const launchPlan = () => {
    if (canResume) {
      navigate('/session')
      return
    }
    if (plan.route === '/script-set') {
      navigate('/script-set')
      return
    }
    if (plan.route === '/stash') {
      navigate('/stash')
      return
    }
    startSession()
    navigate('/session')
  }

  const startPhrase = () => {
    if (canResume) {
      navigate('/session')
      return
    }
    startSession()
    navigate('/session')
  }

  const startScene = () => {
    if (canResume && currentActivity === 'boss') {
      navigate('/session')
      return
    }
    startBossSession()
    navigate('/session')
  }

  const startReview = () => {
    void startReviewSession()
    navigate('/session')
  }

  /** Exactly one hero. Order: writing gate, resume, review pile, journey unit, phrase plan, fallback. */
  const writingGate = needsScriptFirst && !scriptDone && !isLatin
  // With a pile of words due, reviewing comes before adding more new ones.
  const reviewFirst = phraseReady && reviewDueCount >= REVIEW_GATE
  const hero: 'writing' | 'resume' | 'review' | 'journey' | 'phrase' | 'fallback' = writingGate
    ? 'writing'
    : canResume
      ? 'resume'
      : reviewFirst
        ? 'review'
        : journeyUnit
        ? 'journey'
        : phraseReady && unit
          ? 'phrase'
          : 'fallback'

  /** Up to three quiet suggestions that depend on state. Library links live in the strip below. */
  const nextUp: { key: string; icon: typeof Pencil; label: string; onClick: () => void }[] = []
  if (hero !== 'review' && hero !== 'resume' && reviewDueCount > 0) {
    nextUp.push({
      key: 'review',
      icon: RotateCcw,
      label: `${reviewDueCount} ${reviewDueCount === 1 ? 'word' : 'words'} to review · about ${reviewMinutes(reviewDueCount)} min`,
      onClick: startReview,
    })
  }
  if (hero !== 'writing' && writingDueCount > 0) {
    nextUp.push({
      key: 'marks-due',
      icon: Pencil,
      label: 'A few marks are ready',
      onClick: () => navigate('/script-set'),
    })
  } else if (isLatin && needsScriptFirst && !scriptDone) {
    nextUp.push({
      key: 'latin-warmup',
      icon: Pencil,
      label: `Optional: ${writingLabel}`,
      onClick: () => navigate('/script-set'),
    })
  } else if (hero !== 'writing' && writingTitle) {
    nextUp.push({
      key: 'next-set',
      icon: Pencil,
      label: `${isLatin ? 'Next sounds set' : 'Next writing set'} · ${writingTitle}`,
      onClick: () => navigate('/script-set'),
    })
  }
  if (bossReady && hero !== 'resume') {
    nextUp.push({
      key: 'scene',
      icon: MessageCircle,
      label: HOME_SOFT.milestone,
      onClick: startScene,
    })
  }
  if (lessonCleared) {
    nextUp.push({
      key: 'journal',
      icon: NotebookPen,
      label: 'Use your words in the journal',
      onClick: () => navigate('/journal'),
    })
  }

  const lessonsLeft = lessonCount.total - lessonCount.done
  if (lessonCleared && lessonsLeft > 0 && lessonsLeft <= 1) {
    nextUp.push({
      key: 'more-lessons',
      icon: Sparkles,
      label: 'One lesson left · get your next ones',
      onClick: () => navigate('/lessons/new'),
    })
  }

  // Once there is progress worth losing, remind about a backup.
  if (backupDue && lessonCount.done >= 2) {
    // Right after reviews, so it isn't cut off by the three-item limit.
    const at = nextUp.findIndex((entry) => entry.key === 'review') + 1
    nextUp.splice(at, 0, {
      key: 'backup',
      icon: Download,
      label: 'Back up your progress',
      onClick: () => navigate('/progress#backup'),
    })
  }

  const library: { to: string; icon: typeof Pencil; label: string; dot?: boolean }[] = [
    { to: '/journey#listen', icon: Headphones, label: 'Listen', dot: listenWaiting },
    { to: '/lyrics', icon: Music, label: 'Lyrics' },
    { to: '/journal', icon: NotebookPen, label: 'Journal' },
    { to: '/stash', icon: BookmarkPlus, label: 'Stash' },
  ]

  const heroCard = 'animate-pop-in grid gap-3 rounded-[22px] border-[3px] border-ink bg-paper/95 px-4 py-[18px] shadow-chunky'
  const eyebrow = 'text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75'
  const heroTitle = 'text-[1.45rem] sm:text-[1.55rem]'

  return (
    <div className="atmosphere-split flex min-h-full flex-1 flex-col">
      <div className="page-pad">
        <header className="animate-pop-in grid gap-1">
          <p className="font-display text-[1.55rem] font-bold tracking-wide sm:text-[1.7rem]">
            Mandarina
          </p>
          <p className="font-display text-[1.55rem] font-semibold sm:text-[1.7rem]">
            Good day, {profile.displayName}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <LanguageSwitcher />
            <Link
              to="/setup"
              className="inline-flex min-h-11 items-center gap-1.5 font-bold text-ink-soft no-underline"
            >
              <Settings2 size={18} strokeWidth={2.25} aria-hidden />
              {REGISTER_OPTIONS[profile.register].title} style · Your setup
            </Link>
          </div>
        </header>

        {hero === 'writing' && (
          <section className={heroCard}>
            <p className={eyebrow}>Start here</p>
            <h1 className={heroTitle}>
              {writingDueCount > 0
                ? 'A few marks are ready'
                : writingTitle ?? 'Writing system warm-up'}
            </h1>
            <p className="leading-snug font-bold">
              A few marks at a time. Get the first set right and your first phrase lesson opens.
            </p>
            <GuideBubble name={guideName}>
              {`We won't pretend you already know ${lang.writingSystem}. Let's make the marks feel friendly.`}
            </GuideBubble>
            {writingLocked && writingDueCount === 0 && (
              <p className="text-[0.92rem] font-bold text-ink-soft">
                {writingLocked} stays locked
              </p>
            )}
            <PrimaryCta onClick={() => navigate('/script-set')}>
              {writingDueCount > 0 ? 'Review the marks' : `Start ${writingLabel}`}
            </PrimaryCta>
          </section>
        )}

        {hero === 'review' && (
          <section className={heroCard}>
            <p className={eyebrow}>Review first</p>
            <h1 className={heroTitle}>{reviewDueCount} words to bring back</h1>
            <p className="leading-snug font-bold">
              Bring these back before they fade. New lessons wait until the pile is smaller, so
              it never snowballs.
            </p>
            <p className="text-[0.92rem] font-bold text-ink-soft">
              {Math.min(reviewDueCount, REVIEW_ROUND)} words · about {reviewMinutes(reviewDueCount)} min
            </p>
            <PrimaryCta onClick={startReview}>Start review</PrimaryCta>
            {(journeyUnit || unit) && (
              <button
                type="button"
                className="min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4"
                onClick={startPhrase}
              >
                Skip to the next lesson anyway
              </button>
            )}
          </section>
        )}

        {hero === 'resume' && (
          <section className={heroCard}>
            <p className={eyebrow}>Today</p>
            <h1 className={heroTitle}>Resume your lesson</h1>
            <p className="leading-snug font-bold">
              You left mid-path. Pick up right where you paused.
            </p>
            <PrimaryCta onClick={() => navigate('/session')}>Resume</PrimaryCta>
          </section>
        )}

        {hero === 'journey' && journeyUnit && (
          <section className={heroCard}>
            <p className={eyebrow}>
              Lesson {lessonCount.done + 1} of {lessonCount.total} · {journeyUnit.title}
            </p>
            <h1 className={heroTitle}>{journeyUnit.targetGloss}</h1>
            <p className="leading-snug font-bold">{journeyUnit.focusWhy}</p>
            <p className="text-[0.92rem] font-bold text-ink-soft">
              {journeyUnit.estimatedMinutes} min · {journeyUnit.activityCount} activities
              {journeyLocked ? ` · then: ${journeyLocked}` : ''}
            </p>
            <PrimaryCta onClick={startPhrase}>Start lesson {lessonCount.done + 1}</PrimaryCta>
          </section>
        )}

        {hero === 'phrase' && unit && plan.kind === 'parked' && (
          <section className={heroCard}>
            <p className={eyebrow}>
              {lessonCount.done} of {lessonCount.total} lessons done
            </p>
            <h1 className={heroTitle}>You finished your lesson path</h1>
            <p className="leading-snug font-bold">
              Your AI chat can write the next lessons from what you've finished,
              the words you have, and what keeps slipping.
            </p>
            <PrimaryCta onClick={() => navigate('/lessons/new')}>Get more lessons</PrimaryCta>
            <button
              type="button"
              className="min-h-11 text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4"
              onClick={launchPlan}
            >
              {plan.ctaLabel}
            </button>
          </section>
        )}

        {hero === 'phrase' && unit && plan.kind !== 'parked' && (
          <section className={heroCard}>
            <p className={eyebrow}>
              {lessonCleared ? 'Today' : `Lesson 1 of ${lessonCount.total}`}
            </p>
            <h1 className={heroTitle}>{plan.headline}</h1>
            <p className="leading-snug font-bold">
              {plan.kind === 'welcome_back' || plan.kind === 'comeback'
                ? plan.body
                : unit.focusWhy}
            </p>
            <p className="text-[0.92rem] font-bold text-ink-soft">
              {unit.estimatedMinutes} min ·{' '}
              {activeUnit?.activityCount ?? unit.activityCount} activities
              {sessionCleared || focusAbility?.status === 'done'
                ? ' · checkpoint cleared'
                : journeyLocked
                  ? ` · then: ${journeyLocked}`
                  : ''}
            </p>
            <GuideBubble name={guideName}>
              {plan.kind === 'welcome_back'
                  ? 'Missed you. We’ll keep it gentle today.'
                  : `You're learning to say what you're doing today in ${lang.name}. Ready when you are!`}
            </GuideBubble>
            <PrimaryCta onClick={launchPlan}>{plan.ctaLabel}</PrimaryCta>
          </section>
        )}

        {hero === 'fallback' && (
          <section className={heroCard}>
            <p className={eyebrow}>Today</p>
            <h1 className={heroTitle}>{plan.headline}</h1>
            <p className="leading-snug font-bold">
              {hasPhraseUnit(profile.languageId)
                ? plan.body
                : `${lang.name} phrase units are expanding. ${ortho} practice is ready now.`}
            </p>
            {listenWaiting && !hasPhraseUnit(profile.languageId) ? (
              <PrimaryCta onClick={() => navigate('/journey#listen')}>
                A listen is ready
              </PrimaryCta>
            ) : (
              (plan.kind === 'script' || plan.kind === 'stash') && (
                <PrimaryCta onClick={launchPlan}>{plan.ctaLabel}</PrimaryCta>
              )
            )}
          </section>
        )}

        {nextUp.length > 0 && (
          <section className="grid gap-2" aria-label="Next up">
            <p className="text-sm font-extrabold tracking-wide uppercase opacity-75">Next up</p>
            <ul className="m-0 grid list-none gap-2 p-0">
              {nextUp.slice(0, 3).map(({ key, icon: Icon, label, onClick }) => (
                <li key={key}>
                  <button
                    type="button"
                    className="flex w-full min-h-11 items-center gap-2.5 rounded-2xl border-2 border-ink/35 bg-paper/75 px-3 py-2.5 text-left font-bold"
                    onClick={onClick}
                  >
                    <Icon size={18} strokeWidth={2.25} aria-hidden />
                    <span>{label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <nav className="grid gap-2" aria-label="Your library">
          <p className="text-sm font-extrabold tracking-wide uppercase opacity-75">Your library</p>
          <ul className="m-0 grid list-none grid-cols-4 gap-2 p-0">
            {library.map(({ to, icon: Icon, label, dot }) => (
              <li key={to}>
                <Link
                  to={to}
                  className="relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-ink/35 bg-paper/75 px-1 py-2 text-[0.8rem] font-bold no-underline"
                >
                  <Icon size={20} strokeWidth={2.25} aria-hidden />
                  <span>{label}</span>
                  {dot && (
                    <>
                      <span
                        className="absolute top-1.5 right-1.5 size-2.5 rounded-full border-2 border-ink bg-cyan"
                        aria-hidden
                      />
                      <span className="sr-only"> (one is ready)</span>
                    </>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  )
}
