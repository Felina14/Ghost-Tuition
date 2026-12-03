# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

Photo Run (`/apps/run`) is a three-lane endless runner whose backdrop and characters come from the player's own photo. The player taps a Hero, a Monster and a Treasure in the photo. A generic skeleton part cuts each one out as a white-outlined Sticker. The app then runs a pure, seeded game on a 2D canvas. Bones plays the first stretch as a demo, the player runs, deterministic code judges every hit, and the support level fades the help.

This design adds three small generic parts to `/skeleton` (a **Cutter**, a **still-image picker** and **Sound_Cues**) and one app in `/apps/run`. Nothing else is added. All code is written fresh from the requirements. Terms from the requirements keep their meaning.

Design goals, in priority order:

1. **Judging is pure code.** Hits depend only on Lane and Row position. The segmenter, the Sticker pixels and the sound never reach `step` (Req 3.10).
2. **Always fair, always replayable.** One seeded generator drives spawning, so the same Seed and inputs give the same run, and every Row has a Safe_Lane (Req 3.3, 3.8).
3. **The photo never leaves the device.** No server, no upload, no network call except the pinned model files (Req 1.1, 1.10, 2.2).
4. **Cut-outs never block play.** Any segmenter problem becomes a Rounded_Crop with the same outline (Req 1.4 to 1.7).
5. **Lean.** One new manifest-free skeleton surface per part, no new relay messages, no new Voice_Event types.

Steering followed: skeleton-boundary.md (the app uses only `skeleton/index.ts`; the generic parts hold no app name), correctness.md (pure judging, named constants, an independent reference in tests), accessibility.md (keyboard path, captions for every cue, reduced motion, colour never alone), theme.md (dark stage, bone-white characters, friendly-spooky), tech.md (strict TypeScript, no secrets, Context7 for the segmenter API), sign-accuracy.md (not touched).

### MediaPipe Interactive Segmenter (checked against the installed package)

