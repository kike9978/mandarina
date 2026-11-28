import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ACTIVITY_LABELS,
  SCRIPT_SESSION_STEPS,
  SESSION_STEPS,
  buildAbilities,
  getPhraseUnit,
  PHRASE_UNITS,
  type Ability,
  type ActivityId,
  type PathStep,
  type PhraseUnit,
  type ScriptActivityId,
  type ScriptPathStep,
  type ListeningSource,
  type StashedPhrase,
} from '../data/fixtures'
import type {
  GoalId,
  LanguageId,
  ScriptFamiliarity,
} from '../data/languages'
import { languageById } from '../data/languages'
import {
  READING_OFF_CLASS,
  SPEECH_RATES,
  asReadingHelp,
  asSpeechSpeed,
  cleanDisplayName,
  type ReadingHelp,
  type SpeechSpeed,
} from '../data/preferences'
import { setSpeechRate } from '../learning/tts'
import {
  applyRegister,
  defaultRegisterFor,
  isRegister,
  type Register,
} from '../data/register'
import { db } from '../db/mandarinaDb'
import { keepStorage } from '../learning/backup'
import {
  ensureSeeded,
  loadAbilitiesForProfile,
  relaxLocksForFamiliarity,
  setAbilityStatus,
  syncAbilitiesForProfile,
} from '../db/seed'
import {
  builtInLessons,
  clearJourneyUnit,
  loadLessonPath,
  offRegisterSkip,
  openJourneyUnit,
  registerLessonItems,
  toPhraseUnit,
} from '../learning/journeyPack'
import { loadRetryTasks, retryToComebacks } from '../learning/retryTasks'
import type { AttemptOutcome, Facet } from '../db/types'
import {
  endDbSession,
  recordAttempt,
  startDbSession,
} from '../learning/attempts'
import {
  countDueFacets,
  countDueWords,
  countDueWritingFacets,
  ensureFsrsCard,
  listDueFacets,
} from '../learning/fsrsAdapter'
import { clipTranscript } from '../learning/transcript'
import { clearOutcome } from '../learning/sessionOutcome'
import {
  attachComebacks,
  composeJourneyOrder,
  decideDailyPlan,
  isBossReady,
  buildReviewUnit,
  COMEBACK_CAP,
  REVIEW_ORDER,
  REVIEW_ROUND,
} from '../learning/orchestrator'
import {
  buildUnitFromStash,
  stashPracticeCap,
} from '../learning/templateBridge'

const LEGACY_KEY = 'mandarina-profile-v2'
const SESSION_SNAP_KEY = 'session-snap-v1'

const JOURNEY_ORDER: ActivityId[] = composeJourneyOrder('journey', false)

const STASH_LIGHT_ORDER: ActivityId[] = [
  'meet',
  'spot',
  'break',
  'turn',
  'boss',
  'clear',
]

const STASH_FACETS: Facet[] = [
  'recognition',
  'listening',
  'production',
  'writing',
  'contextualUse',
]

function pathFromOrder(order: ActivityId[], activeId: ActivityId): PathStep[] {
  const steps: PathStep[] = order
    .filter((id) => id !== 'clear')
    .map((id, i) => ({
      id,
      number: i + 1,
      label: ACTIVITY_LABELS[id] ?? id,
      state: 'locked' as const,
    }))
  return withProgress(steps, activeId)
}

type SessionKind = 'journey' | 'stash' | 'script' | 'comeback' | 'mixed' | 'listen' | 'review'

interface SessionSnap {
  sessionId: string
  kind: SessionKind
  currentActivity: ActivityId
  activityOrder: ActivityId[]
  unit: PhraseUnit
  momentum: boolean
  listenSourceId?: string
}

async function persistStashLearningItem(input: {
  languageId: string
  stashId: string
  surface: string
  gloss: string
  reading?: string
  exampleSentence?: string
  source: 'user' | 'import'
  sourceId?: string
}): Promise<void> {
  const itemId = `${input.languageId}:user:${input.stashId}`
  await db.items.put({
    id: itemId,
    languageId: input.languageId,
    surface: input.surface,
    reading: input.reading,
    gloss: input.gloss,
    type: 'phrase',
    source: input.source,
    exampleSentence: input.exampleSentence,
    sourceId: input.sourceId,
  })
  for (const facet of STASH_FACETS) {
    await ensureFsrsCard(itemId, facet)
  }
}

const langProfileKey = (id: LanguageId) => `lang-profile:${id}`

/** Remember per-language choices so switching back keeps the learner's script level. */
async function rememberLanguage(
  id: LanguageId,
  scriptFamiliarity: ScriptFamiliarity,
): Promise<void> {
  await db.settings.put({
    key: langProfileKey(id),
    value: JSON.stringify({ scriptFamiliarity }),
  })
}

async function loadLanguagesOnDevice(current: LanguageId): Promise<LanguageId[]> {
  const rows = await db.settings
    .where('key')
    .startsWith('lang-profile:')
    .toArray()
  const ids = new Set<LanguageId>([current])
  for (const row of rows) ids.add(row.key.slice('lang-profile:'.length) as LanguageId)
  return [...ids]
}

