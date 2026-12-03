# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design makes the Hub (`#/`) a place you can poke. It changes how one screen looks and reacts. It does not change how anything is judged. The abacus engine, the checkers, the gate, the tracker, the voice relay and Photo Run's game rules are untouched. Tricks, lines, pops and rings are decoration, never read by judging code (correctness.md).

`requirements.md` is approved and unchanged. R-numbers below refer to it (R5.3 is Requirement 5, criterion 3). Each requirement's criterion 1 is Felina's brief word for word and is the acceptance test.

Design goals, in priority order:

1. **The screen matches the brief at 1280x720.** Every number in the brief or the requirements is a named constant. A real-browser look is still required before a look task is done (see Testing strategy).
2. **One source of "may I move".** `Motion_Allowed` is computed once (OS reduced-motion, the Motion toggle, document visibility) and every piece reads it. Nothing decides motion on its own.
3. **One animation loop.** Parallax, ghosts, fireflies and Bones' head share one `requestAnimationFrame`. The rest is CSS `transform` and `opacity` under the `--motion-ok` gate.
4. **Generic in `/skeleton`.** The scene, Bones tricks, ghosts, pumpkins, bell, arrival, sounds and the door frame know no app. Each app supplies only its door preview, through one generic slot (skeleton-boundary.md).
5. **Small.** Reuse the motion store (`ambient/motion.ts`), the ambient layer and its FPS governor and bat timer (`ambient/`), the sound output (`sound/output.ts`), `doorArt`, `scene.ts`, `bones.ts`, `topBar`, `infoSheet`, `hubLayout`. New modules are few and listed below.
6. **Accessible.** Every sound has a visible equivalent. Reduced motion changes state at once. The Tab order is fixed and tested.

Steering followed: theme.md (tokens only, Look bar, ambient rules, keep-out, FPS governor, no grey panel), accessibility.md, correctness.md (named constants with a rationale), skeleton-boundary.md, tech.md (Vite, strict TypeScript, no secrets, pure logic testable without a browser), product.md (two doors only).

Out of scope: any other screen, the hidden apps, the server, any AWS resource, audio or image files, new fonts.

## Architecture

### Module layout

New, all under `/skeleton`, no app names:

```
skeleton/
  home/
    motionGate.ts      # motionAllowed(store, doc): the one boolean; subscribe(); visibility (pure + thin DOM)
    parallax.ts        # parallaxOffset(pointer, viewport, depth) with the 24 px clamp (pure)
    layers.ts          # LAYER_DEPTHS (five layers) and applyParallax(layers, offsets) (transform only)
    tricks.ts          # TRICKS, pickTrick(random), trickLine(trick, random) (pure)
    bonesPlay.ts       # head and eye angle, wave range test, trick runner, spoken line to the bubble
    ghostsPlay.ts      # flee step, pop, respawn position outside keep-out (pure parts + thin DOM)
    arrival.ts         # shouldArrive(storage, motionAllowed), ARRIVAL steps and timings (pure)
    homeLoop.ts        # the one rAF loop; stop/start on visibility; FPS check
    homeSound.ts       # Sound_Gate + synthesised ambience, creak, pop, rattle, bell (Web Audio)
    doorFrame.ts       # doorFrameSvg(): planks, hinges, arch, lantern; open angle; light spill; preview slot
    doorWalkIn.ts      # walkIn(link, motionAllowed, navigate): short zoom, then route
    pumpkinsBell.ts    # pumpkin hover glow, bell ring (with the "Ding" fallback)
    tabOrder.ts        # HOME_TAB_ORDER: the ordered names, used by the mount and by the test
  ui/
    sceneLayers.ts     # five-layer SVG (stars, moon, far hills, schoolhouse+tree, near ground+fog)
    home.css           # Home styles; every loop inside --motion-ok; no literal colours
```

Changed (small): `shell/home.ts` mounts the new pieces in place of the current scene and doors; `types/lesson.ts` and `index.ts` gain the generic `DoorPreview` type; `constants.ts` gains the constants below; `ui/tokens.css` gains no colour (decorative fills reuse existing tokens; if one is missing, `--wood-light`, `--wood-dark` and `--brass` from screens-look are reused).

In an app (data and one module, nothing more):

```
apps/<name>/doorPreview.ts   # exports a DoorPreview factory, registered in the app's index.ts
```

### Runtime data flow

```
matchMedia(reduced) + Motion store + document.visibilityState
      └─> motionGate.motionAllowed()  ─────────────┐
pointermove ─> parallax.parallaxOffset() ─> layers ─┤
              ─> bonesPlay (eyes, head, wave)       │  homeLoop (one rAF)
              ─> ghostsPlay (flee step)             │
                                                    ▼
first click/key ─> homeSound.open() ─> (toggle on) ─> ambience, creak, pop, rattle, bell
Bones click/Enter ─> pickTrick(random) ─> trick class + line ─> bubble (aria-live) + rattle
ghost click ─> pop (puff, "boo") ─> respawn(keep-out) ─> fade in
door hover/focus ─> open 30° + light + preview.start()   door leave/blur ─> close + preview.stop()
door click/Enter ─> walkIn(): zoom (≤600 ms if motion) ─> location.hash = route
load ─> shouldArrive(sessionStorage) ─> title letters, Bones rises, lanterns light (once per visit)
```

## Named constants

Added to `skeleton/constants.ts`, each with a comment on how it was chosen (correctness.md). Values are the brief's or the requirements', and the rest are starting guesses to confirm by eye in a real browser **(needs human)**.