Verified in `node_modules/@mediapipe/tasks-vision/vision.d.ts`, version 1.2.3 (the repo's pinned `MEDIAPIPE_VERSION`):

- `InteractiveSegmenterLegacy.createFromOptions(fileset, { baseOptions: { modelAssetPath, delegate }, outputConfidenceMasks: true })`, then `segment(image, { keypoint: { x, y } }, callback)`. The callback gets `confidenceMasks?: MPMask[]`, and the mask data lives only for the callback's duration. `MPMask` offers `width`, `height`, `hasUint8Array()`, `getAsUint8Array()` (and float variants) and `close()`.
- The newer `InteractiveSegmenter` class (`setImage`, `segment(strokes)`) also exists. The design uses the Legacy class because its keypoint ROI is documented and it is a single synchronous call per tap.
- The model is the MediaPipe "magic touch" interactive segmenter, `https://storage.googleapis.com/mediapipe-models/interactive_segmenter/magic_touch/float32/1/magic_touch.tflite`. The URL follows the pattern of the existing model entries and is **not yet verified by a download**. The dev-only check page is where that is confirmed (task 1). The URL is overridable by `VITE_MP_SEGMENTER_MODEL_URL`.
- The mask is read as a confidence map. A pixel is foreground when its value is at least `MASK_PIXEL_THRESHOLD`. If a build returns a category mask instead, the same threshold test on 0/1 values still works. The check page shows which one arrived.

## Architecture

### Module layout

New code only. Existing modules change as noted.

```
/skeleton
  index.ts            # adds: cutSticker, StickerResult types, pickStillImage, SoundCue API, mask constants
  constants.ts        # adds the constants in "Named constants"
  tracker/config.ts   # (changed) ModelUrls gains `segmenter`; resolveModelUrls reads VITE_MP_SEGMENTER_MODEL_URL
  tracker/landmarkers.ts # (changed) one new loader `loadSegmenter()` sharing the same fileset promise
  cutout/             # generic tap-to-cut
    verdict.ts        # maskVerdict (pure), coverage (pure)
    geometry.ts       # cropRect (pure), outlineOffsets (pure), mask->alpha helper (pure on arrays)
    sticker.ts        # image + Tap_Point -> Sticker (uses canvas; injected segmenter)
    segmenter.ts      # thin wrapper over the loaded InteractiveSegmenterLegacy behind `SegmenterLike`
    devCheck.ts       # dev-only check page (mounted on #/dev/cutout, imported behind import.meta.env.DEV)
  stillImage/         # picker: file input with and without capture, returns an ImageBitmap
  sound/              # SoundCue API: cueNames, cueCaption (pure), webAudio player (impure, injected AudioContext factory)
/apps/run
  lesson.json         # manifest: id "run", order 2, not hidden, landmarkers [], inputs ["touch"], supportLevels L1..L4
  index.ts            # registration
  checker.ts          # RunInterpreter: maps lane inputs to run steps and AppEvents
  game/               # rng.ts, spawn.ts, step.ts, levels.ts (pure)
  draw/               # road.ts (projection, pure), render.ts (canvas painter), arrow.ts
  scenes/             # three SVG sample scenes + defaults.ts (Tap_Points)
  setup/              # tap-setup flow (uses pickStillImage, cutSticker)
  theme.ts
  tests/
```

`/skeleton` names no app. `/apps/run` imports only from `skeleton/index.ts`. The dev check page lives in `/skeleton/cutout` and names no app; it is included only when `import.meta.env.DEV` is true, so the production bundle drops it (Req 1.11).

### Runtime data flow

```mermaid
flowchart LR
  P[pickStillImage / Sample_Scene SVG] --> I[ImageBitmap]
  I --> T[3 Tap_Points]
  T --> C[cutSticker]
  C -->|segmenter ok| M[mask Sticker]
  C -->|failure, tiny, whole photo| R[Rounded_Crop Sticker]
  M --> S[3 Stickers]
  R --> S
  S --> G[Run canvas]
  K[keys, taps] --> ST[step state,input,dt]
  SEED[Seed] --> ST
  ST --> G
  ST --> EV[AppEvents] --> L[lesson loop, bubble, recap]
  ST --> SC[Sound_Cue + caption]
```

The Stickers feed only the painter. `step` never reads them.

## Components and Interfaces

### Cutter (Req 1)

```ts
export interface TapPoint { readonly x: number; readonly y: number }          // 0..1 of the image
export type FallbackReason = 'failure' | 'tiny' | 'whole_photo';
export type MaskVerdict =
  | { readonly kind: 'use_mask' }
  | { readonly kind: 'rounded_crop'; readonly reason: FallbackReason };
export interface MaskStats { readonly foreground: number; readonly total: number }

/** Pure. `stats` is null when the segmenter threw, failed to load or returned no mask. */
export function maskVerdict(stats: MaskStats | null): MaskVerdict;
/** Pure. foreground / total, 0 when total is 0. */
export function maskCoverage(stats: MaskStats): number;

export interface CutRecord { readonly usedFallback: boolean; readonly reason: FallbackReason | null; readonly maskCoverage: number | null }
export interface StickerResult { readonly sticker: ImageBitmap; readonly mask: ImageBitmap | null; readonly record: CutRecord }

export function cutSticker(image: ImageBitmap, tap: TapPoint, deps?: CutDeps): Promise<StickerResult>;
export function closeCutter(): void;                                           // releases the segmenter (Req 1.10)
```

- `maskVerdict` order: `null` gives `failure`; coverage below `MASK_MIN_COVERAGE` gives `tiny`; above `MASK_MAX_COVERAGE` gives `whole_photo`; otherwise `use_mask`. Exactly the order of Req 1.4 to 1.7, with the thresholds inclusive on the keep side (`min <= c <= max` keeps the mask).
- `cutSticker` scales the image to at most `CUT_MAX_SIDE_PX` on its longer side, calls the segmenter inside a try/catch, counts foreground pixels with the pure helper, asks `maskVerdict`, then builds the Sticker: for `use_mask`, the masked pixels cropped to the mask's bounding box plus padding; for `rounded_crop`, `cropRect` around the tap. Both go through the same `drawOutline`, so the white outline is identical (Req 1.9).
- The outline is made by drawing the Sticker alpha shifted by `outlineOffsets(OUTLINE_PX)` (a fixed ring of offsets) in white, then the Sticker on top. `outlineOffsets` is pure and tested.
- `SegmenterLike` is `{ segment(image, tap): MaskData | null; close(): void }` so tests and the check page can inject fakes. The real one wraps `InteractiveSegmenterLegacy`, copies `getAsUint8Array()` or float data inside the callback, and calls `mask.close()`.
- Loading reuses `loadLandmarkers`' fileset promise and `resolveModelUrls`, so wasm and model come from the same pinned, overridable configuration (Req 1.2). The segmenter is created lazily on the first tap and kept for the Scene.
- The CPU delegate is used for the segmenter, so a still-image cut does not compete with a WebGL context on a phone (Decision 4).

### Dev-only check page (Req 1.11)

- Route `#/dev/cutout`, registered only when `import.meta.env.DEV`. It is not on the hub and not in the registry list.
- It loads `CHECK_IMAGES` (two or three small images in `skeleton/cutout/devFixtures/`, generated SVG rasterised at load, so no third-party image is used) and applies fixed Tap_Points from `CHECK_TAPS`.
- For each image and tap, it shows in a row: the original with a marker at the tap, the mask (grey scale), the Sticker on a checkerboard, and text: `used fallback: yes/no`, the reason, and the coverage with the two thresholds beside it.
- If the model fails to load, every row shows `failure`, which is itself a useful reading. The page has no camera, no network call except the model files, and keyboard-reachable controls ("Run again", "Use my image").

### Still-image picker (Req 2.1, 2.2)

```ts
export interface StillImageChoice { readonly source: 'camera' | 'file'; readonly bitmap: ImageBitmap }
export function pickStillImage(source: 'camera' | 'file'): Promise<StillImageChoice | null>;   // null on cancel
```

- Two real `<button>`s, "Take a photo" (an `<input type="file" accept="image/*" capture="environment">`) and "Upload a photo" (the same without `capture`). The click opens the hidden input. On desktops without a camera `capture` is ignored and the file dialog opens, which is acceptable.
- The result goes through `createImageBitmap(file, { imageOrientation: 'from-image' })`, then is downscaled to `PHOTO_MAX_SIDE_PX`. The File and Blob are not kept. Nothing is sent anywhere (Req 2.2). A non-image or decode failure returns `null` with a visible message.

### Sound_Cues (Req 4.7, 4.9)

```ts
export type SoundCueName = 'grab' | 'hit' | 'lane' | 'end';
export function cueCaption(name: SoundCueName): string;       // pure, fixed text, e.g. 'Treasure!'
export interface SoundOutput { play(name: SoundCueName): void; setEnabled(on: boolean): void }
export function createSoundOutput(deps?: { makeContext?: () => AudioContextLike }): SoundOutput;
```

- One short oscillator beep per cue, from a table `CUE_TONES` (frequency, duration). The `AudioContext` is created on the first `play` after a user gesture, so autoplay rules are met. There are no audio files.
- `setEnabled` follows the existing voice/sound setting (off by default when voice is off, theme.md). When disabled `play` is a no-op, but the caption still shows.
- The app asks for a cue by name only. It never sees an `AudioContext` (skeleton-boundary.md). The cue list is generic (a game-style set) and has no app name.

### Run rules (Req 3)

```ts
export type Lane = -1 | 0 | 1;
export type Cell = 'empty' | 'monster' | 'treasure';
export interface Row { readonly id: number; readonly z: number; readonly cells: readonly [Cell, Cell, Cell] }  // index 0 is lane -1
export interface RunState {
  readonly seed: number; readonly rngState: number;
  readonly lane: Lane; readonly lives: number; readonly score: number;
  readonly speed: number; readonly distance: number; readonly nextRowAt: number;
  readonly rows: readonly Row[]; readonly rowsSpawned: number;
  readonly level: SupportLevel; readonly status: 'running' | 'ended';
}
export type RunInput = { readonly lane: -1 | 0 | 1 };               // a requested move: -1 left, +1 right, 0 none
export interface StepResult { readonly state: RunState; readonly events: readonly RunEvent[] }
export type RunEvent = { kind: 'grab'; rowId: number } | { kind: 'hit'; rowId: number } | { kind: 'ended' } | { kind: 'lane'; lane: Lane };

export function newRun(seed: number, level: SupportLevel): RunState;
export function step(state: RunState, input: RunInput, dt: number): StepResult;
export function spawnRow(rng: Rng, level: SupportLevel, id: number, z: number): { row: Row; rng: Rng };
export function safeLane(row: Row): Lane;                             // the lowest-index lane with no monster, used for the arrow
```

- `Rng` is a small seeded generator (mulberry32 style: 32-bit integer state in, next state and a float in [0, 1) out). The state is held in `RunState` so `step` is pure and replayable.
- `spawnRow` picks cells with probabilities per level. It places `monstersPerRow(level)` monsters (1 for L1 to L3, 2 for L4) in distinct random lanes, so at most 2 of 3 lanes hold a monster. A treasure goes into a still-empty lane with probability `TREASURE_CHANCE`. The two-monster limit is the guarantee that a Safe_Lane exists, and a guard turns any row with 3 monsters into 2 (defence in depth, Req 3.3).
- `step(state, input, dt)`:
  1. If `status` is `ended`, return the state unchanged with no events (Req 3.5).
  2. Move: `lane = clamp(lane + input.lane, -1, 1)`. One move per step, so the lane can never leave -1..1 (Req 3.2).
  3. Advance: `distance += speed * dt`; each row's `z` decreases by `speed * dt`; speed is `min(MAX_SPEED, base + SPEED_GAIN_PER_UNIT * distance)` (Req 3.7).
  4. Spawn rows while `distance >= nextRowAt`.
  5. Resolve rows whose `z <= HIT_Z` and not yet resolved: if the cell in the player's lane is a monster, `lives = max(0, lives - 1)` and emit `hit`; if a treasure, `score += TREASURE_POINTS` and emit `grab`. Each row is resolved exactly once because it is then removed from `rows` (Req 3.9).
  6. `score += distance gained * SCORE_PER_UNIT` as a non-negative increment only (Req 3.6).
  7. If `lives === 0`, set `status = 'ended'` in this same step and emit `ended` (Req 3.5).
- `dt` is clamped to `MAX_STEP_DT` so a long frame cannot skip a row.
- No Date, `Math.random`, canvas or DOM access exists in `game/` (Req 3.1). A test greps the folder for them.

### Controls (Req 4.1 to 4.3)

- Keyboard: ArrowLeft/`a`/`A` give `{lane: -1}`, ArrowRight/`d`/`D` give `{lane: 1}`. Repeats (`event.repeat`) are ignored so holding a key does not skip lanes.
- Pointer: the stage is one focusable region. A tap on its left half gives -1 and the right half +1, using the stage's own bounding box. This is the side the player sees; no camera mirroring is involved.
- The skeleton's touch stage delivers these through the existing Interpreter input path (`kind: 'stroke'` is not used; the app declares `inputs: ["touch"]` and receives taps as key-like inputs through the lesson stage's generic key and tap hooks). If the existing shell has no generic tap-half hook, a small generic "stage pointer half" helper is added to `skeleton/stage` (Decision 6).

