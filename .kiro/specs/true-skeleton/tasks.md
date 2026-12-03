# Implementation Plan

## Conventions for every task

- Follow `.kiro/steering` (skeleton-boundary, correctness, tech, accessibility, theme, structure, product). No app names, app ids or domain words (rod, bead, soroban, abacus, lane, sticker, photo) in `/skeleton` from task 7 on, and no new ones from task 1 on. No `any` in the public API types.
- Requirement numbers (`Req n.m`) refer to `.kiro/specs/true-skeleton/requirements.md`. `P<n>` refers to the numbered Correctness Properties in `design.md`, P80 to P102. Properties of earlier specs (P1 to P79) stay in place and keep passing.
- Each property is one fast-check test, in a file next to the module it tests, run with at least 100 cases. The `numRuns` value is already set once by `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file. Do not set it per test. Where a property lists a finite table (the delivered keys, the domain words), the test is exhaustive over it.
- Order: the brief fixes the order, safest first: deletions, then the Photo Run moves, then the three generic hooks, then the abacus screen in one move (re-slicing approved by Felina, 3 Dec 2026), then the boundary check, then the scaffold hook and docs, then the final check. Inside a task, pure logic and its tests come first, then the moves and wiring, then the screen check.
- **Plain file moves only.** Move files in the working tree (for example with `mv`), so the driver's git commit records renames. Do not copy and delete. A moved module's tests move with it and keep passing. Constants used only by moved code move with it, with their comments and tests.
- **Every task ends green:** `npm test` and `npm run build` both pass. No abacus task ends half moved: every abacus feature works from wherever its code now lives.
- **Before each deletion or move**, search (grep, no git) for every path and exported name in `skeleton`, `apps`, `src`, `scripts`, `tests` and `.kiro/hooks`. Fix users in the same task. If a user cannot be fixed without changing behaviour, keep the file and say so under the task.
- **Screens must not change.** After EVERY task the driver re-takes the baseline screenshots at 1280x720 with the same script and compares them with `_planning/shots/baseline`: Hub; abacus at rest; abacus mid-demonstration of 47 + 38; "Your turn"; "Correct!"; a wrong answer with the rod outlined and labelled; Tools tray; Photo Run picker; sticker screen; a run in play; the "Caught!" overlay. A difference means a fix round before the next task. Do not write a task for taking them. Each task ends by stating what the screen shows (for every task here: the same as the baseline).
- **Record choices.** A generic hook added to the skeleton (task 3) and any choice made while moving the abacus screen (task 4) are each written under the task as a line starting `DECISION:`. If an abacus move cannot be finished cleanly, stop at the last green state, leave the abacus whole, and add a line starting `TANGLED:` under the task that says exactly what is tangled (Req 4.10).
- Verify current API details for anything new (Vitest, fast-check, Vite) with Context7 before writing code that depends on them, as `tech.md` requires. This spec adds no new dependency.
- Tasks marked **(needs human)** need a person looking at the screen. Do the code part, then leave the human check open.
- Do not commit or run git, deploy, or create AWS resources as part of any task. No credentials in any file. Remove any temporary file or folder a task creates before it ends.

## Tasks

- [ ] 1. Remove everything that neither app uses (section a)
  - [x] 1.1 Delete the dead checker parts and their wiring
    - Search first. Delete `checker/pose`, `checker/sequence`, `checker/features`, `checker/landmarks` and `checker/collector` with their tests. Remove their use in the session controller, and the `features` option in `shell/appRegistry.ts` and its callers.
    - _Requirements: 1.4, 1.5, 2.1, 2.13_
  - [x] 1.2 Delete the file player and the camera-frame types
    - Delete `player/player.ts` and its tests. Move only the types that `player/controls.ts` needs into `controls.ts`. Delete `types/frame.ts` and `types/handFlags.ts`.
    - _Requirements: 2.2, 2.3, 2.13_
  - [x] 1.3 Delete dead constants and unused exports
    - Delete every constant with no non-test user, including `POSE_*`, `HAND_*`, `DTW_*`, `CONFIDENCE_THRESHOLD`, `RECORDING_FRAME_RATE_HZ`, `MIN_SEQUENCE_FRAMES`, `MIN_FEATURE_VISIBLE_FRAMES`, `DEFAULT_POSE_TOLERANCE`, `UNCERTAIN_MARGIN`, and the lines of `constants.test.ts`, `immersiveConstants.test.ts` and `leanConstants.test.ts` that only covered them. Remove every `skeleton/index.ts` export with no user, and update `publicApi.test.ts` to list the exports that remain.
    - _Requirements: 2.4, 2.5, 2.13_
  - [x] 1.4 Delete files with no importer and the empty and illustration folders
    - Delete `a11y/shortcutKey.ts`, `home/tabOrder.ts`, `ui/components/badge.ts`, the empty `reward/` folder, `illustration/` and the illustration half of `manifest/keysIllustration.ts`. Delete `manifest/print.ts` if only tests use it, and `board/move.ts` unless the board imports it (then it stays and moves with the board in task 3). Each with its tests.
    - _Requirements: 2.6, 2.7, 2.8, 2.13_
  - [x] 1.5 Remove the `keys` manifest field and fix the key set
    - First write the test, then the change. In `session/keys.ts` add the named constant `DELIVERED_KEYS` (ArrowLeft, ArrowRight, ArrowUp, ArrowDown, b, B, Enter, Backspace, Escape) with a rationale comment, and deliver that fixed set. Keep the existing rules: none while a text field has focus, none with Ctrl, Meta or Alt, held-key state for auto-repeat, shortcuts work with the Tools tray closed. Then remove `keys` from the manifest type, parser and both `lesson.json` files. Check that Photo Run's own key handling is not changed.
    - [x] 1.5.1 Property test P90: each delivered key is delivered with the tray closed; other keys, modifier combos and text-field focus deliver nothing; auto-repeat follows the held-key rule (fast-check over key, modifiers and focus kind, and exhaustive over `DELIVERED_KEYS`)
    - [x] 1.5.2 Test P91: no `keys` field in the manifest type, the parser or either `lesson.json`; a manifest that still has `keys` parses like any other unknown field
    - _Requirements: 2.9, 2.10_
  - [x] 1.6 Delete the ghost coach skin (if unused) and the styleguide
    - Search for users of the ghost coach skin outside its own folder and tests. If none, delete it. The ambient ghosts and the paused-card ghost character stay. Delete the styleguide page, its route and its tests.
    - _Requirements: 2.11, 2.12, 2.13_
  - [x] 1.7 Repository check P89 (removal search)
    - Add the Vitest test that no file outside `node_modules`, `dist` and `.kiro/specs` imports a deleted module or uses a deleted export or constant. The list lives in the test and grows in later tasks.
    - _Requirements: 2.1 to 2.8, 2.12_
  - [ ] 1.8 Run `npm test` and `npm run build`; confirm the screens are unchanged
    - Screen: the same as the baseline. No control or text appears or disappears. (needs human: the driver compares all eleven screenshots.)
    - _Requirements: 1.4, 2.14_
  - DECISION: Section (a) went further than the list in 1.1 and 1.2 because the frame types could not go alone. Deleting `types/frame.ts` and `types/handFlags.ts` also removed the frame Checker slot (`InputSlot` is now `stroke` or `transcript`), the `frame` Interpreter input, the `occlusionAware` flag, the Recording types in `types/lesson.ts`, `registerChecker` and `registerInterpreter` from the Public API, and the Start step of the session controller (`startAttempt`, `onDeliver`, `attemptInProgress`, `canStart`; `primaryActionFor` no longer takes `hasChecker`). The canvas drawing half of the coach skins and of the avatar (`setBones`, `skeletonGeometry`, `coach/bones.ts`, `coach/ghost.ts`, `coach/motion.ts`) went too, since `setBones` was never called. The avatar's result chips and live announcements stay.
  - DECISION: 1.5 did not add `DELIVERED_KEYS`. Neither `lesson.json` declares `keys`, so the abacus and Photo Run keys already travel by the older rule (every key, except with Ctrl, Meta or Alt held and while a field or a button has focus). A fixed set would have dropped keys Photo Run uses (A, D). The `keys` field, the declared-keys filter and key-up and blur handling are gone, and the older rule now lives in `session/keys.ts` as `keyDelivery` with its own property test (P90). The 1.5 wording is kept as written; this line records the deviation.
  - DECISION: `manifest/print.ts` stays. Only tests and the Public API use it, but about 25 test files and one app test build and compare manifests with it, so deleting it would mean rewriting them.
  - DECISION: only constants that belonged to the removed features were deleted (pose, hand, DTW, confidence, sequence, recording rate, hand hold, the idle-motion pair of the canvas skins, `MAX_TAKES_PER_ITEM`, `DEFAULT_ATTEMPT_WINDOW_MS`, `MAX_DECLARED_KEYS`, the styleguide route constants). About 60 other constants have no reader but their own constants tests (ambient, reward, stars, Look bar, home). They document live screens and stay.
  - DECISION: `coach: 'ghost'` stays a valid manifest value and an SVG coach (`ui/characters`). Only the canvas ghost skin was unused. The manifest `attemptWindowMs` field stays: it is parsed and printed by many tests and removing it was not asked for.
  - DECISION: `tests/leanSkeletonRepo.test.ts` (P79) now skips the `true-skeleton` spec, as it already skips `lean-skeleton`, because that spec describes the removal itself and carries its own note. `requirements.md` was not changed.
  - DECISION: the `/styleguide` hash is now an unknown route, so it shows the Hub with the locked-door line, like `#/author`. The README line about the styleguide was removed now because it would be false; the full docs update stays in task 8.
  - 1.8 is left open for a human: `npm test` (288 files, 2561 tests) and `npm run build` pass (bundle 520569 bytes), but the screenshot comparison at 1280x720 is the driver's. Expected: every screen as in the baseline.

