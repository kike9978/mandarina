# UX review: Library features (Listen, Lyrics, Journal, Stash)

> **Status (2026-11-27, later):** priorities 1, 2 and 5 are fixed: LY1, LY2, LY8, LI1–LI4, LI11, J1, J3, J5. LY3 is withdrawn (see the row). The rest is open.

Date: 2026-11-27 · Scope: code on `claude-edits` at `02444f9`. I read the source; I did not click through a browser. This review builds on [review-2026-11-flows-and-research.md](./review-2026-11-flows-and-research.md) and [user-walkthrough-2026-11-27.md](./user-walkthrough-2026-11-27.md), and doesn't repeat findings that are already fixed.

---

## 1. What each feature is for

| Feature | Intended job | Learning role | What it does today |
|---|---|---|---|
| **Listen** | Hear the language "in the wild", tied to the current stop | Meaning-focused **input** | Paste an LLM sources pack → embed → paste a transcript → LLM pulls vocab → stash → practice |
| **Lyrics** | Mine a song the learner already likes | Input and motivation | Paste lyrics → LLM picks ≤8 words → stash a word or a line |
| **Journal** | Use known words to say something real | Meaning-focused **output** | Write against a prompt, count reused words, get an LLM note per line |
| **Stash** | The learner's own phrase pocket, practised on the same path | Personal vocabulary → FSRS | Manual form, lookup, 3 LLM briefs, file import, list, "Practice these" |

All four aim at the same thing, and it's the right thing: **bring the learner's world in, then recycle it through retrieval.** The intent holds up. The trouble is in how it's carried out. Each feature is a pipeline with its own copy-brief/paste-JSON loop, and the **input** step itself (listening, reading a lyric for meaning) gets no support. The app helps you *harvest words from* content. It doesn't help you *understand* the content.

---

## 2. Cross-cutting issues

### X1. The input itself is never supported. **High**
Listen and Lyrics both jump straight from "here's content" to "extract vocab". Nothing helps the learner understand it:
- Listen shows only the **first 4 transcript lines** (`ListeningPost.tsx` `slice(0, 4)`). There's no full transcript, no line-by-line view, no replay of a line, and no gloss per line.
- Lyrics lines have **no translation** and no audio (TTS exists in `learning/tts.ts` but isn't used here).
- No comprehension check anywhere, and the `listening` facet is still never logged (see L2 in the learning-design review).

**Fix:** give both a shared **"Read along" view**: each line with a tap-to-reveal gloss, a TTS play button, and new words highlighted (`markLyricLine` already does this for lyrics). Ask the brief for a per-line `gloss` so this needs no extra round trip. Add one optional "what was this about?" check and log it as `listening`.

### X2. Four more brief/paste loops, each one different. **High**
Listen has 2 loops (find, then pull lines), Lyrics 1, Journal 2 (prompt, then line check), and Stash 3 plus a file import. The labels differ every time: "Bring the pack back", "Save these words", "Use this prompt", "Add this note", "Pull the lines". Feedback differs too (inline preview with "Why not!/Nah…" on Listen and Stash, a plain message on Lyrics and Journal). Clipboard fallback exists in Listen (`execCommand`) but not in Lyrics or Journal.

**Fix:** pull out one `<CoachExchange brief onPaste parse preview />` component: Copy → Paste → Preview → Accept, with the same labels, the same fallback and the same error style everywhere. This is also the first step toward the "One Coach" the flows review recommends.

### X3. Feedback lands off-screen. **Medium**
Lyrics and Journal render `{message}` at the **very bottom** of a long page. On mobile, after tapping "Stash this line" or "Copy the brief", the learner sees nothing change. Stash's "Stashed!" flash sits under the form, and lookup "Stash" gives **no feedback at all**.

**Fix:** use a toast, or inline state on the button that was pressed ("Stashed ✓", "Copied ✓"), as Listen already does with `copied`.

### X4. Repeated disclaimers read as scolding. **Low–Medium**
"This does not count as knowing them." "It is not a success yet — you still have to build and say it." "Not a score." "Saving is not a grade." These appear on almost every action. Being honest about progress is good; saying it again after each tap makes every action feel like it didn't count.

**Fix:** say it once per page in the guide bubble. Make action feedback positive and forward-looking ("Stashed. It'll come up in practice.").

### X5. You can add things but never fix or remove them. **Medium**
You can't delete a listen post (and the cap is 3, after which "Find a listen" disappears for good), a stash item, a journal entry or a lyric word. You also can't edit a stash item's gloss or example. The only escape is "Replace these lines" on Lyrics. A bad paste is permanent.

### X6. Library has no home of its own. **Medium** (still open from F3)
These four features are still reachable only from the Home strip; Listen is also embedded inside Journey. The bottom nav has Home / Journey / Practice / Progress. **Practice** is the natural home for them (or a 5th "Library" tab).

---

## 3. Listen

**What works:** it's honest about needing an https link; the YouTube/Vimeo/audio embed; it accepts VTT/SRT/TXT transcripts; the step pips; the transcript is the source of truth for the vocab brief, which is a good anti-hallucination choice.

| # | Issue | Severity | Where |
|---|---|---|---|
| LI1 | **Error copy is wrong.** "This stop already has **two** listens" but `MAX_POSTS_PER_STOP = 3`. | Low (bug) | `listeningPack.ts` `parseSourceItems` |
| LI2 | **Parse errors in the coach area are shown in success green** (`bg-[#e8fff4]`); the find sheet uses yellow. | Medium (bug) | `ListeningPost.tsx` SourceSheet `message` |
| LI3 | **The "Pack aboard — lines ready" confirmation never shows.** `setCoachOpen(false)` and step → 4 hide the `showCoach` block that renders it. | Medium (bug) | `ListeningPost.tsx` onPrimary |
| LI4 | **Clicking Play marks a post "listened"**, even for `kind: 'page'` links that then say "won't sit inside the frame". | Medium | `SourcePlayer.tsx` `start()` |
| LI5 | **The no-URL branch can't be reached for new posts.** `asSource` drops rows without an https URL, but the UI keeps a whole "Search out there / I listened" path. Either drop it, or allow search-only posts on purpose (good when the LLM can't verify a link). | Low | `listeningPack.ts` / `ListeningPost.tsx` |
| LI6 | **All posts are pinned to `abilityId: 'talk-today'`.** Listens don't follow the learner's current unit, so "fits this stop" isn't true past the first unit. | High | `ListeningPost.tsx` filter and import |
| LI7 | **3-post cap with no delete** → Listen goes dead after 3 imports. | High | see X5 |
| LI8 | **Home "Listen" goes to `/journey#listen`**, which scrolls to a chip inside the path map. That's an odd landing spot for a library feature, and it's empty unless the learner runs an LLM. | Medium | `HomePage.tsx` library |
| LI9 | **Jargon:** "Prefer Grow the journey", "Grow the journey should bring one back" point to a section on another page by name. | Low | FindListenSheet, SourcePlayer |
| LI10 | **"Practice these lines · 3"** quietly caps the count. If 8 lines came back, the learner doesn't know which 3 are practised. | Low | SourceSheet step 4 |
| LI11 | Transcript lines use `key={line}`, so repeated lines (common in captions) produce duplicate-key warnings. | Low | WordsCatcher |