### Drawing (Req 4.4 to 4.6, 4.8, 4.10)

- `road.ts` is a pure projection: for a depth `z` in [0, `ROAD_DEPTH`], `scale = 1 / (1 + PERSPECTIVE_K * z)`, the y position runs from the horizon to the bottom, and the lane x at depth z is `vanishingX + laneIndex * LANE_SPREAD * scale`. The vanishing point is at `VANISH_Y_FRACTION` of the stage height.
- `render.ts` draws, back to front: the Photo (cover-fitted, dimmed to `BACKDROP_ALPHA`), the road trapezoid with lane lines, Rows far to near (Stickers scaled by `scale`), the Hero at the near end of its Lane, and the arrow (below). Stickers keep their white outline at every scale.
- Lives, score and the support level are drawn as text and icons in the stage header, not only on the canvas, so screen readers can read them.
- A visually hidden `aria-live="polite"` region announces: the next Row's contents ("Next row: monster left, treasure right"), lives lost, treasure grabbed and the end. Updates are limited to one per `LIVE_ANNOUNCE_MIN_MS` (Req 4.10).
- Reduced motion or Motion off: no screen shake, no flash, no road-line scrolling animation beyond the game's own movement (the game itself is the content), hits show a static "Ouch" label and a lives icon change. Rules and speeds do not change (Req 4.8).

