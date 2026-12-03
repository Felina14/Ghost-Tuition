# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design implements `requirements.md` of this spec (approved, unchanged). It removes hand tracking, Author Mode, voice and the server, removes dead skeleton code, and moves the cutter into Photo Run, so that everything left in `/skeleton` is used by both apps and the site is fully static. All removals are deletions in the working tree. The driver commits each task with git, so history keeps everything. No git command runs here.

The product after this spec is touch and keyboard only: no camera, no microphone, no server. Photos never leave the device.

Only one piece of new code is written: a small `createInteractiveSegmenter` call on a slimmed MediaPipe loader in the skeleton (Req 3.2). Everything else is deletion, a move, or an edit that removes a branch, a field or a line. No new feature, no new dependency (Req 9.7).

Design goals, in priority order:

1. **The three screens do not change** (look and behaviour), except that controls and copy for removed parts disappear.
2. **Every task leaves tests and build green** (Req 9.3). A module's tests go in the same task as the module. Entry points and callers go before the modules they use (Req 9.2).
3. **Deterministic judging is untouched** (correctness.md). No checker, interpreter, gate or lesson-engine rule changes. Tracking-loss rules disappear only because tracking disappears.
4. **Small.** If a removal is tangled with something both apps need, stop that item, record it in `tasks.md` and in the Tangled section, and carry on (Req 3.7, 9.6).

Steering followed: product.md, structure.md, tech.md, skeleton-boundary.md, correctness.md, accessibility.md and theme.md. The steering edits are listed in "Steering and docs edits" below.

## Architecture

### What goes, what stays, what moves

The module names come from `repo-cleanup/candidates.md` and a listing of the tree. Each task re-checks by search before it deletes (see Testing Strategy).

```
skeleton/
  tracker/        REMOVE (camera, landmarkers, hands, frameLoop, runner, mirror, normalise,
                  convention.ts, confidence, fps, handHold, ui, bench, and their tests)
                  KEEP only the model-URL config that the segmenter needs -> mediapipe/
  zones/          REMOVE
  author/         REMOVE (Author Mode, takes, confusion panels)
  strokes/        REMOVE guide*.ts and airPen*, penControl; KEEP touch canvas, builder, normalise, attempt, typedAnswer
                  (kept files are only those the abacus still reaches; see Decision 3)
  pad/            REMOVE
  readout/        REMOVE (keep ui/components/valueReadout.ts)
  recap/          REMOVE beat.ts, beatPlayer.ts, webBeatAudio.ts, chant.ts, chantView.ts; KEEP the rest
  session/        REMOVE steps.ts and the ordered-steps code; KEEP keys.ts
  manifest/       REMOVE steps.ts, keysPad.ts; EDIT parse/print/validate for fields that go
  voice/          REMOVE (client, relay messages, audio, mic, cooldown, mode, validate); KEEP captions
                  (moved to a captions-only module if the files are mixed; see Voice)
  transcript/     REMOVE pushToTalk*, talkControl; KEEP normalise.ts only if the typed answer needs it
  cutout/         MOVE to apps/run/cutout (all files and tests)
  mediapipe/      NEW, small: loader + createInteractiveSegmenter (see Components)
  checker/ takes  REMOVE takes.ts
  everything else KEEP
apps/abacus/      EDIT: remove airGesture.ts and the Air, voice and language code, copy and tests
apps/run/         EDIT: gains cutout/ (moved)
server/           REMOVE (whole folder)
power/            REMOVE (whole folder)
scripts/run-ts.mjs REMOVE
```

`skeleton/sound` (sound effects) stays. `skeleton/ui/icons.ts`, the `ghost` coach skin and the `hidden` manifest flag stay (Req 2.9).

### Task plan (8 tasks)

