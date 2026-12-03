# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design implements `requirements.md` of this spec (approved, unchanged). It makes Ghost Tuition match its pitch: **Phantom Abacus (learn) and Photo Run (play) on one skeleton. Bones shows it, you try it, code checks it, the help fades.**

Four things change, all presentation and routing:

1. The Hub shows one Door per visible App (Phantom Abacus first, Photo Run second) plus "Make your own lesson", on a simple night scene, with one footer line.
2. Each App route is one screen with no page scroll. The Work_Area is the centre and fully visible, Bones and his bubble are beside it (below it on a phone), one Primary_Action is shown, and everything else is in a collapsible Tools_Tray.
3. In Air mode the camera is a small Corner_Camera.
4. Two to four cheap SVG ghosts drift where they cannot cover the work, and obey `prefers-reduced-motion` and a Motion toggle.

Nothing here touches judging, the gate, tracking, voice, a Checker or lesson content (correctness.md). Every new piece reads state and never writes it.

Design goals, in priority order:

1. **Nothing that judges changes.** The change moves and styles existing elements; it does not call or alter a Checker, the gate or the lesson engine (Req 6.2).
2. **The work is never covered, and this is provable.** One pure function, `leanLayout`, gives every rectangle on the screen from the viewport size. The no-scroll test, the corner-camera test and the ghost keep-out test all run on it (Req 3.9, 9.3, 9.5).
3. **Reuse before adding.** The router, constants, tokens, manifest fields, `appCard`, `authorCard`, `airSwitch`, `topBar`, `cameraPreview`, `speechBubble`, `pauseBanner`, the status dock and `convention.ts` are used as built. New modules are small and generic (Req 6.1).
4. **Generic.** `/skeleton` names no App. The Hub is built from `manifest.hidden`, `featured` and `order`, so a third visible App adds a Door with no code change (Req 1.9, 6.3).
5. **Testable without a browser.** Layout and keep-out maths are pure and use fast-check. Builders take a `Document` and run in jsdom. How it looks stays **(needs human)**.
6. **Lean.** Hand-written CSS, inline SVG, no animation or UI library, no new network request, no new dependency.

Steering followed: theme.md (precedence over style skills), skeleton-boundary.md, structure.md, tech.md, accessibility.md, correctness.md, product.md, sign-accuracy.md (the Bones Sign README keeps its practice-companion line).

Built before this spec and reused as is: immersive-ui tasks 1 and 2 (constants such as `STAGE_WIDE_MIN_PX`, `STAGE_MAX_WIDTH_PX`, `TEACHER_WIDE_FRACTION`, `AMBIENT_*`; tokens; manifest fields `route`, `infoSheet`, `cameraFreePath`; `parseRoute`, `routeHash`, `routeTitle`, `startHashRouter`), first-run-fixes (compact cards, required hands, the dock), camera-mirror-fix (`convention.ts`, status dock). Not built and not built here: the rest of immersive-ui (stage, spell book, reward, governor, Dev_Panel, intro, bat).

## Architecture

### Module layout

New (all under `/skeleton`, no App names):

```
skeleton/
  stage/
    rect.ts              # Rect type, intersects, grow, contains (pure)
    leanLayout.ts        # leanLayout(): every rectangle from the viewport (pure)
  ambient/
    motion.ts            # resolveMotion + MotionStore (reduced motion, toggle, storage)
    sprites.ts           # ghost state, step, staticSpots (pure, seeded)
    layer.ts             # DOM layer: SVG ghosts, rAF loop, visibility pause
  ui/
    scene.ts             # sceneSvg(): moon, hills, fog (inline SVG)
    components/
      leanFrame.ts       # the one-screen grid with named slots
      toolsTray.ts       # collapsible tray (overlay)
      motionToggle.ts    # (a BarControl factory; see topbar)
    lean.css             # grid, slots, tray, corner camera, ghosts, reduced motion
```

Changed (small edits only):

```
skeleton/constants.ts            + the constants below
skeleton/shell/home.ts           two-door Hub: scene, doors, footer line; failures not on the Hub
skeleton/shell/shell.ts          use startHashRouter; navigation sets the hash
skeleton/shell/lessonScreen.ts   mount existing elements into leanFrame slots (move, not rewrite)
skeleton/shell/styleguide.ts     + the new sections
skeleton/ui/components/topbar.ts + BarControlId 'motion' | 'tools' (generic ids)
apps/sign/README.md              + one experimental line at the top
```

`apps/sign/lesson.json` already sets `"hidden": true` (so do Ghost Writer and Air Braille); it is asserted by a test, not edited. `apps/run` has no `route` field, so its route id is the folder name `run` (Req 2.5). Dependency direction is unchanged: `ambient`, `stage` and `ui` import only from `/skeleton`; nothing imports from `apps/*` (skeleton-boundary.md).

### Named constants

Added to `skeleton/constants.ts`, each with a comment on how it was chosen. Existing constants are reused where listed.