### Skeleton fit (Req 5)

- `lesson.json`: `id: "run"`, `title: "Photo Run"`, `order: 2`, `landmarkers: []`, `inputs: ["touch"]`, `supportLevels: ["L1","L2","L3","L4"]`, `startSupportLevel: "L1"`, no `hidden`, a `guides` map (`L1: glowing-arrow`, `L2: faint-arrow`, `L3: none`, `L4: none`), and items. The items are fixed "Runs": run 1 to 4, each with `rows` (the item goal in Rows) and its level setting. An item has no `recording` (skeleton-extensions Decision 6 allows this for cameraless apps). The Bones demo uses a separate, tiny scripted input list for the first `DEMO_ROWS` Rows.
- **Cameraless:** with empty `landmarkers` the gate is `Active` and no tracking, calibration or camera permission appears (skeleton-extensions Req 1.5).
- **Interpreter, not Checker:** a run is a stream of inputs, so the app registers a `RunInterpreter` (the existing Interpreter host). It receives lane inputs and ticks, runs `step`, and emits AppEvents `run_clean` (ended the goal with at most `CLEAN_MAX_HITS` hits) or `run_failed` (lives 0). The app's `onAppEvent` maps them to Check_Results, as other Interpreter apps do. The judgement stays inside the pure functions.
- **Levels:** L1 and L2 use `BASE_SPEED_SLOW`, L3 uses `BASE_SPEED_SLOW`, L4 uses `BASE_SPEED_FAST` and two monsters per Row. The arrow is drawn for L1 (glowing: stronger stroke and a glow, with the text "Safe lane" and an arrow shape) and L2 (faint: thinner and lower opacity, same text). From L3 it is not drawn at all (Req 5.8). The arrow comes from `safeLane(nextRow)`, which is pure and is also what the property tests use.
- **Demo:** for the first `DEMO_ROWS` Rows of the first run (and on "Show me"), the app feeds `step` the lane that `safeLane(nextRow)` picks, on its own `RunState` copy, labelled "Bones shows you". The demo state is discarded: the player's state starts fresh with its own Seed afterwards, so the demo cannot change score or lives (Req 5.5). Bones is the lesson stage's teacher; the app supplies the demo state to its painter.
- **Recap:** the existing recap shows stars. `starsForRun(attempt)` is a pure function: 3 stars for goal reached with 0 hits, 2 with up to `CLEAN_MAX_HITS`, 1 for reaching the goal otherwise, 0 if the run ended at 0 lives (Req 5.6).
- **Support moves** use the engine's existing rule with no new code (Req 5.7).
- **Hub:** `order: 2` places it after Phantom Abacus. The registry already omits `hidden` apps, and Photo Run is not hidden (Req 5.9). The three experimental apps keep `hidden: true`.
- **Info sheet:** three plain sentences in the lesson file: the photo stays on the device; it is a game and a practice companion; the cut-out is automatic and may be rough, in which case a rounded crop is used (Req 5.10).

