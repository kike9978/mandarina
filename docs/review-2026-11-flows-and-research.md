# Mandarina — flow review & research-backed improvements (Nov 2026)

Scope: the code at `ee81245` (after the R1–R6 / Lyrics work). Read from source, not clicked through in a browser. It builds on [existing-app-analysis.md](./existing-app-analysis.md) and the [redesign plan](./plans/redesign-flow-and-proficiency.md). Most of the grading problems in that analysis are now fixed. This review is about **what a learner sees and where they get lost**, then about **what the research says the product should do more of**.

---

## 1. What the app is trying to be

Read from the plans and the code, Mandarina's intent is:

1. **Phrase-first, local-first.** One learner, on one device. No account, no server, no model calls. FSRS runs quietly.
2. **Honest.** A success is logged only when the learner actually retrieves something. "I can…" shows only for things they really produced.
3. **Script-aware.** Non-Latin learners get readings (furigana, pinyin, vowel marks), charts, and writing sets.
4. **Grows through the learner's own chat.** The app writes a prompt, the learner runs it in their own LLM, and pastes JSON back. That covers new units, scenes, retries, marks, listens, lyrics, and journal prompts.
5. **Brings in the learner's world.** Listening posts, lyrics, a journal, and a stash.
6. **Playful.** A guide character, chunky UI, and one loud call to action per screen.

These are good principles. The honesty work in R3/R4 is better than what most commercial apps do. The problems are in how the pieces were put together. Each phase added its own entry point, and none were taken away.

---

## 2. Confusing flows (ranked by how badly they hurt a learner)

### F1. Two writing flows, and only one opens the phrase lesson. **Blocker for ja/zh/ko/ar "new"**

| Entry point | Goes to | Clearing it unlocks phrases? |
|---|---|---|
| Home "Today" card → *Start warm-up* (`plan.route`) | `/script` (old 6-step See→Use, `ScriptSessionPage`) | **Yes**. `advanceScriptFrom` sets `script-basics` to done (`AppState.tsx:715-735`) |
| Home "Start here" card → *Start か row* | `/script-set` (new sets with honest checks, `ScriptSetPage`) | **No**. It saves cleared sets, but never touches `script-basics` or `scriptCleared` |
| Home soft row (pencil) | `/script-set` | No |
| Home soft row "N characters to practice" (also a pencil) | `/script` | Yes |
| Practice tab card | `/script` | Yes |
| Journey tab "Practice the writing system" | `/script` | Yes |

So a Japanese "brand new" learner sees **two stacked cards** on Home, labelled "Today" and "Start here", with two different buttons. If they follow the better-designed one (`/script-set`), they can clear set after set and the phrase lesson **never unlocks**. `phrasePathOpen` only checks `scriptWarmupDone` (`fixtures.ts:~405`).

**Fix:** keep one writing flow. `/script-set` is the one that matches the plan, so retire `/script`, or reduce it to the Trace step inside a set. Clearing the first set should open phrases. Make every pencil entry point go to the same place.

### F2. Home is a dashboard, not a "next step"

At the same time, Home can show:
- a journey-unit card **or** a phrase "Today" card
- a "Today" card for learners who aren't phrase-ready
- a "Start here" writing card
- 8 soft rows: writing, writing (again), comeback, scene, listen, lyrics, journal, stash

That's up to **3 cards with buttons plus 8 rows**. The design rule in `.cursor/rules/playful-visual-language.mdc` says one loud CTA. Some rows are misleading:
- "A few things to bring back" starts the whole 7-step lesson, not a review.
- The scene row stays visible but disabled ("Conversation after a phrase path").
- The writing row can appear twice, with the same icon and different destinations (see F1).

**Fix:** one hero, which is whatever the planner picks. Below it, at most 3 secondary items that change with state. Move Listen, Lyrics, Journal, and Stash into their own tab (see F3).

### F3. Three tabs answer the same question. The things that are actually different aren't tabs

