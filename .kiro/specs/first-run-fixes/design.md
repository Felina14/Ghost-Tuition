# Bugfix Design: First-run fixes

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

Felina's first real run found four problems. All four fixes are generic and live in `/skeleton`, or in an app's own `lesson.json`, checker or registration. No app names or ids go into `/skeleton` (skeleton-boundary.md). The code was read to find each root cause below. The only runtime check was the real registry over the four lesson files: abacus fails with 28 `Unknown field "demo"` errors and the other three load.

1. **Manifest** (blocker). Accept item `demo`, count it as a demonstration, print it, add item `requiredHands` and a root `noDemoText`. Add a test that loads every real `apps/*/lesson.json` through `discoverRegistry`, as the home page does.
2. **Per-item required hands and a compact pause banner.** The gate learns the Required_Parts of the current item. A hand the item does not need can never pause. A tracking-loss pause becomes a small, non-modal banner at the bottom edge of the "You" panel.
3. **Always something to learn from.** A generic demonstration model: recording, else a generated demonstration (from lesson data, or from an app hook), else a placeholder with the coach character. When voice is unavailable, the item's instruction is shown as a large speech bubble under the coach character in the "Bones shows you" panel.
4. **Compact home cards.** The disclaimer once per card, one-line audience, short description, no extra notes on the card.

Correctness rules kept: judging stays deterministic code. The generated demonstration, the banner and the bubble are output only and never decide whether anything is correct. A lost hand is never a mistake (correctness.md). The language model only phrases text from structured events; the bubble text comes from lesson data, never from the model.

## Glossary

- **Demonstration**: what the "Bones shows you" panel shows for the current item. One of: `recording` (the Player), `generated` (steps built from lesson data), `placeholder` (coach plus text).
- **Demo step**: `{ caption, visual? }`. The caption is plain text. The optional visual is one thing the skeleton already knows how to draw: a counter board state, stroke guide strokes, a six-dot cell, or an illustration.
- **Instruction text**: the deterministic sentence that tells the learner what to do for the current item or step. It is the text shown in the prominent bubble.
- **Item hands**: the hands the current item needs. `item.requiredHands`, else `manifest.requiredHands`, else both.
- **Required_Parts for an item**: `requiredParts(landmarkers, itemHands, mode, penHand)`, as today but with the item's hands.
- **Banner**: the compact, non-modal tracking-loss notice. Not a dialog.

## Bug Details

### Bug 1: Phantom Abacus does not load

Root causes, in order of discovery:

- `skeleton/manifest/parse.ts`, `ITEM_KEYS`: no `demo`. `parseItem` calls `unknownKeys`, adds an error per item and returns `undefined`.
- `skeleton/manifest/parse.ts`, `parseManifest` step 4: the "no recording and the app declares a landmarker" error needs `item.steps === undefined`. It would fire next for all 28 abacus items (hidden today because `parseItem` returned early, so `items` is empty).
- `skeleton/manifest/print.ts`, `item()`: no `demo`, so print would drop it.
- `tests/abacus-manifest.test.ts`: `PENDING` filter, `delete it['demo']`, and `it.todo('parses as it is …')` hide the failure. No test calls `discoverRegistry` or `buildRegistry` with the real files. `skeleton/shell/registry.test.ts` and `shell.test.ts` use fake manifests.

The other three apps were checked with the real parser through `buildRegistry`: no errors. The regression test (P-F1) is what keeps it so.

### Bug 2: Sign pauses when a hand drops

- `skeleton/shell/shell.ts` (`startCamera`): `requiredParts(m.landmarkers, m.requiredHands, …)` is computed once from the manifest and passed to `createTracker`. `createTracker` (`skeleton/tracker/tracker.ts`) computes it again, keeps it in a `const required`, gives it to `createFrameLoop` (so `convert` → `frameConfidence(parts, required)`) and to the gate on `launch`. So there are three places that hold a fixed list.
- `skeleton/gate/gate.ts`, `gateStep` `Active`: `isGoodFrame(state.required, …)` then `LOSS_DEBOUNCE_WINDOW_MS`. This is right for the parts it is given. The defect is the list: `apps/sign/lesson.json` sets `requiredHands: ["right"]` for all 12 signs (all are `target.hands: "one"`), and the data model has no per-item hands, so a two-handed sign could not ask for both.
- `skeleton/ui/components/overlay.ts`, `pausedOverlay`: always builds the modal dialog (backdrop, centred card of up to 480 px, Ghost, `aria-modal`, focus trap, disabled Resume). `skeleton/shell/lessonScreen.ts` opens it for `'tracking'` too (`overlay.open('tracking')`, around the `realPaused` check).
- The tracker already holds a dropped hand for `HAND_HOLD_MS` (`skeleton/tracker/handHold.ts`) and the gate counts a held part as detected. That part works and is not changed. The pause still arrives at about 550 ms (`HAND_HOLD_MS` + `LOSS_DEBOUNCE_WINDOW_MS`) for a part that really is required.

### Bug 3: Nobody is teaching