| Constant | Start value | Rationale |
|---|---|---|
| `LEAN_BAR_PX` | 56 | Top bar height. 44px hit area (accessibility) plus 6px above and below. |
| `LEAN_ACTION_ROW_PX` | 72 | Bottom row. The Primary_Action is 56px tall (theme.md) plus 8px above and below. Also the largest height of the phone Corner_Camera. |
| `LEAN_PAD_PX` | 16 | Gap between slots. Equals `--bones-space-3` (16px); the CSS uses the token and a test checks the two agree. |
| `LEAN_TEACHER_ROW_PX` | 136 | Phone: height of the Bones-and-bubble row. A 20px bubble font gives about 4 lines (about 100px) plus padding. |
| `LEAN_WORK_MIN_PX` | 160 | Smallest side of the Work_Rect at 320x480, the smallest viewport the property test uses. A board or runner smaller than this is not usable. |
| `LEAN_BUBBLE_MIN_PX` | 96 | Smallest bubble height on a wide screen at the two canonical viewports: three lines of 20px text. |
| `LEAN_CAMERA_MAX_FRACTION` | 0.25 | Req 4.2: at most 25% of the viewport width and height. |
| `LEAN_CAMERA_ASPECT` | 4 / 3 | The preview ratio most webcams give. The window is drawn at this ratio and cropped by CSS `object-fit: cover`. |
| `LEAN_WIDE_CAMERA_COLUMN_FRACTION` | 0.3 | Wide screens: the camera takes at most 30% of the teacher column height, so the bubble keeps room. |
| `LEAN_WIDE_TEACHER_FRACTION` | 0.4 | Wide screens: Bones takes at most 40% of the column height left after the camera, so the bubble gets the rest. |
| `LEAN_TEACHER_MAX_PX` | 160 | Largest Bones square. Bigger adds nothing and costs bubble space. |
| `LEAN_PHONE_TEACHER_PX` | `TEACHER_NARROW_SIZE_PX` (88) | Reuses the existing corner size. |
| `AMBIENT_BOB_PX` | 6 | Vertical bob amplitude of a ghost. The keep-out check adds it to the sprite rectangle, so the drawn ghost is always inside what was checked. |
| `AMBIENT_GHOST_MAX` | 4 | Req 5.8 (no more than 4 in total). Lower than `AMBIENT_MAX_SPRITES` (6, which also budgets a bat that this spec does not use). |
| `AMBIENT_GHOST_SIZE_PX` | `AMBIENT_SPRITE_MIN_PX` (40) | The smallest allowed size, so a sprite plus bob (52px) fits the 56px top bar strip. |
| `LEAN_MOTION_STORAGE_KEY` | `bones.motion` | One non-sensitive preference (`on` or `off`). |

Reused unchanged: `STAGE_WIDE_MIN_PX` (900, the beside/below switch), `STAGE_MAX_WIDTH_PX` (1280), `TEACHER_WIDE_FRACTION` (0.22), `AMBIENT_HUB_GHOSTS` (3), `AMBIENT_STAGE_GHOSTS` (2), `AMBIENT_GHOST_SPEED_PX_S` (18), `AMBIENT_MAX_SPEED_PX_S` (160), `AMBIENT_BOB_PERIOD_MS` (4000), `AMBIENT_FOG_PERIOD_MS` (60 000), `AMBIENT_KEEP_OUT_MARGIN_PX` (16), `AMBIENT_FRAME_MS` (33), `UNKNOWN_ROUTE_MESSAGE`, `ROUTE_ERROR_MESSAGE`, `AUTHOR_ROUTE_ID`.

Not added: the FPS governor, the bat, the reward and the spell book. They are not in the requirements.

## Components and interfaces

### Rect and layout (`stage/rect.ts`, `stage/leanLayout.ts`)

```ts
export interface Rect { readonly x: number; readonly y: number; readonly w: number; readonly h: number; }
export function intersects(a: Rect, b: Rect): boolean;       // open intervals: touching edges do not intersect
export function grow(r: Rect, by: number): Rect;
export function contains(outer: Rect, inner: Rect): boolean;

export interface LeanInput { readonly vw: number; readonly vh: number; readonly airOn: boolean; }
export interface LeanLayout {
  readonly wide: boolean;            // vw >= STAGE_WIDE_MIN_PX
  readonly bar: Rect;
  readonly work: Rect;               // the Work_Rect
  readonly teacher: Rect;            // Bones
  readonly bubble: Rect;
  readonly action: Rect;             // the Primary_Action row
  readonly camera: Rect | null;      // the Corner_Camera, null when air mode is off
  readonly tray: Rect;               // where the Tools_Tray opens (overlay, not in flow)
  readonly contentHeight: number;    // bottom edge of the lowest slot; never above vh
}
/** Pure. Total over vw, vh >= 320 x 480. Same input, same output. */
export function leanLayout(i: LeanInput): LeanLayout;
```

