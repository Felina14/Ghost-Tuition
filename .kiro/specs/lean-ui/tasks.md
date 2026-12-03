# Implementation Plan

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Conventions for every task

- Follow `.kiro/steering` (skeleton-boundary, correctness, tech, accessibility, theme, structure, product, sign-accuracy). No App names or App ids in `/skeleton`. No `any` in the public API types. Do not change `requirements.md` or `design.md` of this spec.
- Requirement numbers (`Req n.m`) refer to `.kiro/specs/lean-ui/requirements.md`. `P<n>` refers to the Correctness Properties P1 to P18 in this spec's `design.md` (this spec's own numbering, not the skeleton-core numbering).
- Each property is one fast-check test in a file next to the module it tests, run with at least 100 cases. The `numRuns` value is already set once by `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file. Do not set it per test. Where a test is exhaustive (the four `resolveMotion` input combinations, the two canonical viewports) it says so.
- Overlap and fit tests use an independent plain rectangle-intersection function written in the test file, not `intersects` from the module under test.
- Pure logic is written and tested first (`rect`, `leanLayout`, `motion`, `sprites`). DOM code takes a `Document` and plain data and is tested in jsdom (`// @vitest-environment jsdom`). Nothing in the suite needs a camera, microphone, network or AWS call.
- Every named constant is added to `skeleton/constants.ts` with a comment on how its value was chosen, from the constants table in `design.md`.
- Reuse what immersive-ui tasks 1 and 2, first-run-fixes and camera-mirror-fix built. Existing code changes only where `design.md` says so. Existing screens move elements into the new slots; they are not rewritten. Keep every existing test passing after every task.
- Apps (`/apps/*`) are not edited except `apps/sign/README.md` (one line). Judging, gate, tracking, voice, Checkers and lesson content are not touched (Req 6.2).
- Tasks marked **(needs human)** cannot be completed or verified by an automated agent. They need a person looking at a real browser, a real camera, or a screen reader. Do the code part where one is listed, then leave the human check open.
- Do not commit or run git, deploy, or create AWS resources as part of any task. Put no credential or secret in any file.

## Tasks

