# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

The Skeleton (`/skeleton`) is a browser-side template that watches a learner through the webcam, judges movements with deterministic pure functions, teaches through the Bones avatar, and talks through a small Node relay to Amazon Nova Sonic (`/server`). Apps supply only a `lesson.json`, a checker module, an optional interpreter module, a theme and an `index.ts`. Apps import only `skeleton/index.ts`.

Design goals, in priority order:

1. **Correctness is deterministic code.** Judging, interpretation, lesson adaptation, parsing and normalisation are pure functions (Req 26). The relay and Nova Sonic only phrase text from structured events and never feed back into a judgement (Req 20.5, 21.3).
2. **Tracking loss is never a mistake.** A single session gate sits between the Tracker and every consumer. Nothing downstream of the gate sees a low-confidence, paused, or non-normalisable frame (Req 7, 11.9, 12.12, 12.13).
3. **At least 20 fps** on the reference laptop with only the declared landmarkers running (Req 1.3, 19.7).
4. **Small and generic.** No App names inside `/skeleton`. New capability for an App goes in the Skeleton generically (steering: skeleton-boundary).

Steering inputs followed: tech.md (Vite, strict TypeScript, MediaPipe Tasks Vision, Vitest, fast-check, relay on App Runner), correctness.md (three statuses, uncertain over mistake, named constants), skeleton-boundary.md, accessibility.md, theme.md, sign-accuracy.md (no sentence-level claims; the Shell shows the practice-companion notice), structure.md.

## Architecture

### Module layout

```
/skeleton
  index.ts            # the only public entry (Req 25.1)
  constants.ts        # every named constant, each with a rationale comment (Req 26.1)
  types/              # Landmark, Raw/Normalised frames, Recording, CheckResult, AppEvent, Voice types
  tracker/            # camera, landmarkers, label mapping, confidence, normalise, mirror, calibration
  gate/               # session gate state machine (pure reducer)
  recorder/           # fixed-rate recorder, recording serializer/parser
  player/             # recording playback controller
  checker/            # Checker interface, registry, result validation, static-pose + DTW helpers
  interpreter/        # Interpreter interface, registry, host (validation, fault handling)
  lesson/             # manifest parser/printer, engine (pure reducer), undo/redo
  avatar/             # canvas renderer, tokens.css, reduced-motion indicators
  voice/              # events.ts (type-only, shared with server), client, captions, audio I/O
  shell/              # registry, home screen, calibration UI, author mode, live region
/server               # Nova Sonic relay (own package.json)
/src/main.ts          # host entry: imports skeleton and each apps/*/index.ts (see Decisions)
/scripts/check-boundaries.mjs
```

Dependency direction: `apps/*` → `skeleton/index.ts`; `skeleton` never imports `apps/*` code; `server` imports only `import type` from `skeleton/voice/events.ts`.

### Runtime data flow

```
camera → Tracker (declared landmarkers only)
       → Landmark_Frame (+confidence, +labels)  ──► Avatar (preview, mirrored draw only)
       → Session Gate (pure reducer)
            ├─ Calibrating: calibration UI only; no Checker, no Interpreter, no attempts (Req 3.4, 3.5)
            ├─ Paused:      drops frames; resets Interpreter gesture; Pause_Status=Paused (Req 7)
            └─ Active:      normalisable, confident frames only
                  ├─► Recorder (Author Mode)
                  ├─► Attempt collector ─► Checker ─► Check_Result validation ─► Lesson_Engine ─► Voice_Coach, Avatar
                  └─► Interpreter host  ─► App_Event validation ─► (App handler / Lesson_Engine)
```

Rendering runs on its own `requestAnimationFrame` loop and draws the latest frame. It does not wait for tracking, so Avatar rate and Tracker rate are independent.

## MediaPipe Tasks Vision setup

### Separate landmarkers, only the declared ones run

The Tracker holds one optional instance per landmarker kind. The manifest's `landmarkers` list (Declared_Landmarkers) decides which are created.

| Declared | Class | Created with | Notes |
|---|---|---|---|
| `pose` | `PoseLandmarker` | `numPoses: 1`, lite model, `runningMode: "VIDEO"` | Needed for `body` mode (shoulders) |
| `hands` | `HandLandmarker` | `numHands: 2`, `runningMode: "VIDEO"` | Needed for `hand` mode |
| `face` | `FaceLandmarker` | `numFaces: 1`, `outputFaceBlendshapes: false`, `outputFacialTransformationMatrixes: false` | Blendshapes and matrices are off to save time |

Rules:

- An undeclared landmarker is never constructed, never loaded, never called (Req 1.2). A unit test with fake landmarker factories asserts that for every non-empty subset of `{pose, hands, face}` exactly those factories are called.
- All instances share one `FilesetResolver.forVisionTasks(wasmBaseUrl)` result.
- Delegate `GPU` first, falling back to `CPU` if creation throws.
- Defaults `minDetectionConfidence = 0.5`, `minTrackingConfidence = 0.5` (named constants `MP_MIN_DETECTION_CONFIDENCE`, `MP_MIN_TRACKING_CONFIDENCE`), kept at the MediaPipe defaults.
- Wasm and model files load from pinned URLs (jsDelivr for wasm at the installed `@mediapipe/tasks-vision` version, Google model storage for `.task` files). Both base URLs can be overridden by Vite env variables for self-hosting. Video frames never leave the browser (Req 1.6); only model files are downloaded.
- The Tracker calls `close()` on every landmarker and stops all camera tracks when the learner leaves the App (Req 2.5).
- Exact option names, model URLs and result field names are confirmed against current docs (Context7 MCP) when implementing. This design only fixes the structure.

### Frame loop

1. `getUserMedia({video: {width: 640, height: 480, frameRate: 30, facingMode: "user"}})` (`CAMERA_WIDTH`, `CAMERA_HEIGHT`, `CAMERA_FPS`). The `<video>` element is hidden and never mirrored in the DOM.
2. Loop driven by `video.requestVideoFrameCallback` (falls back to `requestAnimationFrame` plus `currentTime` change check). Each callback runs the declared landmarkers in sequence with `detectForVideo(video, timestampMs)` using one monotonic timestamp from the callback metadata.
3. Results are converted to a `LandmarkFrame` (below), then handed to the gate.
4. While a previous frame is still being processed, new camera frames are dropped (no queue). Latency stays bounded.

### How at least 20 fps is met

Req 1.3 asks for a sustained 20 fps over any 5-second window with the Declared_Landmarkers running. The worst case is `pose + hands + face` together.

- **Time budget.** 20 fps is 50 ms per frame. Target is at most 35 ms per frame (about 28 fps) to leave headroom. Planned split on the reference laptop: pose about 10 ms, hands about 8 ms, face about 10 ms, copy/normalise/gate about 2 ms, remainder is slack. These are budget targets to be checked by the benchmark below, not measured facts.
- **Lowest-cost configuration.** 640×480 input, lite pose model, no blendshapes, no transformation matrix, `numPoses: 1`, `numFaces: 1`, GPU delegate.
- **Only what is declared.** Apps that declare one landmarker pay for one.
- **Render decoupled.** Canvas drawing never blocks detection, and glow uses layered strokes with a small `shadowBlur` only on the success state (theme.md).
- **Adaptive degradation ladder.** A rolling-window FPS meter (`FPS_WINDOW_MS`) tracks the achieved rate. If it stays below `FPS_DEGRADE_THRESHOLD` for `FPS_DEGRADE_HOLD_MS`, the Tracker steps down one rung and never steps back up in the same session:
  1. camera 640×480 → 480×360 (re-open stream, about 40% fewer pixels);
  2. if `face` is declared, run the face landmarker on every second video frame and carry its last result forward (marked `stale: true`; the frame still counts toward the frame rate).
  Step 2 is a last resort. A step-down is shown in a small "performance mode" indicator (text and icon).
