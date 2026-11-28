import type { PhraseUnit } from '../data/fixtures'
import { saidAltRegister, saidTarget, soundsOnlyMiss } from './templateBridge'

export interface ConversationBrief {
  title: string
  scene: string
  targets: string[]
  prompt: string
}

export interface CorrectionEvent {
  almost: string
  expected: string
  why: string
}

export interface ConversationReply {
  npcMessage: string
  correction?: CorrectionEvent
  done?: boolean
  usedTarget?: boolean
}

export interface ConversationProvider {
  brief(unit: PhraseUnit): ConversationBrief
  start(unit: PhraseUnit): Promise<{ npcMessage: string }>
  reply(unit: PhraseUnit, learnerText: string): Promise<ConversationReply>
}

function usedTarget(unit: PhraseUnit, learnerText: string): boolean {
  // わ for は or hiragana for katakana is the right line, spelled by ear.
  if (saidTarget(learnerText, unit) || soundsOnlyMiss(learnerText, unit)) return true
  // Polite to a friend is stiff but fine. Casual to a coworker is not.
  return unit.register === 'casual' && saidAltRegister(learnerText, unit)
}

/** Lessons from the path carry their own title and situation. */
function pathLesson(unit: PhraseUnit): boolean {
  return unit.id.startsWith('journey:')
}

/** Canned roleplay — no network. Reuses the unit sentence. */
export class MockConversationProvider implements ConversationProvider {
  private turn = 0
  private corrected = false

  brief(unit: PhraseUnit): ConversationBrief {
    const stash = unit.origin === 'stash'
    if (pathLesson(unit)) {
      return {
        title: unit.title,
        scene: `${unit.focusWhy} Use the sentence you just built.`,
        targets: [unit.targetGloss],
        prompt: 'Answer with the lesson’s sentence — or close enough.',
      }
    }
    return {
      title: stash ? 'Use your stashed phrases' : 'Talk about today',
      scene: stash
        ? 'A friend just bumped into you and wants to hear the phrase you stashed.'
        : unit.register === 'casual'
          ? 'A close friend asks what you’re doing today — use the sentence you just built.'
          : 'A coworker you don’t know well asks what you’re doing today — use the sentence you just built.',
      targets: [unit.targetGloss],
      prompt: stash
        ? 'Try to use your phrase in a short reply.'
        : 'Answer with today’s sentence — or close enough.',
    }
  }

  async start(unit: PhraseUnit): Promise<{ npcMessage: string }> {
    this.turn = 0
    this.corrected = false
    await pause(280)
    if (pathLesson(unit)) {
      // The situation sets the scene; the learner opens with the line.
      return { npcMessage: `(${unit.focusWhy}) Go ahead — your turn.` }
    }
    return {
      npcMessage:
        unit.origin === 'stash'
          ? `Hey — what was that you wanted to say? Something like “${unit.targetGloss}”?`
          : unit.register === 'casual'
            ? 'Hey! What are you doing today?'
            : 'Good morning. What are you doing today?',
    }
  }

  async reply(
    unit: PhraseUnit,
    learnerText: string,
  ): Promise<ConversationReply> {
    await pause(320)
    this.turn += 1
    const hit = usedTarget(unit, learnerText)
    const trimmed = learnerText.trim()

    if (!hit && !this.corrected) {
      this.corrected = true
      return {
        npcMessage: 'Almost — say it the way we practiced, then I’ll catch it.',
        correction: {
          almost: trimmed || '(empty)',
          expected: unit.targetSentence,
          why: saidAltRegister(trimmed, unit)
            ? 'Right words, but that’s the casual form. With a coworker, use the polite one.'
            : `That’s the form for “${unit.targetGloss}.”`,
        },
        usedTarget: false,
      }
    }

    if (hit && this.turn >= 2) {
      return {
        npcMessage: 'Nice — that lands. See you later!',
        done: true,
        usedTarget: true,
      }
    }

    const followUps = [
      'Oh yeah? Tell me again, just so I hear the whole thing.',
      'Got it. One more time — like you’re telling a friend.',
      'Cool. Use the same sentence once more and we’re good.',
    ]
    return {
      npcMessage: followUps[Math.min(this.turn - 1, followUps.length - 1)],
      usedTarget: hit,
      done: false,
    }
  }
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