async function readLanguageData(languageId: LanguageId) {
  const rows = await db.stash.where('languageId').equals(languageId).toArray()
  const stash: StashedPhrase[] = rows.map((r) => ({
    id: r.id,
    surface: r.surface,
    gloss: r.gloss,
    reading: r.reading,
    exampleSentence: r.exampleSentence,
    abilityTag: r.abilityTag,
    source: r.source,
    sourceId: r.sourceId,
  }))
  const posts = await db.listeningSources
    .where('languageId')
    .equals(languageId)
    .toArray()
  const listeningSources: ListeningSource[] = posts.map((row) => ({
    id: row.id,
    languageId: row.languageId as LanguageId,
    abilityId: row.abilityId,
    title: row.title,
    creator: row.creator,
    medium: row.medium,
    search: row.search,
    url: row.url,
    why: row.why,
    listenFor: row.listenFor,
    transcript: row.transcript,
    status: row.status,
    createdAt: row.createdAt,
  }))
  const clears = await db.settings.get(`boss-clears:${languageId}`)
  const bossClears = Number(clears?.value ?? 0) || 0
  return { stash, listeningSources, bossClears }
}

export interface LearnerProfile {
  displayName: string
  languageId: LanguageId
  scriptFamiliarity: ScriptFamiliarity
  goalId: GoalId
  /** Speech level for lessons and tutor briefs. */
  register: Register
  speechSpeed: SpeechSpeed
  readingHelp: ReadingHelp
  journeyDay: number
}

/** Profile fields the setup page can change without side effects. */
export type ProfilePatch = Partial<
  Pick<LearnerProfile, 'displayName' | 'goalId' | 'speechSpeed' | 'readingHelp'>
>

/** What onboarding asks; the rest start at their defaults. */
export type OnboardingAnswers = Omit<
  LearnerProfile,
  'journeyDay' | 'speechSpeed' | 'readingHelp'
>

const defaultProfile: LearnerProfile = {
  displayName: 'Traveler',
  languageId: 'ja',
  scriptFamiliarity: 'new',
  goalId: 'daily',
  register: 'polite',
  speechSpeed: 'normal',
  readingHelp: 'on',
  journeyDay: 1,
}

function withProgress<T extends { id: string; state: PathStep['state'] }>(
  steps: T[],
  activeId: string,
): T[] {
  const idx = steps.findIndex((s) => s.id === activeId)
  return steps.map((step, i) => {
    if (i < idx) return { ...step, state: 'completed' }
    if (i === idx) return { ...step, state: 'active' }
    if (i === idx + 1) return { ...step, state: 'available' }
    return { ...step, state: 'locked' }
  })
}

interface AppStateValue {
  ready: boolean
  onboarded: boolean
  profile: LearnerProfile
  dueCount: number
  writingDueCount: number
  /** Words (not writing marks) due for review. */
  reviewDueCount: number
  /** A round of due words only, no new lesson. False when nothing is due. */
  startReviewSession: () => Promise<boolean>
  lastActiveAt: string | null
  completeOnboarding: (profile: OnboardingAnswers) => void
  /** Name, goal, speech speed, reading help. Saved right away. */
  updateProfile: (patch: ProfilePatch) => Promise<void>
  /** Change the writing level for the current language. Opens, never re-locks. */
  setScriptFamiliarity: (familiarity: ScriptFamiliarity) => Promise<void>
  /** Languages this device has studied (always includes the active one). */
  languagesOnDevice: LanguageId[]
  /** Make another language active. Familiarity is only needed for a language new to this device. */
  switchLanguage: (
    languageId: LanguageId,
    scriptFamiliarity?: ScriptFamiliarity,
  ) => Promise<void>
  /** Switch polite / casual. Swaps the shipped lesson in place mid-session. */
  setRegister: (register: Register) => Promise<void>
  steps: PathStep[]
  scriptSteps: ScriptPathStep[]
  currentActivity: ActivityId
  currentScriptActivity: ScriptActivityId
  sessionStarted: boolean
  scriptSessionStarted: boolean
  sessionCleared: boolean
  scriptCleared: boolean
  momentum: boolean
  abilities: Ability[]
  stash: StashedPhrase[]
  listeningSources: ListeningSource[]
  needsScriptFirst: boolean
  activeUnit: PhraseUnit | null
  sessionKind: SessionKind | null
  startSession: () => void
  startStashSession: (
    stashIds?: string[],
    opts?: { listenSourceId?: string },
  ) => void
  startScriptSession: () => void
  startBossSession: () => void
  recordBossClear: () => void
  bossClears: number
  bossReady: boolean
  advanceFrom: (id: ActivityId) => void
  advanceScriptFrom: (id: ScriptActivityId) => void
  markScriptWarmupDone: () => Promise<void>
  resetSession: () => void
  resetScriptSession: () => void
  rewindScriptToSee: () => void
  addStash: (phrase: Omit<StashedPhrase, 'id'>) => Promise<void>
  importPhrases: (
    phrases: Omit<StashedPhrase, 'id'>[],
    meta?: { format?: 'json' | 'tsv' | 'paste'; name?: string },
  ) => void
  addListeningSources: (
    sources: Omit<ListeningSource, 'id' | 'createdAt' | 'languageId' | 'status'>[],
  ) => Promise<ListeningSource[]>
  saveSourceTranscript: (sourceId: string, transcript: string) => Promise<void>
  markListened: (sourceId: string) => void
  markListeningPracticed: (sourceId: string) => void
  logAttempt: (input: {
    activityType: string
    itemKey?: string
    facet?: Facet
    outcome: AttemptOutcome
    hintsUsed?: number
  }) => void
  refreshDue: () => Promise<void>
}