Algorithm. `P = LEAN_PAD_PX`, `B = LEAN_BAR_PX`, `A = LEAN_ACTION_ROW_PX`. The content column has width `cw = min(vw, STAGE_MAX_WIDTH_PX)` and left edge `x0 = (vw - cw) / 2`.

- **Bar:** `{x0, 0, cw, B}`. **Action:** `{x0, vh - A, cw, A}`. The slots between are the middle region `mid = vh - B - A`.
- **Wide (`vw >= 900`):** the teacher column has width `tw = round(cw * TEACHER_WIDE_FRACTION)` on the right. `work = {x0 + P, B + P, cw - tw - 3P, mid - 2P}`. The column is `{work.right + P, B + P, tw - P, mid - 2P}`. With `airOn`, `camera` is at the column bottom, width `min(0.25 * vw, 0.25 * vh * ASPECT, columnWidth, 0.3 * columnHeight * ASPECT)` and height `width / ASPECT`. The rest of the column above it (minus `P`) is split: Bones is a square of `min(colWidth, LEAN_TEACHER_MAX_PX, 0.4 * rest)` at the top, the bubble is the remainder. Without the camera, `rest` is the whole column.
- **Phone (`vw < 900`):** `work = {P, B + P, vw - 2P, mid - LEAN_TEACHER_ROW_PX - 3P}`. The teacher row sits below it: Bones is a square of `LEAN_PHONE_TEACHER_PX` at the left, the bubble fills the row to its right. With `airOn`, `camera` sits at the right end of the action row, width `min(0.25 * vw, 0.25 * vh * ASPECT, (A - 2*8) * ASPECT)`; the Primary_Action takes the rest of that row.
- **Tray:** wide, the teacher column rectangle (it may cover Bones, the bubble and the camera while open, never the work). Phone, the union of the teacher row and the action row (a bottom sheet). The tray is not in flow, so opening it never moves or resizes the Work_Area (Req 3.8).
- `contentHeight = max(bottom of every slot)`, which equals `vh` by construction.

CSS mirrors this: the frame is `display: grid; height: 100dvh; overflow: hidden`, with named areas and `minmax(0, 1fr)` tracks, so the work shrinks to fit (Req 3.6). The CSS and the function use the same constants; a stylesheet test checks the breakpoint and pads.

### Lean frame (`ui/components/leanFrame.ts`)

```ts
export interface LeanFrame {
  readonly root: HTMLElement;       // .bones-lean, one per screen
  readonly bar: HTMLElement;        // slot: top bar
  readonly work: HTMLElement;       // slot: the Work_Area, the centre
  readonly teacher: HTMLElement;    // slot: Bones
  readonly bubble: HTMLElement;     // slot: speech bubble (aria-live polite)
  readonly action: HTMLElement;     // slot: the one Primary_Action
  readonly camera: HTMLElement;     // slot: Corner_Camera, empty and hidden unless air mode is on
  readonly tray: ToolsTray;
  setWide(wide: boolean): void;     // data-wide, from a ResizeObserver or the resize listener
}
export function leanFrame(doc: Document, opts: { view: string }): LeanFrame;
```

DOM order is the tab order (Req 7.1): bar, work, bubble, action, tray toggle. The camera slot comes after the action. The frame replaces the use of `stage()` with `layout: 'panels'` on App screens only; Hub, explanation and author screens keep `stage()`. `lessonScreen` mounts the elements its builders already make into the slots: the board or runner canvas into `work`, the existing avatar into `teacher`, `speechBubble` into `bubble`, the current step's primary `button` into `action`, `cameraPreview` into `camera`. Retry, Undo, Redo, Clear, typing, language, Ask, captions log and per-finger settings move into the tray. Their handlers are unchanged (Req 3.7).

One Primary_Action: `lessonScreen` already knows the current step. The frame has a single `setPrimary(button)` that replaces the action slot's child, so there is never more than one.

### Tools tray (`ui/components/toolsTray.ts`)

```ts
export interface ToolsTray {
  readonly toggle: HTMLButtonElement;  // aria-expanded, aria-controls, icon change
  readonly panel: HTMLElement;         // role="region", hidden when collapsed
  add(id: string, el: HTMLElement, disabledReason?: string): void;  // unavailable tools stay, disabled, with text
  open(): void; close(): void; isOpen(): boolean;
}
```

Collapsed by default. Esc closes it and returns focus to the toggle. Keyboard shortcuts of the App keep working with the tray closed (they are bound on the frame root, not on the tray). The panel is `position: absolute` over the free region of Req 3.8, with internal scroll if its tools exceed its height (a documented exception to "no scroll": the page never scrolls). It does not take a backdrop and does not trap focus.

### Corner camera (`leanFrame.camera` slot)

