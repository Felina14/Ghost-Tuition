# Bugfix Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Felina's first real run of the built apps (Mon 30 Nov 2026, 12:22 IST) found four problems. I read the code for each and confirmed the root causes below. For bug 1 I also ran the real registry over all four `apps/*/lesson.json` files: abacus fails with 28 `Unknown field "demo"` errors, and `sign`, `ghostwriter` and `braille` load.

The fixes are generic and live in `/skeleton`, with no app names or ids in it (skeleton-boundary.md). The apps only change their `lesson.json`, checker or theme files. Judging stays deterministic code (correctness.md). The voice coach only phrases text, and a lost hand is never a mistake.

Scope of this spec:

1. **(Blocker)** Phantom Abacus is listed under "Apps that could not be loaded". The manifest parser rejects `items[n].demo`. A regression test must stop an unloadable lesson from ever shipping again.
2. Bones Sign pauses with "I can't see you" when a hand the sign does not need drops. The overlay is also large and covers the learner.
3. "Nobody is teaching": the "Bones shows you" panel is blank and the voice-off instruction is only small caption text.
4. Home page cards say the disclaimer twice and are very tall.

Out of scope: recording the Sign videos (needs a person who signs), new signs, left-handed signers, changes to tracking or hand-hold logic itself, voice relay deployment, anything on AWS.

Anything that needs a real camera or a person to verify is marked **(needs human)**.

## Bug Analysis

### Current Behavior (Defect)

**Bug 1: Phantom Abacus does not load**

1.1 WHEN the home page builds the registry from `apps/abacus/lesson.json` THEN `parseItem` reports `items[0..27].demo: Unknown field "demo"` (`ITEM_KEYS` in `skeleton/manifest/parse.ts` has no `demo`) and the home page lists abacus under "Apps that could not be loaded".

1.2 WHEN `demo` is accepted, the next check would still reject every abacus item: an app that declares `hands` and gives an item neither `recording`, `recordings` nor `steps` gets `Item "…" has no recording, and this App declares a landmarker, so it needs a demonstration`. That check never ran before, because `parseItem` returns early on the unknown field. The skeleton has no way to say "this item is demonstrated by generated content, not a recording" (the "S5" item in `apps/abacus/README.md`).

1.3 WHEN `printManifest` prints a manifest that has item `demo` text THEN the text is dropped, because the printer has no `demo` field, so parse and print are not inverse for this field.

1.4 WHEN the test suite runs THEN nothing loads every real `apps/*/lesson.json` through the registry as the home page does. `tests/abacus-manifest.test.ts` hides the problem on purpose: it filters `demo` and `recording` errors as `PENDING`, deletes `demo` before parsing, and keeps `it.todo('parses as it is …')`. So a lesson that fails to load can ship with all tests green.

**Bug 2: Bones Sign pauses when a hand drops**

1.5 WHEN an app sets `requiredHands` THEN it is one list for the whole manifest, and `requiredParts(...)` in `skeleton/shell/shell.ts` computes the Required_Parts once, when the app is launched. The gate never learns which hands the current item needs. Sign's manifest sets `requiredHands: ["right"]` for every item, so a right-hand drop pauses even a sign that is not being made. Nothing says that a two-handed sign needs both hands.

1.6 WHEN a Required_Part has not been detected for more than `LOSS_DEBOUNCE_WINDOW_MS` (300 ms) THEN `gateStep` enters Paused, announces `Paused: come back into view` and resets the attempt. The tracker keeps a dropped hand for `HAND_HOLD_MS` (250 ms) and counts it as detected, so the hold works, but the part it applies to is always the manifest-wide one.

1.7 WHEN the gate pauses for tracking loss THEN `pausedOverlay` shows a modal dialog with a dimmed backdrop, a centred card, a Ghost, a title, a sentence and a disabled Resume button. It takes focus and traps Tab. It covers the "You" panel, so the learner cannot see their own skeleton while they try to bring the hand back.

**Bug 3: Nobody is teaching**

1.8 WHEN an item has no recording (for example every Sign item, whose `recordings` list is empty and whose `apps/sign/recordings` folder is empty) THEN `loadPlayer` in `skeleton/shell/lessonScreen.ts` creates no Player. The "Bones shows you" panel contains only an empty canvas and the item line, and nothing says why.

