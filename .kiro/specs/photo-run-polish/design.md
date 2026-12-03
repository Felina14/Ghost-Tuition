# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

Photo Run polish changes four things in this order: the difficulty rules, the drawing, the cutter and its flow, and the screen clean-up. It adds no new feature. All judging stays in pure functions (`game/step.ts`, the mask verdict). Everything drawn is a pure function of its inputs, and every view-only effect lives in the stage and never enters `RunState`.

The steering files apply: skeleton-boundary (no app names or ids in `/skeleton`; apps import only `skeleton/index.ts`), correctness (named constants with a comment, deterministic judging, fast-check where the requirements ask for it), accessibility, theme and Look bar. No git, no AWS deployment, no secrets, and every file is written fresh.

Terms follow `requirements.md`. Checks that need a person on a real screen or device are marked **(needs human)**.

### What exists today (read from the repository)

- `apps/run/game/`: `constants.ts` (`BASE_SPEED_SLOW` 6 for L1 to L3, `BASE_SPEED_FAST` 9, `ROW_SPACING` 8, `ROAD_DEPTH` 12, `HIT_Z` 0.5, `START_LIVES` 3), `levels.ts` (`LEVEL_SETTINGS`), `step.ts` (pure `step`, resolves each row once at `HIT_Z`, no invulnerability), `types.ts` (`RunState`).
- `apps/run/draw/`: `render.ts` (`paintRun(s, w, h, state, assets, palette, effect, guide)`), `road.ts`, `arrow.ts`, `effects.ts`, `header.ts`, `constants.ts` (`BACKDROP_ALPHA` 0.6, `STICKER_HEIGHT_FRACTION` 0.26).
- `apps/run/play/`: `stage.ts` (creates the playfield, shows state), `run.ts`, `work.ts` (phases `setup`, `ready`, `demo`, `running`, `done`), `devPage.ts`.
- `apps/run/setup/`: `screen.ts` (`mountSetup`, scene cards, picture chooser, three taps), `steps.ts`.
- `skeleton/stage/playfield.ts`: `DrawSurface` Pick, `createPlayfield` with `aspect` and a CSS `max-width: 960px`.
- `skeleton/cutout/`: `verdict.ts` (`maskVerdict` from coverage), `geometry.ts` (`maskStats`, `maskToAlpha`, `cropRect`), `sticker.ts` (`cutSticker`), `segmenter.ts`, `types.ts` (`MaskData`, `MaskStats`).
- `skeleton/shell/lessonScreen.ts` renders the "hasn't learned this one yet" panel and the generic controls.

## Architecture

### Module layout (new or changed)

```
skeleton/
  stage/playfield.ts          # + DrawSurface members, maxWidth option, aspect already exists
  cutout/clean.ts             # NEW  cleanMask, mask shape stats (pure)
  cutout/verdict.ts           # changed: verdict takes MaskShape, adds too_big and ragged
  cutout/geometry.ts          # changed: maskShape(mask) -> {coverage, bboxCoverage, raggedRatio}
  cutout/sticker.ts           # changed: clean before verdict; optional single re-cut
  types/lesson.ts             # + minimalChrome?: boolean
  manifest/*                  # parser accepts and validates minimalChrome
  shell/lessonScreen.ts       # hides generic parts when minimalChrome is true
  index.ts                    # exports cleanMask, MaskShape, new FallbackReason values
apps/run/
  game/constants.ts, levels.ts, step.ts, types.ts   # difficulty, invulnerability
  draw/constants.ts           # new drawing constants
  draw/scene.ts               # NEW  layers 1 to 9 (pure)
  draw/hud.ts                 # NEW  layers 11 and 12 (pure)
  draw/bands.ts               # NEW  band and divider positions (pure, from distance)
  draw/render.ts              # paintRun composes the above
  draw/arrow.ts, road.ts      # larger arrow, sizes for 16:10
  play/pops.ts                # NEW  sparks and pop texts (view-only, pure update)
  play/stage.ts               # visualLane easing, pops, passes view to paintRun
  play/work.ts, flow.ts       # NEW flow.ts: choose, tap, Play, demo, run
  setup/screen.ts, steps.ts   # Tap again, reason text
  theme.ts                    # run tokens
  lesson.json                 # minimalChrome: true
```

### Runtime data flow

```
Play pressed -> demo stretch (Bones, own state) -> pre-run overlay -> first key/tap -> run
rAF frame -> input -> step(state, input, dt) -> {state, events}
          -> stage: ease visualLane, update pops from events (view only)
          -> paintRun(surface, w, h, state, assets, palette, view)   # pure, no clock
          -> announcer / header text for screen readers
```

Setup flow: photo or scene -> for each role: tap -> `cutSticker(image, tap)` -> `cleanMask` -> `maskShape` -> `maskVerdict` -> sticker or Rounded_Crop with reason text -> after three: Play.

## Components and Interfaces

### 1. Difficulty and one life per monster (Req 1, 2)

`RunState` gains `invulnerableFor: number` (seconds left, 0 when none).

```ts
// step(state, input, dt), changes only
// 1. invulnerableFor = max(0, state.invulnerableFor - clampDt(dt))   (before resolving rows)
// 2. a due row whose lane holds a monster:
//      invulnerableFor > 0  -> row is consumed, no life lost, no 'hit' event
//      otherwise            -> lives -1, invulnerableFor = INVULNERABLE_S, one 'hit' event
// 3. treasure is always collected, invulnerable or not
```

`LEVEL_SETTINGS` gets a `speed` field. `baseSpeed(level)` returns it, so `fast` is removed and `BASE_SPEED_SLOW` and `BASE_SPEED_FAST` are replaced by four named constants (see Named constants).