The existing `cameraPreview` and `cameraPlaceholder` are mounted into the `camera` slot only while the `airSwitch` is on. Size comes from CSS variables set from `leanLayout().camera` (so the test and the page agree). The element is mirrored and dimmed by the existing preview styles. Zones, calibration and tracking messages stay in the status dock (Req 4.6), which sits in the bubble/action area, not over the work or the camera. Left and right anatomy is decided only by `convention.ts`; this spec touches no coordinate (Req 4.4). When the camera is off or denied, the slot is hidden and the existing text placeholder shows in the dock (Req 4.5).

### Hub (`shell/home.ts`, `ui/scene.ts`)

- `buildHomeModel` already keeps only apps with `manifest.hidden !== true`, orders them featured first then by `(order, id)`, and keeps the author card. Phantom Abacus is featured (`order 1`), Photo Run is `order 2`, so the order is correct with no manifest edit (Req 1.2).
- `renderHome` is simplified: scene behind, hero (Bones waving, product name "Ghost Tuition", tagline), the existing compact `appCard` doors, the `authorCard`, and the footer. The `hero` primary button, the per-card "Practise without the camera" button and the "Apps that could not be loaded" panel are removed from the Hub. Load errors go to `diagnostic` and appear only when `import.meta.env.DEV` is true, in a small `<details>` at the bottom (Req 1.8). The camera-free path is offered by the `airSwitch` inside the App screen, as theme.md says.
- `sceneSvg(doc)`: one inline SVG, moon, two hill silhouettes and two fog bands, all from tokens, `aria-hidden="true"`, `preserveAspectRatio="xMidYMax slice"`, absolutely positioned behind content. Fog drifts by CSS transform under `html[data-motion="on"]` only, period `AMBIENT_FOG_PERIOD_MS`. No graveyard, no bat, no stars layer (not asked for).
- Footer: `FOOTER_LINE = "Ghost Tuition is a practice companion, not a replacement for teachers."` exported from `home.ts` and used once. `PRACTICE_NOTICE` is set to the same string, so the hero notice and the footer are one line, shown once in the footer (Req 1.6).
- Text sits on `--bg-panel` surfaces. Doors are one focusable element each with an accessible name (Req 7.4).

### Router wiring (`shell/shell.ts`)

`createShell` calls `startHashRouter(window, knownIds, views)` where `knownIds` is the registry's route ids (`knownRouteIds()`), and the views call the existing functions:

| View | Calls |
|---|---|
| `hub(unknown, error)` | `showHome()` plus the status line for `UNKNOWN_ROUTE_MESSAGE` or the error |
| `app(id)` | `selectApp(id, camera)` where `camera = !cameraless` for an App with landmarkers and `false` otherwise (the existing explanation screen still comes before any permission request, so a direct load never opens the camera) |
| `author()` | `showAuthor()` |
| `styleguide()` | the existing styleguide |

Each view returns its teardown, which is the existing screen cleanup (stop session, tracker, voice; release camera; remove listeners and the ambient layer). Doors and the author card navigate with `location.hash = routeHash(...)`, so Back works with the browser history (Req 2.3). The back control in the top bar sets `#/`. `startRouter` in `route.ts` stays for its current tests. `document.title` comes from `routeTitle`.

### Ambient layer (`ambient/*`)

**Motion** (`ambient/motion.ts`), pure plus a tiny store:

```ts
export type MotionState = 'on' | 'off';
/** Off whenever the OS asks for reduced motion, or the learner turned motion off. */
export function resolveMotion(reducedMotion: boolean, userOn: boolean): MotionState;
export interface MotionStore {
  get(): MotionState; subscribe(fn: (s: MotionState) => void): () => void;
  setUser(on: boolean): void; setReduced(r: boolean): void;
  userOn(): boolean; canTurnOn(): boolean;       // canTurnOn() is false under reduced motion
}
export function createMotionStore(host: { reduced: boolean; storage?: StorageLike }): MotionStore;
```

`reducedMotion` comes from the existing `watchMotion`. The store sets `<html data-motion="on|off">` and calls the existing `applyMotion` so Bones and the Ghost obey it too. The choice is saved under `LEAN_MOTION_STORAGE_KEY`; a storage error is ignored. The toggle is a `BarControl` with id `motion`, `aria-pressed`, icon change and the text "Motion on" / "Motion off". Under reduced motion it shows "Motion is off because your device asks for less motion" and cannot turn motion on (Req 5.6).

**Sprites** (`ambient/sprites.ts`), pure and seeded:

```ts
export interface Ghost { readonly id: number; readonly x: number; readonly y: number; readonly vx: number; readonly vy: number; readonly size: number; readonly phase: number; readonly visible: boolean; }
/** The rectangle used for checks: the sprite plus its bob on both sides (AMBIENT_BOB_PX). */
export function ghostRect(g: Ghost): Rect;
/** Up to `count` positions that are inside `bounds` and outside every grown keep-out rectangle; fewer when no room. */
export function staticSpots(count: number, bounds: Rect, keepOut: readonly Rect[], size: number): readonly Rect[];
/** Moves each ghost by its velocity for dt ms. A move that would touch a grown keep-out rectangle or leave the bounds is undone and the velocity reflected on that axis. A ghost that is inside a keep-out rectangle (after a resize or a tray opening) is moved to the nearest staticSpot or hidden. */
export function stepGhosts(gs: readonly Ghost[], dtMs: number, bounds: Rect, keepOut: readonly Rect[]): readonly Ghost[];
export function initGhosts(count: number, seed: number, bounds: Rect, keepOut: readonly Rect[]): readonly Ghost[];
```