1.9 WHEN the voice relay is not running (`client.mode()` is not `Voice`) THEN the coach shows the text-only caption of the voice event, which is small text in the transcript. The speech bubble is a thin strip in the bottom bar. The learner is not told clearly what to do, and the item's own wording (its prompt or demo steps) is not what the bubble shows.

1.10 WHEN the lesson is Abacus, Ghost Writer or Braille THEN nothing guarantees they demonstrate without a recording. Abacus keeps its `demo` steps as plain strings that nothing reads. Ghost Writer has stroke guides, but they are drawn only on the writing area (the "You" side). Braille has an item `illustration` but no animation. There is no test that an item with zero recordings gets a non-empty demonstration.

**Bug 4: Home page cards**

1.11 WHEN the home page renders an app card THEN the disclaimer appears twice. It is inside `description` for all four apps (for example "…A practice companion, not a replacement for a teacher."), and it is again the first entry of `lessonNotes` for Sign and Braille. `appCard` renders every `lessonNotes` entry on the card. Sign's description also adds "It checks single signs only." and a second sentence of notes.

1.12 WHEN the card renders THEN `description`, `audience` and each note each take a line or more, so cards are very tall. Long audiences such as "Volunteers, families and Deaf learners without a sign school nearby." wrap to two lines or more on a card.

### Expected Behavior (Correct)

**Bug 1**

2.1 WHEN an item has a `demo` field THEN the manifest parser SHALL accept it as a non-empty list of non-empty strings (each within the existing text-length limit for notes), keep it on the parsed `Item` as `demo`, and report a bad value (not a list, empty list, blank or non-string entry) at `items[n].demo[i]` with a plain message. The field is generic ("steps that describe how to do this item") and names no app.

2.2 WHEN an item has `demo` THEN it SHALL count as a demonstration for the "needs a demonstration" check, as `steps` already does, so an app that declares `hands` and has no recordings still loads. An item with none of `recording`, `recordings`, `steps` or `demo` in an app that declares a landmarker SHALL still be an error.

2.3 WHEN `printManifest` prints an item with `demo` THEN it SHALL print it in a fixed position, and `parseManifest(printManifest(m))` SHALL equal `m` for any manifest that has `demo`.

2.4 WHEN the suite runs THEN a regression test in the host `tests/` folder SHALL load every real `apps/*/lesson.json` through the same function the home page uses (`discoverRegistry`, which calls `buildRegistry` with the build-time bundled manifests and recordings), and SHALL assert `registry.failures` is empty and every `apps/*` folder that has a `lesson.json` appears in `registry.apps`. The failure message SHALL list each app id, path and error path with message. The test SHALL discover apps from the folders on disk, not from a fixed list, so a new app is covered without editing the test.

2.5 WHEN the abacus `PENDING` workaround and `it.todo` exist in `tests/abacus-manifest.test.ts` THEN they SHALL be removed. The abacus manifest SHALL parse as it is, and the existing round-trip checks SHALL run on the file unchanged.

2.6 WHEN the fix is complete THEN all four apps (abacus, sign, ghostwriter, braille) SHALL load with no registry failures, and the abacus README "S5" row SHALL be updated to say the skeleton supports it.

**Bug 2**

2.7 WHEN an item sets `requiredHands` (a list of `"left"` and `"right"`) THEN it SHALL override the manifest `requiredHands` for that item. An item without it uses the manifest default. The parser SHALL validate it like the manifest field (only `left`/`right`, and only when the app declares `hands`), and the printer SHALL round-trip it. For Sign, a one-handed sign lists only the dominant hand (`["right"]`) and a two-handed sign lists both. The two-handed set SHALL follow each item's `target.hands` (`one` or `two`) in `apps/sign/lesson.json`, and a test SHALL check that the two agree for every item.

2.8 WHEN the current item changes (and when the lesson starts) THEN the skeleton SHALL give the gate the Required_Parts for that item: the shoulders or head the app declares, plus the hands the item needs. `gateStep` SHALL accept this as a new input and apply it without leaving Active or Paused by itself. A held hand SHALL still count as detected for 250 ms (`HAND_HOLD_MS`, unchanged).