### Sample scenes (Req 2.5, 2.6)

- Three SVG files authored for this project, drawn with simple shapes and token-aligned colours: **Haunted House Hill** (hero: a small ghost kid in a sheet; monster: a bat; treasure: a candy-corn pumpkin), **Graveyard Gate** (hero: a skeleton cat, monster: a spider, treasure: a lantern) and **Moonlit Pumpkin Patch** (hero: a scarecrow, monster: a crow, treasure: a golden pumpkin). All friendly-spooky, no gore.
- `defaults.ts` holds one `TapPoint` per Role per scene, chosen so the point lies on the subject. The scene is rasterised to an `ImageBitmap` through an `Image` and canvas, then goes through the same `cutSticker` path as a Photo. SVG subjects are flat shapes on a plain background, so the model usually cuts them cleanly. The Rounded_Crop covers the case where it does not.
- Sample scenes are offered first, with "Use my photo" second (Req 2.6).

### Tap setup flow (Req 2.3, 2.4, 2.7)

- Three steps (Hero, Monster, Treasure), each with a text prompt in the speech bubble. A pointer tap on the image gives a `TapPoint`. The keyboard path moves a crosshair with the arrow keys by `CROSSHAIR_STEP` of the image size and confirms with Enter or Space. The crosshair has a visible label and focus ring.
- After each tap, the Sticker appears in a small tray (with its fallback note in text, for example "Rounded crop used"). **Undo** removes the last Sticker and returns to that step. Only the current step's action and Undo are shown; Undo sits in the Tools tray per theme.md.
- A single line states that the photo stays on this device. The Scene is released on leaving the app (`closeCutter()`, bitmaps closed).

## Data Models

### Named constants

Skeleton constants (`skeleton/constants.ts`) and app constants (`apps/run/game/constants.ts`), each with a comment of this rationale. Starting values are tuning points and are expected to change after the check page and play-testing.