- **Measurement.** A dev-only HUD and a `?bench=1` mode compute the minimum frames-per-second over every sliding 5-second window of a 60-second run, with Required_Parts visible. Acceptance for Req 1.3 and 19.7 is that minimum ≥ 20 on the reference laptop with the worst-case declaration (`pose, hands, face`). The benchmark is a manual release check. Vitest cannot measure it (Req 28.16), but the FPS meter itself is a pure, unit-tested function.

### Reference laptop

The "reference laptop" for Req 1.3 and Req 19.7 is:

- Apple MacBook Air with M1 (2020), 8 GB RAM, or an equivalent Windows laptop (for example Intel Core i5-1135G7 with Iris Xe graphics, 8 GB RAM). Minimum: 4 CPU cores, 8 GB RAM, integrated GPU with WebGL 2.
- Latest stable Chrome (desktop), hardware acceleration on, one active Bones tab, no other heavy tabs.
- Built-in 720p webcam, requested at 640×480, 30 fps.
- Plugged in, not in a low-power mode; room lit normally; learner 0.5 to 2 m from the camera.
- Display viewport about 1280×720 CSS pixels, canvas backing store capped at `RENDER_MAX_DPR`.

### Landmark labelling, anatomical sides and confidence

- **Pose** landmarks use MediaPipe's anatomical indices (left shoulder 11, right shoulder 12). They are anatomical, not image-relative.
- **Hand side.** MediaPipe's handedness label assumes a mirrored (selfie) image. The Tracker feeds the un-mirrored video, so it swaps the label (`label === "Left"` → anatomical `right`) in one function, `toAnatomicalSide(label)`. The swap is verified once on a real camera when implementing (raise the right hand and check it is labelled `right`). The preview mirror never touches this mapping (Req 6.1, 6.2).
- **Ambiguity (Req 1.8).** A hand set is omitted from the frame when its handedness score is below `HAND_LABEL_MIN_SCORE`, or when two detected hands receive the same label (both are then ambiguous and both are omitted).
- **Per-landmark visibility (Req 4.2).** Pose: MediaPipe `visibility`. Hands: the hand's handedness score applied to each of its landmarks. Face: 1.0 for each landmark when a face is detected (the face landmarker reports no per-landmark visibility). All clamped to [0, 1].
- **Per-frame confidence (Req 4.1).** Minimum of the part confidences of the Required_Parts: shoulders = min of the two shoulder visibilities; head = 1 if a face was detected else 0; each required hand = its handedness score if detected else 0. With no Required_Parts that are detectable the frame confidence is 0. A frame is `lowConfidence` when `confidence < CONFIDENCE_THRESHOLD`; at exactly the threshold it is not low (Req 4.4, 4.5).
- **Timestamp (Req 1.5).** Milliseconds from the video callback metadata.

## Components and Interfaces

All interface sketches are TypeScript, strict, with no `any` in the public surface (Req 25.2). Names marked `readonly` are immutable.

### Frame types

```ts
type Side = 'left' | 'right';
type Point3 = { readonly x: number; readonly y: number; readonly z: number };
type Landmark = Point3 & { readonly visibility: number };           // 0..1

interface LandmarkFrame {                                            // the Raw_Frame (Req 1.7)
  readonly t: number;                                                // ms
  readonly aspect: number;                                           // width / height of the camera image
  readonly confidence: number;                                       // 0..1
  readonly lowConfidence: boolean;
  readonly pose?: readonly Landmark[];                               // 33
  readonly hands?: { readonly left?: readonly Landmark[]; readonly right?: readonly Landmark[] }; // 21 each
  readonly face?: readonly Landmark[];                               // 478
  readonly parts: Readonly<Record<RequiredPartName, PartStatus>>;     // for calibration UI
}

type NormalisedFrame =
  | { readonly mode: 'body'; readonly t: number; readonly confidence: number;
      readonly pose: readonly Point3[]; readonly hands?: HandsOf<Point3>; readonly face?: readonly Point3[] }
  | { readonly mode: 'hand'; readonly t: number; readonly confidence: number;
      readonly hands: HandsOf<Point3> };                              // at least one hand

type NormaliseResult =
  | { readonly ok: true; readonly frame: NormalisedFrame }
  | { readonly ok: false; readonly reason: 'not-normalisable' };
```

### Normalisation (Req 5)

`normalise(frame: LandmarkFrame, mode: NormalisationMode): NormaliseResult` is a pure function.

- Before measuring, x is multiplied by `aspect` so distances are isotropic (a uniform scale of a frame then scales every distance equally). The scaling is part of normalisation, so the tests apply translations and scales to frames at a fixed aspect.
- `body`: origin = midpoint of landmarks 11 and 12; unit = distance between them. Every point (pose, and hands and face when present) is `(p − origin) / unit`, including z. Not normalisable if either shoulder is missing or `unit < MIN_SHOULDER_DISTANCE` (Req 5.9).
- `hand`: per detected hand, origin = wrist (index 0), unit = distance from wrist to middle-finger MCP (index 9). A hand failing `MIN_WRIST_MCP_DISTANCE` or missing either landmark is omitted. If no hand remains the frame is not normalisable (Req 5.10, 5.11).
- A `body`-mode frame is delivered without hands and a `hand`-mode frame without shoulders, as long as each mode's own conditions hold (Req 5.12, 5.13).
- No rotation normalisation. Learners are assumed upright (see Decisions).

### Preview mirror (Req 6)

`mirrorForPreview(frame: LandmarkFrame): PreviewFrame` flips only x (`x → 1 − x`) of a copy used for drawing. It never changes the side keys `hands.left` and `hands.right`, and it is called only inside the Avatar draw path. Sides are read from the data, never from screen position. `readSides(frame)` returns which landmark sets exist under `left` and `right`; the mirror property compares `readSides` before and after. Mistake events use the anatomical side (Req 6.5).

### Session gate: explicit state machine

The gate is a pure reducer `gateStep(state, input): { state, effects }`. Time comes from input timestamps only. A 100 ms watchdog (`GATE_WATCHDOG_MS`) injects `tick` inputs when no camera frame arrives (hidden tab, stalled stream) so loss is still detected.

States:

| State | Meaning | Pause_Status |
|---|---|---|
| `Idle` | No App running | Active |
| `Explaining` | Camera explanation shown (Req 2.1) | Active |
| `Calibrating` | Waiting for Required_Parts hold (Req 3) | Active |
| `Active` | Frames flow to consumers | Active |
| `Paused` | Tracking loss; nothing judged | Paused |
| `Stopped` | Left the App; camera tracks stopped | Active |

Inputs: `confirmCamera`, `cameraDenied`, `noCamera`, `frame{t, parts, confidence, normalisable}`, `tick{t}`, `leave`.

Gate variables: `lowSince` (timestamp when continuous low confidence began, or null), `holdSince` (timestamp when the current continuous good run began, or null).

A frame is **good** when all Required_Parts are detected, `confidence ≥ CONFIDENCE_THRESHOLD`. Parts of undeclared landmarkers are not Required_Parts and cannot cause loss (Req 7.2).