| Task | Content | Why this order |
|---|---|---|
| 1 | Air mode, camera UI and Author Mode: remove the abacus Air code, toggle and copy, the shell's camera preview, calibration, permission flow, hand overlay, `#/author` route and Author Mode; then delete `tracker/`, `zones/`, `author/`, `convention.ts` and tests | UI entry points and callers first, modules second (Req 9.2) |
| 2 | Dead skeleton code: guide and steps, pad and chords, readout, chant, citation rule, `power/`, `scripts/run-ts.mjs` | Independent of task 1; manifest fields go with their parser branches |
| 3 | Voice: abacus "Say your answer", hold to talk, language picker, Voice button, Bones's spoken voice, then `voice/` client, relay messages and push-to-talk | The client is deleted after its callers |
| 4 | `server/` folder, `postinstall` and `test:server` scripts, the server typecheck build step, Docker files, relay env settings | Done after task 3 so nothing still talks to the relay |
| 5 | Move the cutter to `apps/run/cutout`, add `skeleton/mediapipe` and `createInteractiveSegmenter`, one-sentence edit in `skeleton-boundary.md` | After tasks 1 and 3 so the old loader's pose, hand and face parts are already gone |
| 6 | Specs, hooks, tests, styles, constants and packages that only served removed parts; the historical note on kept specs; trays (hide an empty tray button) | Sweeps what tasks 1 to 5 orphaned, including `package.json` and the lockfile |
| 7 | README, `product.md`, `structure.md`, `tech.md` and the accessibility and correctness line removals | Docs last, so they describe the final tree |
| 8 | Final check (Req 8) | Last |

Requirement 6 (trays) is part of task 6 because the tray contents are known only after tasks 1 and 3 remove their tools. Task 6 can be split across commits by the driver but stays one top-level task.

### Runtime shape after the change

```mermaid
flowchart LR
  A[src/main.ts] --> S[skeleton shell: hub, lesson screen, tray]
  S --> AB[apps/abacus: touch + keyboard + typed answer]
  S --> RU[apps/run: photo picker, cutout, game]
  RU -->|createInteractiveSegmenter| M[skeleton/mediapipe loader]
  M -->|wasm + model files only| CDN[(static files)]
```

No camera, microphone or WebSocket remains. The only network loads are the app's own files, the fonts stylesheet, and the MediaPipe wasm and model files for the segmenter (Req 4.5).

## Components and Interfaces

### MediaPipe loader and `createInteractiveSegmenter` (Req 1.5, 3.2, 3.3, 3.4)

New folder `skeleton/mediapipe/`, built from the parts of `tracker/config.ts` and `tracker/landmarkers.ts` that the segmenter uses today (`resolveModelUrls`, `createMediaPipeFactory(...).createSegmenter`, `InteractiveSegmenterLike`, `MaskLike`). Pose, hand and face URLs, types and factory methods are not copied.

```ts
// skeleton/mediapipe/segmenter.ts
export interface MaskLike { /* unchanged from tracker/landmarkers.ts */ }
export interface InteractiveSegmenterLike { /* unchanged: segment(source, roi, cb), close() */ }

export interface SegmenterUrls { readonly wasmBase: string; readonly model: string }

/** Creates one interactive segmenter. The CPU delegate is used: one cut per tap does not need the GPU. */
export function createInteractiveSegmenter(
  urls?: SegmenterUrls,               // default: resolved from Vite env overrides, then the pinned defaults
  load?: () => Promise<TasksVision>,  // test seam; default dynamic import of @mediapipe/tasks-vision
): Promise<InteractiveSegmenterLike>;
```

- It is re-exported from `skeleton/index.ts` together with the two interface types. This is the only MediaPipe surface of the public API.
- The dynamic import keeps MediaPipe out of the first-load bundle, as today.
- A failed load rejects; the Cutter decides what to show (fallback rules already exist in the Cutter and move with it).
- Env overrides keep working with two keys: `VITE_MP_WASM_BASE_URL` and `VITE_MP_SEGMENTER_MODEL_URL`. The pose, hand and face keys go. They are public URLs, never secrets.
- `skeleton/` imports nothing from `apps/*` (Req 3.8).

### The moved Cutter (Req 3.1, 3.3, 3.4, 3.6)

`skeleton/cutout/*` moves to `apps/run/cutout/*` unchanged in behaviour (same file names, same tests). Edits inside the moved files are only import paths:

- `segmenter.ts` stops importing `../tracker/config` and `../tracker/landmarks` and instead imports `createInteractiveSegmenter` and `InteractiveSegmenterLike` from `skeleton/index` (the public entry, as every app does). `sharedSegmenter()` calls `createInteractiveSegmenter()`.
- Other moved files import siblings by relative path. `diagnostic` comes from the public API if it is exported, else the moved file uses `console.warn` with the same text (see Decision 4).
- The names currently exported from `skeleton/index.ts` (`cutSticker`, `closeCutter`, `maskVerdict`, `maskCoverage`, `cleanBits`, `cleanMask`, `maskToBits`, `maskShape` and their types) leave the public API. Photo Run imports them from its own `cutout/` folder.
- `devCheck.ts` (the dev check page) and its fixtures move with the Cutter. `src/main.ts` imports the dev check from `apps/run` through the app's registration or a dev-only dynamic import, never from `skeleton`. If `src/main.ts` may not import an app deeply, the dev page is registered by `apps/run/index.ts` (Decision 5).
- `scripts/check-boundaries.mjs` is updated so `apps/run/cutout/**` is checked like the rest of the app: no `@mediapipe/*`, no deep skeleton import.

### Abacus changes (Req 1.1, 4.1, 4.7, 6.1)

- Delete `airGesture.ts`, and the Air and voice parts of `ask.ts`, `askDemo.ts`, `captions.ts`, `messages.ts`, `constants.ts` and `interpreter.ts` that only serve them. The task reads each file and removes only the Air and voice branches.
- `lesson.json`: remove `air` and `voice` from `inputs`, and remove `landmarkers`, `airOptIn`, `speechLanguages`. Keep `touch`, `practiceTest`, `coach: bones`, and `sources`.
- "Ask Bones any sum" keeps its typed path. Its spoken path goes.
- The abacus tray holds: typed answer (if the code shows it today), speed, keyboard help (Req 6.1).
- Abacus keyboard shortcuts keep working with the tray closed (Req 6.5). No shortcut key changes. `T` (talk) and `P` (pen), if bound, are unbound.

### Shell changes (Req 1.2, 1.4, 1.6, 4.2, 6.2 to 6.4)

- **Hub:** no change except the removal of anything that reads the camera. It already shows no app UI.
- **Router:** `#/author` is deleted from the route table. The existing fallback shows Home for an unknown route (Req 1.6). No redirect is added.
- **Lesson screen:** removes the camera preview, calibration checklist, permission flow, hand overlay, tracking-loss banner and the Pause card's tracking part. The manual Pause card stays. The gate keeps its states `Active` and `Paused` (manual). `Calibrating` and tracking loss go with the tracker (see Gate below).
- **Top bar:** removes the Voice button. Motion, Pause, Tools, Settings and Back stay.
- **Settings sheet:** removes the voice, language and camera rows. Captions, motion and sound stay.
- **Tools tray:** the shell renders the toggle only when the app supplies at least one tool and the tool list is non-empty after filtering. The toggle keeps `aria-expanded`, `aria-controls`, Esc to close and focus return, and is collapsed by default (Req 6.2, 6.3). Photo Run's own controls are not in a tray and do not change (Req 6.4).
- **Info sheet:** copy about the camera and microphone goes. The one-line disclaimer stays.

### Gate and tracking-loss rules

Tracking-loss rules in correctness.md exist for a camera. With no camera, a tracking-loss event cannot happen, so the gate's loss path and its tests are removed together with the tracker. The rule that matters stays true and testable: nothing commits while the gate is `Paused` (manual pause). That behaviour and its tests stay. The status type keeps `correct`, `mistake`, `uncertain` (correctness.md); `uncertain` still stands for a Checker that cannot decide, for example an empty or unparsable typed answer.

### Voice (Req 4.1 to 4.3, 4.6)

- `skeleton/voice` is split by what the remaining screens use: captions (deterministic text built from a structured event, and the caption panel) stay; Nova Sonic client, relay message builders and validators, mic, audio playback of speech, cooldown and mode go.
- Sound effects live in `skeleton/sound` and stay. They are not the voice.
- Speech bubble text for coach events stays deterministic, built from the structured event (correctness.md, theme.md). Without a voice it is simply the only channel, so there is no "voice off" path to maintain.
- `normaliseTranscript` and the Transcript type stay only if the abacus typed answer imports them (Req 4.7). If they are used by only the typed path, the file may keep its name; the task does not rename.