- [x] 1. Constants and rectangle helpers
  - [x] 1.1 Add the lean-ui constants to `skeleton/constants.ts`
    - `LEAN_BAR_PX`, `LEAN_ACTION_ROW_PX`, `LEAN_PAD_PX`, `LEAN_TEACHER_ROW_PX`, `LEAN_WORK_MIN_PX`, `LEAN_BUBBLE_MIN_PX`, `LEAN_CAMERA_MAX_FRACTION`, `LEAN_CAMERA_ASPECT`, `LEAN_WIDE_CAMERA_COLUMN_FRACTION`, `LEAN_WIDE_TEACHER_FRACTION`, `LEAN_TEACHER_MAX_PX`, `LEAN_PHONE_TEACHER_PX`, `AMBIENT_BOB_PX`, `AMBIENT_GHOST_MAX`, `AMBIENT_GHOST_SIZE_PX`, `LEAN_MOTION_STORAGE_KEY`, each with a rationale comment. Do not export any from `skeleton/index.ts`.
    - Extend the constants test: `AMBIENT_GHOST_MAX` is 4 and at least `AMBIENT_HUB_GHOSTS`, `LEAN_CAMERA_MAX_FRACTION <= 0.25`, `LEAN_PAD_PX` equals the `--bones-space-3` token value (read from `tokens.css`), `AMBIENT_GHOST_SIZE_PX + 2 * AMBIENT_BOB_PX <= LEAN_BAR_PX`, `LEAN_ACTION_ROW_PX >= 56`, and the existing `AMBIENT_*` checks still hold.
    - _Requirements: 3.6, 4.2, 5.1, 5.8, 6.1_
  - [x] 1.2 Add `skeleton/stage/rect.ts`
    - `Rect`, `intersects` (open intervals: touching edges do not intersect), `grow`, `contains`.
    - Property test (fast-check): `intersects` is symmetric; a rect never intersects a rect entirely to its right; `grow(r, 0)` equals `r`; `contains(grow(r, k), r)` for `k >= 0`; checked against a separately written reference in the test.
    - _Requirements: 3.9, 5.3, 9.3_
  - [x] 1.3 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 2. Pure logic: `leanLayout`
  - [x] 2.1 Write `skeleton/stage/leanLayout.ts`
    - `leanLayout({vw, vh, airOn})` returns `bar`, `work`, `teacher`, `bubble`, `action`, `camera` (or `null`), `tray`, `wide` and `contentHeight`, by the algorithm in `design.md` (wide beside the work at `STAGE_WIDE_MIN_PX` and up, phone below; wide camera at the bottom of the teacher column; phone camera in the action row; tray over the teacher column, or the teacher and action rows on a phone). Pure, total over 320x480 and up, deterministic, sizes clamped positive.
    - _Requirements: 3.2 to 3.5, 3.8, 3.9, 4.2, 4.3_
  - [x] 2.2 Write the layout tests (P6, P7, P8, P9)
    - Exhaustive: both canonical viewports (1280x720 and 390x844, named constants with a comment on why), air off and on: every slot inside the viewport, `contentHeight <= vh`, the work rect is the largest slot, the bubble is at least `LEAN_BUBBLE_MIN_PX` high on the wide viewport.
    - Property: for random `vw` 320 to 1920, `vh` 480 to 1080 and `airOn`: all slots have positive size; none intersects the work rect or another slot (the tray may cover the teacher column but never the work); work sides are at least `LEAN_WORK_MIN_PX`; `wide` equals `vw >= STAGE_WIDE_MIN_PX` (recomputed in the test); teacher and bubble are right of the work at 900 and up and below it under 900; the camera is `null` when air is off, and with air on its width is at most 25% of `vw`, its height at most 25% of `vh`, and it does not intersect the work; the function is deterministic.
    - _Requirements: 3.1 to 3.5, 3.8, 3.9, 3.10, 4.1 to 4.3, 9.3_
  - [x] 2.3 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 3. Pure logic: motion setting
  - [x] 3.1 Write `skeleton/ambient/motion.ts`
    - `resolveMotion(reducedMotion, userOn)` and `createMotionStore({ reduced, storage? })` with `get`, `subscribe`, `setUser`, `setReduced`, `userOn`, `canTurnOn`. The store sets `html[data-motion]`, calls the existing `applyMotion`, and saves the choice under `LEAN_MOTION_STORAGE_KEY`. A storage error is ignored.
    - _Requirements: 5.5, 5.6_
  - [x] 3.2 Write the motion tests (P11)
    - Exhaustive: all four input combinations (`resolveMotion` is `off` whenever `reducedMotion` is true).
    - Property: over random event sequences (`setUser`, `setReduced`, subscribe and unsubscribe) the state is `off` whenever reduced motion is true, `canTurnOn()` is false while it is, the user can always turn motion off, `data-motion` follows the state, and a throwing storage never throws out of the store.
    - _Requirements: 5.6, 9.4_
  - [x] 3.3 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 4. Pure logic: ghost placement and movement
  - [x] 4.1 Write `skeleton/ambient/sprites.ts`
    - `Ghost`, `ghostRect` (sprite plus `AMBIENT_BOB_PX` on both sides), `staticSpots(count, bounds, keepOut, size)`, `initGhosts(count, seed, bounds, keepOut)`, `stepGhosts(ghosts, dtMs, bounds, keepOut)`. Seeded, no `Math.random`. `dt` clamped to `AMBIENT_FRAME_MS * 4`. A move that would touch a grown keep-out rect or leave the bounds is undone and that velocity axis reflected. A ghost inside a keep-out rect after a change is moved to the nearest free spot or set `visible: false`. Speed is `AMBIENT_GHOST_SPEED_PX_S`. No bat.
    - _Requirements: 5.1, 5.3, 5.4, 5.8_
  - [x] 4.2 Write the sprite tests (P13, P14)
    - Property: for random viewports (320x480 to 1920x1080), air on and off, tray open and closed, a random dialog rect or none, random seeds and `dt` sequences (including very large ones): at the start and after every step each visible `ghostRect` intersects none of the keep-out rects (work, teacher, bubble, camera, tray, dialog) grown by `AMBIENT_KEEP_OUT_MARGIN_PX` and lies inside the viewport; the same holds right after the keep-out list is replaced; the visible count is at most `AMBIENT_GHOST_MAX` and at most the requested count; no speed exceeds `AMBIENT_MAX_SPEED_PX_S`; the same seed gives the same result. `staticSpots` returns spots inside the bounds and outside every grown keep-out rect, and fewer (down to none) when no room is free.
    - _Requirements: 5.1, 5.3, 5.4, 5.8, 9.5_
  - [x] 4.3 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 5. UI components: scene, frame, tray, stylesheet
  - [x] 5.1 Write `skeleton/ui/scene.ts`
    - `sceneSvg(doc)`: one inline SVG with a moon, two hill silhouettes and two fog bands, token fills only, `aria-hidden="true"`, no bat, no graveyard, no stars layer.
    - Test (P5): it is an `svg`, `aria-hidden`, contains a moon, hills and fog elements, and has no literal colour in any `fill` or `stroke`.
    - _Requirements: 1.7_
  - [x] 5.2 Write `skeleton/ui/components/leanFrame.ts`
    - `leanFrame(doc, { view })` with the slots `bar`, `work`, `teacher`, `bubble`, `action`, `camera`, `tray`, `setWide`, `setPrimary(button)`. DOM order is the tab order: bar, work, bubble, action, tray toggle, then the camera slot. The bubble slot is `aria-live="polite"`. `setPrimary` leaves exactly one primary button in the action slot. A `ResizeObserver` (or a `resize` listener) calls `setWide` from `STAGE_WIDE_MIN_PX`.
    - _Requirements: 3.3 to 3.7, 7.1, 7.2_
  - [x] 5.3 Write `skeleton/ui/components/toolsTray.ts`
    - `toggle` (`aria-expanded`, `aria-controls`, icon change), `panel` (`role="region"`, hidden when collapsed), `add(id, el, disabledReason?)`, `open`, `close`, `isOpen`. Collapsed by default. Esc closes and returns focus to the toggle. An unavailable tool stays in the tray, disabled, with a text reason. The panel is an overlay, never in flow, with its own internal scroll, no backdrop and no focus trap.
    - _Requirements: 3.7, 3.8, 7.1_
  - [x] 5.4 Add the `motion` and `tools` ids to `BarControlId` in `topbar.ts`
    - Generic ids only, in the fixed control order. The Motion control uses `aria-pressed` and an icon change, with the text "Motion on" / "Motion off", and the text "Motion is off because your device asks for less motion" under reduced motion. Existing top bar tests keep passing.
    - _Requirements: 5.6, 7.3_
  - [x] 5.5 Write `skeleton/ui/lean.css`
    - Tokens only, no literal colours. `.bones-lean` is `display: grid; height: 100dvh; overflow: hidden` with named areas and `minmax(0, 1fr)` tracks so the work shrinks to fit; the beside/below switch at the `STAGE_WIDE_MIN_PX` breakpoint; the Corner_Camera slot with size from CSS variables set from `leanLayout().camera`; the tray overlay positions; buttons 56px (primary) and 44px (others); `:focus-visible` ring; ghost sprites and fog animated only under `html[data-motion="on"]` with periods of 3 s or more; static otherwise.
    - Stylesheet test (P10, P12, P14), parsing the file as text like `components.css.test.ts`: `100dvh`, `overflow: hidden` on `.bones-lean`, a `:focus-visible` rule, no literal colours, the breakpoint equals `STAGE_WIDE_MIN_PX`, the pad equals `LEAN_PAD_PX`, no `animation` or `transition` on `.bones-ambient *` or the fog outside the `data-motion="on"` selector, no loop period under 3 s, minimum button heights.
    - _Requirements: 3.6, 5.5, 5.8, 7.3, 7.5_
  - [x] 5.6 Write the component tests (P9, P10)
    - jsdom: slots exist in the tab order; the bubble is `aria-live="polite"`; `setPrimary` twice leaves one primary button; the tray toggle has `aria-expanded` and `aria-controls`; opening and closing the tray leaves the work slot's attributes and style unchanged; Esc closes it and focus returns to the toggle; an unavailable tool is present, disabled, with its reason.
    - _Requirements: 3.7, 3.8, 7.1, 7.2_
  - [x] 5.7 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 6. Ambient layer (DOM)
  - [x] 6.1 Write `skeleton/ambient/layer.ts`
    - `ambientLayer(doc, win, motion, count)` returns `element` (`aria-hidden="true"`, `pointer-events: none`, no focusable child), `setKeepOut(rects)`, `setBounds(rect)`, `destroy()`. Ghosts are the existing `ghostSvg`, moved with `transform: translate3d`, no layout reads in the loop. `count` is `min(AMBIENT_HUB_GHOSTS or AMBIENT_STAGE_GHOSTS, AMBIENT_GHOST_MAX)`. The loop uses `requestAnimationFrame` limited to `AMBIENT_FRAME_MS`, runs only while motion is `on` and the tab is visible, cancels on `visibilitychange` to hidden and resumes on visible only if motion is `on`. When motion is `off` it places ghosts once at `staticSpots` and runs no loop. It grows every keep-out rect by `AMBIENT_KEEP_OUT_MARGIN_PX`.
    - _Requirements: 5.2 to 5.5, 5.7_
  - [x] 6.2 Write the layer tests (P12, P15)
    - jsdom with fake `requestAnimationFrame`, `matchMedia`, `visibilityState` and `localStorage`: the layer is decorative (attributes, no focusable descendant); under reduced motion or the toggle off it schedules no frame and ghosts sit at `staticSpots` and do not move; the toggle cannot turn motion on against the OS setting; hidden tab cancels the frame, visible resumes only when motion is `on`; `destroy` removes listeners and the element; after `setKeepOut` with a rect covering a ghost, the ghost is moved or hidden before the next frame.
    - _Requirements: 5.2, 5.3, 5.5, 5.7, 9.4_
  - [x] 6.3 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 7. Hub and routing in the shell
  - [x] 7.1 Simplify `renderHome` and the Hub model in `skeleton/shell/home.ts`
    - Scene behind, hero (waving Bones, "Ghost Tuition", the tagline), the existing compact `appCard` doors for visible Apps (featured first, then `(order, id)`), the `authorCard`, and the single footer line `FOOTER_LINE` ("Ghost Tuition is a practice companion, not a replacement for teachers."). Set `PRACTICE_NOTICE` to the same string and show it once, in the footer. Remove the hero primary button, the per-card "Practise without the camera" button and the on-page failures panel. Failures go to `diagnostic`, and show in a small dev-only `<details>` only when `import.meta.env.DEV` is true. Add the ambient layer with `AMBIENT_HUB_GHOSTS` ghosts and the Motion control to the Hub top bar.
    - Update only the existing assertions that expect the old footer words or the old four-door Hub (`skeleton/shell/shell.test.ts`, `skeleton/shell/home.test.ts`, and any test that reads the removed hero button or failures panel). Change nothing else in those tests.
    - _Requirements: 1.1 to 1.4, 1.6 to 1.9, 5.1, 6.5_
  - [x] 7.2 Wire the hash router into `skeleton/shell/shell.ts`
    - Call `startHashRouter` with `knownRouteIds()` and views `hub`, `app`, `author`, `styleguide` that call the existing `showHome`, `selectApp`, `showAuthor` and styleguide code. `app(id)` calls `selectApp(id, camera)` with `camera` true only for an App that declares landmarkers (the existing explanation screen still comes first, so a direct load never opens the camera). Each view returns the existing screen cleanup. Doors, the author card and the top bar back control set `location.hash` with `routeHash`. Set `document.title` with `routeTitle`. Keep `startRouter` in `route.ts` for its current tests.
    - _Requirements: 2.1 to 2.5, 4.1_
  - [x] 7.3 Write the Hub and route tests (P1, P2, P3)
    - jsdom with the real registry: the doors are Phantom Abacus, Photo Run, then "Make your own lesson"; Bones Sign, Ghost Writer and Air Braille have no door; each door is one focusable element with an accessible name; the footer line appears exactly once; no `video`, camera control or load error on the Hub; the direct route of a hidden App still resolves.
    - Property (fast-check): for random manifest sets (`hidden`, `featured`, `order`) the doors are exactly the non-hidden Apps, featured first then by `(order, id)`.
    - Routes: with a fake host, `#/`, `#/abacus`, `#/run` and `#/author` each build exactly one screen after tearing down the previous one; Back to `#/` shows the Hub; an unknown or reserved hash shows the Hub with `UNKNOWN_ROUTE_MESSAGE`; the title starts with "Ghost Tuition"; the Photo Run route id is `run`; `getUserMedia` is never called by a direct load.
    - _Requirements: 1.1 to 1.4, 1.6, 1.8, 1.9, 2.1 to 2.5, 7.4, 9.1, 9.2_
  - [x] 7.4 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 8. Lean App screen: mount existing elements into the slots
  - [x] 8.1 Move the lesson screen onto `leanFrame` in `skeleton/shell/lessonScreen.ts`
    - Put the board or runner canvas in `work`, the existing avatar in `teacher`, the existing `speechBubble` in `bubble`, the current step's primary `button` in `action` through `setPrimary`, and `cameraPreview` (or its text placeholder) in `camera` only while the `airSwitch` is on. Move Retry, Undo, Redo, Clear, typing, language, Ask, the captions log and per-finger settings into the tray, with their handlers unchanged. App keyboard shortcuts stay bound on the frame root so they work with the tray closed. The status dock stays below the work area and never covers the work or the Corner_Camera. Add the Motion and Tools controls to the top bar. Create the ambient layer with `AMBIENT_STAGE_GHOSTS`, and give it the rects from `leanLayout()` (work, teacher, bubble, camera, open tray, open dialog) on resize and whenever the tray or a dialog opens or closes. Set the camera CSS variables from `leanLayout().camera`. Do not touch the gate, Checkers, `convention.ts`, the session or the lesson engine.
    - Update only existing selectors that point at the old two-panel DOM (`.bones-panel`, the "Bones shows you" heading) to the new slots, and change nothing else in those tests.
    - _Requirements: 3.1 to 3.8, 4.1 to 4.6, 5.3, 6.2, 6.5, 7.1_
  - [x] 8.2 Write the screen test in jsdom (P10)
    - With the existing fake avatar, tracker and session doubles: one `.bones-lean` per route screen; exactly one primary button at a time; every control other than the primary is inside the tray; with the air switch off there is no camera element and no camera started; with it on the preview is in the camera slot; the tray toggle is last in tab order before the camera slot; shortcuts work with the tray closed.
    - _Requirements: 3.7, 4.1, 4.2, 7.1_
  - [x] 8.3 Show only the controls the App's declared inputs need (browser-test finding 1)
    - In `skeleton/shell/lessonScreen.ts` build the pen ("Pen up, hold P to write"), Done, Clear, typed-answer field with Submit, and language selector with hold-to-talk only for the inputs in the manifest `inputs` (`air` or `touch`, `typed`, `voice`). An App that declares none of them shows none. Any of them that does apply goes in the tray (`ToolsTray.add`), never under the work area, unless it is the one Primary_Action. No App name, id or flag in `/skeleton`. Do not change the input slots, the checkers or the interpreters.
    - Test (jsdom, P10): mount the abacus manifest and check there is no pen, Done, typed-answer, Submit, language or hold-to-talk control anywhere outside the tray, and none at all if the manifest declares none; mount sample manifests that declare `air`, `typed` and `voice` and check each control is present, inside the tray, with its keyboard shortcut still working with the tray closed.
    - _Requirements: 3.7, 3.11, 6.2, 6.3, 9.8_
  - [x] 8.4 Keep the feedback, the bubble and "Ask Bones" in view (browser-test finding 2)
    - Add a `feedback` rectangle to `leanLayout` (inside the bubble slot, with the ask control below the bubble text) and mount "Correct!" and the other result feedback, the speech bubble and the ask control there: beside the Work_Area from 900px, directly under it below 900px. Nothing of the three may fall below the fold at 1280x720.
    - Test (pure, fast-check): at 1280x720 and 390x844 (air off and on) the feedback, bubble and ask-control rectangles are inside the viewport and do not intersect the work; beside the work from 900px up and below it under 900px; the bubble keeps at least `LEAN_BUBBLE_MIN_PX` on the wide canonical viewport. Extend the property test over 320x480 to 1920x1080.
    - _Requirements: 3.3 to 3.5, 3.12, 9.9_
  - [x] 8.5 Leave a gap between the beads and the beam (browser-test finding 3)
    - Add `BOARD_BEAM_GAP` to `skeleton/board/layout.ts` with a comment on how the value was chosen (start: one third of a bead height). Place the upper bead at least that far above the beam and the lower beads at least that far below it in every state. The renderer and the hit-testing read the same layout numbers. Do not change the abacus state, the move rules or the checker.
    - Test (`skeleton/board/layout.test.ts`): for every state 0 to 999 on a three-rod board (exhaustive, with an independent reference computing bead rectangles from the state), no bead rectangle overlaps the beam or another bead, and the gap to the beam is at least `BOARD_BEAM_GAP`. The existing board tests stay green.
    - _Requirements: 3.13, 9.10_
  - [ ] 8.6 Check both screens in a real browser at 1280x720 and 390x844 **(needs human)**
    - Open `#/abacus` and `#/run`: no page scroll, the board or runner fully visible, Bones and bubble beside (wide) or below (phone), one primary button, the tray opening without moving the work, the Corner_Camera small with a real camera in Air mode, mirrored with the learner's right hand on the right, ghosts never over the work, Motion toggle and OS reduced motion both stopping all drift. Read the bubble text at the real size. Check that the abacus shows no pen, Done, typed-answer or voice controls outside the tray, that "Correct!", Bones's bubble and "Ask Bones a sum" are visible beside the board at 1280x720 with no scrolling, and that the beads leave a clear gap at the beam in a few states (also in Decision 16). Note any size in `design.md` Decision 13 that needs tuning.
    - _Requirements: 3.1 to 3.5, 3.11 to 3.13, 4.2 to 4.4, 5.4 to 5.6_
  - [x] 8.7 Checkpoint: run the full test suite and `tsc --noEmit`.