| From | Input | Guard | To | Effects |
|---|---|---|---|---|
| Idle | launch App needing tracking | | Explaining | show explanation |
| Idle | launch App with non-camera path | | Active (non-camera) | no tracker |
| Explaining | `confirmCamera` | | Explaining | request permission |
| Explaining | permission granted | | Calibrating | start Tracker; holdSince=null |
| Explaining | `cameraDenied` / `noCamera` | | Idle | show unavailable message; offer non-camera path if the App has one (Req 2.3, 2.4) |
| Calibrating | frame, good | holdSince null | Calibrating | holdSince=t |
| Calibrating | frame, good | t − holdSince ≥ `CALIBRATION_HOLD_DURATION_MS` | Active | report ready; Pause_Status Active |
| Calibrating | frame, not good | | Calibrating | holdSince=null (Req 3.10, 3.11) |
| Active | frame, good | | Active | deliver frame if normalisable, else drop (Req 5.9, 5.11, 12.13); lowSince=null |
| Active | frame, not good | lowSince null | Active | lowSince=t; frame dropped |
| Active | frame/tick, not good | t − lowSince > `LOSS_DEBOUNCE_WINDOW_MS` | Paused | Pause_Status=Paused (Req 7.9); reset Interpreter gesture; clear attempt buffers; ARIA "Paused: come back into view"; holdSince=null |
| Paused | frame, good | holdSince null | Paused | holdSince=t |
| Paused | frame, good | t − holdSince ≥ `RESUME_HOLD_DURATION_MS` | Active | Pause_Status=Active (Req 7.10); restart current attempt (Req 7.6) |
| Paused | frame, not good | | Paused | holdSince=null |
| any | `leave` | | Stopped | stop camera tracks (Req 2.5), `close()` landmarkers |

Invariants enforced by the reducer (and checked by tests): in `Calibrating`, `Paused`, `Idle`, `Explaining` and `Stopped` the output `deliver` effect is never produced; a low-confidence frame never produces `deliver`.

### Checker (Req 11, 13, 14)

```ts
type CheckStatus = 'correct' | 'mistake' | 'uncertain';
interface MistakeEvent { readonly code: string; readonly bodyPart: string; readonly expected: string; readonly actual: string; readonly hint: string }
type CheckResult =
  | { readonly status: 'correct' }
  | { readonly status: 'uncertain' }
  | { readonly status: 'mistake'; readonly mistake: MistakeEvent };

interface Checker<TTarget> {
  check(frames: readonly NormalisedFrame[], target: TTarget): CheckResult;   // pure, deterministic
}
```