### Manifest changes (Req 1.7, 2.1 to 2.5)

The parser, printer and validator lose, with their tests:

| Field | Reason |
|---|---|
| `inputs` values `air`, `voice` | Hand tracking and voice removed. `touch` stays. |
| `landmarkers`, `normalisation`, `airOptIn`, `penHand` | Hand tracking removed |
| `speechLanguages` | Voice removed |
| `steps`, `guide`, `guideModes` | Stroke guide and ordered steps removed. See the note on `guideModes` in Decision 6. |
| `keys`, `pad`, `readout` | Dot pad, chord reader and readout removed |
| `recording`, `recordings`, `takes` | Author Mode and takes removed |
| `citation`, `requiresCitation` | Sign citation rule removed (`sources` stays) |
| `beatBpm`, `creativeStyle` | Chant removed |

A removed field in a manifest is an unknown field. The parser's existing behaviour for unknown fields is kept (reject or ignore, whichever it does today). The task checks which and leaves it as is (Decision 7).

### Steering and docs edits (Req 3.5, 5, 7)

- `skeleton-boundary.md`: exactly one sentence changes. The forbidden-imports line about `@mediapipe/*` stays; the sentence that says apps never access MediaPipe is changed to: "Apps reach MediaPipe only through the loader in the skeleton public API." The line "Forbidden imports in `/apps/**`: `@mediapipe/*`, ..." stays true.
- `product.md`, `structure.md`, `tech.md`, `README.md`: rewritten as Req 7 says. They name no removed module as present.
- `accessibility.md`: remove the camera and microphone permission line and the Air Braille line; keep the rest. `correctness.md`: remove the tracking-loss bullet and the mirroring bullet (no camera, no mirror); keep the rest. `theme.md` is not edited except where a line names a removed control; the "Calibration", "Paused state tracking loss", camera Stage and "Touch first, camera optional" parts name removed things, so those parts are trimmed (Decision 8).
- `.kiro/specs/camera-mirror-fix` is deleted. Kept specs that mention removed parts get the one-line note after the title (and after an existing 2 Dec 2026 note, Req 5.3).
- Hooks: each hook in `.kiro/hooks` is read. Only a hook that serves a removed part is removed (Decision 9).
- `package.json`: remove `postinstall` (server install), `test:server`, the server typecheck in `build`, and any dependency nothing imports. `@mediapipe/tasks-vision` stays. `package-lock.json` is regenerated by the package manager from `package.json` (Decision 10).

## Data Models

### Named constants

Constants live where they live today (`skeleton/constants.ts` and app constants files). This spec removes constants and adds none except those below. Removal is found by search: a constant with no remaining reader is deleted with its test in `constants.test.ts`, `immersiveConstants.test.ts` or `leanConstants.test.ts`.

| Constant | Start value | Rationale |
|---|---|---|
| `MEDIAPIPE_VERSION` | unchanged (`1.2.3`) | Pins the wasm path to the installed `@mediapipe/tasks-vision` version. Stays because the loader uses it. |
| `SEGMENTER_DELEGATE` | `'CPU'` | A single tap-time cut does not need the GPU, and the CPU delegate avoids GPU context loss on low-end phones. Same value as today, now a named constant instead of a literal at the call. |
| Segmenter model URL default | unchanged (magic_touch float32) | Same file as today. Public URL, not a secret. |
| Removed with their readers | n/a | Camera, FPS target (20), confidence threshold, loss debounce, hand and pose indices, zone bands and edges, push-to-talk limits, transcript wait, relay limits, chant beat values, `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT`. Each goes only when search shows no remaining reader. |

Kept tuning constants keep their existing comments. Any constant that stays but whose comment names a removed part gets its comment trimmed.

### Public API types

`skeleton/index.ts` loses the exports of every Removed_Module and the cutout names, and gains `createInteractiveSegmenter`, `InteractiveSegmenterLike` and `MaskLike`. No `any` in these types (tech.md). `publicApi.test.ts` is updated to match (Req 2.8).

## Correctness Properties

