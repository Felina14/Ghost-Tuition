# Design Document

> Stopped on 30 Nov 2026 after task 2; superseded by a smaller `lean-ui` spec. Tasks 1-2 stay as built.

## Overview

This design implements `requirements.md` of this spec and the updated `.kiro/steering/theme.md` (the Theme_Spec). It turns the Skeleton shell from a form-like page into a night scene: a haunted Hub, one full-screen route per App, one interactive Lesson_Stage with the Teacher_Character on it, ambient Halloween motion with a hard keep-out rule, progressive disclosure of controls, a candle/pumpkin Progress_Row, a Reward system and a Spell_Book recap.

It changes presentation, routing and the generic data presentation needs. It does not change judging, gates, checkers, interpreters, verdicts, the relay protocol or what the recap stores (correctness.md). Everything new reads state (a `Verdict`, a `LessonState`, a `SessionView`) and never writes it.

Design goals, in priority order:

1. **Nothing that judges changes.** Reward, pointer, Uncertain_Bubble, overlays and the Spell_Book are functions of state the engine already produced. No model output reaches them (Req 5.9, 7.6).
2. **The learner's work is never covered.** Ambient sprites, the teacher and overlays are kept out of the Work_Area by construction (a pure clamp/reroute function), and a property test proves it (Req 4.4, 13.3).
3. **Motion is optional and cheap.** One Motion_State, resolved from the OS setting, the visible toggle and the FPS_Governor, gates every loop. Meaning never lives in motion alone (Req 4.12, 7.5).
4. **Generic.** `/skeleton` ships the router, Scene, Ambient_Layer, Stage, Tool_Tray, Progress_Row, Reward and Spell_Book with no App names. Apps add a route id, an audience line, an optional info text and optional art renderers through the existing registration (Req 11).
5. **Testable without a screen.** Layout maths, the keep-out clamp, the governor, the star rule and the router are pure. Builders take a `Document` and plain data and run in jsdom. Looks that only a person can judge are **(needs human)**.
6. **Lean.** Hand-written CSS, inline SVG, no UI or animation library, no image files, no new network request.

Steering inputs followed: theme.md (precedence over style skills), skeleton-boundary.md, structure.md, tech.md (strict TypeScript, no `any` in the public API, fast-check, no secrets in the client), accessibility.md, correctness.md, sign-accuracy.md (the Bones Sign info sheet), product.md.

What stays as built (first-run-fixes and earlier): required hands only, the compact tracking-loss banner, the placeholder demo, generated demos (`demonstrate` hook, `DemoStep`), the speech bubble content, compact cards, the paused overlay, calibration checklist, tokens, fonts, buttons and focus rules.

## Architecture

### Module layout

New and changed modules (all under `/skeleton` unless marked):

```
/skeleton
  shell/
    router.ts            # NEW. pure parseRoute(hash, knownRouteIds) -> Route; startHashRouter(host, views)
    route.ts             # CHANGED. keeps routeOf for the styleguide/home split; delegates to router.ts
    hub.ts               # NEW. hubModel(registry), renderHub(doc, root, model): Scene + hero + Doors + footer
    doors.ts             # NEW. door(doc, ...), authorDoor(doc, ...)
    intro.ts             # NEW. renderIntro(doc, root, model, handlers): title, audience, Start, info link, camera-free switch
    devPanel.ts          # NEW. renderDevPanel(doc, errors); only called when import.meta.env.DEV
    home.ts              # CHANGED. buildHomeModel kept; renderHome becomes a thin wrapper over renderHub
    lessonScreen.ts      # CHANGED. builds the Lesson_Stage instead of two panels (same deps and handlers)
    shell.ts             # CHANGED. owns the router views, focus and title per route
    styleguide.ts        # CHANGED. renders every new component
  stage/
    layout.ts            # NEW. pure stageLayout(width, height) -> {work, teacher, bubble, tools} rectangles
    stage.ts             # NEW. lessonStage(doc, opts) -> {root, work, teacher, bubble, actions, tools, keepOut()}
    teacher.ts           # NEW. teacherView(doc, {character, expression}) using ui/characters (bones/ghost)
    bubble.ts            # NEW. coachBubble(doc, {text, tailTo}) (large bubble with a tail)
    overlay.ts           # NEW. DemoOverlayHost: SVG/canvas layer on the work surface, labelled, aria-hidden
    pointer.ts           # NEW. nearMissPointer(doc, {target, label}); pure targetRect(partOrElement, work)
    tray.ts              # NEW. toolTray(doc, {controls}) -> {root, toggle, open(), close()}
    settingsSheet.ts     # NEW. settingsSheet(doc, ...) modal dialog
    infoSheet.ts         # NEW. infoSheet(doc, {title, text}) modal dialog
    dialog.ts            # NEW. shared modal helper: focus move in, trap, Esc, return (reused by paused overlay)
  ambient/
    motionState.ts       # NEW. pure resolveMotion({reducedMotion, userOn, governorOn}) -> 'on' | 'off'; store + subscribe
    governor.ts          # NEW. pure FpsGovernor (feed frame timestamps, get on/off)
    exclusion.ts         # NEW. pure keep-out maths: intersects, clampToFree, routeAround
    sprites.ts           # NEW. pure sprite state + step(dt): ghosts drift, bat schedule
    layer.ts             # NEW. ambientLayer(doc, {kind}) DOM/SVG; setKeepOut(rects); setMotion(state)
    art.ts               # NEW. ghostSprite, batSprite, candle, pumpkin, fog (inline SVG, tokens only)
  scene/
    scene.ts             # NEW. hubScene(doc) inline SVG: moon, hills, graveyard, fog layers
  progress/
    row.ts               # NEW. progressRow(doc, {items, skin}) -> list; pure progressModel(state, manifest)
  reward/
    reward.ts            # NEW. pure feedbackFor(verdict, event) -> Feedback; rewardView(doc, ...)
    chime.ts             # NEW. chime(audioPort) plus the sound preference
    stars.ts             # NEW. pure starsFor(progress) and totalStars
  recap/
    spellbook.ts         # NEW. spellBook(doc, {entries, total, ...}); recap/panel.ts uses it
  ui/
    tokens.css           # CHANGED. decoration tokens only (Req 12.3)
    stage.css            # NEW. stage, bubble, tray, sheets, progress, door, scene, ambient (tokens only)
    motion.ts            # CHANGED. watchMotion now reads the Motion_State store
    icons.ts             # CHANGED only if a needed icon (chevron, check, arrow) is missing; the fixed icon set otherwise stays
  index.ts               # CHANGED. exports the stage-art types (below) and nothing else new
/apps/<name>/
  art.ts                 # OPTIONAL per App: StageArt renderers (abacus hand, Braille cell, stroke guide, sign overlay tweaks)
  lesson.json            # CHANGED only by optional fields: route, infoSheet, cameraFreePath
src/main.ts              # CHANGED. starts the hash router; Dev_Panel import guarded by import.meta.env.DEV
index.html               # unchanged (fonts already there); <title> becomes "Ghost Tuition"
```

`skeleton/stage/` and `skeleton/ambient/` import from `ui/`, `a11y/`, `types/` and `constants.ts` only. Neither imports `shell/`, `tracker/`, `voice/` or `apps/`. The shell wires them.

Dependency direction: `apps/*` → `skeleton/index.ts`. `skeleton/shell` → `stage`, `ambient`, `progress`, `reward`, `recap`, `ui`. Nothing in `stage/` or `ambient/` knows about a camera, a verdict source or an App.

### Named constants

Constants live in `skeleton/constants.ts` (shared with the rest of the Skeleton) unless they are CSS. Each has a comment on how it was chosen (correctness.md, Req 4.9). Starting values are guesses to be tuned by a person on a real device **(needs human)**.

**Routing**

| Constant | Start | Rationale |
|---|---|---|
| `ROUTE_TITLE_PREFIX` | `"Ghost Tuition"` | Req 1.8. Titles read "Ghost Tuition" or "Ghost Tuition: Air Braille". |
| `UNKNOWN_ROUTE_MESSAGE` | `"That door is locked. Pick another one."` | Req 1.6, friendly, no blame. |
| `AUTHOR_ROUTE_ID`, `STYLEGUIDE_ROUTE_ID` | `"author"`, `"styleguide"` | Reserved ids; an App may not register them (error in the registry). |

**Ambient motion**