| Constant | Start value | Rationale |
|---|---|---|
| `MASK_PIXEL_THRESHOLD` | 0.5 | A confidence of one half is the natural foreground boundary for a binary choice. Raise it if masks look fat on the check page. |
| `MASK_MIN_COVERAGE` | 0.01 | Under 1% of the photo is a speck: at the 512 px cut size that is about 2,600 pixels, a patch about 50 by 50 px, too small to be recognisable as a character. Set from the check page. |
| `MASK_MAX_COVERAGE` | 0.85 | A mask over 85% of the photo means the model took the background or the whole scene, so a Sticker would just be the photo. 0.85 leaves room for a close-up subject that fills much of the frame. Set from the check page. |
| `CUT_MAX_SIDE_PX` | 512 | Larger than the model's input (the magic-touch model works at 512 px), small enough for a low-end phone to cut in about a second. |
| `PHOTO_MAX_SIDE_PX` | 1280 | Enough for a sharp backdrop on a 1280 px stage, and bounds memory for a 12 MP phone photo. |
| `STICKER_MAX_SIDE_PX` | 256 | A Sticker is drawn at most about 200 px tall on the near end of the road. 256 stays sharp at 2x density limits and keeps three bitmaps small. |
| `STICKER_PAD_PX` | 8 | Room for the outline so it is never clipped by the Sticker's edge. |
| `OUTLINE_PX` | 4 | A 4 px white ring stays visible when a Sticker is scaled to about a third of its size, and is above the 3:1 contrast needed against a dark photo. |
| `OUTLINE_STEPS` | 16 | Sixteen offsets around the ring give a smooth edge without gaps at a 4 px radius. |
| `CROP_FRACTION` | 0.28 | The Rounded_Crop is 28% of the shorter image side, centred on the tap and shifted inside the image. Big enough to hold a typical subject at arm's length, small enough to stay a "thing". |
| `CROP_RADIUS_FRACTION` | 0.25 | Corner radius is a quarter of the crop side: clearly rounded, friendly, no sharp corners. |
| `LANES` | 3 | Fixed by the brief. |
| `START_LIVES` | 3 | Fixed by the brief. |
| `BASE_SPEED_SLOW` | 6 units/s | A row passes in about two seconds at `ROAD_DEPTH` 12. Slow enough for a child to see the arrow and move. |
| `BASE_SPEED_FAST` | 9 units/s | L4 is 1.5 times the slow base. |
| `SPEED_GAIN_PER_UNIT` | 0.02 | Speed rises about 2 units/s for every 100 units run: "slowly". |
| `MAX_SPEED` | 14 units/s | Above this a row gives under one second to react. Caps the rise. |
| `ROW_SPACING` | 8 units | At the slow base this is a new row every 1.3 s, and in L4 about every 0.9 s. A lane change takes one key press, so rows are always reachable. |
| `ROAD_DEPTH` | 12 units | How far ahead the road is drawn. |
| `HIT_Z` | 0.5 units | A row counts as reaching the player when its depth crosses this. |
| `TREASURE_CHANCE` | 0.5 | A treasure appears in a free lane about every other row: rewarding but not dull. |
| `TREASURE_POINTS` | 10 | |
| `SCORE_PER_UNIT` | 1 | Distance adds a steady 1 point per unit. |
| `MAX_STEP_DT` | 0.05 s | Caps a step at 50 ms, so a row cannot jump over `HIT_Z` after a tab stall (at `MAX_SPEED` that is 0.7 units against the 8 unit spacing). |
| `DEMO_ROWS` | 4 | Four rows, about 5 seconds: enough to show lane moves and a treasure, short enough to keep attention. |
| `RUN_GOAL_ROWS` | 12 | A run is about 15 to 20 seconds at the slow base. Short, so a child can finish and see stars. |
| `CLEAN_MAX_HITS` | 1 | One mistake still counts as a clean-ish run for two stars. |
| `VANISH_Y_FRACTION` | 0.38 | Horizon at 38% of stage height, a pleasant road angle. |
| `PERSPECTIVE_K` | 0.35 | At depth 12 a sticker is about one fifth of its near size. |
| `LANE_SPREAD` | 0.28 | Lane centres sit 28% of stage width apart at the near end. |
| `BACKDROP_ALPHA` | 0.6 | The Photo must stay recognisable but dim enough for Stickers and the road to read (theme.md dims the stage). |
| `CROSSHAIR_STEP` | 0.02 | 2% of the image per key press: about 25 presses edge to edge, with Shift for 5x. |
| `LIVE_ANNOUNCE_MIN_MS` | 1500 | A screen reader cannot follow faster updates. |
| `CUE_TONES` | grab 880 Hz 90 ms, hit 160 Hz 160 ms, lane 440 Hz 40 ms, end 260 Hz 300 ms | Short, soft beeps; a high bright tone for good, a low one for a hit. Never harsh or loud (gain 0.15). |

## Correctness Properties

Each property is one fast-check test with `numRuns >= 100`, set through the repo's global fast-check configuration. All run under Node with no camera, canvas, audio or network. Segmenter and canvas work sit behind interfaces with fakes.