const AppStateContext = createContext<AppStateValue | null>(null)

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [onboarded, setOnboarded] = useState(false)
  const [profile, setProfile] = useState<LearnerProfile>(defaultProfile)
  const [dueCount, setDueCount] = useState(0)
  const [writingDueCount, setWritingDueCount] = useState(0)
  const [reviewDueCount, setReviewDueCount] = useState(0)
  const [lastActiveAt, setLastActiveAt] = useState<string | null>(null)
  const [languagesOnDevice, setLanguagesOnDevice] = useState<LanguageId[]>([])

  // Read by due counts without re-creating them on every style switch.
  const registerRef = useRef<Register>(defaultProfile.register)
  const refreshDueCounts = useCallback(async (languageId: string) => {
    const skip = offRegisterSkip(languageId as LanguageId, registerRef.current)
    const [due, writing, words] = await Promise.all([
      countDueFacets(languageId, new Date(), skip),
      countDueWritingFacets(languageId),
      countDueWords(languageId, new Date(), skip),
    ])
    setDueCount(due)
    setWritingDueCount(writing)
    setReviewDueCount(words)
  }, [])
  const [steps, setSteps] = useState<PathStep[]>(SESSION_STEPS)
  const [scriptSteps, setScriptSteps] = useState<ScriptPathStep[]>(
    SCRIPT_SESSION_STEPS,
  )
  const [currentActivity, setCurrentActivity] = useState<ActivityId>('meet')
  const [currentScriptActivity, setCurrentScriptActivity] =
    useState<ScriptActivityId>('see')
  const [sessionStarted, setSessionStarted] = useState(false)
  const [scriptSessionStarted, setScriptSessionStarted] = useState(false)
  const [sessionCleared, setSessionCleared] = useState(false)
  const [scriptCleared, setScriptCleared] = useState(false)
  const [momentum, setMomentum] = useState(false)
  const [abilities, setAbilities] = useState<Ability[]>(() =>
    buildAbilities(defaultProfile.languageId, defaultProfile.scriptFamiliarity),
  )
  const [stash, setStash] = useState<StashedPhrase[]>([])
  const [listeningSources, setListeningSources] = useState<ListeningSource[]>([])
  const [listenSourceId, setListenSourceId] = useState<string | null>(null)
  const [bossClears, setBossClears] = useState(0)
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null)
  const [activeUnit, setActiveUnit] = useState<PhraseUnit | null>(null)
  const [sessionKind, setSessionKind] = useState<SessionKind | null>(null)
  const [activityOrder, setActivityOrder] =
    useState<ActivityId[]>(JOURNEY_ORDER)

  const clearSessionSnap = useCallback(async () => {
    await db.settings.delete(SESSION_SNAP_KEY)
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      await ensureSeeded()
      const existing = await db.profiles.get('local')
      if (existing?.onboarded) {
        // A learner with progress: ask the browser not to clear it under storage pressure.
        void keepStorage()
        const p: LearnerProfile = {
          displayName: existing.displayName,
          languageId: existing.languageId as LanguageId,
          scriptFamiliarity: existing.scriptFamiliarity as ScriptFamiliarity,
          goalId: existing.goalId as GoalId,
          register: isRegister(existing.register)
            ? existing.register
            : defaultRegisterFor(existing.goalId),
          speechSpeed: asSpeechSpeed(existing.speechSpeed),
          readingHelp: asReadingHelp(existing.readingHelp),
          journeyDay: existing.journeyDay,
        }
        if (!cancelled) {
          setProfile(p)
          registerRef.current = p.register
          setOnboarded(true)
          setLastActiveAt(existing.lastActiveAt ?? null)
          setAbilities(
            await loadAbilitiesForProfile(p.languageId, p.scriptFamiliarity),
          )
          await syncAbilitiesForProfile(p.languageId, p.scriptFamiliarity)
          const data = await readLanguageData(p.languageId)
          setStash(data.stash)
          setListeningSources(data.listeningSources)
          setBossClears(data.bossClears)
          await rememberLanguage(p.languageId, p.scriptFamiliarity)
          setLanguagesOnDevice(await loadLanguagesOnDevice(p.languageId))
          await refreshDueCounts(p.languageId)
        }
      } else {
        // One-time migrate from legacy localStorage profile
        try {
          const raw = localStorage.getItem(LEGACY_KEY)
          if (raw) {
            const parsed = JSON.parse(raw) as LearnerProfile
            const now = new Date().toISOString()
            await db.profiles.put({
              id: 'local',
              displayName: parsed.displayName,
              languageId: parsed.languageId,
              scriptFamiliarity: parsed.scriptFamiliarity,
              goalId: parsed.goalId,
              journeyDay: parsed.journeyDay ?? 1,
              createdAt: now,
              lastActiveAt: now,
              onboarded: true,
            })
            if (!cancelled) {
              setProfile({
                ...defaultProfile,
                ...parsed,
                register: isRegister(parsed.register)
                  ? parsed.register
                  : defaultRegisterFor(parsed.goalId),
              })
              setOnboarded(true)
              setAbilities(
                await loadAbilitiesForProfile(
                  parsed.languageId,
                  parsed.scriptFamiliarity,
                ),
              )
              await syncAbilitiesForProfile(
                parsed.languageId,
                parsed.scriptFamiliarity,
              )
            }
            localStorage.removeItem(LEGACY_KEY)
          }
        } catch {
          /* ignore */
        }
      }

      // Resume mid-session after reload
      try {
        const snapRow = await db.settings.get(SESSION_SNAP_KEY)
        if (snapRow?.value && !cancelled) {
          const snap = JSON.parse(snapRow.value) as SessionSnap
          if (snap.unit && snap.activityOrder?.length && snap.sessionId) {
            setActiveUnit(snap.unit)
            setSessionKind(snap.kind)
            setActivityOrder(snap.activityOrder)
            setCurrentActivity(snap.currentActivity)
            setSteps(pathFromOrder(snap.activityOrder, snap.currentActivity))
            setActiveSessionId(snap.sessionId)
            setSessionStarted(true)
            setSessionCleared(false)
            setMomentum(Boolean(snap.momentum))
            setListenSourceId(snap.listenSourceId ?? null)
          }
        }
      } catch {
        /* ignore corrupt snap */
      }

      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const needsScriptFirst = (() => {
    const lang = languageById(profile.languageId)
    if (lang.orthographyMode === 'latin-sounds') {
      return profile.scriptFamiliarity === 'new'
    }
    return (
      profile.scriptFamiliarity === 'new' ||
      profile.scriptFamiliarity === 'some'
    )
  })()

  const completeOnboarding = useCallback(
    async (next: OnboardingAnswers) => {
      const full: LearnerProfile = {
        ...next,
        speechSpeed: 'normal',
        readingHelp: 'on',
        journeyDay: 1,
      }
      const now = new Date().toISOString()
      setProfile(full)
      registerRef.current = full.register
      setAbilities(
        await loadAbilitiesForProfile(full.languageId, full.scriptFamiliarity),
      )
      setOnboarded(true)
      await db.profiles.put({
        id: 'local',
        displayName: full.displayName,
        languageId: full.languageId,
        scriptFamiliarity: full.scriptFamiliarity,
        goalId: full.goalId,
        register: full.register,
        journeyDay: full.journeyDay,
        createdAt: now,
        lastActiveAt: now,
        onboarded: true,
      })
      await syncAbilitiesForProfile(full.languageId, full.scriptFamiliarity)
      await rememberLanguage(full.languageId, full.scriptFamiliarity)
      setLanguagesOnDevice(await loadLanguagesOnDevice(full.languageId))
      await refreshDueCounts(full.languageId)
    },
    [refreshDueCounts],
  )

  const startSession = useCallback(async () => {
    // Mark it started before any database work, so the lesson screen waits
    // for the unit instead of sending the learner back to Home.
    setSessionStarted(true)
    setSessionCleared(false)
    // The first lesson comes first; after it, the next lesson on the path.
    // With every lesson done, practice the first one again.
    const firstDone =
      abilities.find((a) => a.id === 'talk-today')?.status === 'done'
    const open = firstDone
      ? openJourneyUnit(await loadLessonPath(profile.languageId, profile.register))
      : null
    const builtIn = open
      ? builtInLessons(profile.languageId).some((unit) => unit.id === open.id)
      : false
    const seed = open
      ? await registerLessonItems(
          toPhraseUnit(open, profile.languageId, profile.register),
          builtIn,
        )
      : getPhraseUnit(profile.languageId, profile.register)
    if (!seed) {
      setSessionStarted(false)
      return
    }

    void clearOutcome()
    const dueRows = await listDueFacets(profile.languageId, COMEBACK_CAP, new Date(), {
      skip: offRegisterSkip(profile.languageId, profile.register),
    })
    const plan = decideDailyPlan({
      needsScriptFirst: false,
      phraseReady: true,
      dueCount: dueRows.length,
      stashCount: stash.length,
      lastActiveAt,
    })
    const unit = attachComebacks(seed, dueRows)
    const retries = retryToComebacks(await loadRetryTasks(profile.languageId))
    if (retries.length) {
      const rest = (unit.comebackItems ?? []).filter(
        (item) => !retries.some((retry) => retry.surface === item.surface),
      )
      unit.comebackItems = [...retries, ...rest].slice(0, COMEBACK_CAP)
    }
    const hasComebacks = (unit.comebackItems?.length ?? 0) > 0
    const order = composeJourneyOrder(
      hasComebacks ? plan.kind : 'journey',
      hasComebacks,
    )
    const startActivity = order[0] === 'comeback' ? 'comeback' : 'meet'
    const kind: SessionKind = hasComebacks
      ? plan.kind === 'welcome_back'
        ? 'comeback'
        : 'mixed'
      : 'journey'

    setMomentum(false)
    setSessionKind(kind)
    setActiveUnit(unit)
    setActivityOrder(order)
    setCurrentActivity(startActivity)
    setSteps(pathFromOrder(order, startActivity))
    const sid = await startDbSession({
      languageId: profile.languageId,
      kind: hasComebacks ? 'mixed' : 'journey',
      unitId: unit.id,
    })
    setActiveSessionId(sid)
    await db.settings.put({
      key: SESSION_SNAP_KEY,
      value: JSON.stringify({
        sessionId: sid,
        kind,
        currentActivity: startActivity,
        activityOrder: order,
        unit,
        momentum: false,
      } satisfies SessionSnap),
    })
  }, [abilities, profile.languageId, profile.register, stash, lastActiveAt])

  const startReviewSession = useCallback(async (): Promise<boolean> => {
    // Started first, so the lesson screen waits instead of sending them Home.
    setSessionStarted(true)
    setSessionCleared(false)
    const rows = await listDueFacets(profile.languageId, REVIEW_ROUND, new Date(), {
      skip: offRegisterSkip(profile.languageId, profile.register),
      wordsOnly: true,
      mostOverdueFirst: true,
    })
    if (!rows.length) {
      setSessionStarted(false)
      return false
    }
    const unit = buildReviewUnit(profile.languageId, rows)
    const order = [...REVIEW_ORDER]
    void clearOutcome()
    setMomentum(false)
    setSessionKind('review')
    setListenSourceId(null)
    setActiveUnit(unit)
    setActivityOrder(order)
    setCurrentActivity('comeback')
    setSteps(pathFromOrder(order, 'comeback'))
    const sid = await startDbSession({
      languageId: profile.languageId,
      kind: 'review',
      unitId: unit.id,
    })
    setActiveSessionId(sid)
    await db.settings.put({
      key: SESSION_SNAP_KEY,
      value: JSON.stringify({
        sessionId: sid,
        kind: 'review',
        currentActivity: 'comeback',
        activityOrder: order,
        unit,
        momentum: false,
      } satisfies SessionSnap),
    })
    return true
  }, [profile.languageId])

  const startStashSession = useCallback(
    async (stashIds?: string[], opts?: { listenSourceId?: string }) => {
      const pool = stashIds?.length
        ? stash.filter((s) => stashIds.includes(s.id))
        : [...stash].slice(-stashPracticeCap()).reverse()
      const unit = buildUnitFromStash(pool, profile.languageId)
      if (!unit) return

      const kind: SessionKind = opts?.listenSourceId ? 'listen' : 'stash'
      const order =
        unit.productionReady === false ? STASH_LIGHT_ORDER : JOURNEY_ORDER
      void clearOutcome()
      setSessionStarted(true)
      setSessionCleared(false)
      setMomentum(false)
      setSessionKind(kind)
      setListenSourceId(opts?.listenSourceId ?? null)
      setActiveUnit(unit)
      setActivityOrder(order)
      setCurrentActivity('meet')
      setSteps(pathFromOrder(order, 'meet'))
      const sid = await startDbSession({
        languageId: profile.languageId,
        kind,
        unitId: unit.id,
      })
      setActiveSessionId(sid)
      await db.settings.put({
        key: SESSION_SNAP_KEY,
        value: JSON.stringify({
          sessionId: sid,
          kind,
          currentActivity: 'meet',
          activityOrder: order,
          unit,
          momentum: false,
          listenSourceId: opts?.listenSourceId,
        } satisfies SessionSnap),
      })
    },
    [profile.languageId, stash],
  )

  const startScriptSession = useCallback(async () => {
    setScriptSessionStarted(true)
    setScriptCleared(false)
    setSessionKind('script')
    setCurrentScriptActivity('see')
    setScriptSteps(withProgress(SCRIPT_SESSION_STEPS, 'see'))
    const sid = await startDbSession({
      languageId: profile.languageId,
      kind: 'script',
    })
    setActiveSessionId(sid)
  }, [profile.languageId])

  const startBossSession = useCallback(async () => {
    // Started before loading, so the lesson screen waits instead of bouncing Home.
    setSessionStarted(true)
    setSessionCleared(false)
    // The scene uses the lesson finished most recently, not always the first.
    const firstDone = abilities.find((a) => a.id === 'talk-today')?.status === 'done'
    const path = firstDone ? await loadLessonPath(profile.languageId, profile.register) : null
    const latestId = path?.cleared.filter((id) => path.units.some((u) => u.id === id)).at(-1)
    const latest = latestId ? path!.units.find((u) => u.id === latestId) : undefined
    const seed = latest
      ? await registerLessonItems(
          toPhraseUnit(latest, profile.languageId, profile.register),
          builtInLessons(profile.languageId).some((u) => u.id === latest.id),
        )
      : getPhraseUnit(profile.languageId, profile.register)
    const withExample = stash.filter((s) => s.exampleSentence?.trim())
    const fromStash = !seed
      ? buildUnitFromStash(
          withExample.slice(-stashPracticeCap()).reverse(),
          profile.languageId,
        )
      : null
    const unit = seed ?? fromStash
    if (!unit) {
      setSessionStarted(false)
      return
    }

    const kind: SessionKind = seed ? 'journey' : 'stash'
    const order = seed
      ? composeJourneyOrder('journey', false)
      : unit.productionReady === false
        ? [...STASH_LIGHT_ORDER]
        : composeJourneyOrder('journey', false)
    if (!order.includes('boss')) {
      const clearAt = order.indexOf('clear')
      order.splice(clearAt >= 0 ? clearAt : order.length, 0, 'boss')
    }

    void clearOutcome()
    setSessionStarted(true)
    setSessionCleared(false)
    setMomentum(true)
    setSessionKind(kind)
    setListenSourceId(null)
    setActiveUnit(unit)
    setActivityOrder(order)
    setCurrentActivity('boss')
    setSteps(pathFromOrder(order, 'boss'))
    const sid = await startDbSession({
      languageId: profile.languageId,
      kind,
      unitId: unit.id,
    })
    setActiveSessionId(sid)
    await db.settings.put({
      key: SESSION_SNAP_KEY,
      value: JSON.stringify({
        sessionId: sid,
        kind,
        currentActivity: 'boss',
        activityOrder: order,
        unit,
        momentum: true,
      } satisfies SessionSnap),
    })
  }, [abilities, profile.languageId, profile.register, stash])

  const recordBossClear = useCallback(async () => {
    const next = bossClears + 1
    setBossClears(next)
    await db.settings.put({
      key: `boss-clears:${profile.languageId}`,
      value: String(next),
    })
  }, [bossClears, profile.languageId])

  const talkTodayDone =
    abilities.find((a) => a.id === 'talk-today')?.status === 'done'
  const stashWithExample = stash.filter((s) => s.exampleSentence?.trim()).length
  const phraseReadyNow = Boolean(getPhraseUnit(profile.languageId, profile.register))
  const bossReady = isBossReady({
    needsScriptFirst,
    phraseReady: phraseReadyNow,
    talkTodayDone: Boolean(talkTodayDone),
    stashWithExample,
  })

  const logAttempt = useCallback(
    (input: {
      activityType: string
      itemKey?: string
      facet?: Facet
      outcome: AttemptOutcome
      hintsUsed?: number
    }) => {
      if (!activeSessionId) return
      const itemId = input.itemKey
        ? `${profile.languageId}:${input.itemKey}`
        : undefined
      void recordAttempt({
        sessionId: activeSessionId,
        activityType: input.activityType,
        itemId,
        facet: input.facet,
        outcome: input.outcome,
        hintsUsed: input.hintsUsed,
      }).then(async () => {
        await refreshDueCounts(profile.languageId)
      })
    },
    [activeSessionId, profile.languageId, refreshDueCounts],
  )

  const advanceFrom = useCallback(
    async (id: ActivityId) => {
      const next = activityOrder[activityOrder.indexOf(id) + 1]
      if (!next) return
      if (next === 'clear') {
        setSessionCleared(true)
        if (sessionKind === 'listen' && listenSourceId) {
          await db.listeningSources.update(listenSourceId, { status: 'practiced' })
          setListeningSources((prev) =>
            prev.map((s) =>
              s.id === listenSourceId ? { ...s, status: 'practiced' as const } : s,
            ),
          )
        }
        if (
          sessionKind === 'journey' ||
          sessionKind === 'mixed' ||
          sessionKind === 'comeback'
        ) {
          setAbilities((prev) =>
            prev.map((a) =>
              a.id === 'talk-today' ? { ...a, status: 'done' as const } : a,
            ),
          )
          await setAbilityStatus(profile.languageId, 'talk-today', 'done')
          if (activeUnit?.id.startsWith('journey:')) {
            await clearJourneyUnit(profile.languageId, activeUnit.id)
          }
        }
        if (activeSessionId) await endDbSession(activeSessionId)
        const stamp = new Date().toISOString()
        await db.profiles.update('local', { lastActiveAt: stamp })
        setLastActiveAt(stamp)
        await clearSessionSnap()
        await refreshDueCounts(profile.languageId)
        return
      }
      setCurrentActivity(next)
      setSteps((prev) => withProgress(prev, next))
      if (next === 'build' || next === 'say') setMomentum(true)
      const mom = next === 'build' || next === 'say' ? true : momentum
      if (activeSessionId && activeUnit && sessionKind) {
        await db.settings.put({
          key: SESSION_SNAP_KEY,
          value: JSON.stringify({
            sessionId: activeSessionId,
            kind: sessionKind,
            currentActivity: next,
            activityOrder,
            unit: activeUnit,
            momentum: mom,
          } satisfies SessionSnap),
        })
      }
    },
    [
      activeSessionId,
      activityOrder,
      sessionKind,
      listenSourceId,
      clearSessionSnap,
      profile.languageId,
      activeUnit,
      momentum,
      refreshDueCounts,
    ],
  )

  /** The writing warm-up is done: phrases open for a non-Latin "new" learner. */
  const markScriptWarmupDone = useCallback(async () => {
    setAbilities((prev) =>
      prev.map((a) =>
        a.id === 'script-basics' ? { ...a, status: 'done' as const } : a,
      ),
    )
    await setAbilityStatus(profile.languageId, 'script-basics', 'done')
  }, [profile.languageId])

  const advanceScriptFrom = useCallback(
    async (id: ScriptActivityId) => {
      const order: ScriptActivityId[] = [
        'see',
        'hear',
        'spot',
        'match',
        'trace',
        'use',
        'clear',
      ]
      const next = order[order.indexOf(id) + 1]
      if (!next) return
      if (next === 'clear') {
        setScriptCleared(true)
        await markScriptWarmupDone()
        if (activeSessionId) await endDbSession(activeSessionId)
        const stamp = new Date().toISOString()
        await db.profiles.update('local', { lastActiveAt: stamp })
        setLastActiveAt(stamp)
        await refreshDueCounts(profile.languageId)
        return
      }
      setCurrentScriptActivity(next)
      setScriptSteps((prev) => withProgress(prev, next))
    },
    [activeSessionId, profile.languageId, refreshDueCounts, markScriptWarmupDone],
  )

  const resetSession = useCallback(() => {
    setSessionStarted(false)
    setSessionCleared(false)
    setMomentum(false)
    setCurrentActivity('meet')
    setSteps(SESSION_STEPS)
    setActiveSessionId(null)
    setActiveUnit(null)
    setSessionKind(null)
    setListenSourceId(null)
    setActivityOrder(JOURNEY_ORDER)
    void clearSessionSnap()
  }, [clearSessionSnap])

  const resetScriptSession = useCallback(() => {
    setScriptSessionStarted(false)
    setScriptCleared(false)
    setCurrentScriptActivity('see')
    setScriptSteps(SCRIPT_SESSION_STEPS)
    setActiveSessionId(null)
  }, [])

  const switchLanguage = useCallback(
    async (languageId: LanguageId, familiarity?: ScriptFamiliarity) => {
      if (languageId === profile.languageId) return
      resetSession()
      resetScriptSession()
      await rememberLanguage(profile.languageId, profile.scriptFamiliarity)
      const stored = await db.settings.get(langProfileKey(languageId))
      let scriptFamiliarity: ScriptFamiliarity = familiarity ?? 'new'
      if (!familiarity && stored?.value) {
        try {
          scriptFamiliarity =
            (JSON.parse(stored.value) as { scriptFamiliarity?: ScriptFamiliarity })
              .scriptFamiliarity ?? 'new'
        } catch {
          /* keep default */
        }
      }
      const next: LearnerProfile = { ...profile, languageId, scriptFamiliarity }
      await db.profiles.update('local', { languageId, scriptFamiliarity })
      await syncAbilitiesForProfile(languageId, scriptFamiliarity)
      const [nextAbilities, data] = await Promise.all([
        loadAbilitiesForProfile(languageId, scriptFamiliarity),
        readLanguageData(languageId),
      ])
      await rememberLanguage(languageId, scriptFamiliarity)
      setProfile(next)
      setAbilities(nextAbilities)
      setStash(data.stash)
      setListeningSources(data.listeningSources)
      setBossClears(data.bossClears)
      setLanguagesOnDevice(await loadLanguagesOnDevice(languageId))
      await refreshDueCounts(languageId)
    },
    [profile, resetSession, resetScriptSession, refreshDueCounts],
  )

  const updateProfile = useCallback(async (patch: ProfilePatch) => {
    const clean: ProfilePatch = { ...patch }
    if (clean.displayName !== undefined) clean.displayName = cleanDisplayName(clean.displayName)
    setProfile((prev) => ({ ...prev, ...clean }))
    await db.profiles.update('local', clean)
  }, [])

  const setScriptFamiliarity = useCallback(
    async (scriptFamiliarity: ScriptFamiliarity) => {
      if (scriptFamiliarity === profile.scriptFamiliarity) return
      const { languageId } = profile
      setProfile((prev) => ({ ...prev, scriptFamiliarity }))
      await db.profiles.update('local', { scriptFamiliarity })
      await rememberLanguage(languageId, scriptFamiliarity)
      await relaxLocksForFamiliarity(languageId, scriptFamiliarity)
      setAbilities(await loadAbilitiesForProfile(languageId, scriptFamiliarity))
    },
    [profile],
  )

  // Speech speed and reading help apply app-wide, outside React's tree too.
  useEffect(() => {
    setSpeechRate(SPEECH_RATES[profile.speechSpeed])
  }, [profile.speechSpeed])
  useEffect(() => {
    document.documentElement.classList.toggle(
      READING_OFF_CLASS,
      profile.readingHelp === 'off',
    )
  }, [profile.readingHelp])

  const setRegister = useCallback(
    async (register: Register) => {
      if (register === profile.register) return
      setProfile((prev) => ({ ...prev, register }))
      registerRef.current = register
      await db.profiles.update('local', { register })
      await refreshDueCounts(profile.languageId)
      // Built-in lessons swap to the new level in place; pasted lessons keep theirs.
      if (!activeUnit) return
      const skip = offRegisterSkip(profile.languageId, register)
      const comebacks = activeUnit.comebackItems?.filter((item) => !skip(item.surface))
      const shipped = getPhraseUnit(profile.languageId, register)
      const lesson =
        shipped && activeUnit.id === shipped.id
          ? null
          : builtInLessons(profile.languageId, register).find(
              (unit) => unit.id === activeUnit.id,
            )
      let next: PhraseUnit | null = null
      if (shipped && activeUnit.id === shipped.id) {
        next = applyRegister(PHRASE_UNITS[profile.languageId], register)
      } else if (lesson) {
        next = await registerLessonItems(
          toPhraseUnit(lesson, profile.languageId, register),
          true,
        )
      }
      // Reviews and other sessions keep their unit but drop off-style words.
      if (!next && comebacks?.length === activeUnit.comebackItems?.length) return
      const swapped: PhraseUnit = { ...(next ?? activeUnit), comebackItems: comebacks }
      setActiveUnit(swapped)
      const snapRow = await db.settings.get(SESSION_SNAP_KEY)
      if (!snapRow?.value) return
      try {
        const snap = JSON.parse(snapRow.value) as SessionSnap
        await db.settings.put({
          key: SESSION_SNAP_KEY,
          value: JSON.stringify({ ...snap, unit: swapped }),
        })
      } catch {
        /* a broken snap is replaced on the next session */
      }
    },
    [activeUnit, profile.languageId, profile.register, refreshDueCounts],
  )

  useEffect(() => {
    registerRef.current = profile.register
  }, [profile.register])

  const rewindScriptToSee = useCallback(() => {
    setCurrentScriptActivity('see')
    setScriptSteps(withProgress(SCRIPT_SESSION_STEPS, 'see'))
  }, [])

  const addStash = useCallback(
    async (phrase: Omit<StashedPhrase, 'id'>) => {
      const id = `stash-${Date.now()}`
      const row: StashedPhrase = {
        ...phrase,
        id,
        source: phrase.source ?? 'user',
      }
      setStash((prev) => [...prev, row])
      try {
        await db.stash.put({
          ...row,
          languageId: profile.languageId,
          createdAt: new Date().toISOString(),
        })
        await persistStashLearningItem({
          languageId: profile.languageId,
          stashId: id,
          surface: phrase.surface,
          gloss: phrase.gloss,
          reading: phrase.reading,
          exampleSentence: phrase.exampleSentence,
          source: phrase.source === 'import' ? 'import' : 'user',
        })
      } catch (err) {
        setStash((prev) => prev.filter((s) => s.id !== id))
        throw err
      }
    },
    [profile.languageId],
  )

  const importPhrases = useCallback(
    async (
      phrases: Omit<StashedPhrase, 'id'>[],
      meta?: { format?: 'json' | 'tsv' | 'paste'; name?: string },
    ) => {
      const stamped = phrases.map((p, i) => ({
        ...p,
        id: `import-${Date.now()}-${i}`,
        source: p.source ?? ('import' as const),
      }))
      setStash((prev) => [...prev, ...stamped])
      await db.stash.bulkPut(
        stamped.map((row) => ({
          ...row,
          languageId: profile.languageId,
          createdAt: new Date().toISOString(),
        })),
      )
      for (const row of stamped) {
        await persistStashLearningItem({
          languageId: profile.languageId,
          stashId: row.id,
          surface: row.surface,
          gloss: row.gloss,
          reading: row.reading,
          exampleSentence: row.exampleSentence,
          source: 'import',
          sourceId: row.sourceId,
        })
      }
      await db.packs.add({
        id: `pack-${Date.now()}`,
        name: meta?.name ?? 'Imported pack',
        importedAt: new Date().toISOString(),
        itemCount: stamped.length,
        format: meta?.format ?? 'json',
      })
    },
    [profile.languageId],
  )

  const addListeningSources = useCallback(
    async (
      sources: Omit<
        ListeningSource,
        'id' | 'createdAt' | 'languageId' | 'status'
      >[],
    ) => {
      const stamped: ListeningSource[] = sources.map((s, i) => ({
        ...s,
        id: `listen-${Date.now()}-${i}`,
        languageId: profile.languageId,
        status: 'suggested',
        createdAt: new Date().toISOString(),
      }))
      setListeningSources((prev) => [...prev, ...stamped])
      await db.listeningSources.bulkPut(stamped)
      return stamped
    },
    [profile.languageId],
  )

  const saveSourceTranscript = useCallback(
    async (sourceId: string, transcript: string) => {
      const words = clipTranscript(transcript).text
      if (!words) return
      const row = await db.listeningSources.get(sourceId)
      if (row) {
        const nextStatus =
          row.status === 'practiced' ? 'practiced' : 'listening'
        await db.listeningSources.put({
          ...row,
          transcript: words,
          status: nextStatus,
        })
      }
      setListeningSources((prev) =>
        prev.map((s) =>
          s.id === sourceId
            ? {
                ...s,
                transcript: words,
                status: s.status === 'practiced' ? 'practiced' : 'listening',
              }
            : s,
        ),
      )
    },
    [],
  )

  const markListened = useCallback(async (sourceId: string) => {
    await db.listeningSources.update(sourceId, { status: 'listening' })
    setListeningSources((prev) =>
      prev.map((s) =>
        s.id === sourceId && s.status === 'suggested'
          ? { ...s, status: 'listening' as const }
          : s,
      ),
    )
  }, [])

  const markListeningPracticed = useCallback(async (sourceId: string) => {
    await db.listeningSources.update(sourceId, { status: 'practiced' })
    setListeningSources((prev) =>
      prev.map((s) =>
        s.id === sourceId ? { ...s, status: 'practiced' as const } : s,
      ),
    )
  }, [])

  const value = useMemo(
    () => ({
      ready,
      onboarded,
      profile,
      dueCount,
      writingDueCount,
      reviewDueCount,
      startReviewSession,
      lastActiveAt,
      completeOnboarding,
      languagesOnDevice,
      switchLanguage,
      setRegister,
      updateProfile,
      setScriptFamiliarity,
      steps,
      scriptSteps,
      currentActivity,
      currentScriptActivity,
      sessionStarted,
      scriptSessionStarted,
      sessionCleared,
      scriptCleared,
      momentum,
      abilities,
      stash,
      listeningSources,
      needsScriptFirst,
      activeUnit,
      sessionKind,
      startSession,
      startStashSession,
      startScriptSession,
      startBossSession,
      recordBossClear,
      bossClears,
      bossReady,
      advanceFrom,
      advanceScriptFrom,
      markScriptWarmupDone,
      resetSession,
      resetScriptSession,
      rewindScriptToSee,
      addStash,
      importPhrases,
      addListeningSources,
      saveSourceTranscript,
      markListened,
      markListeningPracticed,
      logAttempt,
      refreshDue: () => refreshDueCounts(profile.languageId),
    }),
    [
      ready,
      onboarded,
      profile,
      dueCount,
      writingDueCount,
      reviewDueCount,
      startReviewSession,
      lastActiveAt,
      completeOnboarding,
      languagesOnDevice,
      switchLanguage,
      setRegister,
      updateProfile,
      setScriptFamiliarity,
      steps,
      scriptSteps,
      currentActivity,
      currentScriptActivity,
      sessionStarted,
      scriptSessionStarted,
      sessionCleared,
      scriptCleared,
      momentum,
      abilities,
      stash,
      listeningSources,
      needsScriptFirst,
      activeUnit,
      sessionKind,
      startSession,
      startStashSession,
      startScriptSession,
      startBossSession,
      recordBossClear,
      bossClears,
      bossReady,
      advanceFrom,
      advanceScriptFrom,
      markScriptWarmupDone,
      resetSession,
      resetScriptSession,
      rewindScriptToSee,
      addStash,
      importPhrases,
      addListeningSources,
      saveSourceTranscript,
      markListened,
      markListeningPracticed,
      logAttempt,
      refreshDueCounts,
    ],
  )

  return (
    <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>
  )
}

export function useAppState() {
  const ctx = useContext(AppStateContext)
  if (!ctx) throw new Error('useAppState must be used within AppStateProvider')
  return ctx
}

export function useGuideName() {
  const { profile } = useAppState()
  return languageById(profile.languageId).guideName
}