| Constant | Start | Rationale |
|---|---|---|
| `AMBIENT_HUB_GHOSTS` | 3 | Req 4.1 says 2 to 4. The Hub is a scene, so it gets the middle value. |
| `AMBIENT_STAGE_GHOSTS` | 2 | The stage has little free space; the lowest allowed count keeps it calm. |
| `AMBIENT_MAX_SPRITES` | 6 | 4 ghosts + 1 bat + 1 spare; a hard cap, tested (Req 4.11). |
| `AMBIENT_GHOST_SPEED_PX_S` | 18 | Slow enough to read as floating and to never feel sudden (Req 4.6). A ghost crosses a 1280px stage in about 70 s. |
| `AMBIENT_BAT_SPEED_PX_S` | 140 | A flit is quick but a crossing still takes several seconds. Under the limit `AMBIENT_MAX_SPEED_PX_S`. |
| `AMBIENT_MAX_SPEED_PX_S` | 160 | Hard cap on any sprite speed, asserted by a test (Req 4.6). |
| `AMBIENT_BAT_MIN_GAP_MS` | 20 000 | From Req 4.2. A bat is a treat, not a pattern. |
| `AMBIENT_BAT_MAX_CONCURRENT` | 1 | Req 4.2. |
| `AMBIENT_BOB_PERIOD_MS` | 4 000 | Over 3 s (theme.md characters rule). Bob is a slow sine. |
| `AMBIENT_GLOW_PERIOD_MS` | 3 200 | Candle and pumpkin pulse is far below 3 flashes per second (0.31 Hz) (Req 7.7). |
| `AMBIENT_FOG_PERIOD_MS` | 60 000 | One slow drift across the stage; a CSS transform only. |
| `AMBIENT_SPRITE_SIZE_PX` | 40 to 56 | Small and cute; also bounds the keep-out maths (a sprite is a rectangle of this size). |
| `AMBIENT_KEEP_OUT_MARGIN_PX` | 16 | Each keep-out rectangle is grown by this margin before clamping, so a ghost's glow and bob never touch the work. |
| `AMBIENT_FRAME_MS` | 33 | Ambient updates at most about 30 times per second; the camera loop gets the rest. |
| `AMBIENT_EDGE_BAND_PX` | 96 | Width of the free band along each stage side where sprites may drift when the Work_Area fills the middle. |

**FPS governor**

| Constant | Start | Rationale |
|---|---|---|
| `AMBIENT_FPS_TARGET` | 20 | tech.md and Req 4.9: the target for the camera loop. |
| `GOVERNOR_SLOW_GAP_MS` | `1000 / AMBIENT_FPS_TARGET` = 50 | A frame gap longer than this is "slow". |
| `GOVERNOR_IGNORE_GAP_MS` | 1 000 | A gap above this is a pause (hidden tab, model load, camera restart), not slowness. It resets both streaks and counts as neither. |
| `GOVERNOR_OFF_STREAK` | 30 | 30 consecutive slow frames (about 1.5 s at 20 fps). One or a few slow frames (a garbage-collection hitch) must not flip the state. |
| `GOVERNOR_ON_STREAK` | 150 | 150 consecutive fast frames (about 5 s at 30 fps). Longer than the off streak on purpose, so the state doesn't flicker (hysteresis). |
| `GOVERNOR_START_GRACE_MS` | 5 000 | Reuses `FPS_WINDOW_MS`. The governor is inactive until a full window has been seen, so model loading never turns motion off or on. |

The existing `FPS_DEGRADE_THRESHOLD` (22) and `FPS_DEGRADE_HOLD_MS` belong to the camera-resolution degrade logic and stay as they are. The governor is a separate, lighter mechanism for decoration.

**Stage layout**

| Constant | Start | Rationale |
|---|---|---|
| `STAGE_WIDE_MIN_PX` | 900 | Req 5.2 (teacher beside the work at 900px and up). |
| `STAGE_MAX_WIDTH_PX` | 1280 | theme.md. |
| `TEACHER_WIDE_FRACTION` | 0.22 | The teacher column takes about a fifth of the stage; the work gets the rest. |
| `TEACHER_NARROW_SIZE_PX` | 88 | Below 900px the teacher is a small corner figure; the Work_Area keeps the full width. |
| `BUBBLE_MIN_FONT_PX` | 20 | Req 5.8. |
| `TRACKING_BANNER_MAX_FRACTION` | 0.2 | Unchanged from first-run-fixes and theme.md. |

**Reward and feedback**

| Constant | Start | Rationale |
|---|---|---|
| `REWARD_MAX_MS` | 2 000 | Req 7.1. The celebration ends on its own. |
| `REWARD_GHOSTS` | 3 | A small swirl; not part of the ambient budget because it is temporary. |
| `REWARD_RING_GAP_PX` | 12 | The swirl orbits on a ring just outside the Work_Area rectangle, so it also respects the keep-out rule. |
| `REWARD_CHIME_HZ` | `[659, 880]` | Two soft rising notes (E5 then A5), a friendly "ding-ding". |
| `REWARD_CHIME_GAIN` | 0.06 | Quiet. Never startling for a child. |
| `REWARD_CHIME_MS` | 350 | Short. |
| `POINTER_OUTLINE_PX` | 3 | The `--bones-danger` outline of the part to fix, same width as the focus ring so it reads on the dark background. |

**Stars (Spell_Book)**

| Constant | Start | Rationale |
|---|---|---|
| `MAX_STARS_PER_ITEM` | 3 | Req 9 and the brief (stars). |
| `STARS_FOR_CLEAN_PASS` | 3 | Passed with no mistakes. |
| `STARS_FOR_SMALL_SLIP_MAX_MISTAKES` | 2 | Passed with at most 2 mistakes earns 2 stars. More earns 1. Generous on purpose for children. |
| `STARS_FOR_PASS_AFTER_MANY` | 1 | Passing always earns at least 1 star. |
| Not passed or not attempted | 0 | Shown as "not yet", never as a failure. |

**Progress row**

| Constant | Start | Rationale |
|---|---|---|
| `PROGRESS_ICON_MIN_PX` | 28 | Large enough to see the shape difference between lit and plain. |
| `PROGRESS_COMPACT_ABOVE` | computed | When `items * (icon + gap)` exceeds the row width, the row compacts to a count plus the icons that fit (Req 8.6). |

### Token additions

Existing Tokens and fonts do not change (Req 12.2). New decoration tokens are added to `tokens.css` only where an existing one doesn't fit, and each text pair is checked by the existing contrast test:

| Token | Value | Use |
|---|---|---|
| `--bones-moon` | `#f4efe4` at 0.9 | Moon fill. Same hue as `--bones-bone`; defined as an alias, no new colour. |
| `--bones-flame` | alias of `--bones-accent-warm` | Candle flame and lit pumpkin glow. |
| `--bones-hill-1`, `--bones-hill-2` | `color-mix` of `--bones-bg` and `--bones-bg-2` | Silhouette layers; decorative, no text sits on them. |
| `--bones-scrim` | `rgb(13 11 30 / .78)` | Verified scrim behind any text that must sit near the scene. Text over it is at least 4.5:1 (checked). |

If a new value can be expressed with an existing Token, the Token is reused (Req 12.3). `--bones-motion-ok` stays and is also set from the Motion_State (below).

## Components and interfaces

### Router

`skeleton/shell/router.ts`

```ts
export type Route =
  | { readonly kind: 'hub' }
  | { readonly kind: 'app'; readonly id: string }       // id is a registered route id
  | { readonly kind: 'author' }
  | { readonly kind: 'styleguide' }
  | { readonly kind: 'unknown'; readonly hash: string }; // renders the Hub plus UNKNOWN_ROUTE_MESSAGE

/** Pure. '' , '#', '#/' -> hub. '#/<id>' with id in knownIds -> app. '#/author' -> author. Anything else -> unknown. */
export function parseRoute(hash: string, knownIds: ReadonlySet<string>): Route;

export function routeHash(route: Route): string;   // inverse for hub, app, author, styleguide

export interface RouteViews {
  hub(unknown: string | null): Teardown;
  app(id: string): Teardown;
  author(): Teardown;
  styleguide(): Teardown;
}
export function startHashRouter(host: RouterHost, knownIds: () => ReadonlySet<string>, views: RouteViews): Router;
```

How it works:

- `parseRoute` is the single place that turns a URL into a page. Matching ignores case and a trailing slash. A route id of an App comes from its manifest `route` field (default: the manifest `id`'s folder name; the registry exposes it as `routeId`). The set of known ids comes from the App registry, so `/skeleton` has no names (Req 1.2).
- `startHashRouter` is the existing `startRouter` generalised. On `hashchange` it compares the parsed route with the current one. If they differ it calls the current view's teardown, then builds the new one. Only one view exists at a time.
- **Teardown contract (Req 1.5).** Every App view's teardown stops the session controller, stops the tracker frame loop and releases the camera stream, closes the voice client, clears timers and disposes the Ambient_Layer and its listeners. A route view never starts the camera until the learner presses Start (Req 1.7), because the camera is started by the Start handler of the Intro, not by building the route.
- **Focus and title (Req 1.8, 1.9).** After a view is built, `shell.ts` sets `document.title` to `routeTitle(route)`, moves focus to the view's `h1` (made focusable with `tabindex="-1"`), and announces the title through the existing live region. On back to the Hub, focus goes to the Door the learner left from (the Door's id is remembered in a variable in the shell, in memory only).
- **Unknown hash (Req 1.6).** The Hub is rendered and one `role="status"` line shows `UNKNOWN_ROUTE_MESSAGE`. The hash is not rewritten, so back still works.
- **Direct load (Req 1.7).** `main.ts` calls the router with `window.location`. An App route builds the Intro only.