The existing property tests for judging stay and must stay green: abacus state, abacus solver and checker, lesson engine, scoring, board, stroke normalisation (touch), cutout verdict and clean-up. Properties tied to removed parts are removed with their module (Req 2.7, 5.6). The numbering continues from skeleton-extensions only for new tests; the tests below are the checks this spec adds or re-points.

Each property is a Vitest test. Property-based ones use fast-check with `numRuns` from the shared setup (100).

| # | Test | Kind | Generators or inputs | Requirements |
|---|---|---|---|---|
| P58 | `createInteractiveSegmenter` passes the CPU delegate, the resolved URLs and the segmenter model to the loader, and rejects (does not hang) when the loader rejects | unit, fake `load` | fake TasksVision recording its calls | 3.2, 1.5 |
| P59 | `resolveSegmenterUrls` returns the env value when it is a non-blank string, else the pinned default; never returns an empty string | property | `fc.record` of optional strings, blanks, whitespace, non-strings | 3.2, 4.9 |
| P60 | The moved Cutter gives the same result as before: the existing cutout tests (`clean`, `geometry`, `fallback`, `sticker`, `verdict`, `segmenter`) pass unchanged except for import paths | unit and property (moved) | the moved files, plus a golden mask fixture | 3.1, 3.6 |
| P61 | `wrapSegmenter` via the public loader types: a fake `InteractiveSegmenterLike` returning a float mask and a uint8 mask give the same `MaskData` for equal values | property | random masks, 0..1 floats and the 0..255 equivalents (compare within the quantisation step 1/255) | 3.6 |
| P62 | Boundary check: no file under `apps/**` imports `@mediapipe/*`, uses `getUserMedia`, `navigator.mediaDevices`, `AudioContext`, `WebSocket` or a deep `skeleton/<internal>` path; no file under `skeleton/**` imports `apps/*` | unit, real tree and a synthetic file set | synthetic files with each forbidden use | 3.3, 3.4, 3.8, 4.2 |
| P63 | Removal search: no file outside `node_modules`, `dist` and `.kiro/specs` contains an import path or export name from the Removed_Module list | unit over the real tree (a list in the test) | the list of paths and names | 8.2 |
| P64 | No `getUserMedia`, `navigator.mediaDevices`, `MediaRecorder` or microphone `AudioWorklet` text remains under `skeleton/`, `apps/` and `src/` | unit over the real tree | text search | 1.3, 4.2, 4.3 |
| P65 | Manifest parser accepts both app manifests, and rejects or ignores (same as today) a manifest containing a removed field; for any random valid manifest without removed fields the parse result is the same value as before the change | property | random valid manifests built from the kept fields | 1.7, 2.1 to 2.5 |
| P66 | Abacus `lesson.json` has no `air` or `voice` input and no `landmarkers`, `airOptIn` or `speechLanguages`; Run `lesson.json` has none of the removed fields | unit | read both files | 1.1, 4.1 |
| P67 | Unknown route: `#/author` and any random `#/<word>` resolve to Home | property | `fc.string` route fragments not in the route table | 1.4, 1.6 |
| P68 | Tray toggle is rendered if and only if the tool list is non-empty; when rendered it is collapsed, has `aria-expanded="false"` and `aria-controls` pointing to an existing element; Esc closes it and returns focus to the toggle | property and unit (jsdom) | random tool lists, including empty | 6.1 to 6.4 |
| P69 | Abacus tray content equals the set `{typed answer (if present), speed, keyboard help}` and contains no voice, language or air entry | unit (jsdom) | render abacus tray | 6.1, 4.1, 1.1 |
| P70 | Abacus keyboard shortcuts work with the tray closed: each bound key produces its action with the tray collapsed | unit (jsdom) | the shortcut table | 6.5 |
| P71 | Gate: while manually paused, no answer, bead move or recap commits; after Resume the same input commits | property | random event sequences with Pause and Resume | 1.2 (no loss path), correctness.md |
| P72 | The abacus checker and solver give the same verdict as before for the same inputs (existing property tests plus a fixed golden table of sums) | property and golden | existing generators | home screen unchanged, correctness.md |
| P73 | Sound effects still play through `skeleton/sound` on correct and mistake events, and no speech audio path exists | unit with a fake audio context | event list | 4.3, 4.6 |
| P74 | The bubble text for each coach event type is a pure function of the structured event (same input, same text) and non-empty | property | random events from the kept event types | 4.6 |
| P75 | Static build check: `dist/` text contains no `ws://`, `wss://`, `amazonaws.com`, `VITE_VOICE_RELAY_URL` or credential pattern | unit over the build output (run in task 8) | text search | 4.5, 4.8, 4.9 |
| P76 | Package check: every dependency in `package.json` is imported by at least one file, and `package.json` has no `server` script | unit | read `package.json` and search sources | 5.7 |
| P77 | Hooks and scripts check: each remaining hook command points at a file that exists; `scripts/check-boundaries.mjs` names no removed path | unit | read `.kiro/hooks/*.json` and the script | 5.5, 5.9 |
| P78 | Docs check: README and steering files contain the phrases "no camera", "no microphone" and "no server" (README and product.md also "never leave the device"), and name no Removed_Module path as present | unit | read docs | 7.1 to 7.3, 7.9 |
| P79 | Kept specs that mention a removed part carry the exact one-line note after the title (and after an existing note) | unit | read `.kiro/specs/*/requirements.md` | 5.2, 5.3 |

