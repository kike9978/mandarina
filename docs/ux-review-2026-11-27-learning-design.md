# Mandarina — learning-design UX review (27 Nov 2026)

Scope: the code on `claude-edits`, including the uncommitted work (persisted session outcome, `/script` → `/script-set` everywhere, the real writing rail on Journey). I read it from source. It builds on [review-2026-11-flows-and-research.md](./review-2026-11-flows-and-research.md) (the IA and market review) and [user-walkthrough-2026-11-27.md](./user-walkthrough-2026-11-27.md) (the persona walkthrough). This review does **not** repeat those. It asks a different question: *does the learning loop make learning happen, according to the evidence?*

---

## 0. Where the earlier findings stand

| Earlier finding | Status in code |
|---|---|
| P1 Answer always in the same slot | **Fixed** (`0cf3354`) |
| P2 Quiz before teaching in writing sets | **Fixed**: a See card comes before each mark |
| P3 Say It needs exact kanji | **Fixed**: `saidTarget` accepts kana and pinyin |
| P6 "I can" credit lost on reload | **Fixed (uncommitted)**: `sessionOutcome.ts` stores it in Dexie |
| P8 / F1 Two writing flows | **Fixed (uncommitted)**: every entry point goes to `/script-set` and the Journey rail shows real rows |
| P4 First sentence uses script the warm-up never taught | Open |
| P5 / F4 One unit per language; growth only through JSON paste | **Open. Still the biggest problem** |
| P7 "Bring a few things back" replays the whole lesson | Open (`orchestrator.ts` sends `comeback` to `/session` with `CORE_ORDER`) |
| P9 Progress overclaims; `db.attempts.count()` counts every language | Open (`ProgressPage.tsx:48`) |
| F3 Three tabs that all answer "what next" | Open |
| F5 Goal is asked for and then ignored | Open: the goal reaches only the journal and listening prompts |

The honesty and flow fixes are going well. What's left is mostly about **pedagogy**, and that's what this review covers.

---

## 1. The lens: Nation's four strands

Nation's *four strands* model (2007; Nation & Yamamoto 2012) is still the most-used design check for a balanced course. It says roughly a quarter of learning time should go to each strand:

| Strand | What it is | In a Mandarina lesson today | Share |
|---|---|---|---|
| **Meaning-focused input** | Listening and reading for meaning, at 95–98% known words | Meet It (one sentence, once) | ~5% |
| **Language-focused learning** | Deliberate attention to form | Spot, Break, Your Turn, Build | ~70% |
| **Meaning-focused output** | Saying something to get a message across | Boss scene (and the journal, if unlocked) | ~20% |
| **Fluency development** | Fast, easy use of what's already known | Nothing | 0% |

The lesson is **almost all form-focused**. That explains why it feels long (16–18 min) and still gives little language. The fixes below rebalance it without dropping the honest-retrieval core.

---

## 2. Findings (new, ranked by learning impact)

### L1. "Say It" checks working memory, not memory. **High**

`SayIt` runs right after `BuildIt`, a few seconds after the learner put the same chunks in order. A correct answer there gets logged as a `production` **success** for FSRS, and it's also what earns "I can" on the Clear page.