`route.ts` keeps `routeOf` for the existing test and for `main.ts` to know whether to build the shell at all (the styleguide must not build the shell, tracker, voice client or relay connection, as today).

### Hub and the Scene

`hubModel(registry, ...)` returns `{ doors: HubDoor[], failed: LoadError[] }`. A `HubDoor` is `{ routeId, title, line, audience, icon }` taken from the manifest (`title`, `description`, `audience`, `icon`). `failed` is passed only to the Dev_Panel (Req 2.8).

`renderHub(doc, root, model)` builds:

```
div.bones-scene                     inline SVG, aria-hidden, behind everything
header.bones-hub-top                logo + Motion_Toggle (Req 4.8)
a.bones-skip                        "Skip to the doors" (Req 10.7)
main#bones-doors
  section.bones-hero                h1 "Ghost Tuition", tagline, sub-line, waving Bones (bonesSvg happy, waving)
  ul.bones-doors                    li > a.bones-door  (App doors), li > a.bones-door.bones-door-author
footer.bones-footer                 p  FOOTER_LINE
div.bones-ambient                   Ambient_Layer (kind 'hub'), aria-hidden
```

- **Scene** (`scene/scene.ts`): one SVG with the moon (circle with a soft glow from layered translucent strokes, not a filter), two hill silhouette paths using `--bones-hill-*`, a small graveyard (rounded tombstones, two bare trees), and two fog bands (`<rect>` with a gradient) that drift by a CSS `transform` animation only in Motion_State `on`. Fills are Tokens. It is `aria-hidden="true"` and `pointer-events: none`.
- **Door:** `a.bones-door` with `href="#/<routeId>"`, an icon (`iconSvg`), the title as an `h2`, the one-line text, and the audience line. It sits on a `--bones-surface` card with a glowing arch border (door or tombstone shape via CSS `border-radius: 40% 40% var(--bones-radius-md) var(--bones-radius-md)`). Hover and focus lift it by `translateY(-4px)` plus shadow (Req theme). The author Door has a dashed `--bones-accent-warm` border and a plus icon. Nothing else is in a Door: no disclaimer, no camera-free button (Req 2.5, 2.7).
- **Grid:** CSS grid with `repeat(auto-fit, minmax(220px, 1fr))` plus explicit columns: 4 at 1100px and up, 2 from 600px, 1 below. No horizontal overflow at 320px (a test measures nothing in jsdom, so a CSS rule test asserts `min-width: 0` and `overflow-wrap: anywhere` on Doors; the real check is **(needs human)**).
- **Footer:** `FOOTER_LINE = "Ghost Tuition is a practice companion, not a replacement for teachers."` (one constant, used once; the existing `PRACTICE_NOTICE` is replaced by it and its other uses are removed).
- **Hero:** the existing `HOME_TAGLINE` is kept. The Hub `h1` is "Ghost Tuition" with the tagline as `p.bones-tagline`. The existing sub-line stays.
- **Dev_Panel (Req 2.8, 2.9):** `devPanel.ts` is imported with a guarded dynamic import: `if (import.meta.env.DEV) { const { renderDevPanel } = await import('./devPanel'); ... }`. In a production build Vite removes the branch, so the module and its markup are not in the bundle. A build test asserts the production bundle contains no `bones-dev-panel` string.

### Ambient layer, work-area exclusion and FPS guard

**Motion_State** (`ambient/motionState.ts`):

```ts
export type MotionState = 'on' | 'off';
export interface MotionInputs { readonly reducedMotion: boolean; readonly userOn: boolean; readonly governorOn: boolean; }
/** Pure. Off if the OS asks for reduced motion, or the learner turned it off, or the governor turned it off. */
export function resolveMotion(i: MotionInputs): MotionState {
  return i.reducedMotion || !i.userOn || !i.governorOn ? 'off' : 'on';
}
export interface MotionStore { get(): MotionState; subscribe(fn: (s: MotionState) => void): () => void; setUser(on: boolean): void; setGovernor(on: boolean): void; setReduced(r: boolean): void; userOn(): boolean; canTurnOn(): boolean; }
```

- `reducedMotion` comes from the existing `watchReducedMotion`. When it is true, `canTurnOn()` is false and the Motion_Toggle is shown pressed (motion off) and can't switch motion on; its text says "Motion is off because your device asks for less motion" (Req 4.8, Decision 4).
- The user choice is stored under one `localStorage` key (`bones.motion`, values `on` / `off`), read once at start. A failure to read or write storage is ignored (private mode) and the choice is kept in memory (Req 4.8).
- On every change the store sets `<html data-motion="on|off">` and the CSS variable `--bones-motion-ok` (1 or 0). All ambient CSS is written under `html[data-motion="on"] ...` and the existing `@media (prefers-reduced-motion: no-preference)` block, so a missing script still gives the static look. `applyMotion` (existing) toggles the loop classes of characters from the same state, so Bones and the Ghost obey the toggle too.

**Governor** (`ambient/governor.ts`), pure and fed timestamps:

```ts
export interface GovernorState { readonly on: boolean; readonly slow: number; readonly fast: number; readonly last: number | null; readonly seen: number; }
export const INITIAL_GOVERNOR: GovernorState = { on: true, slow: 0, fast: 0, last: null, seen: 0 };
/** Feed one frame timestamp (ms). Returns the next state. */
export function governorStep(s: GovernorState, t: number): GovernorState;
```

Rules (all constants named above):

1. First frame: record `last = t`. No decision.
2. For each later frame, `gap = t - last`. If `gap > GOVERNOR_IGNORE_GAP_MS`, reset `slow` and `fast` to 0 and set `last = t`. This is a pause, not slowness.
3. Else if `gap > GOVERNOR_SLOW_GAP_MS`, `slow++` and `fast = 0`. Else `fast++` and `slow = 0`.
4. `seen` accumulates the time since the first frame. Until `seen >= GOVERNOR_START_GRACE_MS`, `on` doesn't change.
5. If `on` and `slow >= GOVERNOR_OFF_STREAK`, `on = false`. If `!on` and `fast >= GOVERNOR_ON_STREAK`, `on = true`.

A single slow frame can never flip the state (rule 3 resets `fast` only; flipping needs a streak). Recovery needs a longer streak than the fall.

**Where frames come from.** The shell passes a `frameTap(t)` callback to the existing frame loop (`tracker/frameLoop.ts` already has a per-frame timestamp), so the governor measures the real camera loop. The tap is a single function call with no layout reads. On the camera-free path there is no camera loop, so the Ambient_Layer feeds the governor from its own `requestAnimationFrame` gaps. When the page is hidden the gaps exceed `GOVERNOR_IGNORE_GAP_MS` and are ignored (Req 4.10). The ambient loop itself also stops on `visibilitychange`.

**Exclusion maths** (`ambient/exclusion.ts`), pure and the heart of Req 4.4:

```ts
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; }
export function intersects(a: Rect, b: Rect): boolean;               // open rectangles: touching edges do not intersect
export function grow(r: Rect, by: number): Rect;
/** The free area: the bounds minus every keep-out rectangle grown by the margin. Returned as a list of free rectangles (a plain guillotine split). */
export function freeRects(bounds: Rect, keepOut: readonly Rect[], margin: number): readonly Rect[];
/** Moves a sprite rectangle to the nearest free position inside one free rectangle that can hold it; null if none can. */
export function clampToFree(sprite: Rect, free: readonly Rect[]): Rect | null;
/** The next position of a sprite given its velocity and dt; if the straight step would intersect a keep-out rectangle, turn it to run along the free band. */
export function stepAvoiding(sprite: Rect, v: Vec, dt: number, bounds: Rect, keepOut: readonly Rect[], margin: number): { sprite: Rect; v: Vec };
```

Rules:

- A sprite rectangle is `AMBIENT_SPRITE_SIZE_PX` square plus its bob amplitude (the bob is added to the rectangle in the check, so the visible sprite is always inside what was checked).
- The keep-out list is the Work_Area rectangle, the tracked-hand overlay rectangle (the canvas that draws the learner skeleton, which is the Work_Area in the single stage), the Coach_Bubble rectangle, the Teacher_Character rectangle and every open dialog's rectangle. Each is grown by `AMBIENT_KEEP_OUT_MARGIN_PX`.
- At every step, after moving, the sprite is checked. If it intersects any keep-out rectangle, `clampToFree` moves it to the nearest free position, and its velocity is turned to run along the free band (the edge band, outside the Work_Area). If no free rectangle can hold a sprite (a tiny window), that sprite is hidden (`display: none`) and does not count, so the invariant "no sprite intersects a keep-out rectangle" still holds.
- When a keep-out rectangle grows or moves onto a sprite (a dialog opens, the window is resized), the layer re-clamps in the same animation frame (Req 4.5). Keep-out updates come from a `ResizeObserver` on the stage and the work, and from the stage calling `layer.setKeepOut(rects)` after each layout change. Rectangles are read from the observer entries, not from `getBoundingClientRect` in the loop, so there are no per-frame layout reads (Req 4.11).
- The bat flies on a straight path along the top band of the stage (above the Work_Area) from one side to the other. If the top band is too thin to hold it, the bat is skipped for that cycle. The bat is created at most once per `AMBIENT_BAT_MIN_GAP_MS`, one at a time.
- Reward ghosts (Req 7.1) orbit a ring just outside the Work_Area (`REWARD_RING_GAP_PX`). They are not Ambient_Sprites but follow the same rule (their rectangles never intersect the Work_Area), and are covered by the same keep-out test.