2.9 WHEN a hand the current item does not require is lost, however long, THEN the system SHALL NOT pause, SHALL NOT show the pause banner or a "lost" message, and SHALL NOT count it as a mistake. WHEN a required part is lost for more than `LOSS_DEBOUNCE_WINDOW_MS` after the hand-hold window THEN the system SHALL pause as before, and the pause message SHALL name only required parts.

2.10 WHEN the gate pauses for tracking loss THEN the pause SHALL be a compact, non-modal banner at the bottom edge of the "You" panel (above the bottom bar, not centred), at most about one fifth of the stage height, with no dimmed backdrop and no focus trap. It SHALL contain the small Ghost or Bones icon, a short title ("I can't see you") and one line naming the lost required part ("Hold your right hand up"). It SHALL be `role="status"` with `aria-live="polite"` and SHALL NOT take focus or hide the learner's skeleton or camera image. Esc, Tab and the Pause and other top-bar controls SHALL keep working. A pause SHALL still say "nothing counts while I can't see you", use no `--danger` colour, and use no pulse under reduced motion.

2.11 WHEN the learner pauses by hand (the Pause control) THEN the existing modal "Paused" card, with its focus handling, Esc to resume and Resume button, SHALL stay as it is. WHEN tracking returns THEN the banner SHALL close by itself after the existing `RESUME_HOLD_DURATION_MS`.

**Bug 3**

2.12 WHEN an item has no demonstration of any kind (no recording that loaded, no `demo`, no `steps` guide, no `illustration`, and no generated demonstration from 2.15) THEN the "Bones shows you" panel SHALL show the coach character (Bones or the Ghost, from the skin) with a friendly placeholder and not an empty canvas. The default text SHALL be generic and use the coach's display name: "`<Coach>` hasn't learned this one yet - record it in Author Mode". An app MAY supply its own wording in the manifest (a new optional `noDemoText`). Sign supplies "Bones hasn't learned this sign yet - record it in Author Mode". The placeholder SHALL be readable text (not only a drawing), shown in the panel and reachable by screen readers, and it SHALL be removed as soon as a demonstration exists. It is a notice, not a mistake.

2.13 WHEN voice is unavailable (the voice mode is not `Voice`, the relay is down, or voice is switched off) THEN the instruction for the current item SHALL appear prominently as a speech bubble from the Bones character: a bubble that is larger than body text (at least about 1.25 times the body size and in the display font), placed in the "Bones shows you" panel under the character, with the tail pointing at it. It SHALL stay visible while voice is unavailable and update on each item and step. The existing bottom speech bubble SHALL stay and carry the same active prompt.

2.14 WHEN the bubble text is chosen THEN it SHALL come from deterministic data and never from the language model: the first of the app's `promptFor` line for the step, the item's `prompt`, the item's `demo` steps (current step), then the generic "`<Coach>` says: copy me, `<item label>`". Every spoken prompt still has its caption (accessibility.md).

2.15 WHEN an app can generate its demonstration from lesson data THEN the skeleton SHALL show it in the "Bones shows you" panel with no recording needed, through one generic optional hook in the app registration (`demonstrate(item)`). It returns an ordered list of steps, each with a caption and optionally one visual that the skeleton already draws: a counter-board state (Abacus beads), a stroke guide (Ghost Writer letters) or a pad dot pattern (Braille dots). The skeleton SHALL play the steps in order with the step caption in the bubble, with replay and step controls using the existing demonstration controls, and a static final frame under `prefers-reduced-motion`. The hook SHALL be pure and SHALL NOT decide whether anything is correct.

2.16 WHEN an item has zero recordings THEN: Abacus SHALL show an animated bead board for its `demo` steps and `target`; Ghost Writer SHALL animate the stroke guide of the item in the demo panel (the same strokes the checker uses); Braille SHALL show the dot pattern for the item's character as the pad dots, with the dot numbers named in text. Each app SHALL ship a test that every item in its own `lesson.json` produces a non-empty demonstration with an empty recordings list, and a skeleton test SHALL check that an item with a recording still plays it and that an item with neither shows the 2.12 placeholder.

