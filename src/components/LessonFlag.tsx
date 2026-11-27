import { useState } from 'react'
import type { LanguageId } from '../data/languages'
import { LESSON_FLAGS, flagRule, removeJourneyUnit, type LessonFlagId } from '../learning/journeyPack'
import { foldNoteTweaks } from '../learning/tutorNotes'

/**
 * Remove a lesson the AI chat wrote, with a reason. The reason becomes a
 * coaching rule in the next lessons prompt, so the chat doesn't repeat it.
 */
export function LessonFlag({
  languageId,
  lesson,
  onRemoved,
  onCancel,
}: {
  languageId: LanguageId
  lesson: { id: string; sentence: string }
  onRemoved: () => void
  onCancel: () => void
}) {
  const [flag, setFlag] = useState<LessonFlagId | null>(null)
  const [busy, setBusy] = useState(false)

  async function remove() {
    if (!flag) return
    setBusy(true)
    await removeJourneyUnit(languageId, lesson.id)
    await foldNoteTweaks(languageId, [flagRule(lesson.sentence, flag)])
    onRemoved()
  }

  return (
    <div className="grid gap-2 rounded-2xl border-[2.5px] border-ink bg-paper p-3 text-left">
      <p className="m-0 font-bold">What was wrong with it?</p>
      <div className="flex flex-wrap gap-2">
        {LESSON_FLAGS.map((option) => (
          <button
            key={option.id}
            type="button"
            className={`min-h-11 rounded-full border-[2.5px] border-ink px-3 font-extrabold ${
              flag === option.id ? 'bg-cyan' : 'bg-paper'
            }`}
            onClick={() => setFlag(option.id)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <p className="m-0 text-sm font-bold text-ink-soft">
        The lesson leaves your path, and your next lessons prompt tells the AI chat what to avoid.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!flag || busy}
          className="min-h-11 rounded-full border-[2.5px] border-ink bg-soft-error px-3.5 font-extrabold disabled:opacity-50"
          onClick={() => void remove()}
        >
          Remove this lesson
        </button>
        <button
          type="button"
          className="min-h-11 rounded-full border-[2.5px] border-ink bg-paper px-3.5 font-extrabold"
          onClick={onCancel}
        >
          Keep it
        </button>
      </div>
    </div>
  )
}