**Sprite state** (`ambient/sprites.ts`): pure `createSprites(kind, bounds, keepOut, seed)` and `step(state, dtMs, now)` with an injected random source (a seeded generator, so tests are deterministic). `step` caps `dt` at 100 ms so a long pause doesn't teleport a sprite, caps speed at `AMBIENT_MAX_SPEED_PX_S`, and schedules the bat.

**Layer** (`ambient/layer.ts`): `ambientLayer(doc, {kind: 'hub' | 'stage', seed?})` returns `{element, setKeepOut(rects), setBounds(rect), setMotion(state), setHidden(boolean), dispose()}`. It builds a `div.bones-ambient` with `aria-hidden="true"` and `pointer-events: none`, holds the SVG sprites, and moves them with `transform` set once per ambient frame (no layout reads). It runs one `requestAnimationFrame` loop throttled to `AMBIENT_FRAME_MS`, only while `motion === 'on'` and the page is visible.

**Static mode (Req 4.7, 4.12):** with `motion === 'off'` the layer stops the loop and places each sprite at a fixed position computed by `staticPositions(kind, bounds, keepOut)`: the first free rectangle positions, deterministic and outside every keep-out rectangle. Fog is a static gradient, candles and pumpkins have a steady glow. No `animation` or `transition` applies to anything inside `.bones-ambient` (the CSS puts all of it under `html[data-motion="on"]`).

**Child-friendly (Req 4.6):** ghosts are rounded with a small smile, bats are a soft rounded shape with two small eyes, no sprite appears suddenly (each fades in over 1 s when the layer starts, and the fade is also under the motion gate), speeds are capped, and the pulse period is far above the 3-per-second limit.

### Lesson stage

`stage/stage.ts`: `lessonStage(doc, opts)` builds the single stage.

```
div.bones-lesson                          min-height 100dvh; grid
  header.bones-topbar                     logo + app name | Progress_Row | Motion, voice, pause, Tools, Settings, back
  section.bones-stage[aria-label]         one large rounded stage (--radius-lg, --bones-surface, --shadow-soft)
    div.bones-work                        the Work_Area: camera + skeleton, or canvas / board / cell; label "You"
      video.bones-preview                 mirrored, opacity .25, aria-hidden
      canvas.bones-learner-canvas
      div.bones-demo-host                 DemoOverlayHost (aria-hidden, pointer-events none)
      div.bones-tracking-banner           compact, non-modal (unchanged)
      div.bones-pointer-host              Near_Miss_Pointer and outline (aria-hidden; text label is separate)
    aside.bones-teacher                   Teacher_Character (bones or ghost), Expression from the coach event
      div.bones-bubble[aria-live=polite]  Coach_Bubble, tail to the teacher
    div.bones-ambient                     Ambient_Layer (kind 'stage')
  div.bones-actions                       Primary_Step_Action (at most two buttons)
  div.bones-tools-region                  Tool_Tray toggle and tray
```

**Layout** (`stage/layout.ts`) is pure: `stageLayout({width, height})` returns rectangles for `work`, `teacher`, `bubble` and `actions`. At `width >= STAGE_WIDE_MIN_PX` the teacher column is `TEACHER_WIDE_FRACTION` of the width, to the right of the work (to the left in right-to-left locales), and the bubble sits above the teacher with the tail down to it. Below that, the teacher is `TEACHER_NARROW_SIZE_PX` in the bottom-right corner of the stage, overlapping only the stage padding, never the Work_Area (a property test, below). The same function gives the keep-out rectangles. The DOM uses CSS grid with the same breakpoints; `layout.ts` is the testable model that the CSS mirrors (a test compares the CSS breakpoints to the constants).

**Work_Area content** comes from three sources through the existing mount:

1. Camera path: the mirrored preview behind the learner canvas (as built in visual-design). Mirroring stays visual (a CSS `scaleX(-1)` on the video and the draw code mirrors only the canvas x, as before). Anatomical left and right are never swapped (correctness.md; the existing mirror tests stay green).
2. Writing/board/cell path: the App's work surface (the existing touch canvas, counter board and prompt/dots view) renders inside `.bones-work` instead of a separate panel.
3. Placeholder: when the camera is off, denied or the camera-free path is on, the existing friendly placeholder shows in the work area (Req 5.13).

**Teacher and demonstration in place (Req 5.4 to 5.7).** The coach skin (`coach/skin.ts`) already chooses Bones or the Ghost. `teacherView` draws the matching SVG character with the Expression from `toExpression(coachEvent)`. The demonstration is drawn by `DemoOverlayHost` on the same surface:

```ts
export interface DemoSurface {
  /** The element the overlay draws into, sized and positioned exactly over the Work_Area. aria-hidden, pointer-events none. */
  readonly svg: SVGSVGElement;
  /** Work-area size in CSS pixels, and a mapper from normalised work coordinates (0..1) to SVG user units. */
  readonly width: number;
  readonly height: number;
  point(nx: number, ny: number): { x: number; y: number };
  /** The ghost-hand and bone-hand art the Skeleton provides, so an App does not need its own drawing code for the common case. */
  hand(kind: 'ghost' | 'bones', at: { x: number; y: number }, opts?: { pressing?: boolean }): SVGGElement;
}
```