`dt` is clamped to `AMBIENT_FRAME_MS * 4` so a long frame cannot jump a ghost across the keep-out rectangle. Speed is `AMBIENT_GHOST_SPEED_PX_S`. A ghost that cannot be placed is `visible: false` (fewer sprites, never overlap; Req 5.4). Count is `min(AMBIENT_HUB_GHOSTS | AMBIENT_STAGE_GHOSTS, AMBIENT_GHOST_MAX)`.

**Layer** (`ambient/layer.ts`):

```ts
export interface AmbientLayer {
  readonly element: HTMLElement;                       // aria-hidden, pointer-events none
  setKeepOut(rects: readonly Rect[]): void;            // work, teacher, bubble, camera, open tray, open dialog; the layer grows each by AMBIENT_KEEP_OUT_MARGIN_PX
  setBounds(b: Rect): void;
  destroy(): void;
}
export function ambientLayer(doc: Document, win: WindowLike, motion: MotionStore, count: number): AmbientLayer;
```

Ghosts are inline SVG from the existing `ghostSvg`, moved with `transform: translate3d`; the layer reads no layout in the loop (rectangles are passed in). It is `position: fixed; inset: 0; z-index: 0`, and the screen content is above it with transparent gaps, so ghosts are seen only in free space and never hide a control (controls are opaque). The loop is `requestAnimationFrame` limited to `AMBIENT_FRAME_MS`. It runs only while motion is `on` and the tab is visible; on `visibilitychange` to hidden it cancels the frame, and on visible it resumes only if motion is `on` (Req 5.7). When motion is `off` it places the ghosts once at `staticSpots` and runs no loop; the stylesheet gives them no animation (Req 5.5). The keep-out list is rebuilt from `leanLayout()` on resize and when the tray or a dialog opens or closes. On a phone the free space is small, so fewer ghosts show; that is allowed.

### How it uses the skeleton API

All of this is inside `/skeleton`. Apps change nothing. Phantom Abacus and Photo Run keep `lesson.json`, checker, theme and registration, and reach the screen through the same registration they use today (`board`, `playfield` and `stage/art` hooks). The new slots are filled by the shell. No App imports a new module, and `skeleton/index.ts` exports nothing new (the public API test still lists the same exports). The `topbar` ids `motion` and `tools` are generic.

### Styleguide (`shell/styleguide.ts`)

New sections (added to `STYLEGUIDE_SECTIONS`): "Hub scene and doors" (the scene, two door cards and the author card, with a sample footer), "Lean screen" (a `leanFrame` at 1280x720 and at 390x844 with placeholder work, Bones, bubble, one primary action, and the tray closed and open), "Corner camera" (the slot with a placeholder image, no camera), "Ghosts" (the layer in a bordered sample box, once with motion and once static). All built with fixed sample data and no network, camera or voice. No App name appears in the code.

## Correctness properties

Each property is one test or one test file. fast-check is used where the input space is real (tech.md). Tests are `*.test.ts` beside the module; DOM tests use `// @vitest-environment jsdom`. Rectangle checks use an independent plain intersection function written in the test, not `intersects` from the module.