Research on retrieval practice (Karpicke & Roediger 2008; Bjork's *desirable difficulties*) shows that retrieval builds memory **only when there's some forgetting first**. Immediate recall feels like success but predicts long-term retention poorly. That cuts against the app's own honesty rule: right now "I can say it" really means "I could repeat it 10 seconds ago."

**Do:**
- Keep the in-lesson Say It as *practice*, logged as `hint`-weight or not given to FSRS as a success.
- Earn **"I can"** through a **delayed** production check: the first item of the *next* session, or at the earliest after a gap of a few minutes inside the lesson (put a different activity between them). This is *successive relearning* (Rawson & Dunlosky): retrieve until correct, again across sessions. It's the best-supported durable-learning schedule there is.
- The Clear page then says something honest and motivating: *"You built it today. Say it tomorrow and it's yours."* That's also a built-in reason to come back (see L9).

### L2. Listening is never practised or graded. **High**

The `listening` facet exists in `db/types.ts` and `retryTasks.ts`, but no session step ever logs it. Every activity shows the text. Meet It's "Hear it" button is optional, and TTS can be missing.

Listening comprehension is the skill apps teach worst, and it's the one learners say they lack most on their first real conversation. Text-plus-audio *all the time* lets the eye do the work.

**Do:**
- Add an **audio-first** item to each lesson. *Hear It*: play the line (or a slot variant, see L3) with **no text shown**, then ask a meaning question. Log it as `listening`.
- Make Meet It audio-first: play first, then reveal the text on tap ("listen, then look").
- Where TTS isn't available, say so and skip honestly, without logging a success.

### L3. One fixed sentence: no pattern, no transfer. **High**

Each unit teaches one sentence (`今日は仕事をします`). The chunks are graded, but the learner never sees the **pattern** used with different words. Usage-based SLA (N. Ellis; Boers & Lindstromberg on formulaic language) shows learners pull out constructions from **varied examples of one frame**. One example memorises a string. Three to five examples teach a pattern they can reuse.

**Do:** make the unit a **frame plus slot-fillers**, for example `今日は ___ をします` with 仕事 / 勉強 / 買い物. Meet one, then vary:
- *Spot It* across two variants ("which one is about studying?")
- *Build It* with a **new filler**. That's a transfer test, not a copy.
- The boss scene asks about *your* day, so the learner picks a filler. This also brings in the onboarding **goal** (Travel → 観光, Work → 仕事), which fixes F5 at no cost.

Content cost: each unit gets 2–4 extra fillers (one gloss and one reading each). The journey-pack JSON shape can take them as an optional `slots` array.

### L4. Feedback tells, then reveals. It rarely makes the learner try again. **Medium–High**

The current pattern is *Not quite → hint → Show answer → continue*. On a Say It miss, the learner is sent out of the app ("Check this line in your chat").

Meta-analyses of corrective feedback (Lyster & Saito 2010; Li 2010) find that **prompts** (which push the learner to fix it themselves) beat **recasts** or simply giving the answer, especially for beginners and on explicit targets. What matters most is that the learner **produces the correct form after the feedback**.

**Do:**
- **Local diff feedback.** The app already knows the chunks, so it can show which chunk was missing, extra, or out of order (`[今日は] [ ? ] [します]`). Then give one more try. That needs no model.
- After **Show answer**, hide it again and ask for one more attempt before *Continue* ("Now you"). Log the reveal honestly as it does now, and don't count the copy as a success.
- Make the "check in your chat" brief a secondary link, not the main way to recover from a miss.

### L5. The script and the first sentence don't line up. **Medium–High** (= P4)

A *Brand new* Japanese learner clears あいうえお, then meets a sentence that uses き, ょ, し, ご, と, を, ま and two kanji. The research on reading coverage (Laufer 1989; Hu & Nation 2000) says comprehension falls apart below about 95% known items, and the same holds for symbols.

**Do (pick one):**
- **Phrase-driven script.** Make the first writing set *the marks in the first sentence* ("Learn to read your first sentence: 7 marks"). It's the most motivating framing, because every mark gets used right away.
- Or keep the gojūon order, but for the first unit show **kana-only with furigana everywhere and romaji on tap**, and only lift the aids gradually as `hideRetrievedAid` already does.
- Show a small **readability meter** on the sentence ("you can read 5 of 12 marks"). That's honest and motivating, and it reuses the writing progress data.

### L6. Lessons are long and fixed-length. **Medium**

Seven steps and 16–18 minutes for one sentence is heavy for a phone session. Cognitive-load theory (Sweller) and the spacing literature both prefer **short, frequent** sessions to long, rare ones. Duolingo's own retention work found that a **low daily bar** mattered more than volume.

**Do:**
- Aim for a **6–8 minute "bite"**: warm review (2 items), Meet (audio-first), Vary (L3), Hear It (L2), Build/Say with a new filler, Scene. Collapse *Break It Down* into Meet (tap a chunk for its meaning and sound), and *Your Turn* into Spot.
- After the bite, offer one quiet **"One more?"** instead of a fixed 7-step rail.
- A **2-minute day**: if the learner only has time for the warm review, that still counts as a day.

### L7. "Review" isn't review. Nothing builds fluency. **Medium** (extends P7)

Due items only show up *woven into a new lesson* (`composeJourneyOrder`). A learner who has cleared the only unit gets the whole lesson replayed. There's no strand for **fast, easy use of known material**, which is what turns knowledge into fluency (Nation's fourth strand; the 4/3/2 technique).

**Do:**
- A real **Review** route: 2–3 min of mixed retrieval from `listDueFacets`, **interleaved** across items and facets (recognition → listening → production). Interleaving helps vocabulary when items are confusable (Nakata & Suzuki 2019).
- A **Speed round** for mastered items: timed listening-to-meaning matches, or "say it before the bar runs out". It's ungraded for FSRS, but it's real fluency work. It fits the playful visual language (a timer bar, a crown when cleared).
- **Shadowing** (already proposed in the earlier review) belongs here: hear, record, compare, with no grade.

### L8. Progress shows activity, not ability. **Medium** (extends P9)

`ProgressPage` shows counts ("lessons cleared", "practice moments" across every language) and a ✓ that overclaims after 5 kana. Self-determination theory (Ryan & Deci) points at **competence** as the motivator that keeps learners going. Learners believe competence when it's specific and true.

**Do:**
- Write the "You can now…" list as **CEFR-style can-do statements**, one per earned (L1) unit: *"Say what you're doing today"*, *"Ask a coworker about their day"*. Map them loosely to A1 descriptors so progress means something outside the app.
- Add a **known-words count** and, for Lyrics or Listening imports, **"you know 62% of this song"** (coverage). It ties straight to the 95–98% research and makes the learner's own content a progress target.
- Change ✓ *Read hiragana foundations* to *"Read 5 of 46 hiragana"* until it's actually true.

### L9. Nothing brings the learner back. **Medium** (open from §3.5)

There's still no `Notification` or calendar hook. *Implementation intentions* ("I will practise after breakfast"; Gollwitzer 1999) is one of the most reliable behaviour-change effects, and it doesn't need streak pressure.