- The overlay is a separate `<svg>` layer above the work and below the learner skeleton. It draws translucent bone-white (`--bones-bone` at 0.55), labelled "Bones shows you" (or the coach's display name) with a visible text label and `aria-label` on the layer's wrapper, and the learner's marks remain mint.
- **The overlay never changes what the checker sees (Req 5.7).** It draws only into its own SVG. It never writes to the learner canvas, the abacus `BoardState`, landmarks or strokes. The judging code has no access to it. A test asserts that mounting and animating an overlay leaves the learner canvas pixels/command log, the board state and the committed Interpreter state unchanged (a recording fake canvas and a fake interpreter).
- **Existing demo model is reused.** `Demonstration` and `DemoStep` (`recording`, `generated` steps with `board`, `strokes`, `dots`, `illustration` visuals, `placeholder`) stay the data. What changes is where they draw: the existing demo player draws into the `DemoSurface` of the stage instead of a separate canvas. So:
  - `strokes` visual: the ghost hand follows the guide stroke points, with the stroke trail drawn in the overlay on the same canvas area.
  - `board` visual: the Bones hand moves to the counter being moved and the counter animates between its two positions in the overlay (the real board state is untouched).
  - `dots` visual: the dots of the Braille cell light in the overlay on the cell's position.
  - `recording` visual: the recorded skeleton plays as a translucent bone-white ghost to the side of the learner skeleton, inside the Work_Area at its edge (so it is "next to the learner"), mirrored the same way as the learner for easy copying.
  - `placeholder` and `illustration`: unchanged (text and picture in the bubble/stage).
- **Apps plug in art through `StageArt`** (below), not by drawing on the stage themselves.

**Coach_Bubble** (`stage/bubble.ts`): `coachBubble(doc, {text})` returns `{element, setText(text), tailTo(rect)}`. It is a large rounded bubble (font size `BUBBLE_MIN_FONT_PX` or more), `role` not set, `aria-live="polite"`, with a CSS-drawn tail that points at the teacher. It always holds the active prompt, built by the existing prompt model. With voice off the text is the deterministic text the existing session already builds from the structured event (`session/appText.ts`, `coach/text.ts`), so no new text path exists (Req 5.9). The captions control hides only the running transcript in the Tool_Tray, never the bubble.

**Primary_Step_Action** is the existing `primaryActionFor(view, hasChecker)` rendered as at most two buttons: the primary (for example Start, "I'm done" or Next) and one secondary (for example "Show me"). Which one is primary follows `PrimaryAction.kind`. "Show me" replays the demonstration (the existing demo controls' "Show me" handler). The actions row is the only place buttons other than the top bar appear in the stage (Req 6.1).

### Tool tray and settings sheet

`stage/tray.ts`: `toolTray(doc, {controls: ToolControl[]})` returns `{root, toggle, open(), close(), isOpen()}`.

```ts
export interface ToolControl {
  readonly id: string;                      // stable id: 'retry' | 'undo' | 'redo' | 'clear' | 'type' | 'language' | 'ask' | 'captions' | 'fingers' ...
  readonly element: HTMLElement;            // already built by the existing builders (session controls, writing controls, typed answer, etc.)
  readonly enabled: boolean;
  readonly reason?: string;                 // visible text shown when disabled (Req 6.5)
}
```

- The toggle button is `button#bones-tools-toggle` with the label "Tools", `aria-expanded`, `aria-controls="bones-tools"`, a 44px minimum hit area, and a chevron icon that changes with the state (icon plus text, not colour).
- The tray (`div#bones-tools`, `role="group"`, `aria-label="Tools"`) is `hidden` when closed. Controls keep their DOM order and logical Tab order directly after the toggle when open. Esc inside it closes it and returns focus to the toggle (Req 6.4).
- A disabled control stays in place with `disabled` and `aria-describedby` pointing at a visible reason text (Req 6.5).
- **Mapping of existing controls to the tray (Req 6.2):** the existing builders (`session/controls.ts`, writing controls, typed-answer input, language choice, "Ask", caption log, per-finger options) are not rewritten. The lesson mount hands the elements they already build to `toolTray` or `settingsSheet` instead of appending them to the page. The per-finger settings and sound, voice, captions, motion options go to the Settings_Sheet.
- **Shortcuts (Req 6.9):** the keydown handler lives on the stage root, not in the tray, so F/D/S/J/K/L, Undo/Redo and the like work with the tray closed (the existing `session/keys.ts` stays the single source).
- A test enumerates the Tool controls and asserts none is a descendant of `.bones-stage` outside `.bones-tools-region` or a sheet, and the Primary_Step_Action has at most two buttons.

`stage/settingsSheet.ts` and `stage/infoSheet.ts` both use `stage/dialog.ts`:

```ts
export function modalDialog(doc: Document, opts: { label: string; content: HTMLElement; onClose(): void; restoreFocus: HTMLElement | null }): { element: HTMLElement; open(): void; close(): void };
```

It sets `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, moves focus in, traps Tab and Shift+Tab, closes on Esc, and returns focus. The existing paused overlay is moved onto the same helper (no behaviour change; its tests keep passing). While a dialog is open the stage root gets `inert` (with a fallback `aria-hidden` on siblings) and the Ambient_Layer receives the dialog rectangle as a keep-out and is allowed to pause.

**Info sheet content (Req 2.6).** `infoText` comes from the manifest `infoSheet` field (plain text, at most `MAX_INFO_CHARS = 600`), else a generic default: "Ghost Tuition is a practice companion. It is not a replacement for a teacher. Bones watches your movements and gives hints, but a person can always teach you more." Bones Sign's `lesson.json` supplies the extra sentences (single isolated signs, the dictionary variant, Deaf teachers) in its own `infoSheet`, so `/skeleton` holds none of that wording.

### Progress candles and pumpkins

`progress/row.ts`

```ts
export interface ProgressEntry { readonly id: string; readonly label: string; readonly lit: boolean; readonly current: boolean; }
/** Pure. lit = LessonState.items[id].passed. current = state.currentItem === id. Manifest order. */
export function progressModel(state: LessonState, manifest: LessonManifest): readonly ProgressEntry[];
export function progressRow(doc: Document, entries: readonly ProgressEntry[], opts: { skin: 'pumpkin' | 'candle' }): HTMLElement;
```

- The row is a `ul` with `aria-label` "Progress: N of M lit". Each `li` has the icon (inline SVG) and a visually hidden text "Item K, lit" or "Item K, not yet" (Req 8.3). The current item has `aria-current="step"` and an outline ring.
- Lit and plain differ by shape: a lit candle has a flame and a lit pumpkin has carved eyes and mouth with an inner glow; a plain one has a flat unlit candle top or a plain pumpkin with no face. Colour reinforces (Req 8.4).
- Glow pulses only in Motion_State `on` (a 3.2 s opacity change); otherwise a steady glow.
- Compact mode (Req 8.6): a `ResizeObserver` on the row switches to "3 of 8" text plus the icons that fit when the row is too narrow.
- The skin defaults to `pumpkin`. An App theme may choose `candle` through the decoration token `--bones-progress-skin` (read as a string by the shell; the row itself needs no App name).
- Progress is derived only from the engine's state (Req 8.2). Lighting a pumpkin is triggered by the state change, not by the Reward.

### Feedback and reward

`reward/reward.ts` has one pure function:

```ts
export type Feedback =
  | { readonly kind: 'reward'; readonly itemId: string; readonly line: string }
  | { readonly kind: 'pointer'; readonly target: PointerTarget; readonly label: string; readonly line: string }
  | { readonly kind: 'uncertain'; readonly lostPart: string | null; readonly line: string }
  | { readonly kind: 'none' };

export type PointerTarget =
  | { readonly kind: 'bodyPart'; readonly part: string }      // from MistakeEvent.bodyPart
  | { readonly kind: 'element'; readonly id: string };         // an App element id (a bead, a dot, a stroke index) when the mistake names one

/** Pure. correct -> reward. mistake -> pointer built from {code, bodyPart, expected, actual, hint}. uncertain or tracking loss -> uncertain. */
export function feedbackFor(result: CheckResult | { status: 'tracking-lost'; lostPart: string | null } | null): Feedback;
```

- **Reward (Req 7.1 to 7.7).** On `reward`, the stage plays the Reward: `REWARD_GHOSTS` small ghosts orbit the ring outside the Work_Area for at most `REWARD_MAX_MS`; the item's pumpkin lights (from state); the teacher switches to `cheering`; the bubble says what was right from the existing deterministic text; and, if sound is allowed, the chime plays. With Motion_State `off` or Reduced_Motion, the Reward is a steady glow on the work edge plus a check icon and the text line, with no orbit (Req 7.5). The animation ends on a timer of `REWARD_MAX_MS`; the check icon and text stay until the next item.
- **Sound (Req 7.2).** `reward/chime.ts` keeps the `soundOn` preference (in memory and `localStorage` key `bones.sound`). Default: on only if voice is on; with voice off it is off. The chime is made with a lazily created `AudioContext` created inside the user's Start click (so browsers allow it), two sine notes at `REWARD_CHIME_HZ` with `REWARD_CHIME_GAIN` and a short fade, behind an `AudioPort` interface so tests use a fake. The AudioContext lives in `/skeleton`, never in an App (skeleton-boundary.md). The Settings_Sheet has a visible "Sound" switch.
- **Near-miss pointer (Req 7.3).** `pointer.ts` computes `targetRect` from the Work_Area and the structured target. For body parts it uses the part regions the Avatar already knows (`avatar/regions.ts`) so the outline lands where the learner's own skeleton draws that part. For App elements (a bead, a dot, a stroke) the App's `StageArt.locate(id)` returns a normalised rectangle. The pointer draws a bony hand or ghost hand pointing from the teacher towards that rectangle, a `--bones-danger` outline of width `POINTER_OUTLINE_PX` and a text label ("Move your right wrist up") from the mistake's `hint`. Pointing and label come from the structured event, never from a model. With motion off the pointer is a static arrow plus label.
- **Uncertain and tracking loss (Req 7.4).** `uncertain` shows the existing compact banner at the bottom of the Work_Area plus the teacher's thinking Expression and the Coach_Bubble text "I can't see your hand" (naming `lostPart` if known), and the line "Nothing counts while I cannot see you." No `--bones-danger`, no outline, no pointer. The feedback type has no path to a mistake count, a "correct" count or a commit; the session controller already ignores `uncertain`, and a test asserts the state is unchanged after an `uncertain` feedback plays (Req 13.5).
- **Text equivalents (Req 7.5).** Each Feedback kind also writes to the existing live region: reward ("Nice! That one is right."), pointer (label plus hint), uncertain (the banner line). The live region text is the same string as the bubble, so there is one source.
- **No feedback loop (Req 7.6).** `feedbackFor` takes the verdict; nothing the Reward does is read by the session, checker or interpreter. A boundary test asserts `stage/`, `reward/` and `ambient/` import nothing from `checker/`, `interpreter/`, `lesson/engine` except types.

### Spell-book recap

`reward/stars.ts` (pure):

```ts
/** From ItemProgress (passed, attempts, mistakes). Same input, same output. Never less for fewer mistakes. */
export function starsFor(p: { passed: boolean; attempts: number; mistakes: number }): 0 | 1 | 2 | 3;
export function totalStars(entries: readonly { stars: number }[]): { earned: number; possible: number };
```

Rule: not passed → 0. Passed with 0 mistakes → `STARS_FOR_CLEAN_PASS` (3). Passed with 1 to `STARS_FOR_SMALL_SLIP_MAX_MISTAKES` (2) mistakes → 2. Passed with more → 1. It reads only `ItemProgress`, which the engine already records, so no new storage (Req 9.3, 9.6).

`recap/spellbook.ts`: `spellBook(doc, {title, entries, revisit, coach, onPrimary, primaryLabel, reducedMotion})` builds an open-book SVG frame (two pages, a spine, rounded corners) with one entry per item: the label, three star shapes (filled or outlined, plus a text "2 of 3 stars"), and for items to revisit a small "Try again" tag with text. A total line "You earned 14 of 18 stars." is a `p` above the book. The title is "Ghost Tuition: your spell book". The book is a `section` with `aria-labelledby`, entries are an `ol` in item order so screen readers read it as a list (Req 9.4). One primary button ("Practise again" or "Back to the hub"). The recap text from the recap generator (and the optional creative text) stays under the book exactly as `recap/panel.ts` shows it now; only the layout changes. Under Motion_State `off`, all stars are filled at once; with motion on, stars fill one by one over at most `REWARD_MAX_MS` in total and also end static. `recap/panel.ts` gets the entries from `buildSpellEntries(state, manifest)` (pure: manifest order, `starsFor(progress)`), kept next to `buildRecap` and sharing nothing mutable.

### How apps plug in

The App contract stays: `lesson.json`, a checker (or interpreter), a theme. This spec adds only optional, generic, validated manifest fields and one optional art object.

**Manifest fields** (parsed by the existing strict parser, `ROOT_KEYS` gains them; every existing `lesson.json` stays valid, Req 11.3):

| Field | Type | Meaning |
|---|---|---|
| `route` | string, `^[a-z][a-z0-9-]{0,23}$`, not `author` or `styleguide`, unique | The route id (`#/<route>`). Default: the lesson's folder name as discovered by the registry. |
| `infoSheet` | string, at most `MAX_INFO_CHARS` (600) | Extra text in the info sheet (limits, variants). |
| `cameraFreePath` | boolean | `true` shows the Camera_Free_Toggle on the Intro. Default: the App's `nonCameraPath` registration flag, so existing Apps need no change. |
| `teacher` (not added) | | The Teacher_Character is chosen from the existing `coach` skin (Decision 4). |

`icon` and `audience` (visual-design) stay. Existing App lesson files add `route` where the folder name isn't the wanted id: `apps/abacus` → `abacus`, `apps/sign` → `sign`, `apps/ghostwriter` → `ghostwriter`, `apps/braille` → `braille`. These match the folder names, so no App edit is needed for routing; the info text for Bones Sign is added to its `lesson.json` by the implementation task (it is an App file, so it is done in the App's own work, not in `/skeleton`).

**Stage art** (optional, in `AppRegistration`):

```ts
export interface StageArt {
  /**
   * Draws an App-specific overlay for one step visual onto the demo surface (Req 5.4). Output only: it can draw into `surface.svg` and
   * read the plain `DemoVisual` data; it receives no canvas of the learner, no state setter and no landmarks.
   */
  readonly drawDemo?: (surface: DemoSurface, step: DemoStep, progress01: number) => void;
  /** Where an element named by a mistake is, in work-area coordinates (0..1), for the Near_Miss_Pointer. Pure; null if unknown. */
  readonly locate?: (elementId: string) => { x: number; y: number; w: number; h: number } | null;
  /** The element ids drawn on the work surface, used only to label the pointer. Optional. */
  readonly label?: (elementId: string) => string | null;
}
// AppRegistration gains:  readonly stageArt?: StageArt;
```

- `DemoSurface` (above) and `StageArt` are exported as types from `skeleton/index.ts`. The Skeleton also ships the default drawers for the four `DemoVisual` kinds (the `hand('ghost' | 'bones')` helper, stroke trail, dots on a Braille-cell shape, counters between positions), so an App writes `stageArt` only for what is specific to it. The existing generated demos (`demonstrate`) keep working with no change and now render as overlays.
- App art lives in `apps/<name>/art.ts`. It imports only from `skeleton/index.ts`. It cannot reach the camera, MediaPipe, audio or the relay (no such handle exists in `DemoSurface`). The boundary test (skeleton-boundary.md) stays and also scans `apps/*/art.ts`.
- **A scaffolded App (Req 11.5)** gets a route from its folder name, a Door from its manifest, an Intro and a stage with no extra code. The scaffolder (`scripts/`) is updated to write `route`, `icon`, `audience` and an `infoSheet` stub into the new `lesson.json`.

**Intro** (`shell/intro.ts`): `renderIntro(doc, root, model, handlers)` where `model = {title, audience, whyCamera, infoText, cameraFree: {available: boolean}}`. It renders the heading (focus target), the audience line, one sentence on why the camera is needed and that video stays on the device, the Start button (primary, 56px), an "About this lesson" button that opens the Info_Sheet, and, if `cameraFree.available`, a small switch (`role="switch"`, `aria-checked="false"`, label "Practise without the camera"). `handlers.onStart({cameraFree: boolean})` starts the lesson: with `cameraFree` true the shell does not create the camera source and never calls `getUserMedia` (Req 3.3; the existing non-camera path of the mount is reused).

### Styleguide

`shell/styleguide.ts` adds sections for each new component listed in Req 14.1 using the same builders with fixed sample data: a Door (default, with a `data-state` for focus and hover styling shown as static samples), the author Door, the Hub Scene, the hero with Bones waving, the Footer_Line, the Ambient_Layer with a visible Motion_Toggle (in a fixed 480x240 box, with a sample keep-out rectangle drawn as a dashed outline), a Lesson_Stage with placeholder content, the Teacher_Character with the Coach_Bubble, a Demo_Overlay sample (ghost hand tracing a stroke), the Progress_Row in three states, the Tool_Tray closed and open, Settings_Sheet and Info_Sheet shown inline as non-modal static samples (the real ones are modal), the Reward, Near_Miss_Pointer and Uncertain_Bubble, and the Spell_Book. It uses no camera, voice or network, and no App name (the existing no-app-names test is extended).

## Correctness properties

Each property is one test (or one test file), written with fast-check where there is a real input space (tech.md). Tests in `skeleton/**` follow the existing `*.test.ts` convention; DOM tests use `// @vitest-environment jsdom`.

| ID | Property | Test | Requirement |
|---|---|---|---|
| P1 | **Route parsing is total and last-hash-wins.** For any array of hash strings (valid, unknown, odd case, trailing slash, garbage), driving `startHashRouter` with a fake host renders the route that `parseRoute` gives for the last hash, and exactly one view is alive at any time. | `shell/router.test.ts` (fast-check) | 1.1, 1.3, 1.5, 13.1 |
| P2 | **Each App route opens only that App; the Hub shows no App UI.** For each registered route id, the rendered DOM contains that App's Intro and none of the Hub doors; the Hub DOM contains no `.bones-stage`, `video`, checklist, camera control or error text. | `shell/hubRoutes.test.ts` | 1.2, 1.3, 1.4, 2.7, 2.8, 13.1, 13.9 |
| P3 | **Unknown hash shows the Hub plus the locked-door line.** Back and forward restore the previous route; the camera source's `stop` is called when an App route is left; focus is on the new `h1`; the title starts with "Ghost Tuition". | `shell/router.test.ts` | 1.5, 1.6, 1.8, 1.9, 13.1 |
| P4 | **Direct load of an App route does not request the camera.** A fake `navigator.mediaDevices.getUserMedia` is never called until Start; with the camera-free switch on it is never called at all. | `shell/intro.test.ts` | 1.7, 3.3 |
| P5 | **Hub content.** Exactly one disclaimer line on the Hub (`FOOTER_LINE`), the hero title and tagline, every Door has name, one line and an audience line, the author Door is distinct and links to `#/author`, no Door contains the camera-free switch or the disclaimer. | `shell/hub.test.ts` | 2.2 to 2.7, 13.9 |
| P6 | **Dev_Panel only in development.** The production bundle string contains no `bones-dev-panel`; in dev, load errors appear only inside it; a failed App has no Door in a production-mode model. | `shell/devPanel.test.ts`, build check `scripts` | 2.8, 2.9 |
| P7 | **Intro.** Start is a button reachable first by keyboard; the switch is `role="switch"`, off by default, present only when `cameraFree.available`; the explanation sentence comes before Start; Enter on Start starts. | `shell/intro.test.ts` | 3.1 to 3.5 |
| P8 | **Motion resolution.** `resolveMotion` is `off` whenever `reducedMotion` is true, whatever else is set (property over all 8 input combinations and random sequences of store events); `canTurnOn()` is false under reduced motion. | `ambient/motionState.test.ts` (fast-check) | 4.7, 4.8, 12.4, 13.2 |
| P9 | **Reduced motion is static.** With reduced motion set, the layer starts `off`, schedules no `requestAnimationFrame`, every sprite sits at its static position, the stylesheet applies no `animation` or `transition` to `.bones-ambient *` outside the `no-preference` block and `html[data-motion="on"]`, and the Motion_Toggle cannot turn motion on. | `ambient/reducedMotion.test.ts`, `ui/stage.css.test.ts` | 4.7, 4.8, 4.12, 13.2 |
| P10 | **No sprite overlaps a keep-out rectangle.** For random bounds, random keep-out rectangles (Work_Area, bubble, teacher, dialogs), random seeds, random `dt` sequences (including large ones), at every step each visible sprite rectangle (with bob) does not intersect any grown keep-out rectangle; a sprite that cannot fit is hidden; also at the widths 320, 600, 900, 1280 with the real `stageLayout` rectangles. Also holds right after a keep-out rectangle is changed (resize or dialog open). | `ambient/exclusion.test.ts`, `ambient/layer.test.ts` (fast-check) | 4.4, 4.5, 13.3 |
| P11 | **Static positions are free.** For random keep-out lists, `staticPositions` returns positions outside every keep-out rectangle and inside the bounds. | `ambient/exclusion.test.ts` (fast-check) | 4.7, 13.3 |
| P12 | **Sprite budget and speed.** The sprite count never exceeds `AMBIENT_MAX_SPRITES`; ghosts are 2 to 4; a bat appears at most once per `AMBIENT_BAT_MIN_GAP_MS` and never two at once; no speed exceeds `AMBIENT_MAX_SPEED_PX_S`; no animation period in `stage.css` is under 3 s. | `ambient/sprites.test.ts` (fast-check), `ui/stage.css.test.ts` | 4.1, 4.2, 4.6, 4.11, 7.7 |
| P13 | **Layer is decorative.** `aria-hidden="true"`, `pointer-events: none`, no focusable descendant, no text node with meaning. | `ambient/layer.test.ts` | 4.3 |
| P14 | **Governor.** (a) Sustained slow gaps for `GOVERNOR_OFF_STREAK` frames turn it off. (b) A single slow frame, or fewer than the streak, never flips it. (c) Recovery needs `GOVERNOR_ON_STREAK` fast frames, which is more than the off streak. (d) A gap over `GOVERNOR_IGNORE_GAP_MS` resets both streaks. (e) Nothing changes before the start grace. Random gap sequences never produce a flip that the rules above don't allow. | `ambient/governor.test.ts` (fast-check) | 4.9, 4.10, 13.4 |
| P15 | **Visibility pause.** On `visibilitychange` to hidden the layer cancels its frame request; on visible it resumes only if Motion_State is `on`. | `ambient/layer.test.ts` | 4.10 |
| P16 | **Layout model.** For any width and height, `stageLayout` gives a `work` rectangle that the `teacher` and `bubble` rectangles never intersect, the teacher is beside the work at widths of 900 and up and in a corner below, and nothing extends beyond the stage horizontally at 320. | `stage/layout.test.ts` (fast-check) | 5.1, 5.2, 13.3 |
| P17 | **Single stage.** The lesson DOM has one `.bones-stage`, no "Bones shows you" panel and no second canvas panel; the teacher and the bubble are inside the stage; the "You" label is on the Work_Area; the tracking banner is inside `.bones-work` and not modal. | `shell/lessonStage.test.ts` (updated) | 5.1, 5.2, 5.10, 5.11 |
| P18 | **Overlay never alters judging input.** Playing every `DemoVisual` kind through the overlay leaves the learner canvas command log, the `BoardState`, the committed interpreter state and the landmark buffer exactly as before; the overlay element is `aria-hidden` and has the visible label; judging modules never import the overlay module. | `stage/overlay.test.ts`, `stage/boundary.test.ts` | 5.6, 5.7, 13.5 |
| P19 | **Bubble.** The bubble always contains the active prompt; with voice off the text equals the deterministic text for the event (same input, same text); it has `aria-live="polite"`; no model-output path is imported. | `stage/bubble.test.ts` | 5.8, 5.9 |
| P20 | **First-run-fixes kept.** The required-hands rule, the compact banner (at most one fifth of the work height, no focus, no backdrop), the placeholder demo, generated demos and compact doors still pass their existing tests, which are not edited except for selectors. | existing tests (`requiredForItem`, `lessonStage`, `lessonRecap`, demo `view`/`model`) | 5.11, 5.12, 13.12 |
| P21 | **Camera-free and denied camera.** With the camera off, denied or the switch on, the work area shows the placeholder and the non-camera controls; the stage still builds. | `shell/lessonStage.test.ts` | 5.13, 3.3 |
| P22 | **Progressive disclosure.** The ids Retry, Undo, Redo, Clear, typing, language, Ask, captions log and per-finger settings are found only inside `.bones-tools-region` or a sheet; the actions row has at most two buttons and one primary; the tray toggle has `aria-expanded` and `aria-controls`, starts collapsed, Esc closes it and returns focus; unavailable controls stay in place with a visible reason. | `stage/tray.test.ts`, `shell/lessonStage.test.ts` | 6.1 to 6.5, 6.7, 13.8 |
| P23 | **Shortcuts with the tray closed.** F/D/S/J/K/L, Undo and Redo reach the session with the tray closed. | `shell/keysPadMount.test.ts` (extended) | 6.9, 10.3 |
| P24 | **Dialogs.** Settings and Info sheets have `role="dialog"`, `aria-modal="true"`, a label; focus moves in, Tab and Shift+Tab stay inside, Esc closes, focus returns (fast-check over Tab sequences); the paused overlay still passes its existing test on the shared helper. | `stage/dialog.test.ts` | 6.6, 10.6 |
| P25 | **Top bar.** Every control has an accessible name, a visible label or tooltip, and a 44px minimum size rule in CSS; toggles have `aria-pressed` and an icon change; the Top_Bar holds only the listed controls. | `shell/topbar.test.ts` (updated), `ui/stage.css.test.ts` | 6.8, 13.10 |
| P26 | **Feedback mapping.** `feedbackFor` of a `correct` result is `reward`; of a `mistake` is `pointer` with the event's `bodyPart` or element and its `hint`; of `uncertain` or tracking loss is `uncertain`; same input gives the same output (property test over random results). | `reward/reward.test.ts` (fast-check) | 7.1, 7.3, 7.4, 7.6, 13.5 |
| P27 | **Uncertain commits nothing.** After playing `uncertain` feedback and tracking loss in the stage, the session state, attempt count, mistake count, committed board, Braille letter and answer are unchanged; no `--bones-danger` class or outline is applied. | `reward/uncertainStage.test.ts` | 7.4, 13.5 |
| P28 | **Reward timing and static form.** The Reward ends by `REWARD_MAX_MS` (fake clock); the swirl ghosts stay outside the Work_Area ring (P10 rule); with motion off the Reward is a steady glow, a check icon and text with no animation; the live region carries the same text. | `reward/rewardView.test.ts` | 7.1, 7.5, 7.7 |
| P29 | **Sound default.** Sound is off whenever voice is off and the learner has not turned it on; on only after the learner turns it on or voice is on; the chime is made through the fake `AudioPort` with the named constants; no AudioContext is created before a user gesture. | `reward/chime.test.ts` | 7.2 |
| P30 | **Progress row.** For random lesson states, lit icons equal exactly the passed items, in manifest order; the accessible name reads "Progress: N of M lit"; each icon text matches its state; the current item has `aria-current="step"`; lit and plain differ by shape (different SVG child set); compact mode keeps the count. | `progress/row.test.ts` (fast-check) | 8.1 to 8.6, 13.6 |
| P31 | **Stars.** `starsFor` is a pure function (same input, same output), always within 0 to 3, 0 when not passed, never decreasing as mistakes decrease for a passed item, never above 3; `totalStars` equals the sum and the maximum is 3 times the count. | `reward/stars.test.ts` (fast-check) | 9.2, 9.3, 13.7 |
| P32 | **Spell book.** One entry per item in manifest order, each with a text alternative ("2 of 3 stars"), a total line, one primary button, the revisit items listed, the title containing "Ghost Tuition"; with motion off all stars are filled at once; the recap data (`SessionRecap`) is unchanged and nothing is stored. | `recap/spellbook.test.ts`, `shell/lessonRecap.test.ts` | 9.1 to 9.7 |
| P33 | **Manifest fields.** For random valid manifests with and without `route`, `infoSheet`, `cameraFreePath`, `parse(print(m))` equals `m`; an invalid or duplicate route id, a reserved id (`author`, `styleguide`), or an over-long `infoSheet` is rejected with a path; all existing `apps/*/lesson.json` still parse. | `manifest/immersive.test.ts` (fast-check) | 11.3, 1.2 |
| P34 | **Boundary.** No file in `skeleton/stage`, `skeleton/ambient`, `skeleton/scene`, `skeleton/progress`, `skeleton/reward` or the new shell files contains an App id or the four product App names; apps import only from `skeleton/index.ts`; `apps/*/art.ts` has no forbidden import; `skeleton` has no import from `apps`. | extends `noGhostwriterNames`, `noSignWords` and the import-boundary test | 11.1, 11.2, 11.4 |
| P35 | **Token and contrast rules.** The existing token contrast test also covers every new pair (scrim text, door text, bubble, tray, star labels); no hard-coded colour in `stage.css` or new DOM code; a `:focus-visible` rule with 3px outline exists; the reduced-motion media query and the `data-motion` gate cover every animation. | `ui/tokens.test.ts`, `ui/stage.css.test.ts` (extended) | 10.5, 12.2 to 12.4, 13.10 |
| P36 | **Accessibility of the Braille app.** Every Braille cell state, typed letter and answer reaches a live region as text, the F/D/S/J/K/L path works with the tray closed and with the stage visuals hidden (`display: none` on the stage canvas and the ambient layer). | `apps/braille/tests/*` (extended), `shell/keysPadMount.test.ts` | 10.3, 10.8 |
| P37 | **Styleguide.** It renders every component of Req 14.1 with no camera, voice or network (fake `getUserMedia`, `WebSocket` and `fetch` that throw if called), is keyboard navigable, and names no App. | `shell/styleguide.test.ts` (extended) | 13.11, 14.1, 14.2 |
| P38 | **Existing tests stay green.** The whole existing suite passes. | `npm test` | 13.12 |

## Error handling

- **Unknown route:** the Hub with the locked-door line (Req 1.6). No exception.
- **Route view throws while building:** the router catches it, logs through `diagnostic`, tears down what was built, and shows the Hub with a polite status line "Something went wrong opening that door." The Dev_Panel shows the error in development only.
- **Camera missing, denied or lost:** unchanged behaviour (placeholder, non-camera path, tracking-loss banner). The stage never throws because of it. A tracker error stops the camera, and the governor simply gets no frames.
- **Governor gets no frames (camera-free or camera lost):** the Ambient_Layer feeds it from its own `requestAnimationFrame` gaps; with neither, the last state stays.
- **`localStorage` unavailable or full:** the motion and sound choices stay in memory. No error is shown.
- **`ResizeObserver` missing (old browser, jsdom):** the stage falls back to a `resize` listener and recomputes `stageLayout` from `window.innerWidth/innerHeight`. If neither is available, the Ambient_Layer shows its static positions and does not animate.
- **No free area for a sprite (tiny window):** that sprite is hidden, not shown over the work (the invariant wins over the look).
- **`AudioContext` unavailable or blocked:** `chime` fails silently and the text and glow still show. No retry loop.
- **App `stageArt` throws or draws outside the surface:** the throw is caught, reported once through `diagnostic` (naming the App's registered id in the message, as the other hooks do), and the default drawer for that `DemoVisual` is used. An App can't draw outside `DemoSurface.svg` (it is clipped with `overflow: hidden`).
- **App `locate` returns null or a bad rectangle:** the pointer shows the text label and the teacher gestures towards the Work_Area centre, with no outline.
- **Invalid manifest field:** reported by the registry like any other manifest error; the App is listed in the Dev_Panel (development) and left off the production Hub (Req 2.8).
- **Hash points at an App that failed to load:** it is not a known id, so it is the unknown route.
- **A dialog opens while the Reward plays:** the Reward ends early (its timer is cleared) and the static check icon and text remain.
- **Fonts fail to load, `getComputedStyle` empty:** unchanged fallbacks (named default constants).

## Testing strategy

- **Pure (Vitest + fast-check):** `parseRoute`, `resolveMotion`, `governorStep`, `exclusion` (`intersects`, `freeRects`, `clampToFree`, `stepAvoiding`, `staticPositions`), `sprites.step` (seeded), `stageLayout`, `progressModel`, `feedbackFor`, `starsFor`, `totalStars`, manifest parse and print of the new fields. These carry the properties above, with at least 100 runs each. Generators: random rectangles with positive size inside random bounds, random keep-out lists of 0 to 6 rectangles (Work_Area always present at the centre in the stage cases), gap sequences with a mix of fast, slow and huge gaps.
- **Independent references where possible:** the keep-out test checks the final invariant ("no sprite rectangle intersects a grown keep-out rectangle") with its own plain rectangle-intersection function, not the one under test; the governor test uses a straightforward reference model (a tiny state machine written separately in the test) and compares states over random gap sequences; the star test checks monotonicity against a brute-force comparison of pairs.
- **jsdom (`// @vitest-environment jsdom`):** `renderHub`, doors, intro, the lesson stage (with the existing fake avatar, tracker and session doubles), tray, dialogs, progress row, reward view (fake clock, fake `AudioPort`), spell book, Dev_Panel, the Styleguide. Fakes for `ResizeObserver`, `requestAnimationFrame`, `matchMedia` and `visibilityState` are small helpers in `skeleton/ui/testHelpers.ts`.
- **Stylesheet tests:** parse `stage.css` and `tokens.css` as text (as `components.css.test.ts` does) to assert no literal colours, animation periods of 3 s or more for loops, the `data-motion` and `prefers-reduced-motion` gates, the `:focus-visible` rule, and the breakpoint values equal to the named constants.
- **Boundary:** extend the existing name-scan tests and import-boundary test to the new directories and to `apps/*/art.ts`.
- **Build check:** a script (`scripts/`) greps the production bundle for the Dev_Panel marker; run as a Vitest test over the Vite build output only when a build exists, otherwise skipped with a message.
- **Existing tests:** run unchanged. Where a test selects the old two-panel DOM (`.bones-panel`, "Bones shows you" heading) its selector is updated to the new stage and the update is the only change.
- **Not automated, marked (needs human):** how the Scene, the ghosts and the Reward look and feel (cute not scary, readable), motion comfort, the real FPS impact on a low-end phone and on the camera loop, Tamil text on small Android, screen-reader reading of the Hub, stage and spell book (NVDA, VoiceOver, TalkBack), a real keyboard-only and a real Braille-by-voice run, and the mirrored camera with a real hand.
- **Commands:** `npm test` (single run, no watch) for the suite; no deployment and no AWS calls in any test.

## Decisions made without the user

1. **Router is a generalisation of the existing `startRouter`**, with a pure `parseRoute`. Hash routing only (Req 1, steering: static hosting), no History API.
2. **Route ids come from the manifest `route` field, defaulting to the folder name.** The four existing folders already match the wanted ids, so no App needs editing for routing. `author` and `styleguide` are reserved.
3. **`infoSheet` and `cameraFreePath` are the only other new manifest fields.** `cameraFreePath` defaults to the existing `nonCameraPath` registration flag, so no existing App changes. I did not add `teacher` (Requirements listed it as an example): the existing `coach` skin already picks Bones or the Ghost.
4. **One Motion_State store** drives CSS (`html[data-motion]`, `--bones-motion-ok`) and the existing `applyMotion` loop classes, so characters, ambient sprites, fog and pulses obey the same toggle. The toggle choice persists in `localStorage` (`bones.motion`), a non-sensitive preference.
5. **The governor works on frame gaps with streaks**, not on a rolling average. Streaks are easy to test, one slow frame can't flip it, and the longer recovery streak gives hysteresis. Starting values (50 ms gap, 30 slow frames off, 150 fast frames on, 5 s grace) are guesses to tune on a real low-end phone **(needs human)**.
6. **The governor is separate from `FPS_DEGRADE_*`.** Those degrade camera resolution; the governor only switches decoration. I left the existing logic alone.
7. **Governor frames come from a tap on the existing frame loop** (one function call per frame). On the camera-free path the ambient loop's own gaps feed it.
8. **Keep-out is rectangles only.** The Work_Area, hand overlay (the same canvas), bubble, teacher and open dialogs, each grown by 16 px. A sprite that can't fit is hidden. I didn't predict hand positions, because the Work_Area already contains them.
9. **Reward ghosts are not Ambient_Sprites** (temporary, outside the budget), but they orbit a ring outside the Work_Area and are tested by the same keep-out property.
10. **Stars:** 3 for a clean pass, 2 for at most 2 mistakes, 1 for more, 0 if not passed. Generous for children, read only from `ItemProgress`, which already exists. The thresholds are named constants, easy to change.
11. **Chime:** two short quiet sine notes made with Web Audio inside `/skeleton`, created on the Start click. Sound defaults to on only when voice is on. The Settings_Sheet has the switch. No audio files.
12. **Progress skin:** default pumpkin, with candle selectable by a decoration token. One generic component, no per-App code.
13. **Overlay is a separate SVG layer** over the work, so it can't touch the learner canvas or judging input by construction. Apps draw only into the `DemoSurface` they are handed, with no canvas, state or landmark handles.
14. **Existing `DemoStep` and `demonstrate` data are reused** for the in-place demonstrations, so generated demos and the placeholder keep working with no data change.
15. **Skeleton ships default drawers** for the four demo visual kinds (ghost hand, Bones hand, stroke trail, dots, counters). `StageArt` is optional and only for App-specific art, so a new App needs no art to work.
16. **Existing controls are moved, not rewritten.** The lesson mount gives the elements its current builders produce to the Tool_Tray or Settings_Sheet. This keeps their handlers and tests.
17. **Paused overlay moves onto the shared dialog helper** with no behaviour change.
18. **New decoration tokens are aliases or `color-mix` of existing ones** where possible; the only new literal is the scrim, and it is contrast-tested. Existing Tokens and fonts are untouched.
19. **`PRACTICE_NOTICE` is replaced by `FOOTER_LINE`** with the wording "Ghost Tuition is a practice companion, not a replacement for teachers." (theme.md). The fuller text moves to the Info_Sheet default.
20. **The Dev_Panel is removed from production by a build-time `import.meta.env.DEV` branch** with a dynamic import, and a bundle check test confirms it.
21. **Intro is a new small screen in `/skeleton/shell`**, not a change inside any App. It is the only place the camera is requested from, so a direct load never asks for permission.
22. **Authoring (`#/author`)** is only given the route, the top bar and the title in this spec, as requirements state; its inner screen is unchanged.
23. **Scaffolder update** writes the new optional fields into a new App's `lesson.json`; the `create-bones-app` skill text is updated in the implementation task list, not here.
24. **No new dependencies.** Hand-written CSS, inline SVG, `requestAnimationFrame`, `ResizeObserver` (with a `resize` fallback) and Web Audio only.