**Gap:** the "listen" activity has no listening task. After the session, add a **"hear it again"** step: play the source and ask the learner to tap when they hear each stashed line (listenFor already exists). That makes `practiced` mean they *heard* it, not just that they drilled the text.

---

## 4. Lyrics

**What works:** honest scope ("does not play the song"); known/new word highlighting in the lines; `relatedTo` linking a new word to a known one (good for memory); reading aids are enforced.

| # | Issue | Severity | Where |
|---|---|---|---|
| LY1 | **A stashed lyric line has no meaning.** `lyricLinePhrase` sets `gloss: "from <title>"` or `"a lyric line"`. In a stash session, Meet It shows "from 朝" as the meaning, and recognition checks can't be answered. | **High (bug)** | `lyricsPack.ts` `lyricLinePhrase` |
| LY2 | **"Try a word list" overwrites the learner's song.** The sample JSON carries `lines`, and `saveWords` prefers `parsed.pack.lines`, so pressing it and then "Save these words" swaps your lyrics for the sample. | **High (bug)** | `LyricsPage.tsx` `saveWords` |
| LY3 | ~~A stashed word loses its lyric line.~~ **Withdrawn.** It's dropped on purpose: `buildUnitFromStash` makes the example the target sentence but keeps the *word's* gloss as its meaning, so "weather" would become the meaning of the whole line. The real problem is that a stash item has only one gloss. Fixing it means a separate `exampleGloss` field. | — | `templateBridge.ts` `buildUnitFromStash` |
| LY4 | **Only one song per language.** Saving a new song replaces the old one with no warning that the earlier words are dropped. | Medium | `saveLyricLines` (settings key per language) |
| LY5 | The brief doesn't ask for line translations, so X1 can't be solved without a second round trip. | Medium | `buildLyricsBrief` |
| LY6 | Page order: the input form stays on top after saving, so the song itself is pushed below the fold. Once lines are saved, collapse the form behind "Change song". | Medium | layout |
| LY7 | No link to the song. Even one optional URL field, played through `SourcePlayer`, would let the learner sing along, and that's the whole reason lyrics stick. | Medium | gap |
| LY8 | `key={line}` on repeated chorus lines produces duplicate keys, so React may drop or merge rows. Choruses always repeat. | Medium (bug) | `LyricsPage.tsx` lines list |

---

## 5. Journal

**What works:** the gate (you have to *say* a sentence first) is principled; the line check "does not rewrite their sentence", which protects ownership; RTL support; per-language storage.