| Constant | Start value | Rationale |
|---|---|---|
| `HOME_PARALLAX_MAX_PX` | 24 | Brief: parallax at most 24 px. The hard clamp. |
| `HOME_LAYER_COUNT` | 5 | Brief: five layers. |
| `HOME_LAYER_DEPTHS` | `[0.15, 0.35, 0.55, 0.8, 1]` | Fractions of the max shift, far to near: stars, moon, far hills, schoolhouse and tree, near ground and fog. Increasing with nearness; all at most 1, so the clamp holds before and after. |
| `HOME_STAR_MAX` | 60 | theme.md: at most 60 stars. |
| `HOME_STAR_MAX_OPACITY` | 0.5 | theme.md: opacity at most 0.5. |
| `HOME_STAR_TWINKLE_MS` | 3200 | theme.md: loops of 3 s or more. |
| `HOME_SHOOTING_STAR_GAP_MS` | 20_000 | Brief: "now and then". Same spacing as the bat so the sky is calm. |
| `HOME_FOG_PERIOD_MS` | 60_000 | Brief: slow fog. Equals `AMBIENT_FOG_PERIOD_MS`. |
| `HOME_FIREFLIES` | 5 | Brief: a few. At most 6 (R1.5). |
| `HOME_FIREFLIES_MAX` | 6 | R1.5. |
| `HOME_BAT_GAP_MS` | `AMBIENT_BAT_MIN_GAP_MS` (20_000) | Brief: every 20 seconds or so. Reuses the existing bat timer. |
| `HOME_WINDOW_FLICKER_MS` | 700 | R2.3: no faster than 3 per second; 700 ms gives under 2 per second. |
| `HOME_PUMPKINS` | 4 | Brief: three or four. Four fills the ground line without crowding the doors. |
| `HOME_GRAVESTONES` | 2 | Brief: exactly two. |
| `HOME_WAVE_RANGE_PX` | 160 | R3.3. A round value about the size of Bones. |
| `HOME_HEAD_TURN_MAX_DEG` | 15 | R3.2. Large enough to read, small enough to look like a neck. |
| `HOME_EYE_SHIFT_PX` | 4 | Pupil offset in Bones' eye socket at reference size. Stays inside the socket. |
| `HOME_TRICK_MS` | 2400 | R3.6: at most 2.5 s. The 100 ms margin absorbs timer jitter. |
| `HOME_TRICK_LINE_MAX_WORDS` | 8 | R3.4. |
| `HOME_GHOST_FLEE_RANGE_PX` | 120 | R4.2. |
| `HOME_GHOST_FLEE_SPEED_PX_S` | 90 | Faster than the ambient drift (18) so the flee reads, slower than `AMBIENT_MAX_SPEED_PX_S` (160). |
| `HOME_GHOSTS_MIN` / `HOME_GHOSTS_MAX` | 2 / 4 | R4.4; theme.md. |
| `HOME_GHOST_POP_MS` | 400 | Puff length. Short, one beat, no flashing. |
| `HOME_GHOST_FADE_IN_MS` | 600 | Gentle return, nothing sudden (theme.md). |
| `HOME_BOO_TEXT` | `"boo"` | R4.3, R12.2. |
| `HOME_BELL_RING_MS` | 1200 | One swing and settle. |
| `HOME_DING_TEXT_MS` | 1000 | R8.5. |
| `HOME_DING_TEXT` | `"Ding"` | R8.5, R12.2. |
| `HOME_DOOR_OPEN_DEG` | 30 | R5.3. |
| `HOME_DOOR_OPEN_TOLERANCE_DEG` | 5 | R5.3. |
| `HOME_DOOR_OPEN_MS` | 350 | A creak, not a snap. Instant under reduced motion. |
| `HOME_WALK_IN_MS` | 500 | R5.8: at most 600 ms. Leaves 100 ms margin. |
| `HOME_WALK_IN_SCALE` | 2.2 | Zoom into the doorway; larger than the door frame so the opening fills the view. |
| `HOME_ARRIVAL_MS` | 1500 | R6.2: about 1.5 s. |
| `HOME_ARRIVAL_MIN_MS` / `HOME_ARRIVAL_MAX_MS` | 1200 / 1800 | R6.2 range; tested. |
| `HOME_ARRIVAL_STORAGE_KEY` | `"ghost-tuition.arrived"` | One `sessionStorage` key, so the Arrival is once per Visit. |
| `HOME_SOUND_MASTER_GAIN` | 0.2 | R7.5: at most 0.25. Below it so layered tones cannot exceed it. |
| `HOME_SOUND_MASTER_GAIN_MAX` | 0.25 | R7.5; the test bound. |
| `HOME_AMBIENCE_FILTER_HZ` | 400 | Low-pass on noise: soft wind, not hiss. |
| `HOME_FPS_FLOOR` | `AMBIENT_FPS_TARGET` (20) | R11.5. |
| `HOME_FPS_WINDOW_MS` | 2000 | R11.5. |
| `HOME_GLOW_BLUR_MAX_PX` | 12 | theme.md and R11.4. |
| `HOME_BAT_MAX` | 1 | R11.4. |
| `HOME_HIT_MIN_PX` | 44 | accessibility; theme.md. |
| `HOME_REF_W_PX` / `HOME_REF_H_PX` | 1280 / 720 | The laptop viewport used by tests. |
| `HOME_PHONE_W_PX` / `HOME_PHONE_H_PX` | 360 / 640 | The phone viewport used by tests. Equals `LOOK_PHONE_*`. |
| `HOME_DOOR_AREA_MIN_FRACTION` | 0.55 | R12.4: the two doors fill at least 55% of the screen height. |

All colours are tokens. The warm door light uses `--accent-warm`; glows use `--glow-bone` and `--glow-success`; the sky uses `--bg-night-2` to `--bg-night`.

## Components and interfaces

### Motion gate (`home/motionGate.ts`)

```ts
interface MotionGate {
  allowed(): boolean;                       // !reducedOS && toggleOn && documentVisible
  subscribe(fn: (allowed: boolean) => void): () => void;
}
function createMotionGate(store: MotionStore, doc: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>): MotionGate
```