- `skeleton/shell/lessonScreen.ts`, `loadPlayer`: builds a Player only when `demonstrationPaths(item).length > 0` and a take loads. Otherwise `player` is `null`, the demo canvas stays empty and `renderLessonControls` shows nothing (its "could not be loaded" note only fires for an item that has a recording).
- Other drawings exist but are not demonstrations: the stroke guide is drawn over the writing area on the "You" side (`guideView`), the item `illustration` is drawn below the demo canvas (`renderIllustration`), and the counter board is drawn on the "You" side (`renderBoard`) from the Interpreter's committed state. Abacus `demo` strings are read by nothing.
- `skeleton/voice/coach.ts`, `emit`: with no relay (`modeState.mode !== 'Voice'`) the coach shows `captionFor(event)` only. `lessonStartEvent` carries the item label, not the item's own wording. The only places it shows are the caption transcript and the bottom bubble (`speechBubble`, a one-line strip at the base).

### Bug 4: Home cards

- `apps/*/lesson.json` `description` contains the disclaimer in all four apps. Sign and Braille repeat it in `lessonNotes[0]`.
- `skeleton/ui/components/card.ts`, `appCard`: renders `description`, `audience` and every `notes` entry (from `lessonNotes`, passed in `skeleton/shell/home.ts`).
- `skeleton/ui/components.css` `.bones-card`: `align-items: flex-start`, `height: 100%`, `padding: var(--bones-space-4)`, no clamp on any line.
- Real lengths today: description 129 to 203 characters, audience 39 to 68, `lessonNotes` 0 to 2.

### Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT:  X = a run of the home page, a lesson screen and a camera session
  OUTPUT: boolean

  RETURN (X loads a lesson.json whose item has `demo`)                                   // 1.1 - 1.3
      OR (X has a required-part set that is manifest-wide while an item needs other hands) // 1.5
      OR (X pauses for tracking loss and shows a centred modal)                           // 1.6, 1.7
      OR (X shows an item with no recording and no placeholder or generated demonstration)// 1.8, 1.10
      OR (X has voice unavailable and the instruction is not a prominent bubble)          // 1.9
      OR (X renders a card whose text has the disclaimer twice or a >2-line audience)     // 1.11, 1.12
