# Handoff: Spelling Practice — Daily Session

## Overview
A calm daily spelling practice web app. Each day the user does 10 words: each word is read aloud in a sentence, the user types it, and misses get a second try, a highlighted correction, and one correct copy. No scores, streaks or charts. It runs on phone and computer with no accounts, and progress is stored on the device. Product rules come from `plan.md` (included).

The chosen design is **direction 3c, "Bare and spoken"**: audio first, no sentence text on screen, one large replay button, and the keyboard's return key checks the word.

## About the Design Files
The files in this bundle are **design references created in HTML**. They show the intended look and behavior and are not production code to copy. Recreate them in the target codebase's environment using its patterns. If there is no codebase yet, a small client-only web app works well, for example Vite + React or Svelte, deployed as static files. All design values are inline styles in the reference file.

- `Daily Session.dc.html`: the design source. Open it in a browser. **Build from sections 5a (phone) and 5b (web) at the top only.** Sections further down (4a, 3a–3c, 2a, 1a) are earlier explorations and are not part of the build.
- `Spelling Daily Session.html`: a single-file offline copy of the same page.
- `plan.md`: the product plan.

## Fidelity
**High-fidelity.** Colors, type, spacing and copy are final. Recreate them closely. The phone frame, status bar, browser chrome and on-screen keyboard are presentation only; use the real OS keyboard and browser.

## Layout model
- One responsive app with a narrow layout for phones (designed at 390×844) and a wide one for computers (designed at a 1280×800 viewport). Content is centered horizontally and vertically in both.
- Phone: the progress bar sits at the top, content is centered in the space above the keyboard, and a primary button sits at the bottom (padding `0 24px 44px`) on screens without a keyboard.
- Web: same structure. The progress bar is 480px wide and centered, 28px from the top. "Close" is absolutely positioned 40px from the right. Keyboard-shortcut hints replace the on-screen keyboard.
- Leave room for the visual viewport when the phone keyboard is open (use `visualViewport` or `100dvh`) so the typed word stays visible above it.

## Screens (5a phone / 5b web)

### 01 Reminder
A system notification (Web Push / Notification API) sent at the time the user chose.
- App name "Spelling" · title **"Today's words are ready"** · body **"Ten words, a few minutes."**
- Tapping it opens the app on the Today screen.

### 02 Today
- Date (e.g. "Monday, November 23"): 15px/500, muted (16px on web).
- Heading **"Ten words for today."**: 40px/500, line-height 1.1, letter-spacing -0.01em (56px on web).
- Body **"Each word is read aloud. Type what you hear. Spellcheck and suggestions are off."**: 17px/400, line-height 1.5, muted, max-width 300px (19px, max-width 460px on web).
- Above the button: "Turn your sound on, or use headphones." at 15px, muted.
- Primary button **"Begin"**: full width on phone, 200px on web, 54px tall, radius 14. On web the hint reads "Enter to begin · Turn your sound on".

### 03 Listening (word playing)
- Progress bar: 10 segments, 3px tall, gap 4px, radius 2. Segments up to and including the current word are ink (`#22211E`); the rest are `#D5D2CA`. This shows position only, not results.
- "Close" on the right of the progress bar: 15px/500, muted.
- Replay button: a 104px circle in ink (120px on web) with a right-pointing triangle in the background color. While audio plays it gets a ring (`box-shadow: 0 0 0 10px #E3E0D8`) and the label below reads **"Playing…"**: 15px/500, muted, 6px gap.
- Input: centered, no border or underline, 40px/400 Instrument Sans with letter-spacing 0.01em (52px on web), 44px below the label (56px on web). Use a 2px ink caret.
- Phone: the keyboard opens automatically. Its return key reads "check" (`enterkeyhint="done"`, or a custom label where supported) and is styled dark.
- Web: the field is focused on load. The hint below reads "Enter to check · Shift + Enter to hear again".

### 04 Right
- Shown when the answer is correct, with the keyboard dismissed.
- **"Right."**: 16px/500, color `#3F7A53`.
- The word: 52px/500 (72px on web).
- If the word has a US/UK variant, show **"also spelled color"** at 16px, muted.
- Primary button **"Next word"** (Enter on web).