P62 to P64, P66, P75 to P79 are repository checks. They run as Vitest tests, so they run in `npm test` and are green after every task from the task that makes them true. Each such test is added in the task that makes it true, not earlier (Decision 11).

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Segmenter wasm or model fails to load (offline, blocked) | `createInteractiveSegmenter` rejects; the Cutter uses its existing fallback (the picker's whole-photo path or the three Halloween scenes). Nothing is cached, so the next tap retries. A diagnostic names `mediapipe`. | 1.5, 3.2 |
| Old bookmark `#/author` or any removed route | Home screen shows | 1.6 |
| Manifest contains a removed field | Same behaviour as an unknown field today; a clear message names the field path | 1.7 |
| Tray with no tools | No toggle rendered, no empty button | 6.2 |
| Typed answer empty or not a number | Checker returns `uncertain`, no state change (correctness.md) | 4.7 |
| A removal is tangled with something both apps need | The task stops that item, records it in `tasks.md` and the Tangled section, and continues | 3.7, 9.6 |
| Dependency removal breaks the install | The task restores the dependency in `package.json` and records it as tangled; no network beyond the package manager | 5.7, 5.8 |
| Search finds an import of a removed module in a kept file | The task fixes the import or stops the item as tangled; the build is not left red | 8.2, 9.3 |
| Screenshots cannot be taken | Marked "needs human" in the report | 8.5 |

Diagnostics use the existing `diagnostic(scope, name, message)` where it is reachable.

## Testing Strategy

- **Before each deletion** the task runs a text search (grep, no git) for every path and exported name it deletes, in `skeleton`, `apps`, `src`, `scripts`, `tests` and `.kiro/hooks`. A hit in a kept file is fixed in the same task. A hit that cannot be fixed without changing behaviour both apps need is recorded as tangled.
- **After each task** run `npm test` and `npm run build` (typecheck, boundary check, `vite build`). Both must pass before the task is done (Req 9.3). From task 4 on, the build no longer runs the server typecheck.
- **Deleted modules take their tests with them.** Cross-app tests (`publicApi.test.ts`, `constants.test.ts`, `leanConstants.test.ts`, `immersiveConstants.test.ts`, `shell.test.ts`, `boundary.test.ts`, `check-boundaries.test.ts`, hook tests) are edited in the same task.
- **Property tests** use fast-check where the specs list them. A removed module's properties are not re-created elsewhere.
- **Independent references** (correctness.md): abacus verdicts stay compared with the existing golden table; the Cutter keeps its existing fixtures. No new test is written that only round-trips.
- **UI check at 1280x720**, once in task 8 and once after any task that edits a screen (1, 3 and 6): home, abacus and a Photo Run game. Each is compared with its brief:
  - Home: moonlit scene, hero, two doors (Phantom Abacus, Photo Run), no camera or voice text, no scroll.
  - Abacus: the board fills at least 55% of the screen, Bones with his bubble, progress row, top bar without a Voice button, no Air switch, no "Say your answer", no language picker, a Tools button only if the tray holds something, nothing scrolls.
  - Photo Run: the game fills the screen, controls unchanged, no camera text.
  - In each: at most 25 words outside Bones's bubble, bone-white on the dark background, accent colours from tokens, motion behaves as before and stops under reduced motion.
  The driver takes the headless screenshots; where they cannot be taken, the check is marked "needs human".
- **Bundle and file counts** (task 8): `dist/` size is measured with a sum of file sizes and compared with 733029 bytes; the tracked file count comes from the driver (before 851).
- **Reduced motion and accessibility** tests that exist for the kept screens stay unchanged and green.
- **No network.** All tests run without network and without AWS credentials. Nothing is deployed and no AWS resource is created.

## Decisions made without the user

1. **One new folder, `skeleton/mediapipe/`.** The brief says the skeleton keeps "a small 'give me a segmenter' call on its loader". The old loader lives inside `tracker/`, which is removed whole, so the segmenter parts are copied into a small new folder before `tracker/` goes. This is the least code and keeps the tracker folder fully deletable.
2. **Call name `createInteractiveSegmenter`.** Generic, no app name, mirrors the MediaPipe term. Requirement 3.2 left the name to the design.
3. **Strokes folder is trimmed by usage, not by name.** The abacus declares `touch`, but candidates.md says Photo Run mounts its own work area and the abacus imports only `MIN_STROKE_EXTENT`. If, after the air-pen removal, no kept screen uses the touch canvas, builder, attempt or normaliser, the task records that as a candidate and removes only what the brief lists. The brief does not list them, so they stay. This avoids deleting beyond the brief.
4. **`diagnostic` in the moved Cutter.** If `diagnostic` is not in the public API, the simplest option is to export it from `skeleton/index.ts` (one line, generic). It is not copied and not replaced by `console`.
5. **Where the dev check page is registered.** The dev check page moves with the Cutter. `src/main.ts` must not import `apps/*` deeply, so the page is reached through the app's own `index.ts`. If that is not possible without a skeleton change, the task stops that item and records it as tangled; the dev check page is a development aid and not on a user screen.
6. **`guideModes` in Photo Run.** `candidates.md` says Photo Run reads `guideModes` only as the help-level name (`L1` to `L4`), not as stroke guides. The stroke guide field is removed. If Photo Run's `guideModes` is the help-level key, it stays under its name and only the stroke-guide code that reads it goes. The task reads the code and decides by what it finds; if unclear, the field stays and the question is recorded.
7. **Removed manifest fields behave like any unknown field.** No new rejection rule is written. This keeps the parser change a pure removal.
8. **Steering trims are line removals.** `theme.md` sections that only describe the camera (Calibration, the tracking-loss banner, the camera-optional intro line, the "You" camera label) are cut. The Look bar rules, tokens, motion, buttons, home and characters are untouched.
9. **Hooks.** Hooks that serve tooling for both apps (boundary check, stats, related-tests) stay. `scaffold-app-on-lesson` stays unless it refers to a removed path, in which case only the path is corrected. No hook is added.
10. **Lockfile.** Regenerated by the package manager from `package.json`, never hand-edited. No new package is added.
11. **Repository-check tests are added late.** Tests such as the removal search (P63) are added in the task that makes them true, so no task leaves a red test.
12. **Gate states.** The gate keeps `Active` and manual `Paused`. The `Calibrating` and tracking-loss states are removed with the tracker, because nothing can raise them.
13. **`uncertain` stays in the checker type.** It is a general result in correctness.md and still serves the typed answer and the abacus sum judge, so the type does not change.
14. **Settings and info text.** Only lines naming the camera, microphone, voice, language or server are removed. No new copy is written except the plain sentences required by Requirement 7 in the docs. Photo Run's info already says the photo stays on the device; the task adds nothing to the screens.
15. **`design.md` of other specs is not edited.** Kept specs get only the one-line note in `requirements.md`, to keep the change small. `design.md` and `tasks.md` of kept specs stay as historical text.
16. **No UI is added.** The only visible change is that removed controls and copy are gone, and an empty tray button is hidden. The screens' layout, colours and motion are not otherwise touched.