END FUNCTION
```

### Examples

- Abacus `digit-1` with `demo: ["The abacus is empty", "Push 1 bottom bead up to the beam with your thumb"]`: today an `Unknown field` error. Expected: the item loads, its steps are shown with an animated bead board.
- Sign item "hello" (`hands: "one"`, `requiredHands: ["right"]`), learner's left hand leaves the frame for two seconds: today no pause (left is not required), so this already works. The learner's right hand drops for one second: pauses after about 550 ms, which stays (a required part). What changes is that the pause is a banner and the manifest default is no longer the only source.
- A two-handed item with `requiredHands: ["left","right"]`, left hand lost: pauses, banner says "Hold your left hand up".
- Sign "hello" with no recordings: today an empty panel. Expected: Bones with "Bones hasn't learned this sign yet - record it in Author Mode", and a bubble with the item's instruction when voice is off.
- Ghost Writer item "A" with no recording: expected, the ghost draws the letter's strokes in the demo panel, with the step caption.
- Braille item "a": expected, a six-dot cell with dot 1 on and "Dot 1" named, plus the caption.
- Card for Sign: "A practice companion, not a replacement for Deaf teachers. Checks single signs only." once.

## Expected Behavior (design level)

### Correctness properties

Each is one fast-check property (at least 100 runs, from `tests/setup.ts`) or one example-based test where noted. Constants are imported from `skeleton/constants.ts`, never hard-coded in tests. "Clause" is the bugfix.md clause the test covers.

| ID | Property or test | Clauses |
|---|---|---|
| **P-F1** | *Every real lesson loads (regression, example-based over real files).* In `tests/lessonsLoad.test.ts`: list `apps/*/lesson.json` from disk, call `discoverRegistry()` (the exact function `skeleton/shell/home.ts`'s caller uses), assert `failures` is `[]` and the set of `registry.apps` ids equals the set of folders that have a lesson file. The message prints `appId`, `path`, `errors[].path: message`. The test also checks the registry's first app is the featured one (Phantom Abacus, `featured: true`). A second case calls `buildRegistry` on a copy of the abacus text with one item's `demo` set to `42` and asserts the failure is reported and named (so the test can fail). | 1.1, 1.4, 2.4, 2.5, 2.6, 2.19 |
| **P-F2** | *`demo` round-trips.* For any manifest from the existing arbitrary extended with an optional `demo` (1 to `MAX_DEMO_STEPS` non-blank strings up to `NOTE_MAX_CHARS` characters), item `requiredHands` (non-empty subset of left/right, only when `hands` is declared) and `noDemoText`, `parseManifest(printManifest(m))` equals `m`, and `printManifest` is idempotent. | 1.3, 2.1, 2.3, 2.7 |
| **P-F3** | *Bad `demo` is rejected at the right path.* For any non-list, empty list, list over `MAX_DEMO_STEPS`, or list with a blank, non-string or over-long entry, the parser returns `ok: false` with an error at `items[n].demo` or `items[n].demo[i]`, and never throws. | 2.1 |
| **P-F4** | *`demo` counts as a demonstration, nothing else does by accident.* For any item in an app that declares `hands`: with `demo`, `steps`, `recording` or `recordings` it loads; with none of them the "needs a demonstration" error is reported at `items[n].recording`. | 1.2, 2.2 |
| **P-F5** | *Unknown fields are still errors.* Any key outside the item and root key lists (generated, excluding the new keys) is rejected with `Unknown field`. Existing `cardFields` test stays. | 3.1 |
| **P-F6** | *Item required parts match an independent reference.* For any manifest hands list, item hands list (or none), landmarkers and mode, `requiredPartsForItem` equals a reference written in the test (shoulders for body, head for face, listed hands, default both). An item without its own list equals today's `requiredParts` result. | 2.7, 2.8, 3.3 |
| **P-F7** | *A hand the item does not need never pauses.* For any frame sequence where the required parts are good in every frame and any non-required hand has any status (detected, held, missing for any length, flickering), the gate stays `Active` and no `pause` effect is emitted. | 2.9 |
| **P-F8** | *A required hand lost beyond hold plus debounce pauses; a shorter gap does not.* A required hand missing for a gap `g`: `g < HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS`, as the converter and gate see it with the hold, never reaches `Paused`; `g > HAND_HOLD_MS + LOSS_DEBOUNCE_WINDOW_MS` plus one frame always does. The pause names only required parts. | 2.9, 3.2 |
| **P-F9** | *Changing the required parts is inert.* `gateStep` with `setRequired` returns the same `phase`, `lowSince` and `holdSince` as before when the new list is satisfied by the next frame, emits no effect, and never produces `deliver`, `pause` or `resume` by itself. After a change in `Calibrating` or `Paused`, hold timers restart (no stale hold). An unknown or empty list leaves the gate unchanged. | 2.8 |
| **P-F10** | *Sign hands agree with its targets (example-based over the real file).* For every item in `apps/sign/lesson.json`: `target.hands === 'two'` iff `requiredHands` equals both hands, and `'one'` iff it is exactly the dominant hand. | 2.7 |
| **P-F11** | *The tracking-loss banner is not a dialog.* For a tracking pause: the banner element has `role="status"` and `aria-live="polite"`, has no `aria-modal`, no backdrop element, no `tabindex`, does not move `document.activeElement`, does not contain a focusable element, and its text names only lost required parts and the "nothing counts" line. For a manual pause the dialog is as before (focus trap, Esc, Resume). The tracking pause never uses `--danger` classes. | 2.10, 2.11, 3.7 |
| **P-F12** | *The demonstration model is total and ordered.* For any item (arbitrary recordings, `demo`, `steps` with guides, `illustration`, hook present or not) `demonstrationFor` returns exactly one of `recording`, `generated` (at least one step, every step caption non-blank) or `placeholder` (non-blank text containing the coach name). Order: a recording that loaded wins; else hook steps; else steps derived from item data; else placeholder. An item with a recording is never `placeholder`. | 2.12, 2.15, 3.5 |
| **P-F13** | *Every item of every real app has a demonstration with zero recordings.* For abacus, ghostwriter and braille: for every item of the real `lesson.json`, with its recording lists emptied, `demonstrationFor` returns `generated` with at least one step and a visual in the step list. For sign (no recordings and no demo data yet) it returns `placeholder` with the Sign wording. The abacus, ghostwriter and braille tests live in each app's own `tests/` folder through the public `skeleton/index.ts` API only. | 2.16 |
| **P-F14** | *Generated demonstrations are pure, deterministic and agree with the judging data.* Same item gives deep-equal steps. The last abacus step's board value equals `target.answer` (compared with the value computed in the test from the column counters, independent of `layout`). The Ghost Writer strokes equal the strokes in the item's `steps[].guide`. The Braille cell's lit dots equal an independent 64-pattern reference table in the test, and the caption names those dot numbers. | 2.16, correctness.md |
| **P-F15** | *Instruction text is deterministic and never empty.* For any item and step state, `instructionText` returns the first non-blank of: `promptFor(item, ctx)`, `item.prompt`, the current `demo` step, then the generic "`<Coach>`: copy me, `<label>`". Same input, same text. It never reads a model output. | 2.14 |
| **P-F16** | *The prominent bubble follows voice availability.* For any voice mode (`Voice`, `Text`, relay down, voice toggled off) the demo-panel bubble is visible iff the coach is not speaking by voice, its text equals `instructionText`, its computed size is the bubble token (not body size), and the bottom bubble carries the same text. | 2.13, 3.6 |
| **P-F17** | *One disclaimer per card (example-based over the real manifests, rendered).* Render `appCard` for the registry entries through the home model. Each card's text contains the disclaimer phrase exactly once (case-insensitive match on "practice companion"). Sign's card text also contains "Deaf teachers" and "single signs". The home page still has its single page-level `PRACTICE_NOTICE`. | 2.17, 2.20 |
| **P-F18** | *Cards stay compact.* For the real manifests: `audience` at most `CARD_AUDIENCE_MAX_CHARS`, `description` at most `CARD_DESCRIPTION_MAX_CHARS`, `lessonNotes` render nothing on the card beyond the disclaimer line, and abacus is the first card. A CSS test asserts the card rules (`-webkit-line-clamp`, single-line audience, spacing tokens only). | 2.18, 2.19 |
| **P-F19** | *Boundary holds.* `scripts/check-boundaries.mjs` passes, and a grep-style test (the existing `noSignWords` / `noGhostwriterNames` pattern) finds no app name or id in the new skeleton files. | 3.9 |

### Fix Implementation

#### New named constants (`skeleton/constants.ts`, each with a rationale comment)

| Constant | Start value | Rationale |
|---|---|---|
| `MAX_DEMO_STEPS` | 12 | Real abacus items have at most 4 steps. 12 leaves room for a long multi-step sum while keeping the replay under a minute at `DEMO_STEP_MS`. Longer lists are an authoring error. |
| `DEMO_STEP_MS` | 2000 | How long a generated step stays before the next one at normal speed. A child reads a short line of 6 to 10 words in about 2 s. The `demoSpeeds` for the support level divides it (0.5 gives 4 s). Start value **(needs human)**. |
| `DEMO_SPEED_MIN`, `DEMO_SPEED_MAX` | `PLAYBACK_SPEED_MIN`, `PLAYBACK_SPEED_MAX` | The generated player uses the same speed range as the recording Player, so the same controls work. Not new numbers. |
| `DEMO_STROKE_PX_PER_S` | 0.6 (units of the guide box per second) | Speed at which the ghost draws a stroke in a guide step: one stroke of the unit box in under 2 s. A start value **(needs human)**. |
| `PAUSE_BANNER_MAX_HEIGHT_RATIO` | 0.2 | "At most about one fifth of the stage height" (clause 2.10). Applied as `max-height` on the banner relative to the "You" panel. The banner has one line of title and one of reason, so it normally takes less. |
| `BANNER_MIN_TARGET_PX` | 44 | Existing hit-area minimum, kept for any control. The banner has no control, but this keeps a future one accessible. |
| `BUBBLE_FONT_SCALE` | 1.25 | "At least about 1.25 times the body size" (clause 2.13). Implemented as the token `--bones-font-size-bubble: 1.25rem` in `tokens.css`, with the display font. 1.25 stays well over the 16 px body minimum in theme.md and fits at 320 px with wrapping. |
| `CARD_AUDIENCE_MAX_CHARS` | 40 | One line on a 4-across card at about 280 px. A test over real manifests, not a parser rule: the parser keeps `MAX_AUDIENCE_CHARS` (80) so other apps are not newly refused (clause 3.1). |
| `CARD_DESCRIPTION_MAX_CHARS` | 110 | About two lines of body text on a 280 px card at 16 px. A test over real manifests. Also enforced visually by `-webkit-line-clamp: 2`. |
| `CARD_DESCRIPTION_MAX_LINES` | 2 | Same, in CSS. |
| `CARD_NOTES_MAX` | 1 | Only the disclaimer line shows from `lessonNotes` on a card. The rest show on the lesson screen. |

Not changed: `HAND_HOLD_MS` (250), `LOSS_DEBOUNCE_WINDOW_MS` (300), `RESUME_HOLD_DURATION_MS`, `CALIBRATION_HOLD_DURATION_MS`, `MAX_AUDIENCE_CHARS`, `NOTE_MAX_CHARS`.

#### Bug 1: manifest

Types (`skeleton/types/lesson.ts`):

- `Item.demo?: readonly string[]` ("steps that describe how to do this item, in order; also the text of a generated demonstration").
- `Item.requiredHands?: readonly Side[]` ("the hands this item needs; replaces the manifest value for this item").
- `LessonManifest.noDemoText?: string` ("what the coach panel says when an item has no demonstration; absent: the generic text").

Parser (`skeleton/manifest/parse.ts`, `validate.ts`):

- Add `demo` and `requiredHands` to `ITEM_KEYS`, `noDemoText` to `ROOT_KEYS`.
- `demo`: a list of 1 to `MAX_DEMO_STEPS` strings that pass `noteProblem`; errors at `items[n].demo` (not a list, empty, too long) or `items[n].demo[i]` (blank, not a string, too long).
- Item `requiredHands`: same value check as the root field (`left` or `right`, non-empty, no duplicates), and it requires the app to declare `hands`; error path `items[n].requiredHands[i]`. Root validation is reused through one shared function.
- `noDemoText`: `noteProblem` rules, error at `noDemoText`.
- The "needs a demonstration" test becomes `item.recording === undefined && item.recordings === undefined && item.steps === undefined && item.demo === undefined && declaresLandmarker`.
- `parseItem` copies the new fields into the `Item` (fixed order, no shared arrays). `parseManifest` copies `noDemoText`.

Printer (`skeleton/manifest/print.ts`): `demo` prints in a fixed position, **after `steps` and before `illustration`**, to keep the existing key order stable for old manifests (they print the same bytes as before). `requiredHands` goes after `attemptWindowMs`. `noDemoText` goes after `lessonNotes`.

`apps/abacus/lesson.json` needs no change (it already uses `demo`). `apps/sign/lesson.json` gets `requiredHands: ["right"]` on every item (the dominant hand, explicit rather than inherited) and `noDemoText: "Bones hasn't learned this sign yet - record it in Author Mode"`. The existing `target.hands` stays, and P-F10 ties the two together.

Tests: remove `PENDING`, the `delete it['demo']` copy and the `it.todo` from `tests/abacus-manifest.test.ts`. Its round-trip checks run on the file as it is. Add `tests/lessonsLoad.test.ts` (P-F1). Update the abacus README "S5" row ("built") and the sentence that says the home lists abacus as failed.

`discoverRegistry` uses `import.meta.glob`, which Vitest (a Vite runner) resolves, so the test goes through the same eager globs as the browser. If a Vitest-only quirk prevented that, the fallback is `buildRegistry` fed with `fs`-read texts, which exercises the same parser and registry. This is stated in the test file so nobody removes it by mistake.

#### Bug 2: per-item required parts and the banner

**Per-item required parts.**

- `skeleton/tracker/confidence.ts`: `requiredParts` gains no new parameter. A thin `requiredPartsForItem(manifest, item, penHand)` in `skeleton/shell/` (pure) calls `requiredParts(manifest.landmarkers, item?.requiredHands ?? manifest.requiredHands, manifest.normalisation ?? 'body', penHand)`.
- `skeleton/gate/gate.ts`: new input `{ kind: 'setRequired'; required: readonly RequiredPartName[] }`. It is valid in `Idle` (ignored), `Explaining`, `Calibrating`, `Active` and `Paused`. It replaces `state.required`, keeps the phase, and clears `lowSince` and `holdSince` (the old timers belong to the old list). It emits no effect. In `Calibrating` the manifest-level list stays in force until calibration is done (the first item's list is applied on `ready`), so calibration asks for the same hands as before. An empty list is ignored (an empty list means "never good").
- `skeleton/tracker/runner.ts` and `tracker.ts`: `required` becomes mutable state in the tracker (`let required`), read by the frame loop through a getter (`required: () => required`) so `convert` computes `frameConfidence` on the current list. `Tracker` gets `setRequiredHands(hands: readonly Side[] | undefined): void`, which recomputes the list and dispatches `setRequired`. Fakes in `tracker.test.ts` keep working (optional method on the interface for fakes, like `stream?`).
- `skeleton/shell/shell.ts` passes `setRequiredHands` to the lesson mount through `LessonMountContext` (optional, absent for the non-camera path).
- `skeleton/shell/lessonScreen.ts`: in `refreshItem`, when the current item changes (and once at start), call `ctx.setRequiredHands?.(item?.requiredHands ?? m.requiredHands)`.
- `lostRequiredParts(ctx.gateState().required, …)` already reads the gate's list, so the pause message names only required parts with no change.

What is deliberately not touched: the hand hold (`HAND_HOLD_MS`), label resolution, overlap flags. Per-item hands only change *which* parts the gate and `frameConfidence` look at. Frames and the Avatar still show both hands.

**Banner.**

- New `skeleton/ui/components/banner.ts`: `pauseBanner(doc, opts) -> { element, show(text), hide(), destroy() }`.
  - The element is always in the DOM (so a live region announces changes) with `role="status"`, `aria-live="polite"`, `aria-atomic="true"`. `hide()` empties the text and sets a `data-open="false"` attribute, and the CSS hides the box. A `hidden` attribute on the live region itself is avoided because some screen readers miss text set in the same tick as `hidden` is removed.
  - Content: small Ghost (inline SVG, size 40, still pose under reduced motion), a title "I can't see you" (display font), one line of reason from `lostPartsText(...)` plus `TRACKING_REASSURANCE`. No button, no `tabindex`, no focus move.
  - Position: `position: absolute; inset-inline: var(--bones-space-3); bottom: var(--bones-space-3); max-height: calc(var(--pause-banner-max-ratio) * 100%)` inside `.bones-you-stack` (the camera and skeleton box), `pointer-events: none`. It never overlaps the head or hands in normal framing because it is at the bottom edge. Colours: `--bones-surface`, `--bones-bone` text, `--bones-border-control` border, no `--danger`. Slide-in only when motion is allowed (`--motion-ok`).
- `skeleton/shell/lessonScreen.ts`: the `realPaused` branch calls `banner.show(...)` and never opens the dialog. The manual-pause branch is unchanged. When both are true, the manual dialog wins and the banner is hidden. The banner is closed when the gate resumes (after `RESUME_HOLD_DURATION_MS`).
- `skeleton/ui/components/overlay.ts`: the `'tracking'` cause is removed from `pausedOverlay` (the dialog is for a manual pause only), together with its `setDetail` and `RESUME_WAITING_REASON` code and tests, which move to the banner. `PAUSE_COPY.tracking` moves to `banner.ts`. `PAUSE_MESSAGE` and the gate announcement stay.
- `skeleton/shell/styleguide.ts`: add a "Pause banner" sample next to "Paused card".
- `.kiro/steering/theme.md`: the "Paused state" section is updated in the same task to describe the banner for tracking loss and keep the card for manual pause (clause 3.10).

Judging is not touched: during a pause nothing is delivered, as before.

#### Bug 3: demonstration, placeholder and the prominent bubble

**Demonstration model** (`skeleton/demo/model.ts`, pure, generic):

```ts
type DemoVisual =
  | { kind: 'board'; board: BoardState }                       // an abacus-style counter board
  | { kind: 'strokes'; strokes: readonly GuideStroke[]; drawn: number }  // strokes 0..drawn-1 complete, drawn is the one being drawn
  | { kind: 'dots'; on: readonly (1|2|3|4|5|6)[] }             // one six-dot cell, numbered 1..6
  | { kind: 'illustration'; illustration: ItemIllustration };
interface DemoStep { readonly caption: string; readonly visual?: DemoVisual }
type Demonstration =
  | { kind: 'recording' }
  | { kind: 'generated'; steps: readonly DemoStep[] }
  | { kind: 'placeholder'; text: string };
demonstrationFor(input: { item, manifest, coachName, tookLoaded: boolean, hook?: (item) => readonly DemoStep[] | null }): Demonstration
```

Resolution order (P-F12):

1. A recording that loaded: `recording` (the existing Player path, unchanged, requirement 3.5).
2. The app hook `AppRegistration.demonstrate?(item)`: pure, may return `null` or `[]` for "nothing", wrapped in `try/catch` like `promptFor` (a throw or an invalid result reports through `diagnostic` and falls through).
3. Steps derived from the item's own data, with no hook: for each `demo` text a text step; for each `steps[].guide` a `strokes` step with the step `label` and `prompt` as caption; else the `illustration` as one step with its caption.
4. `placeholder` with `manifest.noDemoText ?? "<Coach> hasn't learned this one yet - record it in Author Mode"`.

The hook result is validated (`validateDemoSteps`): 1 to `MAX_DEMO_STEPS` steps, non-blank captions at most `NOTE_MAX_CHARS`, a board that passes `validateBoard`, strokes that pass the existing guide validation, dots within 1 to 6 and unique. An invalid step list is dropped whole and reported.

**Playback** (`skeleton/demo/player.ts`): `createDemoPlayer(steps, { clock, reducedMotion, onStep })` has the same control surface as `Player` that the lesson controls use (`state`, `speed`, `autoplayAllowed`, `autoplay`, `play`, `pause`, `resume`, `restart`, `seek`, `step`, `setSpeed`, `tick`, `subscribe`) so `renderLessonControls` takes either through a small shared interface `DemoControls`. A step lasts `DEMO_STEP_MS / speed`; a `strokes` step animates the drawn stroke at `DEMO_STROKE_PX_PER_S`. Under reduced motion nothing autoplays and each step is shown static, with the step buttons as the main way to move (same rule as the Player). The player is created fresh when the item changes, like `loadPlayer` does today.

**Rendering** (`skeleton/demo/view.ts`): inside the "Bones shows you" panel, between the coach character and the controls:

- the **coach character** (the panel's existing `coachCharacter`, larger: 96 px) is always shown for generated and placeholder demonstrations, with the bubble text under it;
- `board` uses the existing `renderBoard` (read-only, `mode: 'visible'`, `selected: null`);
- `strokes` uses the existing `guideDraw` on a canvas of the panel's size;
- `dots` uses a small SVG six-dot cell drawn with the same classes as the illustration (`bones-illus-*`), numbered, lit dots filled and also marked by text and shape, never colour alone;
- `illustration` uses `renderIllustration`;
- a visually hidden live caption (`role="status"`) repeats the step caption for screen readers, which is the same text as the bubble.

**Placeholder**: `skeleton/demo/placeholder.ts` renders the coach character, the text in the bubble style, and no canvas. It has `role="note"` and the text is also the accessible name of the panel body. It disappears as soon as `demonstrationFor` returns something else for the new item. The text is a notice, not a mistake: no outline, no `--danger`.

**Prominent instruction bubble.**

- `instructionText(item, stepCtx, hook, coachName)` (pure, `skeleton/demo/instruction.ts`): the first non-blank of the app `promptFor` line for the current step (existing `promptText` helper, with its own validation and fallback), `item.prompt`, the current `demo` step, then `"<Coach>: copy me, <label>"`.
- The demo panel gets a second `speechBubble` (the existing component, with a `large` option that applies the `bones-bubble--large` class: display font, `--bones-font-size-bubble`) with the coach head, whose tail points at the head. It is shown when `client.mode() !== 'Voice'` or voice is off (`!voiceOn`), and hidden when Bones is speaking aloud. It is updated on item change and step change, and when the voice mode changes (the existing `client` mode subscription, or a poll on `controller.subscribe`, whichever the client already offers).
- The bottom bubble keeps its text. For voice-off it carries the same `instructionText`, so there is one source of truth. The transcript keeps the `captionFor` lines.
- Accessibility: the prominent bubble is `aria-live="off"` (the bottom bubble or the transcript announces), so a prompt is not read twice. Text contrast uses existing tokens.

**Apps** (hooks go in each app's registration, through the public API only):

- **Abacus**: `demonstrate(item)` uses its target reader (`readTarget`) and soroban layout helpers to produce one `board` step per entry of `item.demo` (the board before and after each move: empty, then with the beads the step names), and a final step that shows the answer. The captions are the `demo` strings. A pure function from `(target, demo)`; it never reads Interpreter state, so it cannot decide anything. Boards are validated with the board's own validation.
- **Ghost Writer**: no hook. The generic derivation from `steps[].guide` and `prompt` gives one `strokes` step per guided step. A step with no guide (the "say it" step) is skipped. If an item has no guide at all, falls to its `demo` or placeholder.
- **Braille**: `demonstrate(item)` reads `target.dots` through the app's own pattern table (`patterns.ts`) and returns a `dots` step, with a caption such as "The letter a is dot 1" built from the dots list (deterministic template in `wording.ts`), then a second step that names which finger presses each dot ("Dot 1: left index finger"), using the Perkins mapping already in the app. It does not decide correctness; the checker still does.
- **Sign**: no hook and no `demo` data. Placeholder until recordings exist.

All of this uses only `skeleton/index.ts` exports: `DemoStep`, `DemoVisual`, `BoardState` and the guide types are added to the public API and to `publicApi.test.ts`.

#### Bug 4: cards

- Manifests (the four apps): remove the disclaimer from `description` and keep one short disclaimer as `lessonNotes[0]` in all four (abacus and ghostwriter get a `lessonNotes` entry; Sign and Braille already have it, shortened). Wording: "A practice companion, not a replacement for teachers." Sign: "A practice companion, not a replacement for Deaf teachers. Checks single signs only." (within `NOTE_MAX_CHARS`). `audience` is shortened to at most `CARD_AUDIENCE_MAX_CHARS`, `description` to at most `CARD_DESCRIPTION_MAX_CHARS`. Abacus keeps `order: 1` and `featured: true`.
- `skeleton/shell/home.ts`: pass only `notes.slice(0, CARD_NOTES_MAX)` to `appCard`. The other notes are still on the lesson screen (they are shown by `lessonNoteRows`).
- `skeleton/ui/components/card.ts`: the disclaimer line is the first note (icon `spark` as now). No other change to the DOM.
- `skeleton/ui/components.css` `.bones-card`: `align-items: center`, `padding: var(--bones-space-3) var(--bones-space-4)`, icon 40 px, `.bones-card-line` `-webkit-line-clamp: 2` with `overflow: hidden`, `.bones-card-audience` `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`, `.bones-card-note` one line clamp 2 (the Sign note is the longest). The accessible name (`aria-label` in `home.ts`) already carries the full audience, so truncation loses nothing for assistive tech. The 4 / 2 / 1 grid, 320 px no-overflow, 44 px hit area and focus ring are untouched.
- The page-level `PRACTICE_NOTICE` stays as the one line near the hero (theme.md).

### Testing Strategy

- **Exploration tests (fail before the fix).** Written first, against seams that exist today, each for the stated reason:
  - `tests/lessonsLoad.test.ts` fails on current code with the 28 `demo` errors of abacus (1.1, 1.4). `tests/abacus-manifest.test.ts` loses its `PENDING` workaround and fails with the same errors.
  - A gate test with a manifest-wide required hand list and a lost non-required hand is not possible today (the model cannot say "not required"). The failing test is the one that asks `requiredPartsForItem`/`setRequired` and does not compile, so the reproduction is by behaviour: a test feeds `createTracker` with fakes (as `tracker.test.ts`) a manifest `requiredHands: ["right"]` plus an item that needs both hands, and shows the gate does not require the left (1.5).
  - A lesson-screen test (fake window as in `lessonStage.test.ts`) for an item with no recording asserts a placeholder and a bubble. It fails today on the empty panel (1.8, 1.9).
  - A home test over the real manifests counts the disclaimer in each card and fails with 2 for Sign and Braille (1.11).
- **Preservation tests (pass before and after).** Clauses 3.1 to 3.9: the existing manifest, gate, tracker, hand-hold, lesson-controls, shell and styleguide tests. New examples: manifests without the new fields print byte-identical to before (golden string), a lesson with a recording still plays it (3.5), the manual pause dialog keeps its focus trap and Esc (3.7), `check-boundaries` passes (3.9).
- **Property tests** P-F2 to P-F9 and P-F11 to P-F16 as in the table, at least 100 runs, using `tests/arbitraries.ts` for manifests and frames. Arbitraries added: demo lists, item hands, item flags, gaps with jitter, voice modes, items with and without recording data.
- **Unit tests**: `demonstrationFor` order, hook failure paths (throw, `null`, `[]`, invalid step), `validateDemoSteps`, the demo player (speed, step, restart, reduced motion shows static), `instructionText` order, `requiredPartsForItem`, `setRequired` in each phase, the banner element (roles, no focus, text), the card CSS rules.
- **Needs a real camera or person: (needs human).**
  - Sign: drop the right hand, then a hand the sign does not use. Check there is no pause for the unused hand, the banner appears at the bottom edge for the required one, does not cover the head or hands, and clears about 1 s after the hand returns. Check whether resting hands between signs still pauses (decision 3 of bugfix.md).
  - Check the real wording and size of the bubble at 320, 600 and 1280 px, with voice off and with the relay running.
  - Check `DEMO_STEP_MS` and `DEMO_STROKE_PX_PER_S` feel right for a child and an older adult, and that the abacus bead moves read as correct soroban technique **(needs human, a soroban teacher)**.
  - Check card height and Tamil text at small sizes on a low-end Android phone.
  - Check with a screen reader that the banner and the bubble announce once, not twice.
- **Out of the tests:** AWS, the relay and Nova Sonic are not contacted. Nothing is deployed.

## Decisions made without the user

1. **`demo` is parsed and printed as a plain list of strings, and the generated demonstration is built from it plus the item's `target` by the app.** This follows the file Felina already has and avoids changing the abacus data shape. The skeleton only knows "steps with a caption and a visual", never "beads".
2. **A new optional `AppRegistration.demonstrate(item)` hook exists, and generic derivation covers apps that do not need it.** Ghost Writer needs no hook (its stroke guides already hold the data). Abacus and Braille do (a board and a dot cell cannot be derived from generic fields). The alternative, putting board states in the manifest, would duplicate data the abacus already computes and could drift from the checker.
3. **Recording first, then the hook, then derivation, then placeholder.** A person's recording is the authoritative demonstration, and the generated one is the fallback. This keeps clause 3.5 and the sign-accuracy rule (a generated demo never stands in for an ASL reference recording for Sign: Sign has no hook and no `demo` data, so it shows the placeholder, not an invented sign).
4. **Item `requiredHands` replaces the manifest value for that item** (it does not add to it). That gives a one-handed item with only the dominant hand and a two-handed item both, with no extra rule. An item without it inherits the manifest list.
5. **Calibration keeps the manifest-level hands; per-item hands apply from the first `Active` item.** Calibration would otherwise change as the learner changes items. The first item's list is applied when calibration completes.
6. **`setRequired` resets the gate's loss and hold timers.** A timer from the old list says nothing about the new one, and a stale `lowSince` could pause immediately after an item change. The cost is that a pause already in progress is not carried over; the learner gets a full fresh 300 ms. This is the more forgiving direction and fits "never count tracking trouble against the learner".
7. **`frameConfidence` uses the item's list too.** Otherwise a low-confidence hand that the item does not need would still drag the frame's confidence under the threshold and pause the lesson through the other path (`lowConfidence`). That path was the part of the same bug that clause 2.9 would not otherwise cover.
8. **The tracking-loss pause is a banner and not a dialog, and the dialog stays for a manual pause only.** The dialog's code for the `tracking` cause is removed, not kept as dead code. This overrides the "Paused state" section of theme.md for tracking loss, which is updated in the same task.
9. **The banner has no Resume button.** Tracking pauses resume by themselves; the old disabled Resume only said so. The text says it, and a manual Pause control stays in the top bar.
10. **The banner sits at the bottom edge of the "You" stack.** The head and hands are usually at the top and centre of the frame. It uses `pointer-events: none` so it cannot block anything.
11. **The prominent bubble shows whenever Bones is not speaking aloud, not only when the relay is down.** Voice toggled off has the same need (a learner who muted the voice still needs the instruction). The bottom bubble stays, so nothing about "every spoken prompt has a caption" changes.
12. **The prominent bubble is `aria-live="off"`.** The bottom bubble and the transcript already announce the same text. Two live regions would read it twice.
13. **The six-dot cell is a generic visual (`dots`), not a Braille visual.** Any app with six numbered positions could use it. It is drawn with the illustration's shape classes, with text and shape as well as colour (accessibility.md).
14. **Braille's demonstration is on-screen dots with text, not tactile or audio-only.** The voice guidance for hand position stays as it is.
15. **Generated steps play once and stop; replay and step controls use the existing demonstration controls.** No loop. This is gentler for reduced-motion users and young children, and it matches how the recording Player ends.
16. **The "no demonstration" text takes the coach's display name.** With the ghost skin it reads "The ghost hasn't learned this one yet" through `getCoachSkin(coachId).displayName`; Sign overrides it with `noDemoText` and uses "Bones" and "sign" in its own file.
17. **The disclaimer is `lessonNotes[0]`, no new `disclaimer` field.** It avoids a new field and a new rule. The cost is a weaker link between "the note on the card" and "the disclaimer". P-F17 makes it a test, and a `disclaimer` field can be added later if it drifts.
18. **Card limits are tested on the real manifests and not enforced in the parser.** A new parser limit of 40 characters would newly reject other people's apps and break clause 3.1. CSS clamps are the safety net.
19. **No change to `HAND_HOLD_MS` and to hand tracking.** The first-run report says the pause was too eager for a hand the sign does not need. That is a data-model problem (which hand is required), not a hold-time problem. A longer hold would make real losses slower to show.
20. **Sign's `requiredHands` is written on each item as `["right"]`.** All 12 signs are one-handed today (`target.hands: "one"`). Writing it explicitly (not inheriting) makes P-F10 meaningful, and a future two-handed sign has an obvious place to say both.
21. **Left-handed signers and mirrored signs stay out of scope.** The dominant hand is the right hand for now. A signer should say how to handle a left-handed learner.
22. **The regression test lives in the host `tests/` folder and discovers apps from disk.** Apps may not import the parser (skeleton-boundary.md), and a fixed list would let a fifth app skip the check.
23. **Start values `DEMO_STEP_MS`, `DEMO_STROKE_PX_PER_S`, `PAUSE_BANNER_MAX_HEIGHT_RATIO` and the card limits are reasoned, not measured** **(needs human)**.
24. **The abacus README "S5" note and the theme.md "Paused state" section are updated in the fix tasks**, so the written specs do not contradict the code. No other steering file changes.
25. **Nothing here touches AWS, git or credentials.** The relay and Nova Sonic are not contacted in tests; voice unavailability is simulated with the existing fake socket.