- [x] 9. Styleguide, content and docs
  - [x] 9.1 Add the new sections to `skeleton/shell/styleguide.ts`
    - "Hub scene and doors", "Lean screen" (a `leanFrame` at 1280x720 and 390x844 with placeholder work, Bones, bubble, one primary action, the tray closed and open), "Corner camera" (the slot with a placeholder image, no camera), "Ghosts" (the layer in a bordered sample box, once with motion and once static). Add them to `STYLEGUIDE_SECTIONS`. Fixed sample data; no camera, voice or network; keyboard-navigable; no App names.
    - Extend the styleguide test: every new heading exists, no `video` and no network call, no App name in the output.
    - _Requirements: 8.1, 8.2_
  - [x] 9.2 Mark Bones Sign experimental in `apps/sign/README.md`
    - Add one line at the very top: "Experimental: hidden from the hub and not part of the current release." Keep the practice-companion statement, the citations table and all other text unchanged. Do not edit `apps/sign/lesson.json` (it already sets `hidden: true`).
    - _Requirements: 1.3, 1.5_
  - [x] 9.3 Update the root README
    - One short section: Ghost Tuition is Phantom Abacus and Photo Run; the Hub shows two Apps; the other three are experimental and reachable by direct route for development; the lean one-screen layout, the Corner_Camera in Air mode, the ghosts and the Motion toggle. Keep the practice-companion statement (`tests/final-checks.test.ts` reads it).
    - _Requirements: 1.3, 1.6, 5.6_
  - [x] 9.4 Hub hero names only the two Apps (browser-test finding 4)
    - In `brand.ts` (host copy, outside `/skeleton`) set `HOME_SUBLINE` to "Abacus and Photo Run, taught by Bones, for anyone your hands can learn." Check `index.html`, the README and the Hub for any other line that names sign, writing or Braille next to the hero, and fix only those.
    - Test (jsdom, in `skeleton/shell/leanHub.test.ts` and a host test for `brand.ts`): the hero sub-line equals the sentence; the Hub's text and attributes contain no title or id of any App whose manifest sets `hidden: true`, with the list read from the real manifests through `discoverRegistry`; and no door, icon or status line for such an App.
    - _Requirements: 1.10, 1.11, 9.11_