**Bug 4**

2.17 WHEN a card renders THEN the practice-companion disclaimer SHALL appear exactly once on it, as one short sentence: "A practice companion, not a replacement for teachers." (Sign: "…for Deaf teachers."). It SHALL come from one place, the manifest `lessonNotes`' first entry or an equivalent `disclaimer` field, and not also from `description`. A test over the four real manifests SHALL check that each card's text contains the disclaimer once and the home page also keeps its single page-level notice (theme.md).

2.18 WHEN a card renders THEN `audience` SHALL be one line (shortened in the manifest to about 40 characters, with CSS single-line truncation as a safety net that keeps the full text in the accessible name), `description` SHALL be at most two lines, and only the disclaimer line SHALL show from `lessonNotes` on the card (the other notes stay in the lesson screen). Card padding and gaps SHALL use the spacing tokens, so a card is about half its current height. Layout 4 / 2 / 1 columns, 320 px without horizontal overflow, the 44 px hit area and the focus ring SHALL stay.

2.19 WHEN the home page lists apps THEN Phantom Abacus SHALL stay the first (featured) card.

2.20 WHEN Bones Sign's card shows its disclaimer THEN it SHALL still say it is a practice companion, not a replacement for Deaf teachers, and that it checks single signs only (sign-accuracy.md), in the one disclaimer line.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a manifest has none of the new fields (`demo`, item `requiredHands`, `noDemoText`, `disclaimer`) THEN it SHALL CONTINUE TO parse and print exactly as before, and every other unknown field SHALL CONTINUE TO be an error (`iconn`, `colour`, and so on).

3.2 WHEN a required part is lost THEN the gate SHALL CONTINUE TO pause after `LOSS_DEBOUNCE_WINDOW_MS`, resume after `RESUME_HOLD_DURATION_MS` of good frames, and never count the lost frames as correct or as a mistake (correctness.md). Calibration and resume SHALL CONTINUE TO need real (not held) detections.

3.3 WHEN an app's items have no `requiredHands` THEN its Required_Parts SHALL CONTINUE TO come from the manifest, as now. Pose-only, face and cameraless apps SHALL CONTINUE TO behave as before.

3.4 WHEN the hand-hold and hand-overlap logic from the `hand-overlap-tracking` spec runs THEN `HAND_HOLD_MS`, label resolution, overlap flags and occlusion-aware judging SHALL CONTINUE TO be unchanged.

3.5 WHEN an item has recordings THEN the Player, its controls, speeds and "Show another signer" picker SHALL CONTINUE TO work as before, and a recording SHALL CONTINUE TO take priority over a generated demonstration for the same item.

3.6 WHEN voice is available THEN the relay captions and audio SHALL CONTINUE TO work as before and the prominent bubble SHALL CONTINUE TO show the same text the learner hears. The language model SHALL CONTINUE TO only phrase text from structured events.

3.7 WHEN the learner uses the keyboard THEN every control SHALL CONTINUE TO be reachable with visible focus. The manual pause dialog, the "Make your own lesson" card, Author Mode and the styleguide route SHALL CONTINUE TO work, and the styleguide SHALL show the compact banner as well as the card.

3.8 WHEN Bones Sign is described anywhere THEN it SHALL CONTINUE TO say it is a practice companion, not a replacement for Deaf teachers, and that it checks single isolated signs only. Signs without a citation and a reference recording SHALL CONTINUE TO be unshippable (sign-accuracy.md). Placeholder text SHALL NOT imply a sign is ready.

3.9 WHEN the skeleton changes THEN the skeleton-boundary rules SHALL CONTINUE TO hold: no app names or ids in `/skeleton`, apps only use the public `skeleton/index.ts`, no `any` in public API types, and `scripts/check-boundaries.mjs` still passes.

3.10 The visual rules in theme.md SHALL CONTINUE TO hold for everything else: dark background, mint learner accent, token-only colours, AA contrast, 48 px pill buttons, no flashes faster than 3 per second, and reduced-motion replacements. The "Paused state" section of theme.md SHALL be updated to describe the compact banner for tracking loss (see Decisions).