- `registerChecker(appId, checker)` rejects a duplicate id with an error naming the id (Req 11.3).
- `runChecker(...)` wraps every call: catches throws, validates the result shape with `validateCheckResult` (status in the set, mistake only with `mistake`, every field non-empty), and converts any violation or throw to `{status: 'uncertain'}` with a diagnostic naming the Checker (Req 11.7, 11.8). It is never called for frames the gate did not deliver (Req 11.9).
- **Attempt collection.** For Checker-based Apps, an attempt starts when the learner presses Start (button or Enter/Space). After the demonstration, the collector samples delivered frames at `RECORDING_FRAME_RATE_HZ` for the item's `attemptWindowMs` (default `DEFAULT_ATTEMPT_WINDOW_MS`), then calls the Checker once with the collected frames. If the gate pauses during the window, the collector is cleared and the attempt restarts on resume (Req 7.6). Frames are never judged mid-window.
- **Static_Pose_Helper** `comparePose(frame, target, config)`: per configured body part, Euclidean distance between actual and target landmark group (mean of the group's landmark distances). `d ≤ tol` → match; `tol < d ≤ tol + UNCERTAIN_MARGIN` → uncertain; larger → mismatch naming part, expected and actual. Overall: any mismatch → mismatch; else any uncertain → uncertain; else match.
- **Sequence_Helper** `compareSequence(learner, target, config)`:
  - fewer than `MIN_SEQUENCE_FRAMES` learner frames → uncertain (Req 14.6);
  - frame distance = mean Euclidean distance over the configured landmark subset;
  - DTW with step set {(1,0), (0,1), (1,1)}, symmetric weighting (diagonal step cost ×2), Sakoe-Chiba band of `DTW_BAND_FRACTION` of the longer sequence around the diagonal, final cost divided by `n + m`. This normalisation makes the distance symmetric (Req 14.9) and exactly zero for identical sequences (Req 14.7);
  - frame-count ratio outside [`DTW_MIN_TIME_SCALE`, `DTW_MAX_TIME_SCALE`] = [0.5, 2] is never a match (reported as a mismatch with code `timing`), so time scaling outside the range is not accepted (Req 14.2);
  - `d ≤ DTW_MATCH_THRESHOLD` → match; `≤ threshold + UNCERTAIN_MARGIN` → uncertain; else mismatch with per-body-part contribution (Req 14.4).

### Interpreter (Req 12)

```ts
type InterpreterInput =
  | { readonly kind: 'frame'; readonly t: number; readonly normalised: NormalisedFrame; readonly raw: LandmarkFrame }
  | { readonly kind: 'key'; readonly t: number; readonly key: string };

interface AppEvent { readonly type: string; readonly payload: JsonObject }   // payload: plain serialisable object

interface Interpreter<S> {
  readonly eventTypes: readonly string[];                                     // declared at registration
  initial(): S;                                                               // fresh, no In_Progress_Gesture
  step(state: S, input: InterpreterInput): { readonly state: S; readonly events: readonly AppEvent[] };
  inProgress(state: S): boolean;                                              // is a gesture in progress
  resetGesture(state: S): S;                                                  // drops In_Progress_Gesture, keeps committed state
  committed(state: S): JsonValue;                                             // committed (non-gesture) part, used by tests
}
```

- The Interpreter is a pure reducer: it reads no clock, camera, network or audio (Req 12.6, 25.7). All timing comes from `input.t`.
- `registerInterpreter(appId, interpreter)` rejects a duplicate id, an empty `eventTypes`, or a duplicate event type, naming the id and the offending type (Req 12.3, 12.4).
- A session creates one host per lesson session with `state = interpreter.initial()` (Req 12.5).
- The host never delivers a frame the gate dropped (Req 12.12, 12.13) and delivers key inputs with their timestamp (Req 12.8). Key inputs are delivered in `Active` only.

**Host state machine** (per session; the gesture sub-state is owned by the App but its visible phase is `inProgress`):

| Host state | Meaning |
|---|---|
| `Fresh` | Created, no input yet |
| `Idle` | Running, `inProgress(state) = false` |
| `InGesture` | Running, `inProgress(state) = true` |
| `Suspended` | Gate is not `Active` (Calibrating, Paused); inputs are not delivered |
| `Faulted` | Transient: a throw was caught; immediately goes to `Idle` |

| From | Trigger | To | Effects |
|---|---|---|---|
| Fresh/Idle/InGesture | gate delivers input | Idle or InGesture (per `inProgress`) | `step`; validate events; emit valid ones |
| Idle/InGesture | `step` throws | Faulted → Idle | emit nothing for this input; `state = resetGesture(state)`; diagnostic (Req 12.15) |
| Idle/InGesture | gate enters Paused | Suspended | `state = resetGesture(state)`; emit nothing (Req 12.11) |
| Suspended | gate returns to Active | Idle | resume at start of current attempt |
| any | `leave` / new session | Fresh | discard |

Event validation (`validateAppEvent`): `type` ∈ declared types, `payload` is a plain JSON object (no functions, no cycles, no class instances). Invalid events are discarded with a diagnostic naming the Interpreter, and the remaining valid events from the same step still emit (Req 12.14).

Attempt_Boundary (hold duration, explicit gesture or key) is implemented inside the App's `step`. The hold duration is an App constant with a rationale comment (Req 12.9). The Skeleton needs no extra concept.

### Lesson engine (Req 16, 17, 18)

A pure reducer: `reduce(state, action, manifest): LessonState`. States are deeply readonly snapshots (Req 16.6).

```ts
interface ItemProgress { attempts: number; mistakes: number; streak: number; runCorrect: number; runMistake: number;
                         passed: boolean; mistakeCodes: readonly string[]; abandoned: boolean }
interface LessonState { items: Record<ItemId, ItemProgress>; currentItem: ItemId | null; supportLevel: number;
                        complete: boolean }
type Action = { type: 'result'; item: ItemId; result: CheckResult } | { type: 'abandon'; item: ItemId } | { type: 'select-next' } | ...
```

- `correct` → attempts+1, streak+1, runCorrect+1, runMistake=0. `mistake` → attempts+1, mistakes+1, streak=0, runMistake+1, runCorrect=0, record `code` (Req 16.1, 16.2, 16.5). `uncertain` → state returned unchanged (same reference; Req 16.3). A paused gate dispatches no `result` action (Req 7.5).
- Pass: the item's `pass` criteria from the manifest (`{consecutiveCorrect: n}` or `{correctOf: {correct, attempts}}`). Passed items are never offered again (Req 17.11).
- Next item (Req 17.1 to 17.4): among items of the first level that has an unpassed item, pick unpassed Weak_Items first (mistakes ≥ `WEAK_ITEM_THRESHOLD`), then the first unpassed item in manifest order. Because selection only considers the first incomplete level, an item of level N+1 is never chosen while level N has an unpassed item. A level is complete only when all its items are passed. An abandoned item stays unpassed.
- Support adaptation (Req 17.5 to 17.7): `runMistake == LOWER_SUPPORT_TRIGGER` → one step toward more support if it exists; `runCorrect == RAISE_SUPPORT_TRIGGER` → one step toward less support if it exists. Counters use `==` and reset to 0 on a support change so each trigger fires once per run. On a change the engine emits `{from, to, reason}` as an effect.
- Complete when all items in all levels are passed (Req 17.8).
- **Undo/redo (Req 18).** History is a bounded stack of previous full `LessonState` snapshots (`UNDO_DEPTH`) plus a redo stack. State-changing actions push; `undo` pops to redo; `redo` pops back; a new action after undo clears redo (Req 18.6). Empty stacks leave the state unchanged and return a "nothing to undo/redo" notice (Req 18.3, 18.7). Because items are restored by snapshot, undoing a pass makes the item presentable again (Req 17.12). Effects (voice events) already sent are not unsent.

### Manifest parser and printer (Req 15)

`parseManifest(text, ctx): { ok: true, manifest } | { ok: false, errors: {path, message}[] }` with `ctx.recordingPaths` (the set of recording paths found at build time). It collects all errors, not just the first. Rules for Req 15.2 to 15.12 are checked in this order: JSON syntax, schema, landmarkers (empty/unknown), mode (missing/invalid), mode-vs-landmarker consistency, `requiredHands`, duplicate item ids, level references, recording paths, citations when `requiresCitation` is true. `printManifest(manifest)` emits canonical JSON (fixed key order, 2-space indent, trailing newline). Round trip is parse(print(m)) = m.

Manifest shape (sketch):

```json
{
  "id": "…", "title": "…", "description": "…", "order": 1,
  "landmarkers": ["pose", "hands", "face"], "normalisation": "body",
  "requiredHands": ["left", "right"], "requiresCitation": true,
  "supportLevels": ["full-demo", "slow-demo", "outline-only", "none"],
  "items": [{ "id": "…", "label": "…", "recording": "recordings/hello.json",
              "citation": { "source": "…", "url": "…", "variant": "…" },
              "attemptWindowMs": 4000, "pass": { "consecutiveCorrect": 2 }, "target": { } }],
  "levels": [{ "id": "L1", "items": ["…"] }]
}
```

### Recorder, serializer, player (Req 8, 9, 10)

- **Recorder.** On start it samples the latest delivered Normalised_Frame every `1000 / RECORDING_FRAME_RATE_HZ` ms (nearest-previous), storing `t` relative to the start. In `Paused` it discards frames and sets `hasGap = true` (Req 8.3). Stopping with zero frames returns an error "Recording is empty" (Req 8.4). It returns `{recording, frameCount, durationMs}` and writes `formatVersion` and `mode` (Req 8.5, 8.6).
- **Recording JSON** `{formatVersion: 1, frameRate: 20, mode, hasGap, frames: [{t, …normalised landmark groups}]}`. Numbers are written with full double precision (`JSON.stringify` default). The parser rejects malformed JSON, an unsupported `formatVersion`, an unknown `mode`, and any missing or non-finite landmark value, with an error naming the field path and the frame and landmark position (Req 9.3). `NaN` and `Infinity` cannot occur in valid recordings and fail the non-finite check.
- **Canonical form.** The serializer writes keys in a fixed order, so serialize(parse(text)) equals `text` for text the serializer produced (Req 9.5).
- **Player.** A controller with states `Stopped`, `Playing`, `PausedPlayback`, `Ended`, and commands `play`, `pause`, `resume`, `restart`, `seek(i)`, `step(±1)`, `setSpeed(s)`, `s ∈ [PLAYBACK_SPEED_MIN, PLAYBACK_SPEED_MAX]` = [0.25, 2] (values outside are clamped). It advances by timestamps on `requestAnimationFrame` and shows frame `i` as a static pose on `seek`. If `restart` and `pause`/`resume` arrive in the same tick, restart wins (Req 10.7). With Reduced_Motion it does not autoplay and shows step controls (Req 10.5). It reports completion once when the last frame is shown (Req 10.3).

### Avatar (Req 6, 19, 27)

- Canvas 2D. Bones is drawn in bone-white; the learner's skeleton in the single accent colour, both from shared CSS variables defined in `skeleton/avatar/tokens.css` (`--bones-bg`, `--bones-bone`, `--bones-accent`, `--bones-glow`, spacing). Apps may override only allowed accents.
- Bones is drawn left, the learner right, in one canvas (Req 19.2). Preview mirroring applies `ctx.scale(-1, 1)` to the learner half only.
- States and their non-colour signals (Req 19.6):
  - mistake: outline around the named body part plus a text label (for example "Left hand: move to chin"), positioned next to the part;
  - success: soft glow plus a check icon and the word "Correct";
  - paused: dimmed learner skeleton plus a "Paused: come back into view" banner with a pause icon;
  - uncertain: neutral "Checking…" label with a dotted outline.
- Reduced motion (`prefers-reduced-motion: reduce`): no glow animation and no flashing; a static check icon with text is shown instead (Req 19.5). Success glow, when allowed, is a fade of at most `SUCCESS_GLOW_MS` with no flashing (Req 19.8).
- Text and label colours are chosen from tokens that meet WCAG AA against `--bones-bg` (4.5:1); a unit test computes contrast for the token pairs.
- Rendering is cheap: skeleton lines are two strokes (wide translucent, then thin opaque) instead of `shadowBlur`; `shadowBlur` at radius `GLOW_BLUR_PX` is used only while the success glow is active; canvas backing store uses `min(devicePixelRatio, RENDER_MAX_DPR)`.
- An ARIA live region (`role="status"`, `aria-live="polite"`) announces pause, resume, mistake (with the label text) and success (Req 27.6).

### Voice coach (client, Req 20, 21, 27)

- **Voice_Events** (type-only definitions in `skeleton/voice/events.ts`): `lesson-start {lessonId, item}`, `mistake {item, code, bodyPart, expected, actual, hint}`, `success {item, streak}`, `question {item, text}`.
- **Triggers.** The coach subscribes to the engine's effects. It sends `lesson-start` at lesson start (Req 20.1), `mistake` when the engine records one (Req 20.2), `success` when it records a correct result (Req 20.3), and `question` on user text or voice (Req 20.4). It never sends a mistake event while the gate is `Paused` (Req 20.6) and never sends judgements (Req 20.5).
- **Cooldown.** Per `(item, type)` key, an event within `VOICE_EVENT_COOLDOWN_MS` of the previous one is dropped, not queued (Req 20.7). A dropped question shows a short on-screen note instead.
- **Sent indication (Req 20.11).** After every successful send the coach calls `onVoiceEventSent()` with no arguments. The UI shows one generic "Bones heard that" status icon with text. The indication is identical for all four types.
- **Text from the Relay is display-only.** It goes to the Caption_Panel and audio output and is never passed to the engine, a checker or an interpreter (Req 20.5). A test asserts that the voice module has no import of the lesson reducer's action creators.
- **Captions.** Every spoken utterance has a caption in the Caption_Panel (Req 21.4, 21.5, 27.2). Captions render from relay `caption` messages; in text-only mode they render from `captionFor(event)`, a deterministic local template per event type.
- **Modes.** `Connecting`, `Voice`, `TextOnly`. Entry to `TextOnly` when the socket closes or errors, when no `ack` arrives within `FALLBACK_SWITCH_TIME_MS` of a send, or when the relay sends `unavailable` (Req 21.6, 21.7). While in `TextOnly` the coach retries every `RECONNECT_INTERVAL_MS` (Req 21.9) and the lesson runs unchanged (Req 21.8).
- **Voice toggle (Req 27.5).** Off means audio chunks are discarded on arrival and nothing is played; captions continue.
- **Microphone.** A message explains why the mic is needed before the browser prompt (Req 20.10). Microphone use is push-to-talk (button or held key). Without permission, questions go through a text input (Req 20.9). Mic audio is captured to 16 kHz mono PCM with an `AudioWorklet`; output audio plays at 24 kHz by scheduling `AudioBufferSource` nodes.
- No AWS credentials, AWS SDK imports or secrets exist in `/skeleton` (Req 21.2). `check-boundaries` fails if `@aws-sdk` or `AWS_` appears under `/skeleton` or in the client bundle.

### Shell, registry, author mode (Req 22, 23, 24)

- **Build_Time_Discovery.** `import.meta.glob('/apps/*/lesson.json', { query: '?raw', import: 'default', eager: true })` and the same for `/apps/*/recordings/**/*.json`. This reads text only and imports no App code (Req 22.1, 25.4). No runtime filesystem listing and no network request (Req 22.3).
- **Registry.** At startup parses each manifest text; valid Apps are recorded `{id, title, description, manifest}`; failures are kept as `{appId, errors}` for the Shell (Req 22.5, 22.6). Sort key: `(order, id)` ascending. Because sorting is by a total order on `(order, id)`, the listing is independent of supply order (Req 22.7, 22.8). Duplicate ids: the second App is excluded with an error naming the id.
- **Home screen.** Lists Apps (title, description), a non-camera entry where the App declares one, a "no apps found" message when empty (Req 23.5), a separate parse-errors section (Req 23.6), the practice-companion notice (Req 23.7), and an Author Mode entry (Req 23.8). Selecting an App starts the gate's `Explaining` state (Req 23.2).
- **Keyboard.** Native `button`, `input`, `select` elements with a visible `:focus-visible` outline from tokens. Logical tab order; Escape closes dialogs (Req 23.3, 27.1).
- **Author Mode.**
  - Setup: choose an App or "no App". With an App, the gate runs with the App's landmarkers, Required_Parts and mode (Req 24.2). With no App, the author picks landmarkers and mode, validated by the same function the Manifest_Parser uses for Req 15.7 to 15.11 (Req 24.3).
  - Item name: trimmed; empty is rejected with "Item name is required"; with an App selected, a name that is not an item id in that manifest is rejected naming the name (Req 24.4 to 24.6).
  - Record with the Recorder (Req 24.7), preview with the Player (Req 24.8), gap warning with icon and text (Req 24.9).
  - Save: serialize with the Recording_Serializer and download via a `Blob` and a temporary `<a download>`; file name is the trimmed item name made safe (`[^a-z0-9._-]` → `-`, lowercased) plus `.json`. Nothing is uploaded (Req 24.10, 24.11).
  - Author mode runs in `Calibrating` and `Active` like any App, so low-confidence frames are never recorded.

### Public API boundary (Req 25)

`skeleton/index.ts` exports types and a small function surface: `registerApp`, `registerChecker`, `registerInterpreter`, `comparePose`, `compareSequence`, `createPlayer`, the manifest and recording types, and constants that Apps may read. It exports no camera stream, MediaPipe object, audio context or WebSocket (Req 25.6). Enforcement:

- `scripts/check-boundaries.mjs` scans `/apps/**` for imports that match `skeleton/<anything but index>`, `@mediapipe/*`, `getUserMedia`, `AudioContext`, `WebSocket`, `/server` (Req 25.8, skeleton-boundary.md), scans `/skeleton/**` for imports of `/apps/` (except the glob in `shell/discovery.ts`), `_planning/`, `@aws-sdk`, and for `any` in `index.ts` type surface, and scans `/skeleton` for App ids (the ids are read from `apps/*/lesson.json` at check time).
- It runs in the `build` script and in a Vitest test, so `npm test` fails on a violation, and reports file and import.

## Nova Sonic relay

### Role and trust

- `/server` is a Node WebSocket service (`ws`) on App Runner. It is the only place AWS credentials exist. It uses the AWS SDK default credential chain with the **App Runner instance role**. There are no static keys, no keys in environment files committed to git, and no AWS value in any message. Locally, developers use their own AWS profile on the server process only.
- The browser holds no credentials, no signed URLs and no model identifiers. It sends the relay structured events only.
- The relay holds no judging logic. It receives a Voice_Event and builds the Sonic prompt only from that event's fields (Req 21.3).
- Least-privilege IAM for the instance role: `bedrock:InvokeModelWithBidirectionalStream` on the single Nova Sonic foundation-model ARN (and `bedrock:InvokeModel` on the same ARN if the service requires it; to be confirmed against current AWS docs at implementation). No wildcards on resources, no other services.
- Because the relay is internet-facing without user accounts, it protects the AWS bill: an `Origin` allow-list (`ALLOWED_ORIGINS`), a maximum message size, a per-connection rate limit, a maximum concurrent-connection count, and a maximum session length. Values are in the constants table.

### Message schema

All messages are JSON text frames: `{ "v": 1, "type": "<type>", … }`. Unknown `v`, unknown `type`, invalid JSON, or an oversized message makes the relay reply with `error` and, for oversize or repeated violations, close the socket. Field strings are length-limited (`MAX_FIELD_CHARS`). Type definitions for both directions live in `skeleton/voice/events.ts` (types only, no runtime code). Each side validates incoming messages with its own validator; only types are shared (Req 21.11).

**Client → Relay**

| `type` | Fields | Meaning |
|---|---|---|
| `hello` | `v`, `clientId` (random per page load) | First message |
| `voice_event` | `id` (client-unique string), `event` | One of the four Voice_Events below |
| `audio_start` | `id`, `sampleRate: 16000`, `format: "pcm_s16le"` | Push-to-talk begins |
| `audio_chunk` | `id`, `seq`, `data` (base64) | Mic audio, at most about 100 ms per chunk |
| `audio_end` | `id` | Push-to-talk ends |
| `ping` | `t` | Keep-alive |

`event` variants:

```ts
type VoiceEvent =
  | { type: 'lesson-start'; lessonId: string; item: string }
  | { type: 'mistake'; item: string; code: string; bodyPart: string; expected: string; actual: string; hint: string }
  | { type: 'success'; item: string; streak: number }
  | { type: 'question'; item: string; text: string };
```

**Relay → Client**

| `type` | Fields | Meaning |
|---|---|---|
| `ready` | `sessionId` | Sonic session is open; voice is available |
| `ack` | `id` | The event with this id was accepted (sent immediately; drives `FALLBACK_SWITCH_TIME_MS`) |
| `caption` | `id`, `utteranceId`, `text`, `final: boolean` | Caption text for a spoken prompt |
| `audio` | `id`, `utteranceId`, `seq`, `format: "pcm_s16le"`, `sampleRate: 24000`, `data` (base64) | Speech audio |
| `speech_end` | `id`, `utteranceId` | Utterance complete |
| `user_transcript` | `id`, `text` | Transcript of push-to-talk audio (the client then sends a `question` Voice_Event with this text) |
| `unavailable` | `reason`, `retryable` | Sonic cannot be used; client switches to text-only (Req 21.7) |
| `error` | `code`, `message`, `id?` | Protocol error |
| `pong` | `t` | Keep-alive reply |

### Relay behaviour

1. One Sonic bidirectional stream per WebSocket connection, created on `hello`, with a fixed system prompt (friendly-spooky, warm, child-safe, at most two short sentences, speak only about the fields given, never decide correctness). Output voice and model id come from env (`NOVA_SONIC_MODEL_ID`, `NOVA_SONIC_VOICE_ID`, `AWS_REGION`).
2. A `voice_event` becomes one user text turn made from the event's fields. The relay streams back Sonic's text as `caption` and audio as `audio` chunks, then `speech_end`.
3. The relay recycles the Sonic stream transparently when the service session time limit is near (the limit is confirmed from AWS docs at implementation).
4. Sonic failures (access denied, throttle, stream error) produce `unavailable` with `retryable` set; the relay never exposes SDK error text to the client.
5. Mic audio is forwarded to Sonic only for transcription; the relay returns `user_transcript` and drops Sonic's own spoken reply for that audio turn. If Sonic cannot be used this way, voice questions are disabled and the text input remains (Req 20.9).
6. Logging: event types and ids only; question text and audio are never logged.

## Data Models

### Named constants

All constants live in `skeleton/constants.ts` (relay values in `server/src/limits.ts`), each with a comment recording the rationale below (Req 3.9, 4.3, 5.14, 7.8, 13.6, 14, 17.9, 18.2, 20.8, 21.10, 26.1). Starting values are tuning starting points and are expected to change after on-camera testing.

| Constant | Start value | Rationale |
|---|---|---|
| `CONFIDENCE_THRESHOLD` | 0.5 | Equals MediaPipe's default detection and presence cut-off, so a frame is judged only when the model itself considers the parts present. |
| `LOSS_DEBOUNCE_WINDOW_MS` | 300 | About 6 frames at 20 fps. Rides through single or double dropped detections without pausing, yet pauses before a learner who left the frame could be judged. |
| `RESUME_HOLD_DURATION_MS` | 500 | Long enough to avoid flicker between pause and resume, short enough that the learner does not wait. Shorter than calibration because the learner is already in position. |
| `CALIBRATION_HOLD_DURATION_MS` | 1000 | One second of stable detection shows parts are really visible and the learner has settled. |
| `MIN_SHOULDER_DISTANCE` | 0.05 | In image-width units after aspect correction. Below 5% of the image the learner is too far away or the shoulders are collapsed, so landmark jitter would dominate the unit length and amplify noise 20×. |
| `MIN_WRIST_MCP_DISTANCE` | 0.02 | A typical wrist-to-middle-MCP length at normal distance is 0.08 to 0.15 of image width. 0.02 still admits hands pointing toward the camera and rejects degenerate detections. |
| `HAND_LABEL_MIN_SCORE` | 0.7 | Above the 0.5 detection default so left/right is not guessed; ambiguous hands are omitted (Req 1.8). |
| `DEFAULT_POSE_TOLERANCE` | 0.30 | In normalised units (shoulder widths in `body` mode, wrist-to-MCP lengths in `hand` mode). About 4× typical landmark jitter (0.05 to 0.08), so a held pose does not flicker. Apps can set a tolerance per body part. |
| `UNCERTAIN_MARGIN` | 0.10 | Added above a tolerance or match threshold. About 1.5 to 2× jitter: results inside it are too close to call, so they return `uncertain` rather than `mistake` (correctness.md). |
| `DTW_MATCH_THRESHOLD` | 0.20 | Mean per-frame landmark distance after warping. Lower than the per-part tolerance because it averages over time and landmarks, so a single sloppy frame does not decide the result. |
| `DTW_BAND_FRACTION` | 0.25 | Band width as a fraction of the longer sequence. Wide enough for local timing differences between two people, narrow enough to keep the cost O(n·0.25n) and to forbid wildly misaligned paths. |
| `DTW_MIN_TIME_SCALE` / `DTW_MAX_TIME_SCALE` | 0.5 / 2 | Taken from Req 14.2, 14.8. |
| `MIN_SEQUENCE_FRAMES` | 8 | 0.4 s at 20 Hz. A sequence shorter than this is too short to compare reliably (Req 14.6). |
| `RECORDING_FRAME_RATE_HZ` | 20 | Equals the minimum tracker rate, so the Recorder can always sample at this rate without inventing frames. |
| `DEFAULT_ATTEMPT_WINDOW_MS` | 4000 | Covers a typical single sign or pose (1 to 3 s) with a margin for start-up. Items can override it. |
| `WEAK_ITEM_THRESHOLD` | 3 | Three mistakes in one session is a pattern, not a slip. |
| `LOWER_SUPPORT_TRIGGER` | 2 | Two mistakes in a row signals the current support is not enough, and acting after two (not one) avoids reacting to a single tracking fluke that slipped through. |
| `RAISE_SUPPORT_TRIGGER` | 3 | Three correct attempts in a row show the learner no longer needs the current support. Higher than the lower trigger so help is given quickly and withdrawn cautiously. |
| `UNDO_DEPTH` | 20 | A round of items is on the order of 20 attempts; snapshots are small, so memory cost is negligible. |
| `VOICE_EVENT_COOLDOWN_MS` | 5000 | About the length of one spoken sentence plus time to retry. Prevents Bones from talking over itself on rapid attempts. |
| `FALLBACK_SWITCH_TIME_MS` | 2000 | Longest the learner should wait for a first sign of voice before captions appear locally. A local network round trip is well below this. |
| `RECONNECT_INTERVAL_MS` | 10000 | Fixed interval (no backoff). Frequent enough to restore voice soon after an outage, rare enough not to hammer the relay. |
| `MP_MIN_DETECTION_CONFIDENCE` / `MP_MIN_TRACKING_CONFIDENCE` | 0.5 / 0.5 | MediaPipe defaults, a known-good balance of recall and stability. |
| `CAMERA_WIDTH` × `CAMERA_HEIGHT` × `CAMERA_FPS` | 640 × 480 × 30 | The models resize input internally, so extra pixels cost time without improving accuracy; 30 fps leaves headroom over 20 fps. |
| `FPS_WINDOW_MS` | 5000 | Matches the measurement window in Req 1.3. |
| `FPS_DEGRADE_THRESHOLD` | 22 | Slightly above 20 so the ladder steps down before the requirement is broken. |
| `FPS_DEGRADE_HOLD_MS` | 2000 | Avoids stepping down on a transient spike (for example during model loading). |
| `GATE_WATCHDOG_MS` | 100 | Fine enough against a 300 ms debounce window (at most 33% error), cheap at 10 Hz. |
| `PLAYBACK_SPEED_MIN` / `PLAYBACK_SPEED_MAX` | 0.25 / 2 | Taken from Req 10.2. |
| `SUCCESS_GLOW_MS` | 800 | Long enough to notice, short enough not to linger; a fade, never a flash. |
| `GLOW_BLUR_PX` | 8 | Small `shadowBlur` radius to hold the render rate (theme.md). |
| `RENDER_MAX_DPR` | 1.5 | Caps canvas fill cost on high-density displays. |
| `MAX_MESSAGE_BYTES` (relay) | 16384 | Voice events are tiny; mic chunks of about 100 ms are about 4.3 KB base64. Bounds memory use per message. |
| `MAX_FIELD_CHARS` (relay) | 500 | A question or hint is one or two sentences. |
| `MAX_EVENTS_PER_10S` (relay) | 8 | Above the cooldown-limited client rate (4 types × 2 per 10 s), so honest clients are never rejected. |
| `MAX_SESSION_MS` (relay) | 1,800,000 | 30 minutes: longer than a practice session, bounded cost. |
| `MAX_CONNECTIONS` (relay) | 50 | Hackathon-scale concurrency cap; adjustable by env. |

Landmark indices (`POSE_LEFT_SHOULDER = 11`, `POSE_RIGHT_SHOULDER = 12`, `HAND_WRIST = 0`, `HAND_MIDDLE_MCP = 9`) are fixed by the MediaPipe model definition and live in the same file.

## Correctness Properties

A property is a statement that holds for all valid inputs. Each is implemented as one fast-check test (`fc.assert(fc.property(...))`) with `numRuns ≥ 100` set once through `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file (Req 28.15). Tests use only in-memory fakes. Vitest runs under Node with no camera, microphone or network (Req 28.16).

| # | Property | Generators (summary) | Requirements | Req 28 item |
|---|---|---|---|---|
| P1 | Tracking-loss and low-confidence frames never produce a Check_Result with status `correct` or `mistake` | frame streams made only of low-confidence, undetected, non-normalisable or Paused-state frames, pushed through gate + attempt collector + `runChecker` with a Checker that always answers `correct` | 7.4, 7.7, 11.9 | 28.1 |
| P2 | Body-mode normalisation is translation-invariant | frames with valid shoulders, translation vectors | 5.5 | 28.2 |
| P3 | Body-mode normalisation is uniform-scale-invariant | same frames, scale factor in (0.1, 10), scaled about any centre | 5.6 | 28.2 |
| P4 | Hand-mode normalisation is translation-invariant | hand sets with non-degenerate wrist-to-MCP | 5.7 | 28.3 |
| P5 | Hand-mode normalisation is uniform-scale-invariant | same | 5.8 | 28.3 |
| P6 | Mirroring the preview preserves anatomical sides | frames in both modes; compare `readSides(mirrorForPreview(f))` to `readSides(f)` and the side of each Normalised_Frame hand | 6.3, 6.4 (also 6.1, 6.2) | 28.4 |
| P7 | Body-mode frames are not dropped for missing hands; hand-mode frames are not dropped for missing shoulders | frames with random presence of each part | 5.12, 5.13 | 28.5 |
| P8 | Low-confidence/loss inputs never make an Interpreter emit an App_Event | input streams of only dropped frames, with a test-fixture Interpreter that would emit on every input | 12.12, 12.13, 12.16 | 28.6 |
| P9 | Interpreter determinism: the same input sequence gives the same event sequence, including on a new instance | random frame and key sequences with monotonic timestamps | 12.17, 26.3 | 28.7 |
| P10 | A Tracking_Loss interval resets the In_Progress_Gesture and the first event after it depends only on later inputs (given equal committed state) | prefix P, loss, suffix Q; compare `P+loss+Q` against `P'+loss+Q` for prefixes with equal `committed` (filtered with `fc.pre`); also assert `inProgress` is false after loss and no event is emitted during the interval | 12.11, 12.18 | 28.8 |
| P11 | No-skip: an item from level N+1 is never presented while level N has an unpassed item | random manifests and random sequences of results, abandons and undo/redo | 17.3, 17.4, 17.10 | 28.9 |
| P12 | Undo restores the prior state | random states and actions | 18.4 (also 18.1, 17.12) | 28.10 |
| P13 | Recording round trip: `parse(serialize(r)) = r` | random valid Recordings (finite numbers, both modes, gap flag) | 9.4, 24.13 | 28.11 |
| P14 | Recording print-parse-print stability | text from the serializer | 9.5 | 28.11 |
| P15 | Manifest round trip: `parse(print(m)) = m` | random valid manifests | 15.14 | 28.11 |
| P16 | DTW self-distance is zero | random sequences of at least `MIN_SEQUENCE_FRAMES` frames | 14.7 | 28.12 |
| P17 | Time stretch (0.5 to 2, by linear resampling) is a match | smooth sequences: per-frame step per axis at most 0.08, length 16 to 60 frames (bounds the interpolation error to about 0.14, under `DTW_MATCH_THRESHOLD`) | 14.8 | 28.12 |
| P18 | DTW distance is symmetric | pairs of random sequences | 14.9 | 28.12 |
| P19 | Registry listing is independent of manifest supply order | random sets of valid manifests, random permutations, including equal `order` values | 22.8 (also 22.7) | 28.13 |
| P20 | Manifest parser rejects unknown landmarker names, `hand` mode without `hands`, and `body` mode without `pose` | otherwise-valid manifests with one injected violation | 15.8, 15.10, 15.11 | 28.14 |

Additional properties beyond the Req 28 list, covering other acceptance criteria:

| # | Property | Requirements |
|---|---|---|
| P21 | Static pose compared with itself is a match | 13.5 |
| P22 | `runChecker` returns the same Check_Result for identical inputs; every returned result satisfies the result invariants; any invalid or thrown result becomes `uncertain` | 11.4 to 11.8, 11.11, 26.3 |
| P23 | An `uncertain` result leaves the Lesson_State equal to its previous value; a Paused gate changes no engine state | 7.5, 16.3 |
| P24 | A passed item is never presented again until undo makes it unpassed | 17.11, 17.12 |
| P25 | Redo after undo restores the pre-undo state; a new action clears redo | 18.5, 18.6 |
| P26 | Confidence boundary: confidence equal to the threshold is not low; below is low | 4.4, 4.5 |
| P27 | Voice cooldown: for any event sequence, at most one event per `(item, type)` per cooldown window is sent, and no mistake event is sent while Paused | 20.6, 20.7 |
| P28 | Voice output never affects judgement: running a lesson with arbitrary relay messages (captions, errors, `unavailable`, disconnects) gives the same Lesson_State and Check_Results as running with none | 20.5, 21.3, 21.8 |
| P29 | Calibration hold resets: any dip below threshold restarts the full hold; no `deliver` effect is produced in Calibrating | 3.3, 3.4, 3.5, 3.10, 3.11 |
| P30 | Interpreter registration rejects duplicates and bad event types; invalid App_Events are discarded | 12.3, 12.4, 12.14 |
| P31 | Only the declared landmarkers are created, for every non-empty subset | 1.2 |
| P32 | Boundary check flags every forbidden import in a synthetic file set | 25.8 |

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Camera permission denied or no camera | Message plus the non-camera path where the App has one; never starts the Tracker | 2.3, 2.4 |
| Landmarker creation fails | Retry GPU → CPU; if still failing, show an error and return to the home screen | 1.1 |
| Tracking loss | Gate enters Paused; nothing judged or recorded; resumes at start of the current attempt | 7 |
| Frame not normalisable | Dropped before any consumer; counts as neither correct nor mistake; contributes to the loss timer only if confidence is also low | 5.9 to 5.11 |
| Checker throws or returns bad shape | `uncertain` plus diagnostic naming the Checker | 11.7, 11.8 |
| Interpreter throws | No event; `resetGesture`; diagnostic naming the Interpreter | 12.15 |
| Interpreter emits invalid event | Event discarded; diagnostic | 12.14 |
| Manifest invalid | App excluded; errors shown in the Shell's separate section | 22.6, 23.6 |
| Recording invalid | Parser error naming field path and position | 9.3 |
| Empty recording | Recorder error "Recording is empty" | 8.4 |
| Relay unreachable, closed, no `ack` in time, or `unavailable` | Switch to text-only with local captions within `FALLBACK_SWITCH_TIME_MS`; reconnect every `RECONNECT_INTERVAL_MS` | 21.6, 21.7, 21.9 |
| Mic permission denied | Text question input | 20.9 |
| Undo/redo with empty history | State unchanged; "nothing to undo/redo" notice | 18.3, 18.7 |
| Registration of a duplicate id | Rejected with an error naming the id | 11.3, 12.3 |

Diagnostics go to `console.warn` through one `diagnostic(scope, name, message)` function, so tests can capture them.

## Testing Strategy

- **Vitest** for unit tests, **fast-check** for the properties above. Pure modules (normalise, gate, checker helpers, interpreter host, lesson engine, parsers, registry, voice cooldown, caption templates, FPS meter) are tested in Node with no camera, audio or network.
- Browser-bound code (camera, MediaPipe, canvas, WebAudio, WebSocket) sits behind thin interfaces (`LandmarkerFactory`, `CameraSource`, `Clock`, `SocketLike`) with fakes in tests.
- Skeleton tests use generic fixture checkers and interpreters (for example "hold a point near a target for N ms"); they never import an App.
- Where an independent reference table exists, tests compare against it instead of a round trip (correctness.md). In the skeleton this applies to normalisation (compare with a hand-written formula on fixed frames) and DTW (compare with a naive full-matrix implementation on small inputs, band disabled).
- Relay tests run with a fake Sonic client: schema validation, size and rate limits, origin check, `unavailable` mapping, no secrets in logs.
- Manual release checks: the 60-second `?bench=1` run on the reference laptop (Req 1.3, 19.7), the left/right hand sanity check on a real camera (Req 6.2), keyboard-only walkthrough of Shell and Author Mode, `prefers-reduced-motion` and contrast review.
- Boundary check (`scripts/check-boundaries.mjs`) runs in `build` and as a test.

## Decisions made without the user

1. **Single root Vite project with a host entry `/src/main.ts`.** The host imports the Skeleton and each `apps/*/index.ts`. This is the simplest way to let Apps register code without the Skeleton importing Apps (Req 25.4). `/server` is a separate package.
2. **Normalisation corrects aspect ratio but ignores rotation.** Learners are assumed upright. Tilt handling is left out.
3. **`body` mode normalises hands and face relative to the shoulders too; `hand` mode delivers hands only.**
4. **Frame confidence is the minimum over Required_Parts.** Face detection counts as 1 or 0 because the face landmarker gives no per-landmark visibility; hand visibility is the handedness score.
5. **Hands with a duplicate label are both omitted.** No cross-checking against pose wrists. *Superseded by hand-overlap-tracking.*
6. **Handedness label is swapped because the video is fed un-mirrored.** Confirmed on a real camera during implementation. *Superseded by camera-mirror-fix: Felina's real camera test (30 Nov 2026) showed the swap inverted a real right hand. The label is no longer swapped; one constant, `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT`, decides.*
7. **Model and wasm files load from pinned public URLs with env overrides**, not committed to git.
8. **Recording uses a fixed 20 Hz sampler.** Learner sequences for DTW are sampled the same way, so no timestamp resampling is needed in the Sequence_Helper.
9. **DTW uses one symmetric normalisation (cost ÷ (n + m)) plus a band plus a frame-count ratio gate.** The ratio gate is added because a band alone does not forbid scaling outside 0.5 to 2.
10. **One `UNCERTAIN_MARGIN` for both the static pose helper and DTW.**
11. **Attempts for Checker-based Apps are a fixed capture window started by the learner**, not continuous judging. The window length is `DEFAULT_ATTEMPT_WINDOW_MS` unless an item overrides it. Requirements do not define the attempt boundary for Checkers.
12. **Lesson engine keeps separate `runCorrect`/`runMistake` counters for support adaptation**, reset on every support change, so the item's `streak` stays unaffected for pass criteria.
13. **Support triggers fire once on equality, not on every attempt past the trigger.**
14. **Pass criteria offer two forms:** consecutive correct, or N correct of M attempts.
15. **Interpreter contract is a pure reducer** (`initial`, `step`, `inProgress`, `resetGesture`, `committed`) instead of a class with hidden state, so fresh-instance determinism and loss-reset are directly testable.
16. **Voice cooldown drops events instead of queueing them** and applies to all four types, including questions.
17. **Relay protocol is JSON text frames with base64 audio**, version 1, no binary frames.
18. **Relay is anonymous and protected by Origin allow-list, size, rate, concurrency and session limits.** No user accounts.
19. **Voice questions use push-to-talk and Sonic transcription.** If Sonic cannot be used for transcription only, voice questions are dropped and the text input is the only question path (allowed by Req 20.9).
20. **Retry is a fixed interval**, no exponential backoff.
21. **Canvas draws Bones and the learner side by side in one canvas**, with mirroring applied to the learner half only.
22. **Boundary enforcement is a Node script run by `build` and by a Vitest test**, not an ESLint plugin.
23. **Exact MediaPipe option names, model URLs, Nova Sonic model and voice ids, session limits and IAM actions are not fixed here.** They are verified against current docs (Context7 or AWS documentation MCP) at implementation, as tech.md requires.