### 05 First try
- Same as 03, after playback. The button label reads **"Hear again"** and the field shows the typed text.

### 06 One more try (first miss)
- **"Not quite. One more try."**: 16px/500, color `#B0493A`.
- The previous attempt below it: 18px, `#8A857C`, line-through in `#B8B1A4`.
- The field clears and keeps focus. The replay button is still available.

### 07 The spelling (second miss)
- The correct word: 48px/500 (68px on web). Letters that differ from the attempt are highlighted with color `#B0493A`, background `#F1DCD4`, radius 5, padding 0 2px.
- **"you wrote …"**: 16px, muted. The attempt's wrong or missing letters are shown in `#B0493A` and underlined, offset 3px.
- An empty field below, then **"type it once"** at 15px, muted. Moving on requires an exact match.

### 08 Copied
- The word: 52px/500, then **"This word will come back in a later session."** at 16px, muted. Primary button **"Next word"**.

### 09 Done for today
- **"Done for today."**: 40px/500 (56px on web), then **"Tomorrow at 8:00 AM."** at 17px, muted.
- At the bottom, a **"Change reminder"** link: 15px/500, underlined with a 3px offset. It opens a time picker.
- Nothing else. Don't show results, counts or a word list.

## Interactions & Behavior
- **Audio:** on entering a word, auto-play "<word>. <sentence>." The replay button plays it again (Shift+Enter on web). Browsers block auto-play until the user has interacted with the page; the "Begin" tap satisfies that. Use the Web Speech API (`speechSynthesis`) or pre-recorded audio. The voice accent is still undecided (see plan.md).
- **Input:** set `autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false"` and use `inputmode="text"`. Trim the answer and compare it case-insensitively.
- **Check flow:**
  - If the answer matches the word or an accepted variant (US/UK), go to Right.
  - On the first miss, go to One more try.
  - On the second miss, go to The spelling. The user must then type the word exactly once, which leads to Copied. The word is added to, or kept in, the review list.
- **Highlighting the differences:** run a character-level diff (Levenshtein alignment) between the attempt and the correct word. Mark inserted, substituted and missing characters in both strings.
- **Close:** ends the session early. Keep it quiet: no warning that progress will be lost. Today's remaining words stay available.
- **Transitions:** keep them minimal. A 150–200ms opacity cross-fade between words is fine. No confetti, sounds or celebration.

## State Management (all on the device, in localStorage or IndexedDB)
- `level`: a number that is adjusted after each session, up when the user does well and down when they struggle.
- `reviewWords`: `{ word, correctCount }`. A word is removed after it has been spelled correctly a few times (for example 3) in later sessions.
- `reminderTime`: for example "08:00". Requires notification permission and a Push or periodic mechanism. Note that iOS needs the app added to the home screen as a PWA before web push works.
- `today`: `{ date, words[10], index, attempt (0|1|2), completed }`. Restore it if the app is reopened mid-session.
- Word list data: `{ word, variants[], sentence, difficulty }`.
- There is no stats UI. Level and review data are used only to choose words.

## Design Tokens
- Background `#F3F2EE` · ink `#22211E` · muted text `#6E6A62` · faded text `#8A857C`
- Correct `#3F7A53` · correction red `#B0493A` · highlight tint `#F1DCD4`
- Progress (remaining segments) `#D5D2CA` · playing ring `#E3E0D8` · disabled button bg `#E3E0D8`, text `#86827A`
- Primary button: bg `#22211E`, text `#F6F3EC`, height 54, radius 14, 17px/500
- Font: **Instrument Sans** (Google Fonts) at 400/500/600, used for everything
- Type scale (phone / web): 40–52 / 56–72 (display), 40 / 52 (input), 17 / 19 (body), 15–16 (meta)
- Spacing: side padding 24px (phone), bottom 44px; gaps 8 / 12 / 14 / 44px
- Radius: 14 (buttons), 2 (progress segments), 5 (highlights)

## Assets
None. The replay icon is a CSS circle with a triangle; an icon library's play glyph can replace it.

## Files
- `Daily Session.dc.html`: the design source (sections 5a and 5b)
- `Spelling Daily Session.html`: the offline single-file version
- `plan.md`: the product plan