`MotionStore` already resolves OS setting and toggle (`resolveMotion`). The gate adds visibility. When `allowed()` is false the root gets `data-motion="off"`, and `home.css` places every animation and transition inside `[data-motion="on"]`, so reduced motion needs no per-piece code. The Motion toggle cannot turn motion on against the OS (existing store behaviour, R9.5). Changes apply live (R9.6).

### Parallax (`home/parallax.ts`, `home/layers.ts`)

```ts
function parallaxOffset(pointer: {x:number;y:number}, viewport: {w:number;h:number}, depth: number): {x:number;y:number}
```

Pure. Normalise the pointer to `-1..1` from the viewport centre (clamped, so a pointer outside the window is `±1`), multiply by `-depth * HOME_PARALLAX_MAX_PX`, then clamp each axis to `±HOME_PARALLAX_MAX_PX`. A non-finite input gives `0`. `applyParallax` sets `transform: translate3d(x, y, 0)` on each of the five layer groups and nothing else. When `allowed()` is false it sets every offset to 0.

### Scene (`ui/sceneLayers.ts`)

Five inline SVG groups, back to front, each `aria-hidden`, `pointer-events: none` except where noted:

1. **Stars:** at most 60 `<circle>`s at opacity at most 0.5; a few have a twinkle class.
2. **Moon:** disc with 5 soft craters (circles at low opacity) and a glow by a blurred circle (`stdDeviation` at most 12). Bats cross it on the existing ambient bat timer, one at a time.
3. **Far hills:** two overlapping paths.
4. **Schoolhouse and tree:** a crooked schoolhouse (skewed walls, a bell tower with a hit-area bell, four lit windows with the flicker class, a door ajar drawn as a darker slot with a light edge), and a bare twisted tree (one path).
5. **Near ground and fog:** ground, a leaning fence (rotated posts and rails), two gravestones, four pumpkins (rounded, carved faces), two fog bands that drift by `transform`.

Fireflies are at most 6 small circles with opacity pulse, moved by CSS only. The sky is a CSS gradient on the root: `linear-gradient(180deg, var(--bg-night-2), var(--bg-night))`. All art is original. No image, font or file.

### Bones (`home/bonesPlay.ts`, reuse `ui/characters/bones.ts`)

```ts
type Trick = 'spin' | 'collapse' | 'juggle' | 'hat';
const TRICKS: readonly Trick[] = ['spin', 'collapse', 'juggle', 'hat'];
function pickTrick(random: () => number): Trick            // floor(random() * 4), clamped
function trickLine(trick: Trick, random: () => number): string
function headAngle(pointer, bonesCentre): number           // clamped to ±HOME_HEAD_TURN_MAX_DEG
function eyeShift(pointer, bonesCentre): {x:number;y:number}  // length ≤ HOME_EYE_SHIFT_PX
function isNear(pointer, bonesCentre): boolean             // distance < HOME_WAVE_RANGE_PX
```

Bones is one `<button>` (accessible name "Bones, activate for a trick", 44 px or larger) around the existing SVG with new parts: head group, eye pupils, a hat, a skull that can detach for `juggle`, and bone pieces for `collapse`. Click, Enter and Space call `runTrick(pickTrick(random))`. While a trick runs (`HOME_TRICK_MS`), further activation is ignored. The line goes to the speech bubble (existing `bubble`, `aria-live="polite"`) and the rattle sound is asked for. When motion is off, the trick class is not applied; the line still shows (R9.4). `random` is injected (`Math.random` in production).

### Ghosts (`home/ghostsPlay.ts`, reuse `ambient/layer.ts` and `sprites.ts`)

```ts
function fleeStep(ghost: Point, pointer: Point | null, dtMs: number): Point   // moves away when within HOME_GHOST_FLEE_RANGE_PX
function respawnPosition(keepOut: readonly Rect[], bounds: Rect, random: () => number, avoid: Point): Point
```

`respawnPosition` tries up to 20 random points, rejects any inside a keep-out rectangle (door frames, Bones, title, with `AMBIENT_KEEP_OUT_MARGIN_PX`) or equal to the old position, then falls back to the first free corner of `bounds`. Click on a ghost: remove it, show the puff (small SVG circles, `HOME_GHOST_POP_MS`), write `HOME_BOO_TEXT` to a visually hidden live region and a short visible "boo" next to the puff, play the pop, then insert a new ghost with a fade-in (`HOME_GHOST_FADE_IN_MS`). Without motion: no fade and no flee, the replacement is instant. Ghosts are not focusable, so a keyboard user loses nothing that carries meaning (R10.3, R2.6).

### Doors (`home/doorFrame.ts`, `home/doorWalkIn.ts`)

```ts
function doorFrameSvg(doc: Document, opts: { title: string }): { root: Element; opening: HTMLElement }
```

One `<a href="#/<route>">` per app, named by the app title. Inside: a wooden arched frame, vertical planks (`--wood-light` and `--wood-dark`), iron hinges (rounded rectangles), a lantern above (a glowing circle with a cap, lit by the Arrival), and an `opening` element behind the leaf where the preview mounts. The leaf rotates around the hinge edge with `transform: perspective(...) rotateY(var(--door-angle))`. `--door-angle` is `0deg` closed and `30deg` open. On `:hover` and `:focus-within` the door opens and the warm light (`radial-gradient` of `--accent-warm`, blur at most 12 px) shows through the opening. The leaf is a simple pseudo element so the transition is one transform.

Walk in: click on the frame, or Enter on the link, calls `walkIn(link, gate.allowed(), navigate)`. With motion, it adds `.walking` (scale `HOME_WALK_IN_SCALE` centred on the opening, fade of the rest) and calls `navigate(route)` after `HOME_WALK_IN_MS`. Without motion, it calls `navigate` at once. A guard stops a second walk. Keys and taps inside the preview call `stopPropagation` and `preventDefault` so they never follow the link (R5.9). Esc inside the preview returns focus to the link (R10.6).

### Door preview slot (generic, in the public API)