| ID | Property | Test | Requirement |
|---|---|---|---|
| P1 | **Route tests.** Driving `startHashRouter` with a fake host over `#/`, `#/abacus`, `#/run`, `#/author` builds exactly one screen each and tears down the previous one first; a Back step (hash returns to `#/`) shows the Hub; an unknown or reserved hash shows the Hub with `UNKNOWN_ROUTE_MESSAGE`; the title starts with "Ghost Tuition". The id of the Photo Run route is `run`. | `shell/leanRoutes.test.ts` | 2.1 to 2.5, 9.1 |
| P2 | **Hub doors.** With the real registry: the doors are Phantom Abacus then Photo Run then "Make your own lesson"; Bones Sign, Ghost Writer and Air Braille have no door; each door is one focusable link or button with an accessible name; the footer line appears exactly once; no camera control, `video` or load error is on the Hub. | `shell/leanHub.test.ts` | 1.1 to 1.3, 1.6, 1.8, 7.4, 9.2 |
| P3 | **Doors follow the manifests.** For random sets of manifests (`hidden`, `featured`, `order`), the doors are exactly the non-hidden apps, featured first then by `(order, id)`; a hidden app never has a door and its direct route still resolves. | `shell/leanHub.test.ts` (fast-check) | 1.2, 1.4, 1.9 |
| P4 | **Experimental apps stay in the repo.** Every real `apps/*/lesson.json` loads through `discoverRegistry` with no failures; `apps/sign/lesson.json` has `hidden: true`; the Bones Sign README's first lines say "experimental". | `tests/leanManifest.test.ts` | 1.3, 1.5, 9.6 |
| P5 | **Scene.** `sceneSvg` is inline SVG, `aria-hidden`, contains a moon, hills and fog, and every fill and stroke is a token variable (no literal colour). | `ui/scene.test.ts` | 1.7 |
| P6 | **Layout fits.** For both canonical viewports (1280x720 and 390x844), with air off and on: every slot rectangle lies inside the viewport, `contentHeight <= vh`, the work rectangle is the largest slot, and the work rectangle is fully inside. The bubble height is at least `LEAN_BUBBLE_MIN_PX` on the wide viewport. | `stage/leanLayout.test.ts` | 3.1 to 3.3, 9.3 |
| P7 | **Layout is total and disjoint.** For random `vw` in 320 to 1920, `vh` in 480 to 1080 and either `airOn`: all slots have positive size, none intersects the work rectangle or another slot (except the tray, which may cover the teacher column but never the work), the work sides are at least `LEAN_WORK_MIN_PX`, `wide` equals `vw >= STAGE_WIDE_MIN_PX`, the teacher and bubble are right of the work at 900 and up and below it under 900, and the function is deterministic. | `stage/leanLayout.test.ts` (fast-check) | 3.4, 3.5, 3.9, 3.10, 9.3 |
| P8 | **Corner camera.** For random viewports with `airOn`: the camera exists, its width is at most 25% of `vw`, its height at most 25% of `vh`, it does not intersect the work, and it is `null` when air is off. | `stage/leanLayout.test.ts` (fast-check) | 4.1 to 4.3, 9.3 |
| P9 | **Tray does not move the work.** The tray rectangle never intersects the work rectangle (all viewports in P7); in jsdom, opening and closing the tray leaves the work slot's style and position attributes unchanged; Esc closes it and focus returns to the toggle; the toggle has `aria-expanded` and `aria-controls`; an unavailable tool stays in the tray, disabled, with a reason. | `ui/toolsTray.test.ts`, `stage/leanLayout.test.ts` | 3.7, 3.8 |
| P10 | **Frame and styles.** `leanFrame` has the slots in tab order (bar, work, bubble, action, tray toggle); the bubble is `aria-live="polite"`; `setPrimary` leaves exactly one primary button in the action slot; `lean.css` has `100dvh`, `overflow: hidden` on `.bones-lean`, a `:focus-visible` rule, no literal colours, and its breakpoint equals `STAGE_WIDE_MIN_PX`. Button heights are at least 56px (primary) and 44px (others) in the stylesheet. | `ui/leanFrame.test.ts`, `ui/lean.css.test.ts` | 3.6, 3.7, 7.1 to 7.3, 7.5 |
| P11 | **Motion resolves safely.** `resolveMotion` is `off` whenever `reducedMotion` is true, whatever the user setting (all four input combinations and random event sequences on the store); `canTurnOn()` is false under reduced motion; a storage error does not throw; `html[data-motion]` follows the state. | `ambient/motion.test.ts` (fast-check) | 5.6, 9.4 |
| P12 | **Reduced motion is static.** With reduced motion (or the toggle off) the layer schedules no `requestAnimationFrame`, every ghost is at a `staticSpot` with no `transform` change over time, the stylesheet applies no `animation` or `transition` to `.bones-ambient *` or to the fog outside the `html[data-motion="on"]` selector, and the toggle cannot turn motion on. | `ambient/layer.test.ts`, `ui/lean.css.test.ts` | 5.5, 5.6, 9.4 |
| P13 | **No ghost overlaps the work.** For random viewports (320x480 to 1920x1080), with air on and off, tray open and closed, and random seeds and `dt` sequences (including very large ones): at every step and at the start, each visible ghost's `ghostRect` (with bob) intersects none of the work, teacher, bubble, camera, open tray or dialog rectangles grown by `AMBIENT_KEEP_OUT_MARGIN_PX`, and lies inside the viewport; also right after the keep-out list changes. | `ambient/sprites.test.ts` (fast-check) | 5.3, 5.4, 9.5 |
| P14 | **Ghost count and speed.** The visible ghost count is at most `AMBIENT_GHOST_MAX` (4), at most the Hub or stage count, and 0 only when no spot is free; no ghost speed exceeds `AMBIENT_MAX_SPEED_PX_S`; the layer has no bat; no animation period in `lean.css` is under 3 s. | `ambient/sprites.test.ts`, `ui/lean.css.test.ts` | 5.1, 5.8, 9.5 |
| P15 | **Layer is decorative and pauses.** The layer has `aria-hidden="true"`, `pointer-events: none`, no focusable descendant; on `visibilitychange` to hidden the frame request is cancelled, and on visible it resumes only if motion is `on`. | `ambient/layer.test.ts` | 5.2, 5.7 |
| P16 | **Boundary and scope.** No file under `skeleton/` imports from `apps/`; the name-scan tests (no App names in `/skeleton`) pass on the new directories; no Checker, gate or lesson file is changed; no file contains a credential pattern; `skeleton/index.ts` exports are unchanged. | `skeleton/publicApi.test.ts`, existing name-scan tests (extended to `ambient/`, `stage/leanLayout.ts`, `ui/scene.ts`) | 6.2 to 6.4 |
| P17 | **Hub and Intro copy.** The Bones Sign README keeps "practice companion, not a replacement for Deaf teachers". The styleguide renders the four new sections without a camera, voice or network and has no App names. | `shell/styleguide.test.ts`, `tests/final-checks.test.ts` | 1.5, 8.1, 8.2 |
| P18 | **Nothing existing breaks.** The full existing suite and `tsc --noEmit` pass. The only edits to existing tests are the Hub-door expectations and the footer wording (see Decision 4). | whole suite | 6.5, 9.7 |

