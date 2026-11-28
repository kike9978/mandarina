/** How fast "Hear it" plays. */
export type SpeechSpeed = 'normal' | 'slow'

/** Furigana / pinyin / romanization above the text. Off still peeks on tap. */
export type ReadingHelp = 'on' | 'off'

export const SPEECH_RATES: Record<SpeechSpeed, number> = {
  normal: 0.92,
  slow: 0.7,
}

export const SPEECH_SPEED_OPTIONS: Record<SpeechSpeed, { title: string; blurb: string }> = {
  normal: { title: 'Normal', blurb: 'A touch slower than a native speaker.' },
  slow: { title: 'Slow', blurb: 'Every sound spelled out. Good for first listens.' },
}

export const READING_HELP_OPTIONS: Record<ReadingHelp, { title: string; blurb: string }> = {
  on: { title: 'Show readings', blurb: 'Readings sit above the words.' },
  off: { title: 'Hide readings', blurb: 'Test yourself. Tap a word to peek.' },
}

export function asSpeechSpeed(value: unknown): SpeechSpeed {
  return value === 'slow' ? 'slow' : 'normal'
}

export function asReadingHelp(value: unknown): ReadingHelp {
  return value === 'off' ? 'off' : 'on'
}

/** Class on <html> that hides <rt> readings until tapped. */
export const READING_OFF_CLASS = 'reading-help-off'

export const MAX_NAME_LENGTH = 40

/** Trimmed name, or the default when empty. */
export function cleanDisplayName(raw: string): string {
  const name = raw.trim().slice(0, MAX_NAME_LENGTH)
  return name || 'Traveler'
}