- **Home**: "Today", runs `decideDailyPlan`, then Start.
- **Practice**: "I'll pick the next move", runs `decideDailyPlan` again (the code is copied), then *Start a phrase session*.
- **Journey**: "Walk this path", which starts the same session.

All three lead to the same session. Meanwhile Stash, Journal, Lyrics, and Listening are reachable only from Home rows or from inside Journey's path map (`activeSlot={<ListeningPost/>}`). The learner's own content is what makes the app personal, and it has no home of its own.

**Suggested IA (3 tabs):**

| Tab | Contains |
|---|---|
| **Today** | One planner hero, the path visual (from Journey), and due reviews |
| **Library** | Stash, Listen, Lyrics, Journal: "things I brought", one list with a type filter |
| **Me** | Progress ("I can say…"), writing chart, languages (R7), and the Coach |

Remove the Practice tab.

### F4. After the first lesson, the main path ends in a JSON console

After clearing, Home says *"This is the lesson we have"* and offers *Practice it again*. The only way to get lesson 2 is:

Clear screen → small link *"Want more phrases?"* → `/stash#tutor` → scroll past the *Stash it* form and the *Grow the journey* tutor brief → `JourneyCoach` (4 more briefs: journey, next lesson, retry misses, next marks, plus a language-name field) → copy → open an outside chat → paste JSON → back to Home.

Across the app there are about **13 copy-brief buttons on 7 surfaces** (`grep clipboard.writeText`). Each has its own textarea, sample button, and message area. The Stash page alone mixes four jobs: manual stash, tutor pack, journey coach, and file import.

Two separate problems are tangled together here:
1. **Content.** The rule "Do not add a hand-authored second ability" means the core loop depends on the learner running an LLM by hand. Most learners won't, so for them the product ends after one sentence.
2. **UI.** The clipboard loop is spread across seven places instead of living in one.

**Fixes:**
- **Ship content.** Generate 10–20 units per language *once, offline*, using the same journey prompt. Have a native speaker review them and commit them as fixtures. The clipboard path then becomes *more of what I care about*, not *the only way forward*.
- **One Coach.** A single screen with a job picker ("next lesson", "scene", "retry misses", "lyrics → words", …), **one** copy button, and **one** paste box that detects which pack it is by its JSON shape. Delete the per-surface brief textareas.
- Optional later step: allow "bring your own API key" so the Coach call happens in the app. This keeps the no-server promise and removes the copy-paste for people who want that.

### F5. Onboarding asks questions it then ignores

- On the goal step the guide says *"Today's lesson is the same first sentence either way."* So the learner is asked something whose answer, as they've just been told, changes nothing.
- The name field is placed inside the goal step.
- There are four screens before any target-language content. Script level is a self-report and is never checked.

**Fix:** use two screens: (1) language, (2) a 20-second "can you read these?" check with 3 glyphs that sets the script level. Ask for name and goal *after* the first win. Ask for the goal only once it actually picks the first unit, which becomes possible after the content work in F4.

### F6. The language is permanent (R7 not started)

There's no way to switch. Worse, `JourneyCoach` already has a free-text **language name** field. Typing "French" there stores French units under the current language's key (see the R7 notes in the plan). That's a trap that looks like a feature. Hide that field until R7 ships.

### F7. Sessions are long and contain little language

