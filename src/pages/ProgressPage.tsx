import { useEffect, useState } from 'react'
import { PLAYABLE_ABILITY_IDS, type Ability } from '../data/fixtures'
import { writingSetsFor } from '../data/writingCharts'
import { loadSaidSentences } from '../learning/saidSentences'
import { loadWordBank } from '../learning/wordBank'
import { loadClearedSets, nextWritingSet, retrievedGlyphs } from '../learning/writingProgress'
import { languageById } from '../data/languages'
import { db } from '../db/mandarinaDb'
import { useAppState, useGuideName } from '../state/AppState'
import { AbilityList } from '../components/AbilityList'
import { BackupPanel } from '../components/BackupPanel'
import { GuideBubble } from '../components/ui'

interface JourneyStats {
  sessionsDone: number
  attempts: number
  stashCount: number
  /** Marks in rows the learner cleared — read and checked, not just seen. */
  marksRead: number
  /** Recalled well after a gap of days. */
  wordsKnown: number
  wordsLearning: number
  wordsSlipping: number
}

/** Sessions that were lessons. Reviews, stash and writing rounds are not. */
const LESSON_KINDS = new Set(['journey', 'mixed', 'comeback'])

export function ProgressPage() {
  const { abilities, profile, stash, listeningSources, bossClears } = useAppState()
  const heardIds = [
    ...new Set(
      listeningSources.filter((s) => s.status === 'practiced').map((s) => s.abilityId),
    ),
  ]
  const guideName = useGuideName()
  const lang = languageById(profile.languageId)
  const playable = abilities.filter((a) =>
    (PLAYABLE_ABILITY_IDS as readonly string[]).includes(a.id),
  )
  const speakAbilities = playable.filter((a) => a.kind !== 'script')
  const [stats, setStats] = useState<JourneyStats>({
    sessionsDone: 0,
    attempts: 0,
    stashCount: stash.length,
    marksRead: 0,
    wordsKnown: 0,
    wordsLearning: 0,
    wordsSlipping: 0,
  })
  const [said, setSaid] = useState<string[]>([])
  const [writingRows, setWritingRows] = useState<Ability[]>([])
  const [rowCount, setRowCount] = useState({ cleared: 0, total: 0 })

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const sessions = await db.sessions
        .where('languageId')
        .equals(profile.languageId)
        .toArray()
      const done = sessions.filter((s) => s.endedAt && LESSON_KINDS.has(s.kind)).length
      // Practice in this language only.
      const attempts = await db.attempts
        .where('sessionId')
        .anyOf(sessions.map((s) => s.id))
        .count()
      const firstDone = abilities.find((a) => a.id === 'talk-today')?.status === 'done'
      const bank = await loadWordBank(profile.languageId, stash, firstDone, profile.register)
      const inState = (state: string) => bank.words.filter((w) => w.state === state).length
      const lines = await loadSaidSentences(profile.languageId)
      const sets = writingSetsFor(profile.languageId)
      const clearedSets = await loadClearedSets(profile.languageId)
      const next = nextWritingSet(sets, clearedSets, profile.scriptFamiliarity)
      // Only rows actually cleared get a check. The next row is in progress.
      const rows: Ability[] = [
        ...sets
          .filter((set) => clearedSets.includes(set.id))
          .map((set) => ({ id: set.id, title: set.title, status: 'done' as const, kind: 'script' as const })),
        ...(next
          ? [{ id: next.set.id, title: `Next: ${next.set.title}`, status: 'partial' as const, kind: 'script' as const }]
          : []),
      ]
      if (!cancelled) {
        setStats({
          sessionsDone: done,
          attempts,
          stashCount: stash.length,
          marksRead: retrievedGlyphs(sets, clearedSets).size,
          wordsKnown: inState('known'),
          wordsLearning: inState('learning'),
          wordsSlipping: inState('slipping'),
        })
        setSaid(lines)
        setWritingRows(rows)
        setRowCount({
          cleared: sets.filter((set) => clearedSets.includes(set.id)).length,
          total: sets.length,
        })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [profile.languageId, profile.scriptFamiliarity, profile.register, stash, abilities])

  return (
    <div className="atmosphere-sunburst flex min-h-full flex-1 flex-col">
      <div className="page-pad">
        <p className="text-[0.78rem] font-extrabold tracking-wider uppercase opacity-75">
          Progress
        </p>
        <h1>
          {lang.name} · {stats.sessionsDone} lesson{stats.sessionsDone === 1 ? '' : 's'} finished
        </h1>
        <GuideBubble name={guideName}>
          {lang.orthographyMode === 'latin-sounds'
            ? 'Phrases lead. Sounds & spelling are optional polish — not a second alphabet.'
            : 'Script skills and speaking skills both count. Light up the sky by reading marks and using language.'}
        </GuideBubble>
        <div
          className="animate-pop-in relative h-[140px] overflow-hidden rounded-[22px] border-[3px] border-ink bg-[rgba(20,24,60,0.88)] shadow-chunky"
          aria-hidden
        >
          {playable.map((a, i) => (
            <span
              key={a.id}
              className={`absolute size-2.5 rounded-full ${
                a.status === 'done'
                  ? 'bg-[#9bff6a] shadow-[0_0_10px_rgba(155,255,106,0.8)]'
                  : a.status === 'partial'
                    ? 'bg-cyan shadow-[0_0_8px_rgba(46,196,214,0.7)]'
                    : 'bg-white/25'
              }`}
              style={{
                left: `${12 + ((i * 37) % 70)}%`,
                top: `${18 + ((i * 29) % 55)}%`,
              }}
            />
          ))}
        </div>

        <ul className="m-0 grid list-none gap-2 p-0">
          <li className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold">
            Words you remember after days away · {stats.wordsKnown}
            <span className="block text-sm text-ink-soft">
              {stats.wordsLearning} still settling
              {stats.wordsSlipping > 0 ? ` · ${stats.wordsSlipping} slipping` : ''}
            </span>
          </li>
          <li className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold">
            Practice moments · {stats.attempts}
          </li>
          <li className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold">
            Phrases in your stash · {stats.stashCount}
          </li>
          <li className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold">
            Used in a scene · {bossClears}
          </li>
          <li className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold">
            {lang.orthographyMode === 'latin-sounds'
              ? `Sounds you can read · ${stats.marksRead}`
              : `Marks you can read · ${stats.marksRead}`}
          </li>
        </ul>

        <h2 className="text-lg">
          {lang.orthographyMode === 'latin-sounds'
            ? 'Sounds & spelling'
            : 'Writing system'}
        </h2>
        <p className="leading-snug font-bold text-ink-soft">
          {rowCount.cleared} of {rowCount.total} sets cleared
        </p>
        <AbilityList abilities={writingRows} />
        <h2 className="text-lg">Speaking</h2>
        {said.length > 0 && (
          <p className="leading-snug font-bold text-ink-soft">You can now…</p>
        )}
        {said.length > 0 && (
          <ul className="m-0 grid list-none gap-2 p-0">
            {said.map((line) => (
              <li
                key={line}
                className="rounded-2xl border-[2.5px] border-ink bg-paper/90 px-3.5 py-3 font-bold"
              >
                I can say {line}
              </li>
            ))}
          </ul>
        )}
        <AbilityList abilities={speakAbilities} heardIds={heardIds} />
        <BackupPanel />
      </div>
    </div>
  )
}