```ts
// skeleton/types/doorPreview.ts, exported from skeleton/index.ts
interface DoorPreviewHost {
  readonly element: HTMLElement;           // the opening
  readonly motionAllowed: () => boolean;
}
interface DoorPreview {
  start(): void;       // the door opened: begin running
  stop(): void;        // the door closed: stop and release timers
  dispose(): void;
}
type DoorPreviewFactory = (host: DoorPreviewHost) => DoorPreview;
```

An app registers an optional `doorPreview: DoorPreviewFactory` with the skeleton registry. The skeleton calls `start()` when the door opens and `stop()` when it closes. A closed preview holds no timer and no animation frame (R5.10). The slot gives an app a DOM element, a motion flag and nothing else: no camera, no microphone, no MediaPipe, no audio, no WebSocket (skeleton-boundary.md, R5.7). An app with no factory keeps the existing `doorArt` picture inside the opening.

The two app previews, in their own folders:

- **Phantom Abacus preview:** three rods (hundreds, tens, ones left to right, ones at the learner's right per tech.md), each with one upper and four lower beads, built from the app's pure abacus state module. A pointer press or Left/Right/Up/Down key on a bead toggles it by the same rule as the real board; the shown number is computed from that state (R5.5). A reset after 10 s of idle keeps it tidy. It does not use a checker.
- **Photo Run preview:** a small road with three lanes and a sticker that runs on a loop (a CSS animation inside the app's own element, paused when `stop()` runs). Left and Right keys, or a tap on the left or right half, call the app's pure lane function (`clampLane(lane + delta)`) and move the sticker. No game canvas, no scoring.

Both previews are focusable only while the door is open and take keys only when focus is inside (R10.6).

### Arrival (`home/arrival.ts`)

```ts
function shouldArrive(storage: Pick<Storage,'getItem'|'setItem'>, motionAllowed: boolean): boolean
const ARRIVAL_STEPS: readonly { at: number; what: 'letter' | 'bones' | 'lanterns' }[]
```

`shouldArrive` is true only if the key is absent and motion is allowed; it sets the key whenever it is absent (even without motion, so reduced-motion visitors do not get it later in the Visit if they switch motion on). Storage errors (private mode) count as "already arrived", the safe choice. The steps are: letters 0 to 900 ms in equal steps (12 letters, the space is not animated), Bones rising 300 to 1200 ms, lanterns lighting at 1200 and 1350 ms, all finished by `HOME_ARRIVAL_MS`. The title is one `<h1 aria-label="Ghost Tuition">` whose letter `<span>`s are `aria-hidden`, so screen readers always read the whole title (R6.5). Arrival adds only classes; it never blocks focus.

### Sound (`home/homeSound.ts`)

```ts
interface HomeSound {
  openGate(): void;                         // first click or key
  setOn(on: boolean): void;                 // the toggle
  play(cue: 'creak' | 'pop' | 'rattle' | 'bell'): void;
  suspend(): void; resume(): void;          // visibility
}
function createHomeSound(deps: { createContext?: () => AudioContextLike | null }): HomeSound
```

The audio context is created only inside `openGate()` when the toggle is on, or on `setOn(true)` after the gate. Before the gate nothing is created and `play` is a no-op (R7.2). Sounds are oscillator and filtered-noise recipes (creak: a falling saw through a band-pass; pop: a short sine drop; rattle: three short noise bursts; bell: a decaying pair of sines; ambience: low-passed noise at `HOME_AMBIENCE_FILTER_HZ` with a slow gain wobble). Every node goes through one master gain at `HOME_SOUND_MASTER_GAIN`. If the context cannot be made, or any call throws, the object turns itself into a no-op and does not report an error to the user (R7.6). The sound toggle is a top-bar-style control with `aria-pressed`, a speaker icon that changes shape, and a text label. Default off.

The existing `sound/output.ts` is not reused for these cues. It is built for lesson cues and carries a different gate, and sharing it would couple the Hub to lesson sound settings. This is listed under Decisions.

### Pumpkins and bell (`home/pumpkinsBell.ts`)

Pumpkins are SVG groups with a hover class: a larger glow (blur at most `HOME_GLOW_BLUR_MAX_PX`), a brighter fill by token, and a lit inner carving. The change shows on `:hover` at once. They are not focusable (R10.3). The bell is a `<button aria-label="Ring the bell">` over the tower SVG. Activation swings it (rotate about its top for `HOME_BELL_RING_MS`) and plays `bell`. Without motion it shows a fixed tilt and `HOME_DING_TEXT` for `HOME_DING_TEXT_MS` in a live region.

### Loop, visibility and performance (`home/homeLoop.ts`)

```ts
function createHomeLoop(deps: { raf; caf; now; doc; gate; onFrame(dtMs, pointer): void; onSlow(): void }): { start(): void; stop(): void }
```

One `requestAnimationFrame` loop runs while the gate allows. It reads the stored last pointer (written by `pointermove`, no layout read in the frame) and calls the pieces. On `visibilitychange` to hidden: cancel the frame, set `animation-play-state: paused` on the root (a class `.paused`), call `sound.suspend()`. On visible: reverse. A rolling frame-time window: if the average fps stays under `HOME_FPS_FLOOR` for `HOME_FPS_WINDOW_MS`, `onSlow()` turns ambient motion off through the existing governor and the Motion store's session override; it returns only after the existing recovery streak. Reads of layout happen only on resize and on mount (keep-out rectangles).

### Tab order and keyboard (`home/tabOrder.ts`)

```ts
const HOME_TAB_ORDER = ['Bones', 'door:1', 'door:2', 'bell', 'motion', 'sound', 'about'] as const;
```

The mount builds the DOM in this order and gives no other element `tabindex`. Doors are in left to right order. Focus ring: the existing `:focus-visible` 3 px `--focus-ring`, offset 3 px, on every one. Esc in a preview returns focus to the door link.

### Layout (`shell/hubLayout.ts`, reuse)

The Hub is a full-height stage (`100dvh`, `overflow: hidden`). The scene is absolute behind. The title sits at the top, Bones at the left of the doors on the ground line, two doors centred, the bell on the schoolhouse tower, the toggles and About in the corner row (44 px each). At 1280x720 each door is about 360 by 300 (the existing `LOOK_DOOR_*` size, with its tall open arc), so the two doors with the gap fill at least 55% of the height when measured as door height over viewport height with the lantern above (300 plus lantern 60 over 720 is 50% for a single door; the door group including frame and lantern is taken, about 400 px, which is 55%). On the phone the two doors sit side by side at about 160 by 220 each, or stack if the width is under 340, and stay visible without scroll.

### How it uses the skeleton API

Apps change only by adding one file: `doorPreview.ts`, registered in the app's `index.ts` through the existing registration object (new optional field `doorPreview`). The app uses only `/skeleton` public exports (`DoorPreviewFactory`, `DoorPreviewHost`) and its own pure modules. It does not touch the camera, MediaPipe, audio, a WebSocket or `/server`, and does not deep-import `skeleton/<internal>` (skeleton-boundary.md). `skeleton/index.ts` gains only the two preview types and the optional registration field; a test checks the other exports are unchanged. No file under `skeleton/` names an app; the name-scan tests cover `skeleton/home/`.

## Correctness properties

Tests are `*.test.ts` beside the module. DOM tests use `// @vitest-environment jsdom`. fast-check is used where the input space is real. Independent references are plain functions written in the test file (correctness.md). R-numbers refer to `requirements.md`.

| ID | Property | Test | Requirement |
|---|---|---|---|
| P1 | **Parallax cap.** For random pointer positions (including far outside the window, NaN and infinity) and every layer depth, `parallaxOffset` has `abs(x)` and `abs(y)` at most `HOME_PARALLAX_MAX_PX`, and the combined offsets of all five layers never exceed 24 px. Reference: `Math.min(24, ...)` written in the test. | `home/parallax.test.ts` (fast-check) | R1.2, R1.3 |
| P2 | **Parallax direction and depth.** A pointer right of centre gives a negative x; a nearer layer moves at least as far as a farther one; pointer at centre gives 0. | `home/parallax.test.ts` | R1.2 |
| P3 | **Five layers.** The scene has exactly five layer groups in the order stars, moon, far hills, schoolhouse and tree, near ground and fog, and `HOME_LAYER_DEPTHS` has five increasing values at most 1. | `ui/sceneLayers.test.ts` | R1.1 |
| P4 | **Sky and star budget.** The root background is the `--bg-night-2` to `--bg-night` gradient by token; at most 60 stars, each with opacity at most 0.5; at most 6 fireflies; no literal colour in `home.css`. | `ui/sceneLayers.test.ts`, `ui/home.css.test.ts` | R1.4, R1.6, R1.5, R2.4 |
| P5 | **Art inventory.** The scene contains the moon with craters and glow, a bat, a schoolhouse with a bell tower and an ajar door, a tree, a fence, 3 or 4 pumpkins and exactly 2 gravestones, all inline SVG, no `<img>`, no external `href`. | `ui/sceneLayers.test.ts` | R2.2, R2.4 |
| P6 | **Decorative items.** Every decorative element has `aria-hidden="true"` and `pointer-events: none`, except Bones, the doors, the bell, ghosts and pumpkins (which are pointer targets). | `ui/sceneLayers.test.ts` | R2.6 |
| P7 | **Timings.** Window flicker period is at least 333 ms (under 3 per second); one bat at a time with at least 20 s gap using the fake clock; loop periods in `home.css` are at least 3 s. | `ui/home.css.test.ts`, `ambient/sprites.test.ts` | R2.3, R1.5 |
| P8 | **Trick choice.** With a forced random source, `pickTrick` returns each of the four tricks, and for 1000 random values returns only those four, roughly evenly (each at least 15%). The result is a pure function of the random value. | `home/tricks.test.ts` (fast-check) | R3.4, R3.5 |
| P9 | **Trick lines.** Every line of every trick has at most 8 words and is not empty. | `home/tricks.test.ts` | R3.4 |
| P10 | **Bones follows and waves.** `headAngle` is within ±15 degrees for all pointer positions; `eyeShift` length is at most `HOME_EYE_SHIFT_PX`; `isNear` is true under 160 px and false at or over it (reference: Euclidean distance in the test). | `home/bonesPlay.test.ts` (fast-check) | R3.2, R3.3 |
| P11 | **Trick run.** Click, Enter and Space on Bones start one trick and show its line in the `aria-live="polite"` bubble; a second activation during the trick is ignored; the trick ends within `HOME_TRICK_MS` (fake timers); Bones' name is "Bones, activate for a trick". | `home/bonesPlay.test.ts` (jsdom) | R3.4, R3.6, R3.7, R3.8 |
| P12 | **Bones decorates only.** Running tricks calls no checker, gate, lesson engine or interpreter (spies not called; the module imports none). | `home/bonesPlay.test.ts`, `shell/noAppNames.test.ts` | R3.9 |
| P13 | **Ghost flee.** For random ghost and pointer points, `fleeStep` increases the distance when the pointer is within 120 px and returns the same point when it is not, or when the pointer is null. | `home/ghostsPlay.test.ts` (fast-check) | R4.2 |
| P14 | **Ghost pop and respawn.** Clicking a ghost removes it, shows "boo" in the live region, and after `HOME_GHOST_POP_MS` inserts a new ghost that fades in (class) at a position different from the old one; the count returns to its old value and stays within 2 to 4. | `home/ghostsPlay.test.ts` (jsdom, fake timers) | R4.3, R4.4 |
| P15 | **Respawn keep-out.** For random keep-out rectangles and seeds, `respawnPosition` is never inside a keep-out rectangle (with margin) and is within bounds. | `home/ghostsPlay.test.ts` (fast-check) | R4.5 |
| P16 | **Motion off for ghosts.** With motion not allowed, ghosts do not flee, and a click replaces the ghost at once with no fade class. | `home/ghostsPlay.test.ts` | R4.6, R9.2 |
| P17 | **Door frame.** Each door is one link to its app route named by the app title; it contains plank, hinge, arch and lantern elements; the open angle on hover and on focus is `HOME_DOOR_OPEN_DEG` within tolerance; the light layer is present when open. | `home/doorFrame.test.ts` | R5.2, R5.3 |
| P18 | **Preview lifecycle.** `start` is called when a door opens and `stop` when it closes; a closed door has no running timer or animation frame (fake timers show none pending); `dispose` releases everything. A factory is given only the opening element and a motion flag. | `home/doorFrame.test.ts` | R5.4, R5.7, R5.10 |
| P19 | **Abacus preview.** Flicking beads on three rods by pointer and by keys changes the state, and the shown number equals the sum computed from that state by a reference function in the test (fast-check over random flick sequences). Rod 0 (ones) is the learner's right. | `apps/abacus/doorPreview.test.ts` | R5.5 |
| P20 | **Run preview.** Left and Right keys and taps on the left or right half change the lane, clamped to the lanes; the sticker animation runs while open and stops on `stop()`. Reference lane function written in the test. | `apps/run/doorPreview.test.ts` (fast-check) | R5.6 |
| P21 | **Preview does not walk in.** A key or tap inside an open preview does not navigate; Enter on the focused link and a click on the frame do; Esc inside the preview returns focus to the link. | `home/doorFrame.test.ts` | R5.9, R10.6 |
| P22 | **Walk-in.** With motion: the zoom class is set and `navigate` is called after `HOME_WALK_IN_MS` (at most 600); without motion: `navigate` is called at once with no zoom class; a second activation during the walk does not navigate twice. | `home/doorWalkIn.test.ts` | R5.8, R9.2 |
| P23 | **Arrival once per visit.** With a fake `sessionStorage`: the first load returns true and sets the key; the second returns false, including after a simulated back navigation; with a storage that throws, it returns false. | `home/arrival.test.ts` | R6.2, R6.3 |
| P24 | **Arrival length and parts.** The step table has letters, Bones rising and lanterns lighting, ends within `HOME_ARRIVAL_MIN_MS` to `HOME_ARRIVAL_MAX_MS`, and has one step per title letter. | `home/arrival.test.ts` | R6.2 |
| P25 | **Arrival is accessible and non-blocking.** The title has `aria-label="Ghost Tuition"` and its letter spans are `aria-hidden`; focus works and the controls are present during the Arrival. | `home/arrival.test.ts` (jsdom) | R6.5, R6.6 |
| P26 | **Sound gate.** With a fake audio context factory: before any click or key the factory is never called; after the gate with the toggle off, still not called and `play` makes no sound; with toggle on, cues call the factory and start nodes. | `home/homeSound.test.ts` | R7.2, R7.3 |
| P27 | **Sound content and level.** Each of `creak`, `pop`, `rattle`, `bell` and the ambience builds a graph from oscillators and noise only (no fetch, no `Audio`, no file URL); the master gain is at most 0.25; toggle default is off and `aria-pressed` follows it. | `home/homeSound.test.ts` | R7.4, R7.5, R7.3 |
| P28 | **Sound failure and hidden.** A throwing or missing context leaves `play` as a silent no-op with no thrown error; hidden calls `suspend` and visible calls `resume`. | `home/homeSound.test.ts` | R7.6, R7.7 |
| P29 | **Sound has a visible twin.** Every cue is paired in a table with a visible effect (door light, puff and "boo", trick class and line, bell swing or "Ding"); a test asserts the table covers every cue. | `home/homeSound.test.ts` | R7.8 |
| P30 | **Pumpkins and bell.** `:hover` on a pumpkin applies the bright class and a larger glow; the bell is a button named "Ring the bell"; Enter, Space and click ring it; without motion, "Ding" shows for 1 s instead of a swing. | `home/pumpkinsBell.test.ts` | R8.2 to R8.5 |
| P31 | **Reduced motion is total.** With the OS reduced-motion flag, or the Motion toggle off, for every piece: parallax offsets are 0; ghosts and fireflies and fog and stars do not move; no trick class; no walk-in zoom; no Arrival; the root has `data-motion="off"`; `home.css` places every `animation` and `transition` inside `[data-motion="on"]`. | `home/motionGate.test.ts`, `ui/home.css.test.ts`, `shell/lookHome.test.ts` | R9.2, R9.3 |
| P32 | **Usable without motion.** With motion off: Bones click still shows a line; a door still opens to 30 degrees at once and its preview is playable; hover and focus states carry no transition. | `shell/lookHome.test.ts` | R9.3, R9.4 |
| P33 | **Toggle rules and live change.** The Motion toggle can turn motion off but not on against the OS flag; changing either applies without a reload (the gate notifies subscribers). | `home/motionGate.test.ts` | R9.5, R9.6 |
| P34 | **Tab order.** Tabbing from the document start visits, in order, Bones, door 1, door 2, the bell, the Motion toggle, the sound toggle and About, and nothing else; the left to right order of doors equals the DOM order; ghosts and pumpkins have no `tabindex` and are not buttons or links. | `shell/lookHome.test.ts`, `home/tabOrder.test.ts` | R10.2, R10.3 |
| P35 | **Focus ring and names.** `home.css` has a `:focus-visible` rule with a 3 px `--focus-ring` outline at 3 px offset and no `outline: none` without a replacement; every control has an accessible name and a hit area of at least 44 px; the toggles use `aria-pressed`. | `ui/home.css.test.ts`, `shell/lookHome.test.ts` | R10.4, R10.5 |
| P36 | **One loop and pause.** The mounted Home creates exactly one `requestAnimationFrame` loop (a spy counts calls per frame); `visibilitychange` to hidden cancels it, adds the paused class and suspends sound; to visible restores all three. With fake timers, no callbacks run while hidden. | `home/homeLoop.test.ts` | R11.2, R11.3 |
| P37 | **Budgets and FPS governor.** Stars at most 60, fireflies at most 6, ghosts at most 4, bats at most 1, glow blur at most 12 px by stylesheet scan; a sequence of slow frames (fake clock) for 2 s calls `onSlow`, and a sequence of fast frames does not. | `home/homeLoop.test.ts`, `ui/home.css.test.ts` | R11.4, R11.5 |
| P38 | **Transform and opacity only.** The animations in `home.css` animate only `transform`, `opacity` and the custom property `--door-angle` (registered, used inside `transform`); no animation of `width`, `height`, `top`, `left` or `margin`; the frame callback makes no layout read (a spy over `getBoundingClientRect` and `offsetWidth` is not called per frame). | `ui/home.css.test.ts`, `home/homeLoop.test.ts` | R1.7 |
| P39 | **Must not appear.** The mounted Home has no `<p>`, no element with a card, panel or disclaimer class, no `--bg-panel` background on any element but the speech bubble and the About sheet when open, no "not a replacement" text outside the sheet; its visible text is only the title, the tagline, the two door names, the control labels, the bubble, "boo" and "Ding". | `shell/lookHome.test.ts`, `a11y/wordCount.test.ts` | R12.2, R12.5, R12.6 |
| P40 | **No scroll.** `home.css` sets `height: 100dvh` and `overflow: hidden` on the root and no child has a fixed size beyond the layout at `HOME_REF_*` or `HOME_PHONE_*`; `hubLayout` reports `scrolls: false` and all rectangles inside the viewport for 1280x720, 360x640 and, as a property, random viewports 320x480 to 1920x1080. | `ui/home.css.test.ts`, `shell/hubLayout.test.ts` (fast-check) | R12.3 |
| P41 | **Doors are the main thing.** At 1280x720 the two door groups are side by side, together at least `HOME_DOOR_AREA_MIN_FRACTION` of the viewport height, and no other element is larger; on the phone both are visible and at least 44 px in their smallest dimension. | `shell/hubLayout.test.ts` | R12.4 |
| P42 | **Boundary and scope.** No file under `skeleton/` imports from `apps/`; no app name in `skeleton/home/`; apps' preview files import only the public API and own modules and none of `@mediapipe/*`, `getUserMedia`, `AudioContext`, `WebSocket`, `/server`; `skeleton/index.ts` exports are unchanged except the preview types; no judging file is changed; no credential pattern in any file. | `skeleton/publicApi.test.ts`, `shell/noAppNames.test.ts`, `apps/boundary.test.ts` | R5.7, Boundary |
| P43 | **Nothing existing breaks.** The full suite and `tsc --noEmit` pass. The only existing tests that change are the Hub expectations (scene content, door markup, Tab order), each named in the task that makes the change. | whole suite | all |

## Error handling

- **No `matchMedia`:** treat reduced motion as unset and rely on the Motion toggle.
- **`sessionStorage` throws (private mode, blocked):** the Arrival is skipped. The Home is fully usable.
- **Web Audio missing, blocked or throwing:** all cues become silent no-ops. The visible effect (door light, puff, trick, bell swing) still happens. No error text is shown.
- **Autoplay policy:** the context is created and resumed only inside a user-gesture handler, after the gate. If `resume()` rejects, the sound object goes silent.
- **A door preview factory throws on mount, `start` or `stop`:** the error is caught, a dev-only diagnostic is logged, and the opening shows the existing `doorArt` picture. The door link still works.
- **An app has no preview:** the opening shows `doorArt` (or the plain icon) and the door still opens and lights.
- **Preview left running (focus moved away with the mouse still over):** closing is by hover-leave and blur together; the door stays open while either is true. `stop()` runs on close and on `dispose`.
- **Walk-in navigation fails or the route is missing:** the existing router shows its not-found handling. The zoom class is removed on `pageshow` so a back navigation does not return to a zoomed Hub.
- **Back button after an app:** the Arrival does not run again (the key is set); the walk-in zoom state is cleared.
- **Pointer leaves the window or is a touch device:** the stored pointer becomes `null`; parallax eases to 0, Bones looks forward, ghosts drift as normal. Touch has no hover, so doors open on focus and on first tap, and a second tap on the frame walks in. A tap inside the preview plays it.
- **Tab hidden mid-trick or mid-walk-in:** timers run on the fake-able clock; on hidden the trick class is removed and the line stays. A walk-in already in progress completes (navigation is not animation).
- **Very slow device:** the FPS check turns ambient motion off; the screen stays complete and usable (static pose).
- **Resize:** keep-out rectangles are re-read on `resize` only. Ghost positions outside the new bounds are clamped inside on the next frame.
- **Respawn finds no free point in 20 tries:** use the first free corner of the bounds; if none is free, skip the respawn this once and retry on the next pop. The ghost count never falls below 2 because the floor is checked first.
- **Rapid clicks:** a ghost already popping ignores further clicks; Bones ignores clicks during a trick; the bell ignores clicks during a ring; a door ignores clicks during a walk-in.
- **Fonts fail to load:** the existing fallbacks apply. The title letter layout uses `inline-block` spans and does not depend on font metrics.
- **No credentials, network or AWS call** is involved anywhere in this feature.

## Testing strategy

- **Pure (Vitest + fast-check, at least 100 runs, set once by the existing global setup):** `parallaxOffset`, `pickTrick`, `trickLine`, `headAngle`, `eyeShift`, `isNear`, `fleeStep`, `respawnPosition`, `shouldArrive`, `hubLayout`. Generators: pointer positions including out-of-window, NaN and infinity; viewports 320x480 to 1920x1080; keep-out rectangle lists; random flick and lane sequences; random seeds.
- **Independent references:** the parallax cap uses its own `Math.min` written in the test; `isNear` uses its own distance formula; the abacus preview number is the sum of column values recomputed in the test; the lane function is a plain clamp in the test. No function is tested against itself.
- **Canonical viewports:** 1280x720 and 360x640 are named constants in the tests with a comment on why (a common laptop and a common phone), the same as screens-look.
- **jsdom with fakes:** the mounted Home with fake `matchMedia`, fake `sessionStorage`, fake audio context factory, fake `requestAnimationFrame` and clock, injected `random`, and fake timers. Visibility is simulated by setting `document.visibilityState` and dispatching `visibilitychange`.
- **Tab order:** a helper walks focusable elements in DOM order using the standard focusable selector and `tabindex` rules (jsdom has no Tab key), then asserts against `HOME_TAB_ORDER`. This is a stand-in for real keyboard testing.
- **Stylesheet tests:** `home.css` is read as text: no literal colours, `100dvh`, `overflow: hidden`, `:focus-visible`, every `animation` and `transition` inside the `[data-motion="on"]` gate, loop periods of 3 s or more, only `transform` and `opacity` animated, glow blur at most 12 px.
- **No-scroll rule:** jsdom has no layout, so the rule is asserted on `hubLayout` for all viewports and on the stylesheet, the same stand-in lean-ui and screens-look used. A real-browser check complements it.
- **Screen check per look task (the definition of done):** at the end of tasks 1 to 5 of `tasks.md` the implementer opens the Hub at 1280x720 and writes, item by item against the brief word for word, what it shows (what fills the screen, sizes, colours, motion) and what must NOT appear. If no browser can be opened, the task is reported "tests pass, screen check needs human" and the screen-check sub-task stays open.
- **Existing tests:** unchanged except those in P43.
- **Honest limits (needs human):** whether the art looks good and the door creak reads as a creak; whether 60 fps holds on a real laptop (jsdom measures nothing, so the only automated stand-ins are the loop count, the budgets and the transform-only rule); how the sounds feel; real Tab behaviour; real scroll behaviour on a phone; whether the preview taps work on touch hardware.
- **No AWS calls, no deployment, no secrets** in any test or file.

## Decisions made without the user

1. **One motion gate.** OS setting, Motion toggle and tab visibility combine into one boolean read by everything, and the stylesheet gates all animation on a single `data-motion` attribute. Simpler than per-piece checks and it makes "reduced motion is total" testable in one place.
2. **One animation loop plus CSS.** Only pointer-driven parts (parallax, ghost flee, Bones' head and eyes) use the JS loop. Twinkle, fog, flicker and fireflies are CSS `transform` and `opacity` loops. This is the cheapest way to hold 60 fps and to pause on hidden.
3. **Parallax is a clamp of depth times 24 px.** All depths are at most 1, so no layer, and no sum, exceeds 24 px.
4. **Door angle by a CSS custom property** (`--door-angle`) read inside `transform`, so the swing is one cheap transform and the test can read the angle.
5. **Door preview slot is generic.** One optional factory per app, started and stopped by the door. The alternative (drawing app behaviour inside `/skeleton`) would name apps and break skeleton-boundary.md. The existing `doorArt` stays as the fallback.
6. **Preview uses each app's pure modules.** The abacus preview reads the app's abacus state functions and the run preview uses a plain lane clamp, so the shown number and lane come from state and not from the picture. Neither uses a checker, the game canvas or the camera.
7. **Preview keys are scoped.** Keys act only when focus is inside an open preview, and they never follow the link. This keeps Left and Right from fighting page navigation. Esc returns to the door link.
8. **Touch.** There is no hover on touch, so a door opens on first tap or focus, and the second tap on the frame walks in. The brief does not say; this is the simplest rule that keeps both doors usable on a phone.
9. **Own sound object, not `sound/output.ts`.** The existing output is for lesson cues with its own gate. A small separate module with the Hub's Sound_Gate avoids coupling Hub sound to lesson sound settings. Both use Web Audio only and no files. Master gain 0.2 (limit 0.25).
10. **Respawn rule.** Up to 20 random tries outside keep-out and not at the old spot, then a free corner. Simple, bounded, testable with an injected random source.
11. **Ghosts and pumpkins are pointer-only.** The brief's Tab list names only Bones, doors, the bell, the toggles and About. Their effects are decoration, and the "boo" text goes to a live region so nothing is audio-only.
12. **Arrival marks the Visit even when skipped.** If motion is off at first load, the key is still set, so switching motion on later does not play a late Arrival. Storage errors skip it.
13. **Title as one label.** `aria-label="Ghost Tuition"` on the `<h1>` with `aria-hidden` letter spans, so the drop-in does not break screen reading.
14. **Doors fill 55% by door group height.** The door group (frame, leaf, lantern) is about 400 px at 1280x720, which is 55% of 720. The brief's earlier 360 by 300 door size stays for the leaf. If Felina wants the leaf alone to reach 55%, doors must grow to about 396 px tall, which leaves less room for the title **(needs human)**.
15. **Round starting values.** Four pumpkins, five fireflies, four windows, five craters. The title "Ghost Tuition" has 12 letters (the space is not animated), so the Arrival has 12 letter steps. Tune by eye.
16. **Phone layout.** Two doors side by side at about 160 by 220 each, stacked only below 340 px wide. The brief gives no phone layout, so this is the simplest rule that keeps both visible with no scroll.
17. **Bat and FPS governor are reused** from `ambient/` (20 s gap, one at a time, 20 fps floor). The Home adds the moon crossing and the 2-second window only.
18. **No new tokens.** Wood, iron and brass fills reuse the decorative tokens added by screens-look; if one is missing it is added to `tokens.css` as a decorative fill with no text use, so the contrast table is unchanged.
19. **No browser test runner.** As in screens-look, adding one is new scope. Each look task ends with a written item-by-item check from a real browser; if the agent cannot open one, the task is reported "tests pass, screen check needs human" and is not marked done.
20. **Task plan.** The seven tasks in `tasks.md` stay as written; this design adds no task.