**Do:** the last onboarding card asks *"When will you practise?"* and offers an `.ics` download or an opt-in PWA notification. L1's delayed check gives the reminder something true to say: *"Your sentence is ready to say from memory."*

### L10. Smaller learning-design issues

- **Glosses only in English.** Many learners of ja/zh/ko have an L1 that isn't English. An optional L1 gloss language costs little and reduces load for them.
- **Hints are hard-coded** ("Think about everyday work / daily life" in `YourTurn`). Pasted units and other goals inherit a hint that doesn't fit them. Move hints into the unit data.
- **The boss opener is in English.** Once L3 is in place, the opener should be in the target language with an English gloss on tap. That's the same input-first principle.
- **Errors aren't recycled across sessions by facet.** A missed `listening` or `production` facet should come back in *that* facet, not just as recognition. `retryTasks.ts` already maps facets; the planner should use it.

---

## 3. Proposed core loop (6–8 min)

| # | Step | Strand | Graded as | Replaces |
|---|---|---|---|---|
| 1 | **Warm**: 2 due items, interleaved, including yesterday's delayed Say It | Language-focused / retrieval | FSRS, by facet | Comeback weave |
| 2 | **Meet**: audio first, then text, tap a chunk for meaning and sound | Input | — | Meet + Break It Down |
| 3 | **Vary**: same frame, 2 new fillers; spot which is which | Input / form | recognition | Spot + Your Turn |
| 4 | **Hear It**: audio only, meaning question | Input | **listening** | (new) |
| 5 | **Build**: with a new filler, using diff feedback | Form | production (practice) | Build + Say It |
| 6 | **Scene**: talk about *your* day (goal-based filler) | Meaning output | contextualUse | Boss |
| — | **Next session, step 1**: say the sentence from memory → "I can" | Retrieval | **production** | Clear-page credit |

Optional after the bite: *One more?* · *Speed round* · *Shadow a line*.

---

## 4. Priority

| Order | Change | Impact | Effort |
|---|---|---|---|
| 1 | Ship 10–20 reviewed units per language, using the frame + fillers shape (P5 + L3) | Very high: removes the day-1 cliff | Content-heavy, little code |
| 2 | Delayed "I can" and in-session Say It logged as practice (L1) | High: makes the honesty promise true, and gives a reason to return | Small |
| 3 | Audio-only Hear It step and listening facet (L2) | High | Small |
| 4 | Real 2–3 min Review route plus a 2-minute day (L7, L6) | High for retention | Medium |
| 5 | Diff-based feedback and "now you" after a reveal (L4) | Medium–high | Small–medium |
| 6 | First writing set = the first sentence's marks, plus a readability meter (L5) | Medium–high for ja/zh/ko/ar | Medium |
| 7 | Can-do progress, coverage %, fix the overclaim (L8) | Medium | Small |
| 8 | Practice reminder at the end of onboarding (L9) | Medium | Small |
| 9 | Shorten to a 6-step bite (L6), then the IA collapse from the earlier review (F3) | Medium | Medium |

Items 2, 3, 5, 7 and 8 are each small enough for one PR and don't need new content.

---

## References

- Nation, I.S.P. (2007). The four strands. *Innovation in Language Learning and Teaching*, 1(1). · Nation & Yamamoto (2012), applying the four strands.
- Karpicke, J. & Roediger, H. (2008). The critical importance of retrieval for learning. *Science*, 319.
- Bjork, E. & Bjork, R. (2011). Making things hard on yourself, but in a good way: desirable difficulties.
- Rawson, K. & Dunlosky, J. (2011; 2022). Successive relearning.
- Kang, S. (2016). Spaced repetition promotes efficient and effective learning. *Policy Insights from the Behavioral and Brain Sciences*.
- Nakata, T. & Suzuki, Y. (2019). Mixing grammar exercises facilitates long-term retention. *Modern Language Journal*.
- Ellis, N. (2002). Frequency effects in language processing. *SSLA*. · Boers, F. & Lindstromberg, S. (2012). Experimental and intervention studies on formulaic sequences. *ARAL*.
- Lyster, R. & Saito, K. (2010). Oral feedback in classroom SLA: a meta-analysis. *SSLA*. · Li, S. (2010). The effectiveness of corrective feedback in SLA: a meta-analysis. *Language Learning*.
- Laufer, B. (1989); Hu, M. & Nation, I.S.P. (2000). Unknown vocabulary density and reading comprehension. *Reading in a Foreign Language*.
- Sweller, J. (1988 onward). Cognitive load theory.
- Ryan, R. & Deci, E. (2000). Self-determination theory.
- Gollwitzer, P. (1999). Implementation intentions. *American Psychologist*.
- Foote, J. & McDonough, K. (2017). Using shadowing with mobile technology to improve L2 pronunciation. *JSLP*.
- Council of Europe (2020). CEFR Companion Volume: A1 can-do descriptors.
- For market and 2025–26 sources, see [review-2026-11-flows-and-research.md](./review-2026-11-flows-and-research.md#sources).