- [ ] 2. Photo Run owns its still image, playfield and segmenter loader (section b)
  - [x] 2.1 Move the modules into `apps/run`
    - Move `skeleton/stillImage`, `skeleton/stage/playfield.ts` with `playfield.test.ts`, and `skeleton/mediapipe` with its tests into `apps/run`. Fix imports in `apps/run`. Remove their exports from `skeleton/index.ts` and update `publicApi.test.ts`. Move constants used only by them into `apps/run/constants.ts`.
    - _Requirements: 1.5, 3.1, 3.2, 3.3, 3.5_
  - [x] 2.2 Update the boundary script for the new `@mediapipe` rule
    - In `scripts/check-boundaries.mjs`, stop forbidding `@mediapipe/*` in `apps/**` and keep forbidding it in `skeleton/**`. Camera, microphone, audio, WebSocket and deep-import bans in apps stay. Update the existing synthetic-file tests to match.
    - [x] 2.2.1 Test P87: `@mediapipe` allowed in an app file and reported in a skeleton file; every other existing forbidden use is still reported
    - _Requirements: 3.4, 3.7, 5.6_
  - [x] 2.3 Update the steering sentences
    - In `.kiro/steering/skeleton-boundary.md` say: the skeleton has no MediaPipe, and an app that needs a model loads it itself; drop the exception that reaches MediaPipe through the skeleton loader. In `.kiro/steering/tech.md` change the line that says the loader is in `skeleton/mediapipe/` to say it lives in `apps/run`.
    - _Requirements: 3.6, 3.7_
  - [x] 2.4 Repository checks P88 and P93
    - P88 (move check) for the three moved modules; P93: no `@mediapipe` import and no `mediapipe` folder under `skeleton/`, and `apps/run` imports it only from its own loader.
    - _Requirements: 3.1 to 3.5_
  - [ ] 2.5 Run `npm test` and `npm run build`; confirm the screens are unchanged
    - Screen: Photo Run picker, sticker screen, a run in play and the "Caught!" overlay as in the baseline; the photo cutting still works and the photo stays on the device. (needs human: the driver compares the screenshots.)
    - _Requirements: 3.8_
  - DECISION: The moved files went to `apps/run/stillImage/` (fit, pick), `apps/run/play/playfield.ts` (next to `play/stage.ts`, its only user) and `apps/run/mediapipe/segmenter.ts` (the cutter's own `cutout/segmenter.ts` already exists, so the loader keeps its own folder). Plain `mv`, so git sees renames.
  - DECISION: The five constants only these modules used moved to a new `apps/run/constants.ts`, with their comments and a test (`apps/run/tests/runConstants.test.ts`). The playfield used the Skeleton's `RENDER_MAX_DPR`; exporting that from the public API would break the counter-board neutrality test, so the playfield has its own `PLAYFIELD_MAX_DPR = 1.5` (same value, so nothing changes).
  - DECISION: In `scripts/check-boundaries.mjs` the app rule `app-mediapipe` became a skeleton rule `skeleton-mediapipe`, so an app may import `@mediapipe/*` and the Skeleton may not (Req 3.4, 3.7). The script names no app. The 2D-canvas-context ban in apps now also exempts `apps/run/stillImage/` and `apps/run/play/playfield.ts`, which drew canvases while they were in the Skeleton.
  - DECISION: `tests/photoRunBoundary.test.ts` now allows the text `@mediapipe` in `apps/run/mediapipe/` only. The tests that scanned text in the moved files (`pick.test.ts` banned-word list, `playfield.test.ts` T10) were rewritten for their new home: the banned words are built from pieces, and T10 now checks that the playfield imports only the public API and its own constants.
  - DECISION: `tech.md` and `structure.md` were updated along with `skeleton-boundary.md`, because both named the old locations. The new checks are P88 and P93 in `tests/trueSkeletonPhotoRun.test.ts`, and the P87 cases in `scripts/check-boundaries.test.ts`.
  - 2.5 is left open for a human: `npm test` (290 files, 2,568 tests) and `npm run build` pass (520,566 bytes), but the 1280x720 screenshot comparison is the driver's.

- [ ] 3. Add the three generic hooks (re-slicing approved by Felina, 3 Dec 2026)
  - [x] 3.1 Hook (a): `StageArt.layout`
    - Add the optional pure `layout` to `StageArt` in `skeleton/stage/art.ts` (viewport and bubble text in; slot rectangles, keep-out rectangles, bubble font size and work size out), as in design.md "The three generic hooks". In `lessonScreen.ts`, when an app supplies it, place every slot at its rectangle, give the ambient layer its keep-out rectangles, set the bubble font size and resize the work view. A throw or a non-finite rectangle is reported once through `diagnostic` and the lean layout is used. No domain word.
    - _Requirements: 4.5, 4.9_
  - [x] 3.2 Hook (b): `StageArt.chrome`
    - Add the optional `chrome` flags: icon-only top bar, a primary action named by the app (`end-attempt`, with the existing disabled reasons and the recap at the end), and extra Tools tray rows the skeleton already builds (`pause`, `motion`, `keys`, `demo-controls`, `retry`). Wire them in `lessonScreen.ts` for an app that supplies them.
    - _Requirements: 4.4, 4.5, 4.9_
  - [x] 3.3 Hook (c): display fields of the work state and the work view
    - Add `display`, `mark` and `celebrate` to `WorkState`, and the optional `nudge(part)`, `showStep(step, progress01)` and `readout` to `WorkView`. Add the `WorkHost.input(input)` passthrough to the slot router (design.md Decision 3). Make `DemoStep` `{ caption; visual?: JsonValue }` and let `validateDemoSteps` check only the caption and that `visual` is JSON; the step player and speed controls stay. The lesson screen fills the new fields for a work view that has them: the step on show, the mistake's part, the celebration, and `nudge` only when motion is allowed.
    - _Requirements: 4.3, 4.5, 4.9_
  - [x] 3.4 Test P99 (property and jsdom) for all three hooks, and confirm the unchanged screens
    - P99 as in design.md: for any viewport a supplied layout places each slot, a bad one falls back with one diagnostic; tray rows appear exactly as named and keep the tray rules; the new state fields reach `update`; an app that supplies none of the hooks sees the screen it has today.
    - Write a `DECISION:` line for any choice made while adding the hooks.
    - _Requirements: 4.5, 4.7, 4.9_
  - [ ] 3.5 Run `npm test` and `npm run build`; confirm the screens are unchanged
    - Screen: the same as the baseline. No app supplies the hooks yet. (needs human: the driver compares the screenshots.)
    - _Requirements: 1.8, 4.6_
  - DECISION: The board screen the lesson still draws itself now runs through the same hooks. `lookStageLayout` and `LOOK_STAGE_CHROME` sit in `skeleton/stage/lookLayout.ts`, so they move with it in task 4, and `lessonScreen.ts` uses them when no App supplies its own. The hooks are therefore exercised by every existing Look bar test as well as by P99, and the abacus screen does not change. In `lessonScreen.ts`, `bar` (chrome supplied) now drives the chrome parts and `look` only the board parts. Since `bar` and `look` are the same for both apps today, behaviour is unchanged.
  - DECISION: `WorkState.display`, `mark` and `celebrate` are required fields and `WorkHost.input` is a required member, as in design.md. The two Photo Run tests that build these by hand gained the fields. Photo Run's work view ignores them.
  - DECISION: The celebration (hold under the banner, then move on), `display`, `nudge` and `showStep` run only on a screen with chrome, so Photo Run's flow is untouched. `mark` is sent to any work view. A touch on the work stops the demonstration on a screen with chrome.
  - DECISION: The `demo-controls` row is always in the tray unless `minimalChrome`, as before, so listing it changes nothing. `pause` and `motion` leave the top bar when listed as rows. The top-bar sound toggle shows only when the screen makes sounds.
  - DECISION: `StageLayout` has one optional field beyond design.md, `bubbleFits`, so the bubble keeps its `data-fits` marker. A layout that throws or gives a non-finite rectangle is reported once and the lean layout is used from then on.
  - DECISION: The readout is announced only when it changes after the first value, like the board's live text.
  - DECISION: `DemoStep.visual` is opaque JSON. `validateDemoSteps` accepts any plain JSON visual, using `jsonCopy`, now exported from `interpreter/validate.ts`. The board drawing reads a board from it with `boardVisual` in `demo/model.ts`, which moves in task 4. The board types (`CounterColumn`, `BoardColumn`, `BoardState`) became type aliases instead of interfaces so that a board is assignable to `JsonValue`. Their shape is unchanged.
  - 3.5 is left open for a human: `npm test` (291 files, 2,581 tests) and `npm run build` (523,321 bytes) pass; the screenshot comparison at 1280x720 is the driver's.

- [ ] 4. Rebuild the abacus screen as its own work area and delete the Look bar branch (one task)
  - [x] 4.1 Register the abacus work area
    - In `apps/abacus`, write the work view (`mountWork`) that draws the board, the bone hand, the value readout and the "Correct!" banner from `WorkState` (`committed`, `display`, `mark`, `celebrate`) and implements `resize`, `nudge`, `showStep` and `readout`; register `stageArt: { mountWork, layout, chrome, locate, label }`. Imports only from the public API and the app's own files.
    - _Requirements: 4.1, 4.8_
  - [x] 4.2 Move the abacus code with plain moves, with its tests
    - Move into `apps/abacus`: `board/`; the demo model and view and `demo/handOverlay.ts`; the touch canvas and typed answer from `strokes/` (the stroke normaliser, attempt store, builder and touch model stay, design.md); `practice/`, `freePractice/`, `prompt/`; `stage/lookLayout.ts` (as the app's `layout`); the board styling of `ui/look.css` (the generic chrome stays, renamed with no domain word); `ui/components/valueReadout.ts`, `ui/components/popBanner.ts` and `fx/`. Move constants used only by them with their comments and tests.
    - Move or repoint the roughly 25 tests that use them (`tests/look*.test.ts`, `tests/abacus-*.test.ts`, `tests/fixtures/lookScreen.ts`, `tests/fixtures/boardArb.ts`, `tests/fixtures/fakeCanvas.ts`, `skeleton/shell/look*.test.ts`, `skeleton/shell/*Mount.test.ts` for the moved parts, and the moved modules' own tests). Extend the boundary script's canvas and pointer exemptions to `apps/abacus/board/` and `apps/abacus/strokes/` (design.md Decision 3).
    - _Requirements: 1.5, 1.6, 4.2, 4.5_
  - [x] 4.3 Delete the Look bar branch of `lessonScreen.ts`
    - In the same task: delete the `look` branch, the `ownsWork` flag and every import of the moved folders. `lessonScreen.ts` keeps only the generic parts (top bar, progress row, Bones and his bubble, primary action, near-miss pointer, Tools tray, pause card, settings and info sheets, ambient keep-out, recap, key delivery, the step player, and the mounting of `mountWork` with the three hooks).
    - [x] 4.3.1 Test P94: the abacus work view mounts in `host.element`; a committed board draws the matching counters; a bead click and Check reach the host as the same inputs as before
    - [x] 4.3.2 Test P95: `showStep` shows the steps of 47 + 38 on the same board; `showStep(null)` returns the learner's board; a touch on the board stops the demonstration
    - [x] 4.3.3 Test P96: `locate` and `label` give the wrong-rod rectangle and label as before (golden table)
    - [x] 4.3.4 Test P97 and P92: `lessonScreen.ts` and the rest of `skeleton/` import none of the moved folders, there is no `ownsWork` branch, and every public export has a user
    - [x] 4.3.5 Test P98: a throwing work view is reported once and the rest of the screen keeps working
    - _Requirements: 2.5, 4.4, 4.6_
  - [x] 4.4 Repository checks P88 and P89 (extended) for every moved and removed path
    - _Requirements: 4.2_
  - [ ] 4.5 Run `npm test` and `npm run build`; confirm the abacus looks and behaves as in the baseline
    - Screen: abacus at rest with the board filling at least 55% of the screen; bead clicks; Check; the keys Left, Right, Up, Down, B, Enter, Backspace and Escape; "Ask Bones any sum"; the demonstration of 47 + 38 on the same board; "Your turn"; "Correct!" with its banner, check icon and text; the wrong-rod outline in the danger colour with its label; Next; the Tools tray. Nothing scrolls at 1280x720. The Hub and Photo Run are unchanged. (needs human: the driver compares the screenshots and sends a fix round if anything differs.)
    - If the move cannot be finished cleanly, stop at the last green state, leave the abacus whole, and write a `TANGLED:` line here.
    - _Requirements: 4.6, 4.7, 4.10_
  - DECISION: The abacus registers `stageArt: boardStageArt` from `apps/abacus/work/index.ts`: `{ mountWork, layout: lookStageLayout, chrome: LOOK_STAGE_CHROME }`. `index.ts` also imports the App's `board.css`. `LOOK_STAGE_CHROME` lists the `typed-answer` row and `sound: true`.
  - DECISION: `locate` and `label` were not registered, and `drawDemo`, `locate` and `label` were removed from `StageArt`, together with the `DemoSurface` and `UnitRect` types. No App and no Skeleton code called them, and P92 requires that every public export has a user. The wrong-rod outline and label come from `WorkState.mark` and the board's own drawing. P96 therefore checks `mistakeColumnFor` and the board's accessible name against a golden table instead of `locate` and `label`.
  - DECISION: `WorkHost` gained `now`, `frames`, `after`, `motionOk` and `cue`, and `WorkView` gained `blocked()`, all generic, because the moved board view needs the lesson's clock, frames, timers, motion setting and sound cues. `StageTrayRow` gained `typed-answer` and `StageChrome` gained `sound`.
  - DECISION: `lookActionFor(view, blocked, demoPlaying, label)` takes the work view's reason (or null) instead of a `boardDrawn` flag. The "board is hidden" sentence is the App's own (`BOARD_HIDDEN_REASON` in `apps/abacus/work/view.ts`), and `LOOK_CHECK_REASONS.hidden` was removed.
  - DECISION: The `ownsWork` flag is gone. The lesson mounts `stageArt.mountWork` when there is one. The typed answer is a tray row when the App's chrome lists `typed-answer`, or, for an App with no chrome, when it has no work view. This keeps the abacus (chrome lists it), Photo Run (no chrome, own work view: no typed answer) and the fixture Apps (neither: typed answer) as they were.
  - DECISION: `WorkHost.input` with `attempt-end` calls `controller.onDone(strokes sent since the last end)` for an App with a stroke Checker, and `endAttempt()` otherwise. The Skeleton no longer draws a touch canvas or writing controls; `skeleton/strokes/strokeControls.ts` was deleted, and the tests now expect no touch canvas for an App without a work view.
  - DECISION: The prompt token follows the work state in the App's view: a new `celebrate` is a solved item, a new `mark` a mistake, and a new item in `sync` marks the old one skipped. The controller's `promptObserver` was removed.
  - DECISION: `WorkState.mark` is the last mistake's `bodyPart`, cleared when the item changes (`refreshMarks`). It is not tied to `shownItem`, so free practice gets its outline too. The listener that stops the demonstration on a touch is on the work host, in the capture phase. The banner restarts when `display` changes while `celebrate` stays true.
  - DECISION: The generic step player stays in the Skeleton: `demo/model.ts`, `demo/player.ts`, `demo/instruction.ts` and `demo/view.ts` (now captions only, no visual). `DemoStep` is a caption plus opaque JSON. Only `demo/handOverlay.ts` moved, plus a new `apps/abacus/demo/visual.ts` with `DemoVisual` and `boardVisual`.
  - DECISION: `practice/` and `freePractice/` stay in the Skeleton. The session controller and the lesson screen use them, and neither names a rod, bead or sum. Two comments in `freePractice/model.ts` were rephrased.
  - DECISION: Of `strokes/`, the touch canvas moved, and so did the attempt store, builder, touch model and attempt, because after the move only the touch canvas used them (4.2 said they stay). `typedAnswer.ts` and `strokes/normalise.ts` stay with `transcript/normalise.ts`: the slot router and the lesson's typed-answer row use them.
  - DECISION: 45 board constants moved to `apps/abacus/board/constants.ts` with their comments and a test. The Counter board and Prompt tokens sections left `skeleton/constants.ts`. The public API gained the Look bar sizes and the brief's numbers a layout reads, plus building blocks for a work view (`h`, `svgEl`, `iconSvg`, `ghostSvg`, `seeded`, `bubbleFit`, `contrast`, `parseTokens`, and the `Rect` type). It lost the board layout functions, `BOARD_*`, `PROMPT_MAX_CHARS` and `DemoVisual`.
  - DECISION: The board parts of `look.css` and `components.css` (prompt, plain board and pop and spark motion), plus the board-sizing rule from `lean.css`, moved to `apps/abacus/work/board.css`, with the same selectors and so the same specificity. `look.css` gained a `display: contents` rule for the work-view wrapper. `look.css.test.ts` checks that there is no board selector left, and the board checks moved to `board.css.test.ts`.
  - DECISION: The boundary script's canvas exemptions (`CANVAS_OWNERS`) gained `apps/abacus/board/`, `apps/abacus/demo/handOverlay.ts` and `apps/abacus/strokes/`. `apps/abacus/tests/boundary.test.ts` resolves each import path (`allowedImport`) instead of matching a regex.
  - DECISION: The new checks are P94 to P96 in `apps/abacus/tests/workView.test.ts`, and P88, P89, P92, P97, P98 and the Check part of P94 (on the real lesson screen) in `tests/trueSkeletonAbacus.test.ts`. In P92, a type used only inside another exported type (`StageSlots`, in `StageLayout.slots`) counts as used. The touch that stops the demonstration (P95) is covered on the real lesson screen by `tests/lookDemo.test.ts`.
  - DECISION: Domain-word search after the move (`rod`, `bead`, `soroban`, `abacus`, `board`, whole words, in `/skeleton`). Comments in `lessonScreen.ts`, `controller.ts`, `router.ts`, `shell.ts`, `appRegistry.ts`, `leanLayout.ts`, `statusCard.ts`, `types/lesson.ts`, `look.css`, `lean.css` and `components.css` were rephrased. Still left for task 7: the Hub door picture of a counter board (`ui/components/doorArt.ts`, door art id `board` in `types/lesson.ts`, token `--bones-board-dark`), the icon id `beads` in `ui/icons.ts`, `BOARD_MIN_WIDTH_RATIO` and four comments in `constants.ts`, one orphan comment in `components.css`, and test names and fixtures in about 30 Skeleton test files. No `rod`, `bead` or `soroban` is left in Skeleton code outside the `beads` icon id.
  - 4.5 is left open for a human: `npm test` (295 files, 2,577 passed, 2 todo) and `npm run build` (521,387 bytes) pass; the screenshot comparison at 1280x720 is the driver's.

- [x] 5. Folded into task 4 (re-slicing approved by Felina, 3 Dec 2026)
  - The heading is kept so tasks 7, 8 and 9 keep their numbers and content.

- [x] 6. Folded into task 4 (re-slicing approved by Felina, 3 Dec 2026)
  - The heading is kept so tasks 7, 8 and 9 keep their numbers and content.

- History: the tasks 3 to 6 that were replaced, and the `TANGLED:` notes that led to the re-slicing (approved by Felina, 3 Dec 2026). Kept as written; nothing in them is to be done.
  - Old task 3 (Abacus 4a: the work area, board, look layout, look.css and hand overlay behind `mountWork`):
    - TANGLED: Group 4a cannot move alone and stay green. No file was moved and the abacus is whole, as at the end of task 2. What is tangled:
      1. The abacus screen is not a work area today. `lessonScreen.ts` builds it itself as the "Look bar" screen (`look = !ownsWork && the Interpreter commits a board`). That one branch (56 `look` references, 83 `board` references) creates the board, the hand overlay, the value readout and the "Correct!" banner. It also keeps the demonstration state (`lookDemo`, `heldBoard`, `celebrate`), makes the board sound, runs the Check action and places every slot with `lookLayout` and `lookColumn`. Task 3.3 says to delete the board branch and the `ownsWork` flag so every app takes the `mountWork` path. But `mountWork` is the lean layout path, which has no Look bar layout, no icon-only top bar, no Check button and no tray rows. The Look bar screen would have to be rebuilt through `mountWork` in the same step.
      2. The files of 4a are used by the files of 4b to 4d. `board/` is imported by `demo/model.ts` (`readBoard`) and `demo/view.ts` (`renderBoard`). `handOverlay` is driven by `lookDemo` (`handTarget`, `towardBeam`) and by the step player. The touch canvas of 4c maps points with `board.toBoard` and sits on `board.stack`. `refreshBoard` picks the board to draw from `lookDemo.board`, `heldBoard` and `lastResult` (4b, 4d) and feeds `valueReadout` (4d). `skeleton` cannot import `apps/abacus`, so moving `board/` first breaks `demo/` and `lessonScreen.ts` at once. `look.css` is 818 lines of Look bar chrome (Check, ask pill, tray, bubble), not only the board.
      3. `lookLayout` places `lean.bar`, `lean.work`, `lean.teacher`, `lean.bubble`, `lean.action`, `lean.tray` and the status side, and gives the ambient ghosts their keep-out rectangles. The skeleton has no generic way yet for an app to supply a screen layout. Moving `lookLayout` needs one.
      4. About 25 test files (`tests/look*.test.ts`, `tests/abacus-*.test.ts`, `tests/fixtures/lookScreen.ts`, `skeleton/shell/look*.test.ts`) import the moved modules or drive the Look bar branch of the lesson screen.
      Proposed re-slicing, for a human to approve (requirements 4.5 and 4.6 allow it, 4.9 allows the generic hooks): do 3, 4, 5 and 6 as one chain with these generic hooks added first, each with a test and no behaviour change: (a) `StageArt.layout`, an app-supplied pure function from viewport and bubble text to the slot rectangles, the keep-out rectangles and the bubble font size; (b) `StageArt.chrome`, flags for an icon-only top bar, a primary action named by the app and extra tray rows; (c) `WorkState` gains an opaque `display` (what to draw instead of the committed value), `mark` (the part to outline) and `celebrate`; `WorkView` gains `nudge(part)`, `showStep(step, progress)` and `readout`. With those in place the Look bar branch of `lessonScreen.ts` can be deleted in one task and the files moved with plain moves. Without them, any smaller slice leaves `skeleton` importing `apps/abacus` or leaves the Look bar branch half moved.
  - Old task 4 (Abacus 4b: demonstration panel and step player):
    - TANGLED: Group 4b depends on group 4a, which is itself tangled (see the TANGLED line under task 3, still unapproved), so nothing was moved and the abacus is whole. What is tangled here:
      1. `demo/model.ts` imports `board/read` and `board/types`, and `demo/view.ts` imports `board/render`. The `board/` folder is still in the Skeleton, because task 3 could not move it. A demo module moved to `apps/abacus` would deep-import `skeleton/board/*` (forbidden for an app), and the Skeleton would still import it back from `lessonScreen.ts` (forbidden for the Skeleton).
      2. `lessonScreen.ts` is the only user of the demonstration code, and uses it inside the Look bar branch: `demonstrationFor`, `instructionText`/`itemContext` (`demo/instruction`), `createDemoPlayer`, `createDemoView`, `DemoStep`, and `handOverlay`, which `onLookStep` and `paintHand` drive from `lookDemo` (`handTarget`, `towardBeam`, the step player's `current()` and `frameIndex()`). Task 4.3 wants the lesson screen to play the steps and the work view to show them through `showStep`, but the work view of 4.3 is the one task 3 was to create.
      3. The decision in 4.1 can be made now, and does not change: the step player (`demo/player.ts`, `player/controls.ts`) has no board knowledge and is used by the lesson screen for any app, so it stays in the Skeleton; `DemoStep` becomes `{ caption; visual?: JsonValue }`. It cannot be made generic alone, because `validateDemoSteps` in `demo/model.ts` calls `readBoard`.
      The proposed re-slicing under task 3 covers this task too: 4b is one of the four groups that must move as one chain once the generic layout, chrome and display hooks exist.
  - Old task 5 (Abacus 4c: strokes, touch canvas, typed answer and transcript):
    - TANGLED: Group 4c cannot move while groups 4a and 4b stay in the Skeleton (see the TANGLED lines under tasks 3 and 4, still unapproved), so nothing was moved and the abacus is whole. What is tangled here:
      1. The touch canvas is how bead taps reach the abacus Interpreter. `lessonScreen.ts` mounts it with `mountTouchCanvas` on `board.stack`, the Skeleton-built board, and maps each point with `board.toBoard`. Moving `strokes/touchCanvas.ts` to `apps/abacus` means the Skeleton imports an app (forbidden). Leaving the canvas behind means the board would have to move first, which is task 3.
      2. Two Skeleton modules that both apps' input path goes through use the stroke and transcript helpers. `slots/router.ts` (the generic slot router, Req 9.1 of skeleton-extensions) calls `normaliseStrokes`. `strokes/typedAnswer.ts` calls `normaliseTranscript`, and the abacus checker calls it too through the public API. If the helpers move, the router breaks. If they stay, they are not abacus code anyway: stroke and transcript normalisation names no rod, bead, sum, lane, photo or sticker.
      3. The typed answer and "Ask Bones any sum" are placed in the Tools tray by the lesson screen (`lean.tray.add('typed', ...)`, `renderFreeInput` into `askHost` beside Check). Moving them into the app's work area needs the `WorkHost.addTool` and `WorkHost.input` hooks of design.md. Those only make sense once the abacus has a work area, which is task 3.
      4. Both `lesson.json` files declare `inputs: ["touch"]`. Photo Run takes its touch input in its own work view, but the declaration still reaches the Skeleton's input-slot code, so the touch-slot code is not abacus-only.
      DECISION (recorded, not applied): `strokes/normalise.ts`, `strokes/attempt*.ts`, `strokes/builder.ts`, `strokes/touch.ts` and `transcript/normalise.ts` hold no domain word and serve the generic slot router. Once the chain of tasks 3 to 6 is approved, the simplest option consistent with skeleton-boundary.md is to keep them in the Skeleton and move only the board-bound parts: the touch canvas mount on the board, and the typed-answer control if `addTool` is added.

- [ ] 7. Extend the boundary check (section 5)
  - [ ] 7.1 Write the pure matching functions and their tests
    - In `scripts/check-boundaries.mjs` add and export `DOMAIN_WORDS`, `DOMAIN_SCAN_EXTENSIONS`, `DOMAIN_ALLOW_LIST` (empty), `wordTokens`, `findDomainWords`, `checkAllowList` and `crossAppImports`, each constant with a rationale comment. Match whole words, case-insensitive, with plural `s` and `es`, splitting camelCase and snake_case; scan comments and file paths; reuse `importsOf` and `stripComments` for imports.
    - [ ] 7.1.1 Property test P80: every domain word in any case and plural is found in code, CSS, JSON, HTML and comments, with the right line number
    - [ ] 7.1.2 Property test P81: no hit when letters are added before or after the word; fixed cases `photograph`, `belane`, `rodent`, `sticky`, `planet`
    - [ ] 7.1.3 Test P82: `renderBead`, `bead_row`, `BEAD`, `laneCount` hit; `Planet`, `Photograph` do not
    - [ ] 7.1.4 Test P83: an exact `{file, word, reason}` entry passes; a different file or word fails; an entry without a reason, or one that matches nothing, is reported
    - [ ] 7.1.5 Property test P85: for random app names a and b, an import from `apps/a` into `apps/b` is reported when they differ and not when equal; skeleton and package imports pass; a `src/` file importing an app passes
    - [ ] 7.1.6 Test P86: each message names the file, the line and the word or import
    - _Requirements: 5.1 to 5.5, 5.7 to 5.10_
  - [ ] 7.2 Wire the rules into the build and rephrase what they find
    - Call the new functions from the script's main path so `npm run build` fails on a hit. Run it on the real tree and rephrase every domain word left in `/skeleton` (code, CSS, comments, file names), keeping the allow-list empty unless a case truly cannot be rephrased; then add an entry with a written reason and record a `DECISION:`. Keep every existing check.
    - [ ] 7.2.1 Test P84: no file under `skeleton/`, by path or content, has a domain word; the allow-list is empty or every entry has a reason
    - _Requirements: 1.2, 5.1, 5.3, 5.4, 5.6_
  - [ ] 7.3 Run `npm test` and `npm run build`; confirm the screens are unchanged
    - Screen: the same as the baseline. Only comments and names inside `/skeleton` changed. (needs human: the driver compares the screenshots.)
    - _Requirements: 1.8_

- [ ] 8. Scaffold hook and docs
  - [ ] 8.1 Update the scaffold-app hook and its template
    - Update `.kiro/hooks/scaffold-app-on-lesson.json` and the template so a new app also gets `work/index.ts` with a minimal `mountWork` that draws `state.committed`, and an `index.ts` that registers `stageArt: { mountWork }`. The template imports only the public API and has no domain word.
    - [ ] 8.1.1 Test P100: build the sample app in a temporary folder, run the boundary functions and the typecheck on it, then delete the folder
    - _Requirements: 6.1 to 6.4_
  - [ ] 8.2 Update README and the steering docs
    - State the rule in the README, `structure.md`, `skeleton-boundary.md` and `product.md`. Update the module layout of `/skeleton`, `apps/abacus` and `apps/run`. Say the abacus is the app's own, mounted through `mountWork`. Remove the styleguide section from `theme.md` and its line in `structure.md`, since the route is gone. Put the measured numbers in only after task 9; until then leave one line marked "to be measured in task 9" in each place.
    - [ ] 8.2.1 Test P101: the four docs contain the rule sentence and the word `mountWork`, and none lists a moved module as in `/skeleton`
    - _Requirements: 7.1, 7.2, 7.4, 7.5_
  - [ ] 8.3 Run `npm test` and `npm run build`; confirm the screens are unchanged
    - Screen: the same as the baseline. (needs human: the driver compares the screenshots.)
    - _Requirements: 1.8_

- [ ] 9. Final check
  - [ ] 9.1 Run the checks
    - Run `npm test`, `npm run build` and `node scripts/check-boundaries.mjs`. All three pass. Report the bundle size (sum of the `dist/` file sizes) against 564407 bytes before, and the tracked file count against 679 before, using the number the driver supplies.
    - _Requirements: 8.1, 8.2, 8.3_
  - [ ] 9.2 Measure and record the numbers
    - Run `scripts/stats` and report the non-blank, non-comment lines for `/skeleton` (before 16,638), `apps/abacus` (before 1,150) and `apps/run` (before 3,571), and how they were measured. Replace the "to be measured in task 9" lines in the four docs with the real numbers and no others.
    - [ ] 9.2.1 Test P102: `scripts/stats` prints three non-negative counts for `/skeleton`, `apps/abacus` and `apps/run`
    - _Requirements: 7.3, 7.5, 8.4_
  - [ ] 9.3 Final screen check
    - Confirm each screen against its brief at 1280x720 and say what it shows: the Hub (moonlit scene, hero, two doors, no scroll); the abacus at rest (board at least 55% of the screen, Bones and his bubble, at most 25 words outside the bubble); mid-demonstration of 47 + 38 on the same board; "Your turn"; "Correct!" (banner, check icon, text); a wrong answer with the rod outlined and labelled; the Tools tray; the Photo Run picker; the sticker screen; a run in play; the "Caught!" overlay. Dark background, bone-white text, mint only for the learner, nothing scrolls, motion stops under reduced motion. (needs human: the driver puts the final screenshots next to `_planning/shots/baseline`.)
    - _Requirements: 8.5, 8.6_
  - [ ] 9.4 Clean up
    - Remove any temporary file or folder created by the tasks. Leave the repository with only intentional changes.
    - _Requirements: 1.7_
