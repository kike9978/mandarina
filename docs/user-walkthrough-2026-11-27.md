# Mandarina: learner walkthrough (27 Nov 2026)

I used the app as a learner would, in a real (headless) browser against `npm run dev` on branch `fix/writing-unlock-and-home-hero` (`e3c6629`). I made two personas:

- **Kike**: Japanese, *brand new* to the script, goal *Travel & get around*. Went through onboarding → あ row → first phrase lesson → boss scene → clear → library pages → sample journey → か row.
- **Traveler**: Spanish, *pretty comfortable reading*, goal *Work & school*. Went through onboarding → Home → lesson start.

Caveat: the headless browser had no CJK fonts installed, so kana showed as boxes in screenshots. I read all text from the DOM, and real devices will render it fine. Also, the browser has no microphone and no speech synthesis, so I did not test the mic or TTS.

> **Status:** P1–P3 below are fixed (same day). Writing checks now use a random choice order with random lures and a shuffled check order. New sets open with a See card for each mark. A miss names the answer. Say It and the scene accept kana, kana/kanji mixes, and pinyin with or without tones (a wrong tone still fails).
>
> **Also fixed:** P6, P8 and P9.
> - **P6:** the Say It line and a scene skip are stored in the app's database. "I can say …" and the Journal now survive a reload or resume.
> - **P8:** `/script` and `/script-clear` redirect to the set flow. Practice and Journey point there too, and Journey's writing track shows the real rows.
> - **P9:** Progress counts finished lessons. It ticks only the writing rows you actually cleared and shows marks you can read from those rows. "You can now…" appears only when there's something under it.
>
> **Tracing is back.** Each See card has a tracing pad with a faint guide of the character, and tapping any character on the writing chart opens one too. Tracing is labelled as practice and never counts as a check. The old flow's pages are removed.

---

## 1. Flow notes (what happened, step by step)

### Onboarding (`/welcome`): smooth ✅
1. Pick a language. Six cards, each with the script named. The guide explains that a new script gets a warm-up first. Clear.
2. Script familiarity: Brand new / Know some / Comfortable. For Spanish the wording adapts well ("I know the Latin alphabet, but…").
3. Name + goal. The guide says "Today's lesson is the same first sentence either way." That's honest, but it tells me my goal doesn't matter yet.
4. Summary card → **Why not!** / Nah… tweak it. The summary leaves out my name. If you skip the name field you're silently called "Traveler".
- The guide changes per language (Mikan for ja, Clementina for es). Nice touch.

### Home, first visit: much better than before ✅
- One hero: **START HERE · あ row** "Get the first set right and your first phrase lesson opens." One button, plus a Library row (Listen / Lyrics / Journal / Stash). This is the clean "one next step" Home the redesign was aiming for.
- "か row stays locked" shows up before I've done anything. It reads like a warning, not a goal.

### Writing set, あ row (`/script-set`): the biggest problems are here ❌
- **There's no teaching step.** The very first screen is a quiz: "あ — Which reading matches this mark? i / u / a". I said "Brand new", and Home said "We won't pretend you already know Hiragana", but I'm tested on a mark I've never seen. The old `/script` flow *does* open with "See It: あ, Reading: a, open mouth 'ah'". The new flow dropped that step.
- **The correct answer is always in the same position.** In the あ row it was the last option 5 of 5 times. In the か row it was the first option 5 of 5 times. `shuffle()` in `src/learning/writingProgress.ts:183` swaps by `answer.length`, so every answer with the same length lands in the same slot. The lures are always the first marks of the pool too (`a, i` for every vowel). A learner spots "always tap the bottom one" within a set. That undermines the app's core *honest retrieval* promise.
- **A wrong pick doesn't show the right answer.** It says "Not that one. This row stays." and nothing else. Reveal is still on screen after you've picked.
- **One miss fails the whole row.** You still have to tap through the remaining 4 marks knowing the row is already lost. Leaving mid-set restarts at mark 1.
- On success: "That set is retrieved. Your first phrase lesson is open." Clear and rewarding. The chrome says "Step 1 · Writing" with 1 step, which reads oddly.

### Home after the first set
- Hero: **TODAY · Continue your lesson**, but I had never started it. "Say what you're doing today — a real daily-life move" doesn't match my *Travel* goal. **18 min · 7 activities** is a lot for someone who knows 5 kana.
- NEXT UP: "Next writing set · か row". Good, it's secondary.