| # | Property | Generators (summary) | Requirements |
|---|---|---|---|
| R1 | A spawned Row always leaves at least one Safe_Lane, at every level | seeds, levels L1 to L4, ids, many spawns in sequence | 3.3, 5.3 |
| R2 | Lane stays within -1..1 | random input sequences of -1, 0, 1 and random dt | 3.2 |
| R3 | Lives never go below 0, and the run ends in exactly the step where lives reach 0; once ended, state and events do not change | seeds, levels, random inputs including long runs, random dt in (0, MAX_STEP_DT] | 3.4, 3.5 |
| R4 | Score never decreases between steps | same | 3.6 |
| R5 | The same seed and inputs give the same run, row for row (deep equality of states and events) | seeds, input lists, dt lists | 3.8, 3.1 |
| R6 | A row is resolved once: lives lost plus treasures grabbed never exceed the rows that crossed the player | same | 3.9 |
| R7 | Speed is non-decreasing with distance and never above `MAX_SPEED` | long runs | 3.7 |
| R8 | `maskVerdict` matches an independent reference table: null gives `failure`; below min gives `tiny`; above max gives `whole_photo`; otherwise `use_mask`. The reference is written as explicit interval checks in the test, not by calling the implementation | coverage in [0, 1] with boundary values, nulls, total 0 | 1.4 to 1.7, 6.2 |
| R9 | `maskCoverage` is in [0, 1] and equals foreground over total | counts | 1.3, 6.5 |
| R10 | `cropRect` always lies inside the image, is square-ish by `CROP_FRACTION`, and contains the tap (or is clamped to the nearest edge for a tap near the border) | image sizes, taps in [0, 1] | 1.4 to 1.9, 6.5 |
| R11 | `outlineOffsets` has `OUTLINE_STEPS` points, all at distance `OUTLINE_PX` from the origin (within 1e-9), deterministic | none (fixed constants) | 1.9, 6.5 |
| R12 | Sample scenes: every scene has a Tap_Point for each Role with x and y in [0, 1] | scene list | 2.5, 6.4 |
| R13 | `safeLane` of any spawned row is a lane with no monster | R1's rows | 5.3, 5.8 |
| R14 | The demo state never changes the player's state: after any demo, the player's `newRun(seed)` equals a fresh `newRun(seed)` | seeds | 5.5 |
| R15 | `starsForRun` is a pure function in 0..3, non-decreasing as hits fall, and 0 when the run ended at 0 lives | attempts | 5.6 |
| R16 | Arrow guide: L1 and L2 draw an arrow on the safe lane, L3 and L4 draw none (no element at all) | levels, rows | 5.3, 5.8 |
| R17 | Boundary: a source scan finds no `@mediapipe`, `getUserMedia`, `AudioContext`, `WebSocket`, `/server` or deep `skeleton/<internal>` import under `apps/run`, and no "run" app id or name under `/skeleton` | file lists | 5.1, 5.2, 6.3 |
| R18 | `game/` has no `Date`, `Math.random`, `document`, `window` or canvas usage | file scan | 3.1 |
| R19 | Cue captions: every `SoundCueName` has a non-empty caption, and `play` while disabled is a no-op that does not create an AudioContext | cue names | 4.7, 4.9 |
| R20 | `cutSticker` with a fake segmenter: a throwing segmenter, a null mask, an all-zero mask and an all-one mask each return `usedFallback: true` with reasons `failure`, `failure`, `tiny`, `whole_photo`, and a medium blob returns `usedFallback: false` | fake masks | 1.3 to 1.7 |

Example-based tests cover the rest: the cut record fields (1.3), the road projection at known depths, key and half-screen mapping (4.1, 4.2), the picker's two paths with a fake input (2.1), manifest parsing for `lesson.json` (5.3, 5.9) and the live-region text for fixed rows (4.10).

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Segmenter wasm or model fails to load, or throws | Rounded_Crop with reason `failure`; the setup shows "Rounded crop used" in text; play continues | 1.4 |
| Mask empty, tiny or nearly the whole photo | Rounded_Crop with reason `tiny` or `whole_photo` | 1.5, 1.6 |
| Image fails to decode or a non-image is chosen | Message "I couldn't open that picture", sample scenes remain available | 2.1 |
| Camera capture cancelled | `pickStillImage` returns `null`; no change | 2.1 |
| Very large photo | Downscaled to `PHOTO_MAX_SIDE_PX` before use | 2.2 |
| AudioContext blocked or missing | Cues are silent; captions still show | 4.7, 4.9 |
| Long frame or tab stall | `dt` clamped to `MAX_STEP_DT`; the run never skips a row | 3.9 |
| `step` called after the run ended | State returned unchanged, no events | 3.5 |
| Interpreter throws or returns a bad event | Existing host guard: ignored with a diagnostic naming the app; never a mistake | 5.4 |
| Reduced motion or Motion off | Static indicators replace shake and flashes; rules unchanged | 4.8 |
| Segmenter in the production build with no dev page | Dev page is absent; production uses only `cutSticker` | 1.11 |