### Findings of the first browser test (2 Dec)

Four additions, all inside the pieces above. They add no new module except one constant.

1. **Controls follow the declared inputs.** The lesson screen builds the pen, Done, typed-answer, Submit, language and hold-to-talk controls only for the inputs in the manifest `inputs` (`air` or `touch`, `typed`, `voice`). The existing builders stay; the screen simply does not call them for an undeclared input. Controls that do apply go into the tray (`ToolsTray.add`), except the one Primary_Action. `/skeleton` still names no App.
2. **Feedback beside the board.** The result feedback, the speech bubble and the "ask Bones" control live in the teacher column on wide screens and directly under the work on a phone. `leanLayout` gets one more output, `feedback`, a rectangle inside the bubble slot (the top of the bubble holds the feedback line and the bottom holds the ask control), so the test can check the three are inside the viewport and clear of the work. The wide bubble keeps at least `LEAN_BUBBLE_MIN_PX`; at 1280x720 there is room (bubble 384 px high without the camera, 210 px with it).
3. **Bead gap.** `BOARD_BEAM_GAP` is a new constant in the board layout. The upper section's bead sits at least that far above the beam and the lower section's beads at least that far below it, in every state, so beads never touch at the beam. The board render and hit-testing read the same layout numbers, so the gap does not move any hit area wrongly. Starting value: one third of a bead height, so the beam reads clearly at the smallest board size.
4. **Hub copy.** `brand.ts` (host copy, outside `/skeleton`) changes `HOME_SUBLINE` to "Abacus and Photo Run, taught by Bones, for anyone your hands can learn." The Hub test scans the Hub's text and attributes for every hidden App's title and id, taken from the real manifests.

## Error handling

- **Unknown or reserved route:** the Hub with `UNKNOWN_ROUTE_MESSAGE`. No exception.
- **A view throws while building:** the router (already built) tears down, reports through `diagnostic`, and shows the Hub with `ROUTE_ERROR_MESSAGE`.
- **App failed to load:** it is not a known id, so its route is the unknown route. Its errors go to `diagnostic` and to the dev-only list, never to the production Hub.
- **Camera missing, denied or lost:** unchanged. The Corner_Camera slot stays hidden and the text placeholder shows in the status dock. Nothing counts while tracking is lost (correctness.md); this spec adds no judging.
- **`ResizeObserver` missing (jsdom, old browsers):** the frame uses a `resize` listener and `window.innerWidth/innerHeight`. If neither exists, `leanLayout` is called once with 1280x720 and the CSS grid still lays the screen out.
- **No free space for a ghost:** that ghost is hidden. The invariant (never on the work) wins over the count.
- **Keep-out rectangles change (resize, tray, dialog):** ghosts inside a new keep-out rectangle are moved to the nearest free spot or hidden in the same update, before the next paint.
- **`localStorage` unavailable or full:** the motion choice stays in memory. No error shown.
- **A long frame or a hidden tab:** `dt` is clamped, so a ghost cannot jump over a keep-out rectangle; the loop is cancelled while hidden.
- **Prompt text too long for the bubble:** the bubble scrolls inside itself (`overflow-y: auto`); the page never scrolls.
- **Tray holds more tools than fit:** the tray scrolls inside itself; the Work_Area never moves.
- **Very small viewport (under 320x480):** outside the tested range. `leanLayout` still returns rectangles clamped to positive sizes, and the work area may be smaller than `LEAN_WORK_MIN_PX`.
- **Fonts fail to load:** the existing fallbacks apply.

## Testing strategy