- [x] 10. Final checks
  - [x] 10.1 Run `npm test`, `npm run build` and `tsc --noEmit`
    - All property tests run at least 100 cases; P1 to P18 are present and map to the requirements in `design.md`; every existing test passes; no test needs a camera, microphone, network or AWS call.
    - _Requirements: 6.5, 9.1 to 9.7_
  - [x] 10.2 Write the manifest and scope test (P4, P16)
    - In the host `tests/` folder: every real `apps/*/lesson.json` loads through `discoverRegistry` with no failures; `apps/sign/lesson.json`, `apps/ghostwriter/lesson.json` and `apps/braille/lesson.json` set `hidden: true`; `apps/sign/README.md` starts with the experimental line and still has its practice-companion sentence. Extend the existing name-scan and import-boundary tests to `skeleton/ambient/`, `skeleton/stage/leanLayout.ts`, `skeleton/stage/rect.ts` and `skeleton/ui/scene.ts`: no App names, no import from `apps/`. Check `skeleton/index.ts` exports are unchanged and no new file contains a credential pattern.
    - _Requirements: 1.3, 1.5, 6.3, 6.4, 9.6_
  - [x] 10.3 Run the boundary check
    - Confirm `/skeleton` has no App names, `/apps` imports only the skeleton public API, and no file under `server/`, `power/` or the Apps was changed except `apps/sign/README.md`.
    - _Requirements: 6.2, 6.3_
  - [ ] 10.4 Final accessibility and look pass **(needs human)**
    - Keyboard-only run through the Hub, each App screen, the tray (Esc returns focus), the Motion toggle and the air switch; a screen reader (VoiceOver or NVDA) reading the Hub doors, the bubble live region and the tray; text contrast on the scene and the new panels; the look of the scene and ghosts (friendly-spooky, not scary); ghost cost on a low-end phone with the camera on.
    - _Requirements: 5.5, 5.6, 7.1 to 7.5_