The core loop is 7 steps and about 16 minutes for **one sentence**. Listening is never required (there's no audio-only item). Say It is mostly typing. Over a week, the learner hears very little language (see §3.1).

### F8. Smaller issues

- `ProgressPage` "Practice moments" uses `db.attempts.count()` across **all languages**, while the other stats are filtered per language.
- `ClearPage` hard-codes "Traveler:" before the display name.
- After any warm-up, the Journey guide still says "Marks first when the script is new".
- `ScriptSessionPage` still builds its lineup from `glyphs[0]` plus pasted extras, which duplicates what writing sets do.
- Copy about the scheduler is spread across Home, Practice, and Journey ("No Vocab / Grammar / Speaking menu maze"). That's the app explaining its own design to the learner.

---

## 3. What the research and the market say

### 3.1 Input volume matters, and Mandarina gives very little

Comprehensible input (extensive reading and listening at roughly 95–98% known words) is still the best-supported route to listening and oral proficiency. In 2025 there was new work on *AI-generated graded readers* and on structured extensive listening for low-proficiency learners. Both found gains and lower anxiety, though the designs were preliminary. Mandarina's session is form-focused, with one sentence produced several times.

**Do:** after each unit, add a **30–60 second micro-story or dialogue** built from known words plus 1–2 new ones. Make it audio-first with a transcript toggle and one comprehension question. The data needed (known surfaces from stash, said sentences, and units) already exists in `collectLearnerContext`. Listening posts and lyrics are good, but they're "bring your own". The app should also *give* input at the learner's level.

### 3.2 Retrieval and spacing: keep it, but add repetitions early

FSRS plus honest grading is the right core. A large 2025 experiment on Indonesian vocabulary (n=1,589) found that spacing mostly pays off **once learners have had enough early repetitions to recall the item**. Adding repetitions early helped, especially for hard items. Right now each item gets about one graded retrieval per session.

**Do:** within a session, retrieve each new item 2–3 times in *different* contexts (a different sentence, listening versus reading). Add expanding in-session gaps before FSRS takes over. An SR review published in Aug 2026 (J-REaLL) supports SR in apps in general.

### 3.3 Speaking is where competitors are putting their effort

- **Duolingo**: Video Call with an AI character is spreading beyond the top tier. Duolingo says words spoken per user in Video Call more than doubled in a year. "Explain My Answer" became free in Jan 2026.
- **Speak**: speaking in almost every exercise. Added fluency metrics in Dec 2025.
- **Babbel Speak**: an AI voice trainer with its own home-screen tab.
- Research on LLM conversation partners (2025): it generally **lowers speaking anxiety and raises willingness to communicate**. But the studies are small and mostly self-report, and one found no change in physiological anxiety. Learners also flag weak pronunciation feedback.

Mandarina's no-model stance rules out live AI talk for now. Some evidence-backed speaking work doesn't need a model:
- **Shadowing.** A systematic review found it improves comprehensibility, intelligibility, prosody, and fluency. Build it with TTS or a native clip, plus `MediaRecorder` to record the learner, plus side-by-side playback. No grading is needed; it's an ungraded rep, which fits the honesty rules.
- **Mandarin tones.** Show the learner's pitch contour next to the model's (Web Audio pitch detection, on the device). A 2025 study of ASR/CAPT tone feedback reported better tone awareness among self-directed learners.
- When live talk does arrive (BYO key), the boss scene is the natural place for it, and the honest-grading rules already describe what counts.

### 3.4 Know where app-only learning tops out

Duolingo's own studies report many learners reaching about **A2** in speaking, reading, and listening after finishing the beginner content. Critics point out that it rarely goes past A2 and that open-ended output is missing. A 2025 LLT comparison found apps matched classrooms on receptive skills with fewer hours, while classrooms produced stronger speaking. Mandarina's **journal, boss scene, and "check this line"** point at exactly that gap. Lean into them as the reason to choose this app.

### 3.5 Habit without guilt

Mandarina deliberately leaves out streaks and notifications, and §17 of the earlier analysis found **no return trigger at all**. Duolingo's experiments (company-reported) found that streak length predicts coming back, that **separating the daily goal from the streak raised day-14 retention by 3.3%** (a low bar each day mattered more than volume), and that streak freezes increased daily actives. One practitioner source names days 3–5 as the drop-off window, when nothing prompts a second visit. That claim comes without data.

**Do (in keeping with the app's tone):**
- A **2-minute minimum day**: one review or one shadow line counts as "showed up".
- At the end of onboarding, ask "When will you practice?" and offer an **`.ics` calendar reminder** or an opt-in local notification (PWA). This is an implementation-intention cue, it isn't a streak, and it stays on the device.
- A quiet weekly rhythm view ("4 of the last 7 days") with no penalty.

### 3.6 Market summary

| | Duolingo | Speak | Babbel | Input apps (LingQ, Dreaming-style) | **Mandarina today** |
|---|---|---|---|---|---|
| Core | Gamified drills | Speaking drills + AI talk | Structured lessons + AI Speak | Lots of graded input | One sentence, honest retrieval |
| Speaking | AI video call | Every exercise | AI trainer tab | Little | Typed, optional mic |
| Input volume | Low–medium | Low | Medium | **High** | **Very low** |
| Honest grading | Partial | Partial | Partial | n/a | **Strong** |
| Personal content | No | No | No | Yes (import) | **Yes, but through JSON paste** |
| Privacy / offline | No | No | No | No | **Yes** |

Mandarina's clear advantages are **honest grading, privacy, and personal content**. The things to fix are **content volume, input, speaking reps, and the friction of the paste loop**.

---

## 4. Recommended order

1. **Fix F1** (one writing flow that opens phrases). Small and urgent.
2. **Fix the Home hero** (F2): one hero, three secondary items.
3. **Ship 10–20 reviewed units per language** (F4 content). Reverse the "no second ability" rule.
4. **Change the IA to Today / Library / Me, and build one Coach** (F3, F4 UI).
5. **Shorten the session to 6–8 minutes** across 2–3 sentences that share one pattern. Add a shadow step and a micro-story (§3.1–3.3).
6. **Two-screen onboarding with a script check**, and a reminder at the end (F5, §3.5).
7. **R7 language switching.** Hide the language-name field until then (F6).
8. Later: optional BYO API key so the Coach and boss scene run in the app.

---

## Sources

- Spacing vs repetition, Indonesian vocab (n=1,589): https://par.nsf.gov/biblio/10620812
- SR in EFL/ESL vocab, systematic review (J-REaLL, Aug 2026): https://riset.unisma.ac.id/index.php/JREALL/article/download/25562/17895/91706
- MALL meta-analysis, Mihaylova et al. 2022: https://pmc.ncbi.nlm.nih.gov/articles/PMC9479751
- MALL & speaking meta-analysis, Li 2024 (LLT): https://www.lltjournal.org/item-detail/1108/
- AI-generated graded reading & oral proficiency (Frontiers in Education 2025): https://www.frontiersin.org/journals/education/articles/10.3389/feduc.2025.1614680/full
- Extensive listening, low-proficiency learners (SiELE 2025): https://jurnal.usk.ac.id/SiELE/article/download/38635/22929
- LLM partners, anxiety & WTC: https://doaj.org/article/795a8beda7374b28a05752a4a3f74774 · https://ideas.repec.org/a/pal/palcom/v12y2025i1d10.1057_s41599-025-05550-z.html · https://academiccommons.columbia.edu/doi/10.7916/xm8w-px11/download · https://arxiv.org/html/2505.24000v1
- Shadowing systematic review (Oxford): https://ora.ox.ac.uk/objects/uuid:3104cae1-3a6b-400a-b173-de44384238d2/files/r1z40kv86w
- Mandarin tone ASR/CAPT (2025): https://www.jbe-platform.com/content/journals/10.1075/ijchl.00040.wu
- Duolingo efficacy & critique: https://blog.duolingo.com/how-well-does-duolingo-teach-speaking-skills · https://www.cambridge.org/core/product/68C0E7E296669798089C84CDC7F3BB9E/core-reader · https://www.lingq.com/blog/can-you-become-fluent-with-duolingo/
- Duolingo streak experiments: https://blog.duolingo.com/how-duolingo-streak-builds-habit · https://blog.duolingo.com/improving-the-streak
- Competitor features: https://languatalk.com/blog/speak-vs-duolingo/ · https://techradar.com/computing/artificial-intelligence/you-can-now-chat-and-play-games-with-duolingos-ai-characters-to-learn-spanish-or-french · https://www.babbel.com/press/en-us/releases/babbel-speak · https://www.androidauthority.com/speak-language-learning-3623764/