| # | Issue | Severity | Where |
|---|---|---|---|
| J1 | **The locked state is still a dead end:** "Finish a lesson first" with no button, even though Home offers "Use your words in the journal" (walkthrough P12, still open). Add a CTA to the next lesson. | Medium | `JournalPage.tsx` `!ready` |
| J2 | **Stash-only learners can't use it at all.** `ready` depends only on said sentences, so someone with 30 stashed phrases is locked out. | Medium | `ready` |
| J3 | **On mobile, "Words you can use" ends up at the very bottom**, after past entries and line checks. That's the word bank the learner needs *while* writing. Put it above the textarea as tap-to-insert chips. | **High** | `lg:grid-cols` aside |
| J4 | **The reused-word count over-counts in Latin scripts.** `body.includes(token)` is a substring match, so Spanish "a" or Indonesian "di" match inside other words. | Medium (bug) | `journal.ts` `reusedWordCount` |
| J5 | **Entries show no date** (`createdAt` is stored but never shown) and can't be edited or deleted. A journal without dates doesn't feel like a journal. | Medium | Past entries |
| J6 | **"Check this line" is confusing.** For a draft, the picker sits in the bottom section; for an open entry, the picker is inside the entry but the brief appears in that separate section further down. Draft notes are tied to the sentence string, so editing the draft orphans them. | Medium | layout and state |
| J7 | **A pasted prompt overrides the suggestion forever.** There's no "back to suggested" and no "new prompt". `use` words from the prompt JSON are parsed and then thrown away; they could be highlighted in the word bank. | Low | `replacePrompt` |
| J8 | **What the learner writes leaves no trace.** A corrected journal line can't be stashed or practised, and the journal adds nothing to Progress. This is the app's best output feature, and it feeds back into nothing. | High (gap) | gap |
| J9 | No "say it": the learner can't hear their sentence through TTS, or speak it through `MicListen`, which already exists. | Medium (gap) | gap |

---

## 6. Stash

**What works:** the bare-word nudge to add an example ("unlocks Build It"); the dictionary lookup; the source tracking in the data (`source`, `sourceId`).

| # | Issue | Severity | Where |
|---|---|---|---|
| S1 | **The page is still a wall:** Stash it (5 fields) → Grow the journey → JourneyCoach (4 briefs) → Bring a pack → Look-up → Library. Your own phrases, the thing the page is named after, come **last**. `/lessons/new` (MoreLessonsPage) now exists, so move the coach briefs there and put the Library first. | **High** | `StashPage.tsx` |
| S2 | **Practice always takes the 3 most recently added items.** Older stash items are never practised from this page, and the learner can't pick. It should take FSRS-due items first, with an option to choose. | **High** | `startStashSession` default pool, `MAX_STASH_PRACTICE = 3` |
| S3 | **Lookup "Stash" has no duplicate check and no feedback.** Tapping twice adds two copies, silently. Lyrics already checks duplicates (`lineAlreadyKept`); reuse it. | Medium (bug) | `StashPage.tsx` look-up, `addStash` |
| S4 | **The manual form's placeholders look pre-filled** (the seed sentence, its gloss and its reading). Walkthrough flagged this; still open. Use neutral hints ("e.g. a phrase you heard"). | Medium | `StashSheet` |
| S5 | **Errors are swallowed.** `addStash` throws on a DB failure, but `StashSheet.onSave` doesn't await it, and the success flash shows anyway. | Low (bug) | `StashPage.tsx` onSave |
| S6 | **The Library has no state:** no "new / learning / known" status, no due marker, no source ("from Lyrics · 朝"), no search, no edit or delete. The learner can't tell what's working. | High | Library list |
| S7 | The guide bubble ("Home still leads with Continue. This is your side pocket…") is written to the developer's mental model, not the learner's. | Low | copy |
| S8 | "Helps me…" (abilityTag) is free text that nothing uses visibly; drop it from the form or turn it into a picker. | Low | `StashSheet` |

---

## 7. Priorities

| # | Change | Fixes | Impact | Effort |
|---|---|---|---|---|
| 1 | ✅ Fix the lyric bugs: line meaning, sample overwriting lines, chorus keys | LY1, LY2, LY8 | High | S |
| 2 | ✅ Fix the Listen bugs: error colour, hidden confirmation, cap copy, play ≠ listened | LI1–4 | Med | S |
| 3 | Stash Library first, coach briefs moved to `/lessons/new`, due-first practice, status per item | S1, S2, S6 | High | M |
| 4 | Delete/edit for posts, stash items, entries; remove the dead end after 3 listen posts | X5, LI7 | High | M |
| 5 | ✅ Journal word bank above the editor as tap-to-insert chips, date on entries, CTA when locked | J1, J3, J5 (dates only; edit/delete still open) | High | S |
| 6 | Shared `CoachExchange` component plus toast feedback | X2, X3 | Med | M |
| 7 | Shared Read-along view (line gloss + TTS) for Listen and Lyrics, with a listening check | X1, LY5, LI-gap | High | M–L |
| 8 | Listens follow the current unit, not `talk-today` | LI6 | Med | S |
| 9 | Journal → stash a corrected line, and say it aloud | J8, J9 | Med | M |
| 10 | A Library home in the nav (Practice tab or a 5th tab) | X6, LI8 | Med | S |

Items 1, 2 and 5 are mostly bug fixes and can ship this week. Item 3 is what makes the Stash usable past ~5 phrases. Item 7 is what turns Listen and Lyrics from vocabulary mining into actual comprehensible input, which is the research case for having them at all.