Diagnostics use the existing `diagnostic(scope, name, message)` function. No photo data, pixel or Tap_Point is logged or sent anywhere.

## Testing Strategy

- **Vitest** and **fast-check** for R1 to R20. The pure modules (`maskVerdict`, `maskCoverage`, `cropRect`, `outlineOffsets`, `spawnRow`, `step`, `safeLane`, `starsForRun`, `road` projection, `cueCaption`) run in Node. Canvas painting, the segmenter and the audio context sit behind thin interfaces with fakes.
- Where an independent reference exists the test uses it (correctness.md): R8 uses explicit interval checks written separately from the code, R10 checks geometry with direct inequalities, R11 checks the ring with the distance formula.
- **Dev-only check page** is the visual review for cut-out quality (Req 1.11, 6.5). The model download URL, the threshold values and the CPU delegate choice are confirmed there by eye before the thresholds are fixed.
- Skeleton tests use a generic fixture and never import the app. The boundary test (R17) runs in `build` and as a test.
- Manual release checks: the dev check page on a laptop and a phone; a real photo of a person, a pet and a toy; keyboard-only play and setup; touch-only play on a phone; screen-reader pass of the live region; `prefers-reduced-motion`; sound on and off; offline start (fonts fall back, the model fails and the fallback works).

## Decisions made without the user

1. **Legacy interactive segmenter class.** `InteractiveSegmenterLegacy` (keypoint ROI, confidence masks) is used because its call is documented and synchronous in the installed 1.2.3 types. The newer `InteractiveSegmenter` can replace it later behind `SegmenterLike`.
2. **Magic-touch model URL unverified.** The URL follows the existing model URL pattern but has not been downloaded yet. The check page confirms it. It is overridable by `VITE_MP_SEGMENTER_MODEL_URL`.
3. **Thresholds are starting values.** `MASK_MIN_COVERAGE` 0.01 and `MASK_MAX_COVERAGE` 0.85 are fixed after looking at the check page, as the requirements decision says.
4. **CPU delegate for the segmenter.** A single tap-time cut does not need the GPU, and it avoids contention with the page's own canvas. Revisit if cuts take over two seconds on a phone.
5. **Interpreter, not Checker.** A run is a stream of inputs and ticks, so the app uses the Interpreter host from skeleton-extensions. All judgement stays in the pure `step`.
6. **Tap-half input.** If the shell has no generic way to deliver "left half / right half of the stage" taps, a small generic helper is added to `skeleton/stage`, with no app name.
7. **Rows are the item goal.** A run ends when the player has passed `RUN_GOAL_ROWS` rows or lives reach 0. Four items are four runs, one per support level.
8. **Monster limit is the fairness rule.** A row never holds three monsters. L4's "two monsters" is exactly that limit, so every level keeps a Safe_Lane, and a guard in `spawnRow` enforces it.
9. **Demo uses a throwaway state.** Bones's stretch runs on its own copy of the run, with the safe-lane arrow logic picking lanes. It never touches the player's state.
10. **Stars are by hits.** 3, 2, 1 or 0 stars from hits and the end state, a pure function, simpler than a score threshold.
11. **Dev check page lives in `/skeleton/cutout`.** It is generic (any image, any taps), is dropped from production by `import.meta.env.DEV`, and its fixtures are generated SVG, so no third-party image is used.
12. **Sample scenes are flat SVG.** Flat shapes on plain backgrounds cut cleanly and keep the spec's no-third-party-image rule.
13. **Sound cues are a generic skeleton output** with four fixed names, off by default when voice is off. Captions always show.
14. **No new relay or Voice_Event types.** Bones speaks through the existing coach events; the bubble text is deterministic.
15. **Photo handling is memory-only.** The File and Blob are dropped after `createImageBitmap`; bitmaps are closed when the app is left. No IndexedDB or localStorage copy is made.