The monster rule is enforced in two places: a row is removed when it resolves (so it can resolve once), and the invulnerability window blocks a second life within `INVULNERABLE_S`. The old behaviour already resolved a row once; the failure Felina saw came from speed 6 with a row every 1.33 s in one lane. The fix is mostly the speed table, with invulnerability as the guard the brief asks for.

Scripted first-time player (test helper, in the test file): holds one lane; it presses a lane change only when the next monster row in its lane is within `FIRST_TIME_REACTION_S` of arriving (distance to `HIT_Z` divided by the current speed), moving to a lane that holds no monster in that row; then it stays in the new lane. Steps use `dt` 1/60. The test runs 30 simulated seconds from fixed seeds and asserts `lives > 0` and `status === 'running'`. A second case, a player who never moves, is only asserted to lose at most one life per monster row.

### 2. Skeleton drawing support (Req 3, 4)

`DrawSurface` adds four members to the Pick: `createLinearGradient`, `ellipse`, `rotate`, `quadraticCurveTo`. Because `fillStyle` is typed `string | CanvasGradient | CanvasPattern`, a gradient needs no other type change.

`PlayfieldOptions` adds `maxWidth?: number` (CSS pixels, default 960, today's value). The `aspect` option already exists; Photo Run passes `16 / 10`. The style sets `max-width` from the option on the element (inline custom property `--playfield-max`) instead of the fixed 960 in the stylesheet. Photo Run passes `maxWidth: 1120`. The element's CSS width is `min(var(--playfield-max), 100%, calc((100dvh - var(--bones-chrome-h)) * aspect))`, where `--bones-chrome-h` is a token for the top bar and padding (starting value 120px). The height term is generic (no app name) and keeps the stage on one screen, so 1120 is a ceiling, not a target.

### 3. Run scene layers (Req 5, 6)

`paintRun` gets one `view` argument instead of the separate `effect` and `guide` ones:

```ts
export interface RunView {
  readonly effect: HitEffect;          // existing shake and flash
  readonly guide: GuideKind;
  readonly visualLane: number;         // eased by the stage, about VISUAL_LANE_RATE per second
  readonly timeS: number;              // from the stage clock, for bob and sway only
  readonly reducedMotion: boolean;
  readonly phase: 'before' | 'running' | 'after';
  readonly pops: readonly Pop[];       // already positioned by the stage
  readonly sparks: readonly Spark[];
}
export function paintRun(s: DrawSurface, w: number, h: number, state: RunState, a: RunAssets, p: Palette, view: RunView): void;
```

It reads only these arguments and `state`. It never reads the clock, `Math.random`, the DOM or `window`.

Layer order, as code blocks inside `paintRun` (each is a small function in `scene.ts` taking the surface and the measurements):

| Layer | Function | Notes |
|---|---|---|
| 1 | `fillBackground` | `fillRect` with `p.bg` |
| 2 | `paintPhoto` | `save`, `rect(0,0,w,bandH)` + `clip`, `drawImage` cover-fitted into width `w`, height `bandH = horizonY + 0.20 h`, x shifted by `PARALLAX_PX * visualLane` (0 when reduced), `globalAlpha = BACKDROP_ALPHA` (now 1), `restore` |
| 3 | `paintMelt` | linear gradient from `horizon - 0.12 h` (bg alpha 0) to `horizon + 0.08 h` (bg alpha 1), then `fillRect` solid bg from `horizon + 0.08 h` to the bottom |
| 4 | `paintGround` | gradient `GROUND_FAR` to `GROUND_NEAR` from horizon to bottom |
| 5 | `paintRoad` | one opaque path: far edge points from `roadEdges(farZ)`, near edge points from `roadEdges` extended to `h * ROAD_BELOW_BOTTOM` below the bottom, gradient `ROAD_FAR` to `ROAD_NEAR` |
| 6 | `paintBands` | `bandPositions(distance, count)` gives depths; each band is a quad across the road at that depth, white at alpha 0.045 |
| 7 | `paintLines` | two amber edge lines (`ROAD_EDGE_PX`), two lane dividers as `setLineDash`, alpha 0.55, `lineWidth` grows with `projectScale`, dash offset from `distance` |
| 8 | `paintRows` | rows far to near; shadow `ellipse` (alpha 0.45) before each sticker image; sticker height = share of `h` times `projectScale(z)`; treasure glow `shadowBlur` 24 and bob; monster sway through `rotate`; fade-in alpha over the first `FADE_IN_FRACTION` of `ROAD_DEPTH` |
| 9 | `paintHero` | hero at `laneX(visualLane)`; bob and lean through `translate` and `rotate`; under `invulnerableFor > 0` a blink at alpha 0.5 and 1 alternating by `timeS` (static alpha 0.6 when reduced) |
| arrow | `paintArrow` | on the road surface at the safe lane, larger (`ARROW_HEIGHT_FRACTION` 0.24), drawn after the road and bands and before the rows |
| 10 | `paintSparksAndPops` | from `view.sparks` and `view.pops`; both are plain data computed by the stage |
| 11 | `paintHud` | hearts, score, speed bar |
| 12 | `paintOverlay` | dim overlay and texts for `before` and `after` |

The shake translate wraps everything, as today. The arrow sits at layer 7.5 (between lines and rows) so a sticker never hides it.

`bandPositions(distance, count)`: `t_i = ((i / count) - fract(distance / BAND_PERIOD_UNITS)) mod 1`, so bands are evenly spaced in depth and move towards the player as `distance` grows. Depth is then `z_i = t_i * ROAD_DEPTH`. Under reduced motion the caller passes `distance` as 0 for bands and dividers (fixed phase).

Palette keeps its current fields and gains `groundFar`, `groundNear`, `roadFar`, `roadNear`, `band`, `shadow`, `heart`, `heartEmpty`, `outline`, `pop`, `popHit`, all read once by the stage from tokens (see Theme).

### 4. View effects, HUD, overlays, reduced motion (Req 7, 8)

`play/pops.ts` is a pure module: `spawnGrab(streak, nowMs)`, `spawnHit(nowMs)`, and `update(effects, nowMs)` return plain arrays of `Spark` and `Pop` with positions computed from age and a fixed seed table (no `Math.random`: the spark directions come from a constant angle table, so the update is deterministic and testable). The stage owns the array; `RunState` never sees it.

- Pop text: `popText(streak) = streak >= 3 ? '+10 x' + streak : '+10'`. The streak count is a view-only counter in the stage (consecutive grabs without a hit). It does not appear in `RunState`.
- Hit text: `Ouch!` in `--danger`, with a 6 px dark outline and the word itself, so colour is not the only signal.
- Under reduced motion: no sparks, pops keep their start position and fade over `POP_MS`, bands and dividers use a fixed phase, `bob`, `sway` and `lean` are 0, the shake and flash stay at 0 as `hitEffect(…, true)` already returns.

`paintHud` draws, in the display font at `HUD_FONT_PX` with `HUD_OUTLINE_PX` dark `strokeText` under the fill: `START_LIVES` hearts at the top left (filled heart for a life, outlined empty heart for a lost one), the score at the top right (`textAlign = 'right'`), and a speed bar under the score, `SPEED_BAR_W` by `SPEED_BAR_H`, filled to `speed / MAX_SPEED`.

`paintOverlay`: for `before`, `fillRect` at alpha 0.62 then the two lines; for `after`, the same dim then `Caught!` (lives 0) or `You made it!`, and `Score: N`. Words on the canvas: 3 + 6 words before the run, at most 5 after, within the Look bar budget of 25 at rest.

The DOM header (`header.ts`) stays and gets a visually-hidden class (`clip`, 1 px, not `display: none`, not `aria-hidden`). The announcer keeps reading lives, score and the result, and also reads the overlay texts on the phase change, so the canvas is never the only carrier.

### 5. Mask clean-up (Req 9)

`skeleton/cutout/clean.ts`:

```ts
export interface Bits { readonly width: number; readonly height: number; readonly on: Uint8Array }  // 0 or 1
export function cleanMask(mask: MaskData, tap: TapPoint, opts?: CleanOptions): Bits;
export function cleanBits(bits: Bits, tap: TapPoint, opts?: CleanOptions): Bits;   // the pure core the property tests use
```

`cleanBits` runs one pass until nothing changes, at most `MASK_CLEAN_MAX_PASSES`:

1. `selectRegion`: label 4-connected regions; keep the region that contains the tap pixel, or if the tap pixel is off, the region with the nearest pixel (squared distance; ties go to the lower index in row-major order, so it is deterministic).
2. `open` then `close`: erode then dilate, then dilate then erode, with a `(2r+1)` square element of radius `MASK_SMOOTH_RADIUS_PX`. Pixels outside the grid count as off for erosion and for dilation.
3. `selectRegion` again (opening can split a region).
4. `fillHoles`: off regions that do not touch the border and have fewer than `MASK_HOLE_FILL_MAX_PX` pixels become on.

Because one pass is not guaranteed to be idempotent by theory, the function repeats passes until a pass changes nothing. If it has not settled after `MASK_CLEAN_MAX_PASSES`, it returns the empty result, which the Cutter treats as `failure` and uses a Rounded_Crop for. Then `cleanBits(cleanBits(m)) === cleanBits(m)` holds by construction (a settled result is a fixed point; the empty result is a fixed point).

`cutSticker` flow: segmenter mask -> `cleanMask` -> `maskShape` -> `maskVerdict` -> sticker built from the cleaned bits (`maskToAlpha` input becomes the cleaned plane). A thrown error or an empty cleaned mask is `failure`.

The cleaner is generic (any mask, any tap) and exported from `skeleton/index.ts`.

### 6. Stricter fallback (Req 10)

`geometry.ts` adds:

```ts
export interface MaskShape { readonly coverage: number; readonly bboxCoverage: number; readonly raggedRatio: number }
export function maskShape(bits: Bits): MaskShape | null;   // null when no pixel is on
```

- `coverage = on / total`.
- `bboxCoverage = (bboxW * bboxH) / total`.
- `raggedRatio = perimeter^2 / area`, with `perimeter = edgeCount * (PI / 4)`. `edgeCount` is the number of pixel sides between an on pixel and an off pixel or the grid edge. The `PI / 4` factor turns the grid edge count (which measures a circle as 8r) into the Euclidean length (2 pi r), so a disc scores about 12.6 (4 pi), as the requirements say. A pixel-perfect axis-aligned square scores about 9.9 (pi^2), below the disc. This is an estimate, and the limit has a large margin.

`maskVerdict(shape | null)` order: `failure` (null), `tiny`, `whole_photo`, `too_big`, `ragged`, then `use_mask`. `FallbackReason` gains `too_big` and `ragged`; the setup reason text gains two lines ("The cut-out covered too much of the photo." and "The cut-out was too ragged.").

Synthetic images for the tests (built in code on a 128 by 128 grid, no photo file): a **clean disc** (radius 20), a **clean ghost** (disc with a wavy lower edge and two bumps), a **pumpkin pile** (three overlapping discs), a **ragged blob** (disc radius 18 with sixteen 6 px wide, 3 px deep jagged teeth and eight 6 px wide arms of length 20, so a radius-1 opening cannot remove the raggedness; the test also adds loose specks and a far region to show they are dropped first), and a **big house** (rectangle of 90 by 80, 44% of the grid, with the tap inside it). Expected: disc, ghost, pile cut; the ragged blob falls back with `ragged` after cleaning; the big house falls back with `too_big`. These examples tune the two limits. Real photos **(needs human)**.

### 7. "Tap again" (Req 11)

`setup/screen.ts` keeps three slots (`stickers[role]`, `taps[role]`). Each slot has a button `Tap again` (`aria-label` "Tap again for the monster"). Activating it sets `redoRole = role`, shows the text "Tap the monster again. Press Escape to keep the old one.", and focus moves to the photo. The next tap (or crosshair confirm) calls the same `cutOne(role, tap)` as the first time and replaces `stickers[role]` and `taps[role]` only. Escape sets `redoRole = null` and keeps both. The button is `disabled` with a visible reason while a cut is running ("Cutting…"). Pure helpers in `steps.ts`: `replaceAt(list, index, item)` returns a new list with one item replaced and the others identical (tested by identity of the other elements).

### 8. One flow inside `#/run` (Req 12)

`play/flow.ts` is a small step machine, pure in its transitions:

```ts
type FlowStep = 'choose' | 'tap' | 'ready' | 'demo' | 'overlay' | 'running' | 'done';
function next(step: FlowStep, event: FlowEvent): FlowStep;
```

- `choose`: three sample scene cards and a fourth card "Use your own photo", same size and weight. One sentence: the photo stays on the device.
- `tap`: the existing three-tap setup with its captions and the per-slot "Tap again". Sample scenes skip the taps (default Tap_Points) and go straight to the cuts.
- `ready`: one primary **Play** button, `disabled` with a reason until three stickers exist.
- Play -> `demo` (Bones's stretch on the stage) -> `overlay` (pre-run overlay, waits for first input) -> `running` -> `done` (the after overlay and the recap path the app already has).

`work.ts` mounts the flow in place of the old phases; the dev page keeps using `mountSetup` and `mountRun` directly and is unchanged. The photo bitmap and the stickers live only in memory, as today.

### 9. Screen clean-up through a generic setting (Req 13, 14)

`LessonManifest.minimalChrome?: boolean`. The manifest parser accepts a boolean and returns an error naming the field path `minimalChrome` for any other type. When true, `lessonScreen.ts` does not render:

- the no-demonstration panel (the `noDemoText` panel),
- the empty "No camera needed here" box,
- the generic Retry, Undo, Redo, Ask Bones and Start controls (including a disabled Start).

Everything else stays: top bar controls, Tools tray (without those items it holds only what the app registers; the toggle is still present so the tray stays available), Settings, info sheet, Motion and voice toggles, pause. `lesson.json` of Photo Run sets `"minimalChrome": true`. No code in `/skeleton` names an app; the setting is read from the manifest only.

## Data Models

### Named constants

Starting values with the reason for each. They are tuning points and are confirmed on a real screen **(needs human)**.

**Difficulty (`apps/run/game/constants.ts`)**

| Name | Start | Why |
|---|---|---|
| `SPEED_L1` | 3.5 | A row is visible for `ROAD_DEPTH / 3.5` = 3.4 s and arrives every `ROW_SPACING / 3.5` = 2.3 s. A first-time player has more than 3 s to see a row and 2 s between rows. Before, L1 was 6 (a row every 1.33 s), which lost 3 lives in about 6 s. |
| `SPEED_L2` | 4.5 | One step up, 1.3 times L1. |
| `SPEED_L3` | 6 | The old slow value: the first level that feels like the old game. |
| `SPEED_L4` | 9 | The old fast value. |
| `INVULNERABLE_S` | 0.5 | At least the time the hit zone (`2 * HIT_Z` = 1 unit) needs to pass the hero at `MAX_SPEED` (1 / 14 = 0.07 s), and below `ROW_SPACING / MAX_SPEED` = 0.57 s so the window never swallows the next row's hit. A test asserts both inequalities. |
| `FIRST_TIME_REACTION_S` | 0.8 | A late but plausible reaction: more than a typical 0.25 to 0.6 s reaction, so the player moves with only 0.8 s left. |
| `MIN_FIRST_TIME_SURVIVAL_S` | 30 | From the brief. |

`SPEED_L1 < SPEED_L2 < SPEED_L3 < SPEED_L4` is asserted on `baseSpeed` and on `speedAt(level, d)` for `d` in 0 to `ROW_SPACING * RUN_GOAL_ROWS` (96 units), where no level reaches `MAX_SPEED`.

**Skeleton (`skeleton/constants.ts`)**

| Name | Start | Why |
|---|---|---|
| `PLAYFIELD_DEFAULT_MAX_WIDTH_PX` | 960 | The value used today, so existing callers do not change. |
| `MASK_SMOOTH_RADIUS_PX` | 1 | A 3 by 3 element removes 1 to 2 px hairs and specks without eating a 20 px object. The mask grid is the segmenter's own size, so 1 px is a small share. |
| `MASK_HOLE_FILL_MAX_PX` | 24 | About a 5 by 5 hole: a tiny gap from a button or a highlight on a toy, not a real gap like the space inside a handle. |
| `MASK_CLEAN_MAX_PASSES` | 4 | Typical masks settle in 1 or 2 passes; 4 bounds the work and gives a clear failure instead of a loop. |
| `MASK_MAX_BBOX_COVERAGE` | 0.40 | From the brief: a bounding box over about 40% of the photo is a scene, not an object. |
| `MASK_MAX_RAGGED_RATIO` | 40 | A disc is 12.6, a ghost or a pile of pumpkins 15 to 25, a thin 4:1 shape about 25. A spider tapped on a busy house gives well over 80. 40 sits above the clean ones and below the ragged one. Tuned on the synthetic images; the real night photo **(needs human)**. |

The existing `MASK_MIN_COVERAGE` (0.01) and `MASK_MAX_COVERAGE` (0.85) stay.

**Drawing (`apps/run/draw/constants.ts`)**

| Name | Start | Why |
|---|---|---|
| `BACKDROP_ALPHA` | 1 | From the brief; the road and the melt do the dimming. |
| `PHOTO_BAND_BELOW_HORIZON` | 0.20 | Photo reaches 20% of the height below the horizon, under the melt. |
| `MELT_START` / `MELT_END` | -0.12 / +0.08 | Gradient from horizon minus 12% to plus 8% (brief). |
| `PARALLAX_PX` | 14 | From the brief; a small shift that gives depth without exposing the photo edge (the cover-fit is wider than the stage by at least this much; if it is not, the shift is clamped to the spare width). |
| `VISUAL_LANE_RATE` | 16 | Lane units per second the eased lane moves (brief, "about 16 per second"): a lane change eases in about 0.06 to 0.12 s. |
| `ROAD_BELOW_BOTTOM` | 1.1 | The road shape extends to 110% of the height so no gap shows at the bottom edge. |
| `SPEED_BAND_COUNT` | 14 | From the brief. |
| `BAND_ALPHA` | 0.045 | From the brief: visible as motion cue, never as a stripe. |
| `BAND_PERIOD_UNITS` | `ROAD_DEPTH / SPEED_BAND_COUNT` | One band spacing in road units, so the pattern repeats exactly. |
| `ROAD_EDGE_PX` | 6 | From the brief. |
| `DIVIDER_ALPHA` | 0.55 | From the brief. |
| `DIVIDER_FAR_PX` / `DIVIDER_NEAR_PX` | 1.5 / 5 | Thicker near the player, thin at the horizon. |
| `SHADOW_ALPHA` | 0.45 | From the brief. |
| `MONSTER_HEIGHT_FRACTION` | 0.42 | From the brief. |
| `HERO_HEIGHT_FRACTION` | 0.38 | From the brief. |
| `TREASURE_HEIGHT_FRACTION` | 0.20 | From the brief. |
| `TREASURE_GLOW_BLUR` | 24 | From the brief. This is above the theme's 12 px cheap-glow note, but it is one object at a time, drawn once per row, and the FPS governor protects the frame rate; confirm on a phone **(needs human)**. |
| `TREASURE_BOB_PX`, `TREASURE_BOB_HZ` | 6, 0.8 | A gentle bob under one cycle a second, far under 3 flashes a second. |
| `MONSTER_SWAY_DEG`, `MONSTER_SWAY_HZ` | 4, 0.6 | "A few degrees", slow. |
| `HERO_BOB_PX`, `HERO_BOB_HZ` | 5, 2 | A running bob; 2 per second stays under 3. |
| `HERO_LEAN_DEG` | 10 | Leans by `visualLane` difference times this, clamped. |
| `FADE_IN_FRACTION` | 0.10 | Stickers fade in over the first tenth of the road (brief). |
| `ARROW_HEIGHT_FRACTION` | 0.24 (was 0.16) | "Larger" (brief); on the road, it stays under the monster size. |
| `HUD_FONT_PX` | 26 | From the brief. |
| `HUD_OUTLINE_PX` | 6 | From the brief. |
| `SPEED_BAR_W`, `SPEED_BAR_H` | 120, 6 | A thin bar under the score. |
| `OVERLAY_ALPHA` | 0.62 | From the brief. |
| `SPARK_COUNT` | 14 | From the brief. |
| `SPARK_MS`, `POP_MS` | 600, 900 | Short enough to clear quickly. Rows can be as close as `ROW_SPACING / MAX_SPEED` = 0.57 s at top speed, so pops may overlap; at most 4 pops are kept and the oldest is dropped. |
| `POP_RISE_PX` | 48 | A clear rise in 0.9 s. |
| `OUCH_TEXT` | `Ouch!` | From the brief. |
| `PRE_RUN_TITLE`, `PRE_RUN_HINT` | `Run, monster, run!`, `Press an arrow key or tap to start` | From the brief. |

### Theme tokens (Req 6)

Colours with an existing token use it: `--bones-bg-night` (bg), `--bones-bone` (text, white bands and dividers), `--bones-accent-warm` (amber edges, sparks, treasure glow, pop text), `--bones-danger` (hearts, `Ouch!`), `--bones-on-warm` is not used. Where no token exists, `apps/run/theme.ts` defines run tokens as decoration: `--run-ground-far` (dark blue `#101a3a`), `--run-ground-near` (dark green `#0f2a22`), `--run-road-far` (dark purple `#2a1f55`), `--run-road-near` (lighter purple `#4a3a8a`), `--run-shadow` (`rgb(0 0 0)`), and `--run-hud-outline` (`#0d0b1e`, the night colour). The theme test asserts the app overrides only `--accent-warm` plus these decoration tokens. Contrast: the HUD text is bone (`#f4efe4`) on a dark outline, which the existing token table puts at 16.9:1 against the night colour; the contrast test pairs bone with each scene colour it can land on (ground, both road colours) and requires 4.5:1.

### Types

```ts
interface Spark { readonly x: number; readonly y: number; readonly alpha: number }
interface Pop { readonly text: string; readonly x: number; readonly y: number; readonly alpha: number; readonly kind: 'grab' | 'hit' }
```

`RunState` adds `invulnerableFor: number`. `MaskShape`, `Bits` and the two new `FallbackReason` values are exported through the public API.

## Correctness Properties

Each property is a Vitest test; the ones marked P are fast-check properties with `numRuns >= 100`. All run under Node with no camera, canvas, audio or network. Canvas tests use a recording fake `DrawSurface` that logs each call.

| # | Test | Req |
|---|---|---|
| P1 (P) | One monster costs at most one life: over seeds, levels, random lane inputs and random `dt` (including `dt` above `MAX_STEP_DT`), lives fall by at most 1 in any window of `INVULNERABLE_S`, and a row never resolves twice | 2.1, 2.3 |
| T1 | Holding a lane key (repeat input every step) never loses more than one life per monster row | 2.4 |
| T2 | A step with a monster in the player's lane and `invulnerableFor > 0` loses no life, emits no `hit`, and still grants treasure | 2.2 |
| T3 | `INVULNERABLE_S >= 2 * HIT_Z / MAX_SPEED` and `INVULNERABLE_S < ROW_SPACING / MAX_SPEED` | 2.5 |
| T4 | A hit emits exactly one `hit` event, which maps to one cue, one shake and one flash | 2.6 |
| T5 | Scripted first-time player at L1 survives 30 simulated seconds from five fixed seeds | 1.2, 1.3 |
| T6 | `baseSpeed` L1 < L2 < L3 < L4, and `speedAt` keeps that order for distances 0 to 96 | 1.1 |
| P2 (P) | Every spawned row at every level keeps a safe lane (kept from the existing spawn test, run against the new speeds) | 1.5 |
| T7 | Constants have a comment line each and are exported (source scan, like `gameConstants.test.ts`) | 1.4 |
| T8 | Fake surface has the four new members; `DrawSurface` compiles with an object that implements exactly the Pick | 3.1, 3.7 |
| T9 | `createPlayfield` with `aspect` 16/10 and `maxWidth` 1120 computes a width of 1120 (height 700) when width and height are not limiting, 360 by 225 at a 360 px width, and a width of `(height - chrome) * 1.6` when the height limits; with no options it keeps 960 and 4:3 | 3.2, 3.3, 3.4, 3.7 |
| T10 | Source scan: no app name, app id or `apps/` import under `/skeleton` for the new code, no `any` in the new public types, and `apps/run/draw` imports only `skeleton/index.ts` | 3.6, 4.4 |
| T11 | Same inputs give identical call logs; `paintRun` source has no `Date`, `performance`, `Math.random`, `document` or `window` | 4.1, 4.3 |
| T12 | Layer order on the call log: bg fill, clipped photo (alpha 1, clip bottom at horizon + 20% of height), melt gradient, ground, road, bands, lines, arrow, rows with shadow before image, hero, HUD, overlay | 5, 4.2 |
| T13 | The photo is drawn once, never after the melt; the road shape is opaque (`globalAlpha` 1) and reaches below the bottom edge | 5 |
| T14 | Sticker heights at `z = 0`: monster 0.42, hero 0.38, treasure 0.20 of `h` | 5 |
| P3 (P) | `bandPositions` is a pure function of `distance`, has `SPEED_BAND_COUNT` depths in [0, `ROAD_DEPTH`), repeats with period `BAND_PERIOD_UNITS`, and every depth decreases (moves towards the player) as `distance` grows, wrapping once per period | 5 |
| T15 | Fade-in: alpha is 0 at the far end, 1 from `FADE_IN_FRACTION` of the road onward, and non-decreasing in between | 5 |
| T16 | `roadEdges` at 1120 by 700: wider near than far, near edge outside the bottom corners | 6.5 |
| T17 | Arrow is on the road in the safe lane, larger than 0.16, absent at L3 and L4, text equivalent present in the live region | 6.6 |
| T18 | Every palette colour comes from a token or a run token; no hex literal in `draw/` (source scan); contrast pairs at least 4.5:1 | 6.1, 6.2, 6.3, 6.4 |
| T19 | `popText(1)`, `popText(2)` are `+10`; `popText(3)` is `+10 x3`; `popText(5)` is `+10 x5` | 7.2 |
| T20 | `spawnGrab` makes `SPARK_COUNT` sparks and one pop; `spawnHit` makes one `Ouch!` pop in the danger colour; effects are gone after their lifetime; the update does not take or return a `RunState` | 7.1, 7.2, 7.3, 7.10 |
| T21 | HUD draws `lives` filled and `START_LIVES - lives` empty hearts, for `lives` 0 to 3; the score is right-aligned; the font string has 26 px; the outline width is 6 | 7.4, 7.10 |
| T22 | The header element has the visually-hidden class and no `display: none` or `aria-hidden`; the announcer reads the overlay texts | 7.5, 7.6, 7.8 |
| T23 | `before` phase draws alpha 0.62 and both texts; `after` draws `Caught!` at 0 lives and `You made it!` otherwise, with the score; word count of canvas text at rest is at most 25 | 7.7, 7.9 |
| T24 | With `reducedMotion`, the call log has no `rotate`, no spark draw, `translate` only for the shake wrapper with 0, and two frames with different `timeS` and `distance` give identical band, divider and sway calls | 8.1, 8.3, 8.4 |
| T25 | Reduced motion pops keep one position and only change alpha; invulnerability draws a steady alpha, not a blink | 8.2 |
| T26 | Motion toggle: `reducedMotion()` reads the OS setting and the toggle; the toggle cannot turn motion on against the OS setting (existing helper, asserted for the stage) | 8.5 |
| P4 (P) | Mask cleaner: the result has at most one 4-connected region; it contains the tap pixel when the tap pixel is on in the input, otherwise it is the input region nearest to the tap | 9.1, 9.5a |
| P5 (P) | No off region smaller than `MASK_HOLE_FILL_MAX_PX` that does not touch the border remains inside the result | 9.2, 9.5b |
| P6 (P) | Idempotent: `clean(clean(m, p), p)` equals `clean(m, p)` over random grids from 6 by 6 to 24 by 24 | 9.5c |
| P7 (P) | Every on pixel in the result lies within `MASK_SMOOTH_RADIUS_PX + 1` of an input pixel or is a filled hole (no new region is made); the empty mask gives empty | 9.5d, 9.5e |
| T27 | Synthetic examples: fragments dropped, small hole filled, large hole kept, empty cleaned mask makes `cutSticker` return `failure` | 9.6, 9.7 |
| T28 | `raggedRatio` of a disc is within 10% of `4 * PI`, a square about `PI^2`, the ragged blob above `MASK_MAX_RAGGED_RATIO`; `bboxCoverage` is exact for a known box | 10.6 |
| T29 | `maskVerdict` order: `failure`, `tiny`, `whole_photo`, `too_big`, `ragged`, `use_mask`; an independent reference table in the test (explicit intervals, written separately) agrees on boundary values | 10.1, 10.2, 10.3, 10.7 |
| P8 (P) | The verdict is the same when the cleaned mask is translated within the photo (shape stats are translation invariant) | 10.6 |
| T30 | Synthetic ghost, disc and pumpkin pile cut (`usedFallback: false`); ragged blob falls back with `ragged`; big house falls back with `too_big` | 10.5 |
| T31 | The sticker note shows the reason text for each of the five reasons and never says "cut out" for a Rounded_Crop | 10.4 |
| T32 | "Tap again": replacing role k leaves the other two stickers and taps identical (reference equality); Escape restores the old sticker; the button is disabled with a visible reason while cutting; the accessible name includes the role | 11.1 to 11.6 |
| T33 | Flow transitions: choose, tap x3, ready, Play, demo, overlay, running; Play is disabled before three stickers; a sample scene goes to ready without taps; Tap again returns to the right step; the run starts with the chosen photo and stickers (fake image and fake cutter) | 12.2 to 12.5, 12.9 |
| T34 | The "Use your own photo" card exists next to three scene cards, is focusable, and the privacy sentence is shown; the flow never imports `devPage` | 12.1, 12.6, 12.7 |
| T35 | Manifest: `minimalChrome` true or false parses; a string gives an error with the field path; absent parses | 13.1, 13.7 |
| T36 | Shell with `minimalChrome` true has none of the no-demo panel, the "No camera needed" box, Retry, Undo, Redo, Ask Bones, Start (including disabled); the tray toggle, settings, info, Motion, voice and pause remain | 13.2, 13.8 |
| T37 | Shell with the setting absent renders what it rendered before (same element list as a stored expectation for one other manifest) | 13.5 |
| T38 | `/skeleton` source has no app name or id for the setting; `lesson.json` of Photo Run has `minimalChrome: true` | 13.3, 13.4 |
| T39 | Layout structure at 1280 by 720 and 360 by 640 (jsdom with fixed sizes): the playfield element is the first child after the top bar, no removed item exists, and its computed size is at least 55% of the area; no `overflow` scroll class | 13.6, 14.2, 14.3, 14.7 |
| T40 | Ambient keep-out: the playfield rectangle is passed to the ambient layer (existing test, asserted on the Photo Run stage) | 14.4 |

Example-based tests also cover the setup reason strings and the dev page, which stays as it is.

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Segmenter fails, throws, returns no mask | Rounded_Crop, reason `failure` | 9.7, 10.3 |
| Cleaned mask is empty, or the clean-up does not settle in `MASK_CLEAN_MAX_PASSES` | Rounded_Crop, reason `failure` | 9.7 |
| Cleaned mask is tiny, nearly the whole photo, too large a box, or too ragged | Rounded_Crop with the matching reason, shown in text | 10 |
| Tap again while a cut runs | Button disabled with a text reason | 11.4 |
| Escape during Tap again | Old sticker and tap kept | 11.3 |
| Photo cannot be decoded | The existing "I couldn't open that picture" message; the scenes stay available | 12 |
| Play pressed before three stickers | Button is disabled with a reason, so this cannot happen | 12.5 |
| Frame stall | `dt` clamped to `MAX_STEP_DT`; invulnerability counts down on the clamped time | 1, 2 |
| Photo narrower than the stage plus parallax | The shift is clamped to the spare width | 5 |
| Canvas context missing | `paint` does nothing (existing); the DOM header and live region still tell the state | 7.5, 7.6 |
| Unknown `minimalChrome` type | Manifest error naming `minimalChrome` | 13.1 |
| Tracking | Not used: Photo Run has no camera and no landmarkers | 13 |

Diagnostics use the existing `diagnostic(scope, name, message)`. No photo data, pixel or tap point is logged or sent.

## Testing Strategy

- **Vitest and fast-check** for P1 to P8 and T1 to T40, with the repo's global `numRuns`. Pure modules (`step`, `cleanBits`, `maskShape`, `maskVerdict`, `bandPositions`, `pops`, `popText`, the flow transitions) run in Node. Drawing is tested through the recording fake surface. Canvas, segmenter and image decoding sit behind thin interfaces with fakes.
- Where an independent reference exists the test uses it (correctness.md): the verdict table (T29) is written as explicit intervals; the ragged ratio of a disc is compared with the closed form `4 * PI`; hole and connectivity checks (P4, P5) use a separate flood fill written in the test, not the implementation.
- Existing tests for `render`, `road`, `arrow`, `levels`, `step`, `gameConstants`, `theme` and the setup screen are updated to the new sizes, the layer order and the new constants.
- Run `npm test` and the type check after each task. Run `stats` once at the end.
- **Screen check at 1280x720** (UI task is done only when the screen matches its brief): after task 9, open `#/run` at 1280x720 and report what the screen shows against the list below. Where I cannot open a browser here, the report says so and marks the visual part **(needs human)**; the structural parts are covered by T39.

### Screen at 1280x720 (what the report must say)

- **Fills the screen:** the 16:10 playfield, 1120 px wide capped by the available height (about 600 px of height after the top bar and padding, so about 960 by 600), centred; at least 55% of the screen.
- **First thing on screen after the intro:** the playfield. No panel above it.
- **Colours:** dark night background, bone-white text, amber edges and glow, mint is not used (there is no learner skeleton), red hearts and `Ouch!`.
- **Motion:** bob, sway, sliding bands, sparks; all off under reduced motion.
- **Must NOT appear:** the "hasn't learned this one yet" panel, the "No camera needed here" box, Retry, Undo, Redo, Ask Bones, a disabled Start, a bordered grey panel around the playfield, a scrollbar.
- **Intro and setup screens:** three scene cards and "Use your own photo" together, with no more than one primary button; at 1280x720 no scrolling.
- **(needs human):** how the scene looks, frame rate on a phone, touch, sound, cut quality on real photos, Level 1 feel.

## Decisions made without the user

1. **Speed table.** L1 3.5, L2 4.5, L3 6, L4 9 units per second. Chosen so a row is visible for 3.4 s at L1 and the old L3 and L4 feel is kept. `BASE_SPEED_SLOW` and `BASE_SPEED_FAST` are replaced by four per-level constants.
2. **Invulnerability 0.5 s.** The requirement says "at least the time one Row needs to pass the hero at Level 4 speed". I read "pass" as the hit zone passing the hero (0.07 s at the highest speed) and kept the window under the next row's arrival (0.57 s), so the window never hides a second monster's hit. If you meant the whole row spacing, the window would swallow the next hit at L4.
3. **Invulnerability is in `RunState`** (a number of seconds), so the pure `step` enforces it and `paintRun` can show it. It does not make a row resolve differently otherwise.
4. **Scripted first-time player.** Stays in its lane and moves only 0.8 s before a monster arrives, to a lane free of monsters in that row. This tests the pacing, not the player's skill.
5. **`paintRun` takes one `view` object** in place of the separate `effect` and `guide` arguments, because it now needs eight inputs. Existing tests change with it.
6. **Time for bob and sway** is passed in as `timeS` from the stage clock. `paintRun` stays pure.
7. **Streak for `+10 x3`** is a view-only counter in the stage (grabs in a row without a hit). It is not in `RunState`, so judging does not depend on it.
8. **Spark directions** come from a fixed angle table, not `Math.random`, so the effect update is deterministic and testable.
9. **Treasure glow of 24 px** follows the brief and is above the theme's 12 px note. It is one sprite, and the FPS governor already protects the frame rate. Confirm on a phone.
10. **Tokens.** Colours with an existing token reuse it. Ground, road, shadow and HUD outline become run tokens in the app theme. Hex values are starting values to judge by eye.
11. **Mask clean-up is a fixed point.** Passes of select, open, close, select, fill-holes repeat until nothing changes, up to four passes; if it does not settle the result is empty and the Cutter uses the crop. This guarantees the idempotence property without a proof that one pass is idempotent.
12. **Perimeter estimate.** The edge count times pi/4, so a disc measures about 12.6 as the requirements state. It is an estimate; the limit of 40 has a wide margin on both sides.
13. **Limits.** `MASK_MAX_RAGGED_RATIO` 40 and `MASK_MAX_BBOX_COVERAGE` 0.40 are tuned on synthetic images only. The night house photo, the cloth ghost and the pumpkin pile are checked by a human.
14. **Verdict input.** `maskVerdict` takes a `MaskShape` (coverage, box coverage, ragged ratio) instead of coverage alone. The old function signature changes with its tests.
15. **Tap again** replaces one slot with the same cut path as the first tap, and Escape cancels. It does not undo earlier slots.
16. **Flow order.** Play starts Bones's demo stretch at once on the same canvas, then shows the pre-run overlay and waits for the first key or tap. This is how I read "Bones's demo is the opening stretch of the run" and "before the run, an overlay". The old "Show me" and "Start the run" buttons go away.
17. **Setting name.** `minimalChrome` (a boolean), the simplest form the manifest parser accepts. It hides a fixed set of generic parts; it is not a list.
18. **Tools tray with nothing in it.** When the generic items are hidden the tray toggle stays so the tray remains available; the app may add its own tools later.
19. **Playfield size at 1280x720.** `maxWidth` 1120 is a ceiling, not a target. The stage is also limited by height so the page does not scroll, so at 1280x720 it is about 960 by 600.
20. **Dev page untouched.** It keeps `mountSetup` and `mountRun` so the dev-only check page works as before; the player flow is new code in `play/flow.ts`.