- **Pure (Vitest + fast-check, at least 100 runs):** `leanLayout`, `rect`, `resolveMotion`, `staticSpots`, `stepGhosts`, `initGhosts`. Generators: viewports in 320x480 to 1920x1080, random seeds, `dt` sequences with a mix of small, normal and huge values, keep-out lists of 0 to 6 extra rectangles (the layout rectangles are always present).
- **Independent references:** the overlap tests use a plain interval-intersection function written in the test file. The layout test recomputes the wide/narrow rule from `STAGE_WIDE_MIN_PX` instead of reading `wide`. The route test compares against `parseRoute` of the last hash.
- **The two canonical viewports** (1280x720, 390x844) are named constants in the test, with a comment why they were chosen (a common laptop and a common phone), and the property tests cover the whole range around them.
- **jsdom:** `renderHome` (doors, footer, no load error), `leanFrame`, `toolsTray`, `ambientLayer` (fake `requestAnimationFrame`, `matchMedia`, `visibilityState`, `localStorage`), the styleguide sections. Small fakes go in the existing test helpers; no new dependency.
- **Stylesheet tests:** `lean.css` parsed as text, as `components.css.test.ts` does: no literal colours, loop periods of 3 s or more, the motion gates, `100dvh`, `overflow: hidden`, `:focus-visible`, breakpoint equals the constant.
- **Existing tests:** unchanged except the Hub-door expectations and the footer wording (Decision 4). `npm test` and `tsc --noEmit` run at the end.
- **Honest limits (needs human):** real browser scroll at 1280x720 and 390x844 (jsdom has no layout, so the pure layout function stands in for it); how the scene and ghosts look and feel; the ghost motion cost on a low-end phone with the camera on; screen-reader reading of the Hub and screen; the mirrored camera with a real hand.
- **No AWS calls, no deployment, no secrets** in any test or file.

## Decisions made without the user

1. **Pure layout function as the layout contract.** The repo has no browser test runner and adding one is new scope, so "no scroll" and "fits in the viewport" are asserted on `leanLayout`, with the CSS written to the same constants and checked by stylesheet tests. A real browser check stays **(needs human)**.
2. **Ghosts sit behind the UI.** The ambient layer is below the content, which has transparent gaps and opaque controls. So the top bar and action row are not keep-out rectangles, and a ghost can pass behind a control but never hide it. Keep-outs are the work, Bones, bubble, camera, open tray and open dialog. This leaves little room on a phone, so fewer ghosts show there (allowed by Req 5.4).
3. **Phone Corner_Camera lives in the action row, wide Corner_Camera lives at the bottom of the teacher column.** It is the only place on each layout where a 25%-bounded window fits without touching the work or squeezing the bubble.
4. **Footer wording changes to match Req 1.6.** The current `PRACTICE_NOTICE` says "…for human teachers." Req 1.6 and theme.md say "…for teachers." I change the constant and the two existing assertions that match the old words (`shell.test.ts`, `home.test.ts`). This is a small exception to Req 6.5, forced by the exact text in Req 1.6. The README check in `final-checks.test.ts` reads the README and is unaffected.
5. **Hub simplifications.** The hero action button, the per-card "Practise without the camera" button and the failures panel leave the Hub. The camera-free switch lives in the App screen (theme.md), and failures show only in development.
6. **Opening a route does not request the camera.** `app(id)` calls the existing `selectApp`, whose explanation screen comes before any permission request, so a direct load of `#/abacus` or `#/run` asks for nothing.
7. **Tray is an overlay with its own scroll; the page never scrolls.** On a wide screen it covers the teacher column, on a phone it is a bottom sheet over the teacher and action rows. It never covers the work. Req 3.1 is about the page, so the tray's internal scroll is not a breach.
8. **Bubble overflow scrolls inside the bubble** rather than shrinking below the 20px minimum font (theme.md).
9. **No FPS governor, bat or stars.** Not in the requirements. Ghosts stop when motion is off or the tab is hidden; a low frame rate is not detected. If it matters on a real phone the governor from immersive-ui can be added later.
10. **Motion store is small.** One `data-motion` attribute and one `localStorage` key, with the existing `watchMotion` and `applyMotion` reused.
11. **Constants are named and local to the layout.** New values start as listed above and are tuned only if a test or a human check shows a problem.
12. **Photo Run needs no manifest edit.** It already has `order: 2` and no `hidden`, so it is the second door, and its route is `run`.
13. **Sizes are guesses to confirm.** The 56, 72, 136 and 0.3 / 0.4 fractions are chosen to pass the two canonical viewports with room to spare, and may move after a look in a real browser **(needs human)**.
14. **Task plan (next step).** About 10 small tasks: constants and rect; `leanLayout` with tests; motion store; sprites and keep-out with tests; ambient layer; scene, frame and tray components with CSS; Hub and footer; router wiring; lesson mount into slots; styleguide, Bones Sign README line and the final check. This keeps the plan within 12 top-level tasks (Req 10.1).
15. **Controls by declared input (task 8).** The Skeleton hides a control whose input the App does not declare, instead of adding an App flag. The tray holds the ones that apply.
16. **`BOARD_BEAM_GAP` start value (task 8).** One third of a bead height, a guess to confirm by eye in a real browser **(needs human)**.
17. **Hub sentence is host copy (task 9).** It sits in `brand.ts` with the other product copy, so `/skeleton` still names no App.