### Phrase lesson (`/session`), 7 steps
| Step | What I saw | Note |
|---|---|---|
| 1 Meet It | 今日(きょう)は仕事(しごと)をします。 / I'm working today. / Hear it | The furigana uses き, ょ, し, ご, と, を, ま. I know none of them (I know あいうえお). The writing warm-up and the first sentence don't connect. |
| 2 Spot It | "Tap the pieces that mean *today* and *work*." 3 chips | After a wrong tap: "Not quite." plus *Here's a hint* only. Retrying takes 2 taps (hint → Try again). *Show answer* shows "today and work" (the glosses I already have), not which chips. *Got it — continue* just resets the step. |
| 3 Break It Down | Meaning + sound for each chunk | Fine. |
| 4 Your Turn | "What does 今日は mean?" multiple choice | Fine. The hint "Think about everyday work / daily life" is hard-coded. |
| 5 Build It | Tap 3 chunks into order, then Check | With 3 chunks it's easy. The banner "You're warmed up. Keep going." stays pinned on every step from here on. |
| 6 Say It | Type or speak the sentence | **Typing kana (きょうはしごとをします) fails.** Only an exact match with the kanji 今日は仕事をします passes, and romaji fails too. A brand-new learner can't produce kanji. On a miss, the app tells me to "Copy the line brief" and paste JSON from my own chat. That sends me out of the app at the hardest moment. |
| 7 Boss Challenge | Scene card. The opener is in English: "Hey! What are you doing today?" | English "I am working today" → "Almost! That's the form for 'I'm working today..'" (double period) and the target line. Then the exact Japanese passes → CHALLENGE CLEAR → All Clear!. A nice moment. The scene prompt is long ("Copy the scene brief", "Use this opener", "Why not!", "Nah… skip"). |

### Clear page (`/clear`)
- "Lesson done · You met the sentence. Saying it yourself is what earns 'I can.'" **I had typed the sentence correctly in Say It *and* in the scene.** The credit rides on `sessionStorage` (`mandarina-said-sentence`). If the app is closed or reloaded between Say It and the clear page (I resumed later), the credit is lost silently. The Journal stays locked too ("Finish a lesson first"), even though Home now offers "Use your words in the journal".

### Home after the lesson
- Hero: **Bring a few things back** "A few familiar bits are ready" · "18 min · 7 activities · checkpoint cleared" → Start. **It restarts the same lesson at Meet It.** That's not a review, it's a repeat.
- Only **one built-in unit exists per language** ("I'm working today"). After it, new content only comes from pasting JSON from your own LLM.

### Journey tab
- Phrase rail (7 steps, every step tappable except Boss). There's also a second rail, **"Hiragana foundations · warm-up done: See / Hear / Spot / Match / Trace / Use"**, with 5 of the 6 steps disabled. That's the old `/script` model, and it contradicts the row-by-row sets I'm actually doing.
- The "Hear this in the wild" chip opens a brief → paste → JSON form inline in the path.

### Practice tab
- "I'll pick the next move" → *Resume your path* / *Start — with a couple of comebacks*, which is the same thing as Home. "Let's bring a few things back · 1" is plain text, not a button.
- "Trace the marks: see, hear, trace, use" goes to the **old** `/script` flow. Writing now has two different flows again (`/script-set` from Home, `/script` from Practice and Journey).

### Progress tab
- "Japanese · 1 lesson cleared" next to "Paths finished · 0". These numbers contradict each other (the writing set counts as a lesson).
- **"✓ Read hiragana foundations" after 5 vowels.** That overclaims, which breaks the app's own honesty principle.
- "You can now…" heading with nothing under it, even after the lesson.

### Library (Listen / Lyrics / Journal / Stash)
- **Listen** goes to `/journey#listen`: a brief → paste a sources pack. There's nothing to listen to unless you run an LLM.
- **Lyrics**: paste lines, or "Use a Japanese sample". Clear and honest ("does not play the song").
- **Journal**: an empty dead end. One sentence and no button.
- **Stash** is a wall: Stash it (5 fields) → Grow the journey (brief/paste) → Language journey (brief/paste) → Next lesson (brief/paste) → Retry these misses (brief/paste) → Next marks (brief/paste) → Bring a pack aboard (file) → Local look-up → Library. That's **six copy-a-prompt/paste-JSON forms on one page.** The placeholders look like real values (今日は仕事をします。, きょう), so the form seems pre-filled.
- I loaded a sample journey ("Saved 1 units", grammar) → Home still said *Resume your lesson* and Journey still showed "Talking about today". **The content I just added didn't show up anywhere.**

### Spanish persona (comfortable reader, Work & school)
- Home: "Continue your lesson" (never started) · 16 min · 7 activities. NEXT UP: **"Next sounds set · sounds"**, even though I picked "Skip the spelling warm-up".
- The lesson is the same unit: "Hoy yo trabajo."

---

## 2. Synthesis

### Expectations (what I assumed going in)
- Saying "brand new" means **I'll be taught before I'm tested.**
- My **goal (travel / work)** shapes what I learn.
- "Today" on Home is a short session that fits my level.
- Things marked ✓ or "I can" are true, and things I did do get counted.
- If I paste or add content, I'll see it next.
- One place for writing, one place for "what next".