## Root Cause

1. **Bug 1.** The parser's item schema (`ITEM_KEYS`) was written before the Abacus design added `demo`. The Abacus spec listed it as "Skeleton addition S5" but nobody built it. Since an unknown field makes `parseItem` return undefined, the "needs a demonstration" rule for landmarker apps never ran, so it hides a second failure behind the first. The existing abacus test filters those very errors out (`PENDING`, `it.todo`), so the test suite was green while the home page failed. No test goes through `discoverRegistry`/`buildRegistry` with the real files.
2. **Bug 2.** Required_Parts are an app-level constant computed once in `shell.ts` from `manifest.requiredHands`, passed to the gate on `launch`. The data model has no per-item hands. Sign sets one hand for all 12 signs. Two-handed signs would have no way to ask for the second hand. A learner who rests a hand, or whose hand leaves the frame for a moment, is paused as soon as the hold (250 ms) plus the debounce (300 ms) pass. The overlay was designed as a full-screen modal dialog (theme.md "Paused state"), which is right for a manual pause but too big for a short tracking glitch.
3. **Bug 3.** The demonstration is only a recording Player. The skeleton has no "generated demonstration" path, and no placeholder when the Player does not exist. Ghost Writer's stroke guide and Braille's illustration are drawn in other places (the writing area and the item picture) and are not the demonstration. Abacus `demo` strings are not read by anything. In text-only mode the coach emits a plain caption from the voice event, shown in the transcript and the small bottom bubble, with no item-specific instruction.
4. **Bug 4.** Each app wrote its disclaimer into `description`, and the card also renders every `lessonNotes` entry, whose first note repeats it. The card has no length limits on audience or description and no compact spacing, so text wraps.

## Decisions made without the user

- **Item-level hands field name.** I used `requiredHands` on the item, the same name and meaning as the manifest field, because it is the simplest thing to learn. The item value replaces the manifest value for that item.
- **`demo` is a list of strings on the item** (as `apps/abacus/lesson.json` already has it), not a new object. I chose not to change the abacus file's shape.
- **Dominant hand is the right hand** for Sign. Left-handed signers, and mirrored left-hand signing, are out of scope and need a signer's advice.
- **Hands are required from the moment an item is shown**, not only during the attempt window. This is the simplest rule. Risk: a learner who rests both hands between signs can still be paused for a required hand (a one-handed sign still needs the dominant hand). If the first re-run shows this, the next step is to require hands only after the learner raises them once per item. **(needs human)** to check with a real camera.
- **Compact banner only for tracking loss.** A manual Pause keeps the big modal card, because the learner asked for it and nothing needs to stay visible. This replaces the "Paused state" section of theme.md for tracking loss only. I recorded the change in 3.10 and will update that steering section in the same task, since the steering file otherwise contradicts the fix.
- **Banner position:** bottom edge of the "You" panel, above the bottom bar. A top corner was the alternative, but the camera image and the learner's head are usually there.
- **Placeholder wording:** the user's wording is kept, with the app name replaced by the coach's display name by default, and an app override field `noDemoText`. Sign uses "sign" in its override only.
- **Generated demonstration hook name and shape** (`demonstrate(item)` returning steps with a caption and one optional visual) are my choice and may be refined in the design.
- **Braille demonstration** shows dots on the on-screen pad with the dot numbers in text, not a tactile or audio-only demo. Voice guidance of hand position stays as it is.
- **Disclaimer wording and location.** One short sentence per card, taken from `lessonNotes[0]` (no new field), with the sentence removed from `description` in the four manifests. If the design finds `lessonNotes[0]` too fragile, a `disclaimer` field is the fallback.
- **Card limits:** audience about 40 characters and description two lines. These are starting values to tune visually, **(needs human)**.
- **Regression test location:** host `tests/` (the parser is a skeleton internal), using the same `discoverRegistry` the home page calls, with apps found from the folders on disk.
- **Sign recordings are not created here.** They need a person who signs and an authoritative dictionary, so Sign shows the placeholder until they are recorded.
- **No AWS or git work.** Nothing here deploys anything, creates AWS resources, or touches credentials.
