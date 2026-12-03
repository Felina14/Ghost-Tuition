# Implementation Plan

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Conventions for every task

- Follow `.kiro/steering` (skeleton-boundary, correctness, tech, accessibility, theme, structure). No App names or App ids in `/skeleton`. No `any` in the public API types.
- Requirement numbers (`Req n.m`) refer to `.kiro/specs/lean-skeleton/requirements.md`. `P<n>` refers to the numbered Correctness Properties in `design.md`, numbered P58 to P79. Properties of earlier specs that still apply (abacus, lesson engine, board, cutout) must keep passing.
- Each property is one fast-check test, in a file next to the module it tests, run with at least 100 cases. `numRuns` is already set once by `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file. Do not set it per test. Where a spec says exhaustive, enumerate instead.
- Pure logic first, then UI, then content and docs, then the final check. Inside "UI" the order is: remove the entry points and callers of a removed part, then the module it used (Req 9.2). The task order differs from the table in `design.md` in one way: the loader and the cutter move come first (task 1), because that task is additive pure logic and leaves the old code in place. `design.md` is not edited (Decision 1 below).
- **Tests and build are green at the end of EVERY task** (`npm test` and `npm run build`). A removed module's tests are removed in the same task as the module. Cross-app tests (`publicApi.test.ts`, `constants.test.ts`, `leanConstants.test.ts`, `immersiveConstants.test.ts`, `shell.test.ts`, `boundary.test.ts`, `check-boundaries.test.ts`, hook tests) are updated in the same task (Req 9.3).
- **Before deleting anything**, search the working tree (grep or the editor, never git) for each path and exported name being deleted, in `skeleton`, `apps`, `src`, `scripts`, `tests` and `.kiro/hooks`. A hit in a kept file is fixed in the same task. If the hit is tangled with something both apps need, stop that item, add a line `TANGLED: <item> - <what is tangled>` under the task in this file, add it to the Tangled section of the final report, and carry on with the rest (Req 3.7, 9.6).
- Delete by removing files in the working tree only. Do not run git, `rm -rf` on anything outside the listed paths, deploy, or create AWS resources. The driver commits one commit per task (Req 9.4, 9.5).
- No new feature, no new dependency, no new UI (Req 9.7). Edits inside kept files remove branches, fields, lines and imports only, except the one new loader in task 1.
- No secrets or credentials in any file. The relay's IAM policy files go with `server/`.
- Do not touch the look or behaviour of Home, Phantom Abacus or Photo Run otherwise. Any task that edits a screen ends with a 1280x720 check against the brief in `theme.md` (Look bar) and states what the screen now shows: what fills it, sizes, colours, motion, and what must NOT appear.
- Tasks marked **(needs human)** need a person looking at a real screen, or the driver's headless screenshots. Do the code part where one is listed, then leave the human check open.
- Use Context7 for the `@mediapipe/tasks-vision` interactive segmenter API before writing the loader in task 1, as `tech.md` requires.

## Tasks

- [x] 1. Segmenter loader and the cutter move (pure logic, additive)
  - [x] 1.1 Add `skeleton/mediapipe/` with `createInteractiveSegmenter`
    - Copy only the segmenter parts of `tracker/config.ts` and `tracker/landmarkers.ts` (`resolveModelUrls` reduced to `wasmBase` and the segmenter model, `InteractiveSegmenterLike`, `MaskLike`, the factory's `createSegmenter`). Add `SEGMENTER_DELEGATE = 'CPU'` to `skeleton/constants.ts` with the rationale from the design. Keep `MEDIAPIPE_VERSION`.
    - Signature: `createInteractiveSegmenter(urls?, load?)` returning `Promise<InteractiveSegmenterLike>`. Dynamic import of `@mediapipe/tasks-vision`. Env overrides `VITE_MP_WASM_BASE_URL` and `VITE_MP_SEGMENTER_MODEL_URL` only. A failed load rejects.
    - Export the function and the two interface types from `skeleton/index.ts`. Export `diagnostic` from `skeleton/index.ts` only if the moved Cutter needs it (Decision 4). The old tracker files stay untouched in this task.
    - _Requirements: 1.5, 3.2_
  - [x] 1.2 Write tests P58 and P59
    - P58: fake `load` records the delegate, URLs and model; a rejecting loader rejects. P59: `resolveSegmenterUrls` returns the env value when it is a non-blank string, else the pinned default, never empty (`fc` over optional strings, blanks, whitespace and non-strings).
    - _Requirements: 3.2, 4.9_
  - [x] 1.3 Move `skeleton/cutout/*` into `apps/run/cutout/*`, tests included
    - Move every file (cut-out logic, mask clean-up, fallback rules, sticker, dev check page, fixtures and tests). Change only import paths: `segmenter.ts` calls `createInteractiveSegmenter` from `skeleton/index`; other files import siblings relatively. Do not change behaviour.
    - Remove the cutout names from `skeleton/index.ts` and update `publicApi.test.ts`. Point Photo Run's imports at `apps/run/cutout`.
    - Register the dev check page through `apps/run/index.ts` so `src/main.ts` does not import an app deeply. If that needs a skeleton change that is not generic, stop that item and record it as TANGLED (Decision 5).
    - Update `scripts/check-boundaries.mjs` and its test so `apps/run/cutout/**` is checked like the rest of the app. Confirm `skeleton/` has no import from `apps/*`.
    - _Requirements: 3.1, 3.3, 3.4, 3.6, 3.7, 3.8_
  - [x] 1.4 Write tests P60, P61 and P62
    - P60: the moved cutout tests pass unchanged apart from import paths, plus one golden mask fixture. P61: float and uint8 masks of equal values give the same `MaskData` within 1/255. P62: the boundary check flags every forbidden use (`@mediapipe/*`, `getUserMedia`, `navigator.mediaDevices`, `AudioContext`, `WebSocket`, deep skeleton import) in a synthetic app file set, flags `apps/*` imports under `skeleton/`, and passes on the real tree.
    - _Requirements: 3.3, 3.4, 3.6, 3.8, 4.2_
  - [x] 1.5 Edit one sentence in `.kiro/steering/skeleton-boundary.md`
    - Change only the sentence that says apps never access MediaPipe, to say apps reach MediaPipe only through the loader in the skeleton public API. The forbidden-imports line stays.
    - _Requirements: 3.5_
  - [x] 1.6 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - Notes from the implementation (no TANGLED items; three small adjustments, each listed as a DECISION in the report):
    - `fitSize` is also used by `skeleton/stillImage/pick.ts`, so it moved to `skeleton/stillImage/fit.ts` and is exported from `skeleton/index.ts`; the rest of `browserIO.ts` moved with the cutter.
    - The cutter-only constants (`MASK_*`, `CUT_MAX_SIDE_PX`, `STICKER_*`, `OUTLINE_*`, `CROP_*`) moved with their tests to `apps/run/cutout/constants.ts`, because an app cannot deep-import `skeleton/constants`.
    - `setDiagnosticSink` is now exported from `skeleton/index.ts` (the moved sticker test needs it). The boundary script lets `apps/run/cutout/` use a private 2D canvas context; the dev check page is mounted from `src/main.ts` by its new path, as the other dev pages are.

- [x] 2. Dead skeleton code (pure logic and manifest)
  - [x] 2.1 Remove the stroke guide and ordered steps
    - Delete `strokes/guide.ts`, `guideDraw.ts`, `guideView.ts`, `session/steps.ts`, `manifest/steps.ts` and their tests. Remove the ordered-steps code from the session controller, slot router and `shell/lessonScreen.ts`, and the `guide` and `steps` manifest fields from parse, print, validate and types. Read Photo Run's use of `guideModes` first: keep the field if it only names the help level (Decision 6); record the question if unclear.
    - _Requirements: 2.1, 2.7, 2.8_
  - [x] 2.2 Remove the dot pad, the key-chord reader and the readout
    - Delete `skeleton/pad/`, `manifest/keysPad.ts`, `skeleton/readout/` and their tests; remove the `keys`, `pad` and `readout` manifest fields. Keep `session/keys.ts` and `ui/components/valueReadout.ts`.
    - _Requirements: 2.2, 2.3, 2.7_
  - [x] 2.3 Remove the beat-timed recap chant
    - Delete `recap/beat.ts`, `beatPlayer.ts`, `webBeatAudio.ts`, `chant.ts`, `chantView.ts`, their tests, and the `beatBpm` and `creativeStyle` recap fields. Keep the rest of `recap/`.
    - _Requirements: 2.4, 2.7_
  - [x] 2.4 Remove the sign citation rule
    - Remove `citation` and `requiresCitation` from `manifest/parse.ts`, `print.ts`, `validate.ts`, `types/lesson.ts` and `shell/notes.ts`, with their tests. Keep the abacus `sources` field.
    - _Requirements: 2.5, 2.7_
  - [x] 2.5 Remove `power/` and `scripts/run-ts.mjs`
    - Search first that no script, hook, test or doc calls them. Keep the `ghost` coach skin, the `hidden` flag and the icon ids.
    - _Requirements: 2.6, 2.9_
  - [x] 2.6 Update the public API and constants tests, then write P65
    - Remove the exports of every module deleted here from `skeleton/index.ts` and update `publicApi.test.ts` (Req 2.8). P65: both app manifests parse, and for random valid manifests built from the kept fields the parse result is the same value as before the change; a manifest with a removed field behaves like any unknown field does today (Decision 7).
    - _Requirements: 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.8_
  - [x] 2.7 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - Notes from the implementation:
    - TANGLED: the `keys` manifest field (2.2) - `session/keys.ts`, which this task keeps, is reached only through the `keys` field (the declared-key filter in the lesson screen). Removing the field would leave `keys.ts` dead, so the `keys` field, its validation (`manifest/keysIllustration.ts`) and the declared-key path stay. The pad, the readout and the Interpreter `indicators` hook are removed.
    - `guideModes` stays (Decision 6): Photo Run's manifest uses it only to name its help levels. Only the stroke-guide code that drew it is gone.
    - The Item `illustration` parser moved from `manifest/keysPad.ts` to `manifest/keysIllustration.ts`, because the illustration is not part of the pad.
    - `StepContext` and `StepSlot` stay as the generic context of the App's line hooks (`promptFor`, `noticeFor`): an item is one step. `itemContext` in `demo/instruction.ts` builds it.
    - The `strokes` demonstration visual, the demonstration canvas and `DEMO_STROKE_PX_PER_S` went with the stroke guide that drew them. The `dots` visual stays (not in the brief).
    - P65 is `tests/leanSkeletonManifest.test.ts`; the keys and illustration tests that were in `keysPad.test.ts` are in `manifest/keysIllustration.test.ts`.

- [x] 3. Hand tracking and Author Mode (UI entry points first, then modules)
  - [x] 3.1 Remove abacus Air mode
    - Delete `apps/abacus/airGesture.ts` and its tests. Remove the Air toggle, Air copy, `air` input, `landmarkers`, `airOptIn` and any `T` or `P` key binding from `lesson.json`, the interpreter, messages, captions and tests. Rod 0 stays the learner's right on the touch board (Req 1.9); check that the board layout tests still pass.
    - _Requirements: 1.1, 1.9_
  - [x] 3.2 Remove the camera UI from the shell
    - Remove the camera preview, calibration checklist, camera permission flow, hand overlay, tracking-loss banner and the Camera switch from `shell/` and the Settings and info sheets. Keep the manual Pause card. The gate keeps `Active` and manual `Paused`; `Calibrating` and tracking loss go (Decision 12). Remove the `airPen*`, `penControl` strokes modules and their tests.
    - _Requirements: 1.2, 1.3, 1.8_
  - [x] 3.3 Remove Author Mode and its route
    - Delete the `#/author` route and `skeleton/author/` (recording, takes, confusion panels), `checker/takes.ts`, the `recording`, `recordings` and `takes` manifest fields and their tests. An unknown route already shows Home; add no redirect (Decision 11 of the requirements' decisions list, item 11).
    - _Requirements: 1.4, 1.6, 1.7_
  - [x] 3.4 Delete the tracking modules
    - After the callers are gone, delete `skeleton/tracker/` (including `convention.ts`), `skeleton/zones/` and their tests; remove their exports and constants and update `publicApi.test.ts`, `constants.test.ts` and the abacus and shell tests that named them. Remove `landmarkers`, `normalisation` and `penHand` from the manifest parser, printer and types. The segmenter lives on in `skeleton/mediapipe/` from task 1. `@mediapipe/tasks-vision` stays.
    - _Requirements: 1.2, 1.5, 1.7, 1.8_
  - [x] 3.5 Write tests P66 (hand-tracking part), P67, P71 and P64 (camera part)
    - P66: abacus and Photo Run `lesson.json` have no `air` input, `landmarkers`, `airOptIn` or removed field. P67: `#/author` and any random `#/<word>` not in the route table resolve to Home (`fc.string`). P71: while manually paused no answer, bead move or recap commits, and after Resume the same input commits (random event sequences). P64: no `getUserMedia`, `navigator.mediaDevices` or `MediaRecorder` text under `skeleton/`, `apps/` and `src/`.
    - _Requirements: 1.1, 1.3, 1.4, 1.6, 1.7, 4.2_
  - [x] 3.6 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - [ ] 3.7 Check the Abacus and Home screens at 1280x720
    - State what each shows: the abacus board fills at least 55% of the screen, Bones with his bubble, the progress row, no Air switch, no camera text, nothing scrolls, at most 25 words outside the bubble. Home shows the moonlit scene, hero and two doors. Headless screenshots are taken by the driver. **(needs human)** if they cannot be taken.
    - _Requirements: 8.6, 8.8_
  - Notes from the implementation (no TANGLED items):
    - The gate is now `Active` or manual `Paused` only (`skeleton/gate/gate.ts`); the Shell always passes an Active gate and the manual Pause card in the lesson screen is the only pause. The hidden corner-camera slot left `leanFrame`; `airOn` in the pure layouts and the camera CSS stay for the task 6.3 sweep (they have readers or are CSS).
    - Removed with their tests: `skeleton/tracker/`, `skeleton/zones/`, `skeleton/author/`, `skeleton/recorder/`, `checker/takes.ts`, `gate/handNotices.ts`, `strokes/airPen*.ts`, `strokes/penControl.ts`, `shell/takes.ts`, `shell/requiredForItem.ts`, the preview, checklist, banner and air-switch components, `avatar/trail.ts`, `avatar/regions.ts`, the author card, `apps/abacus/airGesture.ts`, `tests/arbitraries.ts` and `tests/cameraMirrorFinal.test.ts`; the tracker, zone, mirror, author and pen-key constants (`PEN_KEY`, `HAND_NOTICE_MS`, `PAUSE_BANNER_MAX_HEIGHT_RATIO`, `AUTHOR_ROUTE_ID` and the rest with no reader).
    - The frame Checker helpers (`checker/pose`, `sequence`, `features`, `collector`, `landmarks`), `player/`, `types/frame` and the Look bar bone hand are kept: they still have importers (the public API, the demo player, the frame slot). With no camera they get no frames; whether they go is for the task 6 sweep.
    - The app-abacus properties A4 (tracking loss) and A17 (finger decision) are retired in `tests/abacus-final.test.ts`. skeleton-extensions P53 (cameraless gate) has a new property in `skeleton/shell/leanRoutes.test.ts`.
    - P64 (camera part) is `tests/leanSkeletonCamera.test.ts`; it exempts `skeleton/voice/mic.ts` (audio only, asserted `video: false`) until task 4.

- [x] 4. Voice (UI entry points first, then the client)
  - [x] 4.1 Remove the abacus spoken-answer UI
    - Remove "Say your answer", the hold-to-talk control, the language picker, the spoken path of "Ask Bones any sum", and `voice` and `speechLanguages` from the manifest, messages, captions, constants and tests. Keep the typed answer if the abacus shows it today (Decision 3 of the requirements' decisions list, item 3).
    - _Requirements: 4.1, 4.7_
  - [x] 4.2 Remove Bones's spoken voice from the shell
    - Remove the Voice button from the top bar and the voice, language and speech rows from the Settings sheet. Remove speech playback, the voice mode and the cooldown. Keep captions, sound effects (`skeleton/sound`) and the speech bubble with its deterministic text from the structured event.
    - _Requirements: 4.2, 4.3, 4.6_
  - [x] 4.3 Delete the voice client and relay protocol code
    - Delete `skeleton/voice/` parts for the Nova Sonic client, relay messages, builders, validators, microphone, audio, cooldown and mode, and `transcript/pushToTalk*` and `talkControl`. Keep what captions need (move the caption files into a captions-only module if they share a folder, no rename of public names), and keep `transcript/normalise.ts` only if the typed answer imports it. Remove `VITE_VOICE_RELAY_URL` and any other relay setting from code and config. Remove exports, constants (push-to-talk, transcript wait, relay limits) and tests that only served them.
    - _Requirements: 4.2, 4.3, 4.7, 4.8_
  - [x] 4.4 Write tests P64 (audio part), P73 and P74
    - P64: no microphone capture or speech audio code remains. P73: with a fake audio context, sound effects play on correct and mistake events and no speech audio path exists. P74: the bubble text for each kept coach event type is a pure, non-empty function of the structured event (`fc` over events).
    - _Requirements: 4.2, 4.3, 4.6_
  - [x] 4.5 Run `npm test` and `npm run build`; both must pass
    - The build still contains the server typecheck at this point; it goes in task 5.
    - _Requirements: 9.3_
  - [ ] 4.6 Check the Abacus screen at 1280x720
    - State what it shows: the top bar has no Voice button, no "Say your answer", no hold-to-talk, no language picker; bubble text and sound effects still work; nothing scrolls. **(needs human)** if the driver cannot take the screenshot.
    - _Requirements: 4.1, 4.2, 8.6_
  - Notes from the implementation (no TANGLED items):
    - Captions moved to `skeleton/captions/` (`events.ts` with `VoiceEvent`, `builders.ts`, `captions.ts`, `captionPanel.ts`) with a new text-only `coach.ts` (`createCaptionCoach`). The caption text is `captionFor(event)` as before; the 5 s voice cooldown is gone, so a repeated result gets its caption each time. The question caption drops "Spoken answers are not available right now."
    - Deleted `skeleton/voice/` (client, relay messages, builders, validators, mic, audio, cooldown, mode), `transcript/pushToTalk*`, `transcript/talkControl` and their tests, the Voice button and tray row, `typedLanguage`, `speechLanguages`, the `voice` input, `TALK_KEY` and the push-to-talk, transcript-wait, relay-recap and reconnect constants. `transcript/normalise.ts` stays (the typed answer imports it).
    - The recap's creative request was relay protocol code (Req 4.2), so `recap/relayAdapter.ts`, the `Requesting` and `ShowingCreative` phases, the "Made by AI" badge, the waiting note and `creativeStyle` went; neither App asked for a creative recap. skeleton-extensions P49 and P51 were rewritten for the plain recap; P48 (push-to-talk) is retired in `tests/extensions-checkpoint.test.ts`.
    - The relay's protocol types now live in `server/src/events.ts`, so the server still type-checks until task 5 deletes it. The `server-skeleton-import` exemption for `skeleton/voice/events` in `scripts/check-boundaries.mjs` is now unused; task 5.2 removes it with the other server rules.
    - Voice-only CSS (talk control, caption "hearing" line, recap badge) stays for the task 6.3 sweep.
    - P64 is now the full camera and microphone scan (`tests/leanSkeletonCamera.test.ts`); P73 is `tests/leanSkeletonSound.test.ts`; P74 is in `skeleton/captions/captions.test.ts`.

- [x] 5. Remove the server
  - [x] 5.1 Delete `server/` and its build hooks
    - Search first that nothing imports from `server/` (the boundary check forbids it). Delete the whole folder: source, tests, IAM policy files, Docker files and any deployment file used only by it. Remove `postinstall`, `test:server` and the server typecheck step from the `build` script in `package.json`. Do not run `npm install` against the network beyond what the package manager needs; do not hand-edit the lockfile (Decision 10).
    - _Requirements: 4.4, 4.8, 5.7_
  - [x] 5.2 Update the checks that named the server
    - Update `scripts/check-boundaries.mjs`, `scripts/check-boundaries.test.ts`, `scripts/hooks-scripts.test.ts`, `vitest.config.ts`, `tsconfig.json` and `.gitignore` entries that name `server/`. Remove dependencies and scripts that only the server used from the root `package.json`.
    - _Requirements: 4.4, 5.7, 5.9_
  - [x] 5.3 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - Notes from the implementation (no TANGLED items):
    - Nothing outside `server/` imported it (only boundary-test fixtures name the path as text). The folder is gone with its source, tests, IAM policies, Dockerfile, build script, example env and its own `package.json` and lockfile. The root lockfile never listed it, so it was not touched and `npm install` was not run.
    - `package.json`: `postinstall`, `test:server` and the server typecheck step of `build` are gone. No root dependency was used only by the server.
    - `scripts/check-boundaries.mjs` no longer walks `server/src` and has no relay rules (`server-skeleton-import`, `server-apps-import`, the `skeleton/voice/events` exemption). The `app-server-import` and `skeleton-server-import` rules stay, because `skeleton-boundary.md` still forbids importing anything under `/server`.
    - `vitest.config.ts` no longer includes `server/`; `tsconfig.json` and `.gitignore` never named it. The test-file lists in `tests/final-checks.test.ts`, `tests/lookFinal.test.ts` and `tests/extensions-checkpoint.test.ts` dropped `server/src`; skeleton-extensions P54 to P56 (relay protocol) are retired with the code they covered.
    - Only the README lines about the removed build hooks were corrected; the full README and steering rewrite is task 7.

- [x] 6. Sweep, trays and packages (content)
  - [x] 6.1 Hide an empty Tools tray button
    - In the shell, render the Tools toggle only when the app supplies at least one tool after filtering. Keep `aria-expanded`, `aria-controls`, collapsed by default, Esc closes and returns focus. The abacus tray holds only the typed answer (if kept), speed and keyboard help. Photo Run's controls do not change. Abacus keyboard shortcuts work with the tray closed. No new UI.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_
  - [x] 6.2 Write tests P68, P69 and P70
    - P68 (jsdom, `fc` over random tool lists including empty): the toggle exists if and only if the list is non-empty; when present it is collapsed, `aria-controls` points to an existing element, Esc closes and returns focus. P69: abacus tray content is exactly the kept tools and has no voice, language or air entry. P70: every bound abacus shortcut works with the tray collapsed.
    - _Requirements: 6.1, 6.2, 6.3, 6.5_
  - [x] 6.3 Remove specs, hooks, styles, constants and tests that only served removed parts
    - Delete `.kiro/specs/camera-mirror-fix`. Remove the voice, relay, Transcribe and Bedrock-recap parts of other specs only where a part is purely about them (Decision 8 of the requirements' decisions list, item 8). Remove hooks whose only purpose is a removed part; keep boundary, stats and related-test hooks and correct a path only if it names a removed one (Decision 9). Remove CSS, tokens, constants and constant tests with no remaining reader (search first). Remove steering, hook and README links to deleted specs.
    - _Requirements: 5.1, 5.4, 5.5, 5.6, 5.10_
  - [x] 6.4 Add the historical note to kept specs
    - After the title (and after an existing 2 Dec 2026 note) of each kept spec's `requirements.md` that mentions a removed part, add exactly: `> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.` Do not edit other text, and do not edit `lean-skeleton`'s own files here.
    - _Requirements: 5.2, 5.3_
  - [x] 6.5 Remove packages nothing imports
    - Search every dependency and dev dependency of the root `package.json` for an import. Remove the ones with none; keep `@mediapipe/tasks-vision`. Regenerate the lockfile with the package manager; add no package. If removal breaks the install, restore it and record TANGLED.
    - _Requirements: 5.7, 5.8, 9.7_
  - [x] 6.6 Write tests P76, P77 and P79
    - P76: every dependency is imported by at least one file and `package.json` has no server script. P77: each remaining hook command points at an existing file, and `check-boundaries.mjs` names no removed path. P79: each kept spec that mentions a removed part carries the exact note after its title.
    - _Requirements: 5.2, 5.3, 5.5, 5.7, 5.9_
  - [x] 6.7 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - [ ] 6.8 Check the Abacus and Photo Run screens at 1280x720
    - State what each shows. Abacus: a Tools button only if the tray holds something. Photo Run: its current controls and no empty tray button. Nothing scrolls, work object at least 55% of the screen, at most 25 words outside the bubble. **(needs human)** if the driver cannot take the screenshots.
    - _Requirements: 6.2, 6.4, 8.8_
  - Notes from the implementation (no TANGLED items):
    - The Tools toggle stays hidden until the tray holds a tool (`toolsTray().size()`); both apps' trays hold tools, so both still show it. Start (it only began a camera attempt) and the question box (only the voice relay answered it) left the lesson controls, so the abacus tray has no dead control. Pause, Motion, the captions log, Start over and End lesson stay in the tray: theme.md requires Pause, Motion and the captions log there on a Look bar screen.
    - Removed: `.kiro/specs/camera-mirror-fix`, the CSS for the camera preview, zones, calibration checklist, tracking-loss banner, Air switch, Author Mode, takes, the corner camera, the question box and the recap badge and waiting note; the take picker (`takePicker`, `pickerOptions`); `HAND_INDEX_TIP` and `TARGET_MIN_FPS`; `tests/singleFlipPoint.test.ts` and `skeleton/ui/previewCss.test.ts` (the pause-colour check moved to `skeleton/ui/pauseCss.test.ts`); the boundary script's server rules.
    - Kept: CSS for the old hub hero and cards and tokens nothing reads that the theme token table still defines; they did not serve a removed part. The `camera` grid area in `lean.css` stays so the lean grid keeps its shape.
    - No spec was purely about voice, the relay, Transcribe or the Bedrock recap, so only `camera-mirror-fix` went; every other spec that mentions a removed part got the note (`first-run-fixes` in its `bugfix.md`). `home-alive` names no removed part and has no note. No hook served only a removed part. Steering and README text about removed parts is task 7.
    - No package was removed: every dependency is imported or runs as a tool (`tsc`, `vite`, `vitest`, the jsdom environment, the `node` types), so the lockfile is unchanged.
    - P68 to P70 are in `tests/leanSkeletonTray.test.ts`; P76, P77 and P79 in `tests/leanSkeletonRepo.test.ts`.

- [x] 7. README, product, structure, tech and the steering line removals (docs)
  - [x] 7.1 Rewrite `README.md`
    - Say plainly: touch and keyboard only, no camera, no microphone, no server, and photos never leave the device. Drop the sections on the camera, Air mode, voice, the relay, relay deployment and Author Mode. Keep run, test, build and stats instructions that still exist.
    - _Requirements: 7.1, 7.2, 7.6_
  - [x] 7.2 Rewrite `product.md`, `structure.md` and `tech.md`
    - `product.md`: drop the camera and Nova Sonic "How it works" text, keep "Bones shows it, you try it, code checks it, the help fades.", add that photos never leave the device. `structure.md`: drop `server/`, `power/` and the camera and voice modules from the tree. `tech.md`: drop the pose, hand and face landmarkers, the 20 fps target, the relay, App Runner, the voice fallback line and the coordinate convention; keep Vite, TypeScript strict, Vitest, fast-check, static hosting, MIT, and MediaPipe only for the Interactive Segmenter.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 7.3 Remove the camera and voice lines from `accessibility.md`, `correctness.md` and `theme.md`
    - Remove only lines and sections that name a removed part (camera and microphone permission, Air Braille, tracking loss, mirroring, calibration, the camera stage and "Touch first, camera optional"). Keep keyboard, caption, colour, motion and contrast rules, deterministic judging and the three statuses, the Look bar, tokens and everything for the three screens (Decision 8).
    - _Requirements: 7.7, 7.8, 7.9_
  - [x] 7.4 Write tests P78 and P75 (source part)
    - P78: README and steering contain "no camera", "no microphone" and "no server", README and `product.md` contain "never leave the device", and no steering file names a removed module path as present. P75 (source part): no `ws://`, `wss://`, `amazonaws.com`, `VITE_VOICE_RELAY_URL` or credential pattern under `skeleton/`, `apps/`, `src/` and `index.html`.
    - _Requirements: 4.9, 7.1, 7.2, 7.9_
  - [x] 7.5 Run `npm test` and `npm run build`; both must pass
    - _Requirements: 9.3_
  - Notes from the implementation (no TANGLED items):
    - README: rewritten around "touch and keyboard only, no camera, no microphone, no server, photos never leave the device". The Air mode line, the voice and relay paragraphs, the reference laptop and measured frame rate sections, the camera, relay, Transcribe, Bedrock and Author Mode limits and the landmarker settings are gone; run, test, build, stats, the Look bar, design, accessibility and the Photo Run limits stay. One sentence says Photo Run's "Take a photo" hands over to the device's own camera app through the file picker.
    - `product.md`, `structure.md` and `tech.md` rewritten as Req 7 says. `accessibility.md` lost the Air Braille line, the camera and microphone permission line and the words "or camera gestures"; `correctness.md` lost the Nova Sonic, tracking-loss and mirroring lines. `theme.md` lost Calibration, the tracking-loss banner, the camera stage, "Touch first, camera optional", the camera switch on the app intro, the voice control and settings, the `#/author` route and the "Make your own lesson" styleguide door; the Look bar, tokens, motion and the screens are untouched. `skeleton-boundary.md` is not edited again: Req 3.5 allows exactly one changed sentence, and its remaining `/server` and voice-relay words are prohibitions, not present modules.
    - `tests/final-checks.test.ts` and `tests/docsConsistency.test.ts` asserted the reference laptop, the benchmark, camera and relay limits and the tracking-loss banner; those asserts contradicted Req 7.6 and design.md and now assert their absence.
    - P78 and P75 (source part) are in `tests/leanSkeletonDocs.test.ts`. P75 scans source files; test files may hold a `wss://` line as data to prove it is rejected.

- [x] 8. Final checks
  - [x] 8.1 Run the whole suite and the production build
    - `npm test` and `npm run build` both pass; every property test runs at least 100 cases.
    - _Requirements: 8.1_
  - [x] 8.2 Prove no import of a removed module remains (P63)
    - Add the P63 test with the list of removed paths, export names and package names; run a search over the working tree excluding `node_modules`, `dist` and `.kiro/specs`. Confirm P62 (boundary) and P64 pass over the final tree. Report the search and its result.
    - _Requirements: 8.2, 3.8, 9.8_
  - [x] 8.3 Measure the bundle and check the build output (P75, build part)
    - Sum the file sizes of `dist/` and report the before value 733029 bytes, the after value and the difference. Confirm `dist/` contains no `ws://`, `wss://`, `amazonaws.com`, relay setting name or credential pattern, and no server file.
    - _Requirements: 4.5, 4.9, 8.3_
  - [ ] 8.4 Report the tracked file count
    - The before value is 851 (driver). The driver supplies the after value; leave it as "supplied by the driver" until then. The agent does not run git.
    - _Requirements: 8.4_
  - [x] 8.5 Confirm no unlisted file changed
    - Compare the final list of edits and deletions with this plan and with `design.md`; list anything else and explain it. No temporary file or script remains.
    - _Requirements: 8.9, 9.8_
  - [ ] 8.6 Headless screenshots of Home, Phantom Abacus and a Photo Run game in play **(needs human)**
    - Taken by the driver. For each, state what the screen shows at 1280x720: what fills the screen, sizes, colours, motion, and what no longer appears (no camera switch, no Air mode, no Voice button, no "Say your answer", no language picker, no empty Tools button). Check the Look bar: nothing scrolls, work object at least 55%, at most 25 words outside Bones's bubble. Mark each screenshot "needs human" if it cannot be taken.
    - _Requirements: 8.5, 8.6, 8.8_
  - [x] 8.7 Write the final report
    - Sections: what was removed, bundle size before and after, file count before and after, search result, screenshots, **Tangled** (empty if nothing), and **Decisions made without the user**.
    - _Requirements: 8.7_
  - Notes from the implementation (no TANGLED items):
    - 8.2: P63 is `tests/leanSkeletonRemoved.test.ts`; the search finds no import of a removed path, export or package. P62 and P64 pass.
    - 8.3: `dist/` is 564,407 bytes in 4 files, against 733,029 before (-168,622, -23.0%). `scripts/check-dist.mjs` runs at the end of `npm run build` and finds no forbidden text or server file (P75, build part, tested in `scripts/check-dist.test.ts`).
    - 8.4 stays open: the after file count is supplied by the driver.
    - 8.5: the extra files are listed in `final-report.md`; `.dockerignore` (server-only) was deleted here.
    - 8.6 stays open (needs human): the agent's headless shots of Home and Phantom Abacus are described in the report; a Photo Run game in play needs taps.
    - 8.7: `.kiro/specs/lean-skeleton/final-report.md`.

## Decisions made without the user

1. **Loader and cutter move first.** The brief and `design.md` order the cutter move fifth. It is additive (a new loader that copies the segmenter parts, then a move of files that changes only import paths), so it is pure logic that leaves the old tracker in place and the build green. Doing it first matches "pure logic first" and means the tracker deletion in task 3 cannot orphan the cutter. `design.md` is not edited; this file records the change.
2. **Eight top-level tasks.** The limit is 8 (requirements 9.1). Trays (Req 6) sit in task 6, because their content is only known after tasks 3 and 4.
3. **Repository-check tests are added in the task that makes them true.** P63 and P75 (build part) are in task 8, P76, P77 and P79 in task 6, P78 and P75 (source part) in task 7, so no task leaves a red test.
4. **UI checks sit inside the tasks that edit a screen** (3, 4 and 6) as well as in the final task, so a visual regression is found at the commit that caused it.
5. **Driver supplies screenshots and the file count.** The agent does not run git or a headless browser unless one is already set up; those items are marked **(needs human)** and stay open until the driver supplies them.
6. **No tests are written for a removed module's replacement.** Removed behaviour is covered by absence checks (P62 to P64, P66, P75 to P79), not new feature tests.
7. **TANGLED lines live under the task that hit them**, in the form `TANGLED: <item> - <what is tangled>`, and are copied to the final report.