### Outcomes (what actually happened)
- Onboarding and the first Home are clear and friendly, with a single next step.
- Writing sets **test without teaching**, and the **answer position gives the answer away**. I cleared both rows without knowing anything (once I spotted the pattern).
- Clearing あいうえお opened a lesson whose sentence uses kana and kanji I've never seen.
- I can only pass Say It by producing the exact kanji string. Kana and romaji fail.
- The boss scene was the best moment: a real exchange, forgiving feedback, a clear win.
- Credit was lost on reload. Progress overclaims hiragana. "You can now…" is empty.
- After one unit there is nothing built in. Growth depends on copy-prompt → external LLM → paste JSON, spread across six forms. The pasted content didn't surface.

### Desires (what I'd want as this learner)
1. **See → then check.** Show the mark with its sound, then quiz it, then mix it with earlier marks.
2. **Order the writing so the first sentence is readable**, or show romaji/kana-only for the first lesson.
3. **Accept kana (and maybe romaji) in Say It** for beginners, and grade the sentence's meaning parts rather than exact kanji.
4. **A "review" that is actually short**: 2–3 retrieval prompts, not the full 7-step lesson again.
5. **A next lesson without leaving the app**, or at least a single obvious "Get more lessons" flow instead of six forms.
6. **A progress page I believe**: ✓ only for what's truly mastered, and "You can now…" filled with my sentence.
7. **The goal I chose reflected somewhere** (the copy, the boss scene, the next unit).

### Pain points (ranked)
| # | Pain point | Severity | Where |
|---|---|---|---|
| P1 | Correct choice is always in the same slot (answer length decides it). Writing checks can be passed without knowing anything | **High** (breaks honesty) | `writingProgress.ts:183` `shuffle()` |
| P2 | Brand-new learners are quizzed before being shown the mark. The old flow's See step is gone | **High** | `ScriptSetPage.tsx` |
| P3 | Say It needs the exact kanji string. Kana and romaji fail, and the fallback is "go ask your chat" | **High** for ja/zh beginners | `samePhrase`, `SessionPage.tsx` SayIt |
| P4 | First sentence uses script the warm-up never taught | Med-High | `fixtures.ts` ja unit vs あ row |
| P5 | Only one built-in unit per language. The grow loop is six brief/paste forms on Stash, and pasted units don't surface while a resume is pending | High (retention cliff after day 1) | `StashPage`, Home planner |
| P6 | "I can" / Journal credit lost if the app reloads between Say It and Clear (sessionStorage) | Med | `ClearPage.tsx:18`, `SessionPage` SayIt |
| P7 | "Bring a few things back" replays the whole lesson | Med | Home/Practice planner |
| P8 | Two writing models still visible: Journey's See/Hear/…/Use rail and Practice's "Trace the marks" → `/script` | Med | `JourneyPage`, `PracticePage` |
| P9 | Progress overclaims ("✓ Read hiragana foundations" after 5 vowels), counts conflict, and "You can now…" is empty | Med | `ProgressPage` |
| P10 | Writing-set feedback: a miss doesn't show the answer, one miss fails the row but you keep going, leaving restarts the set | Med | `ScriptSetPage` |
| P11 | Spot It retry takes 2 taps, and "Show answer" shows the glosses, not the chips | Low-Med | `SessionPage` SpotIt / `SoftFeedback` |
| P12 | Copy nits: "Continue your lesson" before any start, "daily-life move" for a Travel goal, "Saved 1 units", "today..", the pinned "You're warmed up" banner, "Next sounds set" after choosing to skip warm-up, the Journal dead end with no button | Low | various |

### What's working (keep it)
- Onboarding: per-language wording, the guide characters, the honest promises.
- First-visit Home with one hero.
- Meet It → Break It Down → Build It is calm and well-paced.
- The boss scene: forgiving "Almost!" with the target line and a clear win.
- Lyrics: clear scope ("doesn't play the song, saving isn't a grade").

### Suggested next moves (smallest high-impact first)
1. Fix `shuffle()` to use a real random or seeded-by-mark permutation, and draw lures at random from the pool (P1).
2. Add a "See" card before each new mark in `/script-set`, and show the correct answer after a miss (P2, P10).
3. In Say It for ja/zh, also accept the reading (`item.reading` joined), and optionally romaji (P3).
4. Persist the said sentence with the session state instead of `sessionStorage` (P6).
5. Make the review hero run a short retrieval-only set (P7).
6. Remove the old writing rail and the `/script` entry points (P8).
7. Collapse Stash's six brief/paste forms into one "Get more lessons" flow, and have Home pick up a freshly pasted unit (P5).
