# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design changes how two screens look: the Phantom Abacus screen and the Home screen. It does not change how anything is judged. The abacus engine, the checkers, the gate, the tracker and the voice relay are untouched.

The look has one cause. The screens were assembled from panels, cards and rows of controls. The fix is a short rule set (the Look bar, Requirement 1) and two screens built to it: one work object that fills the screen, one speech bubble, one primary button, and everything else behind one tools button or the info sheet.

Design goals, in priority order:

1. **The screen matches the brief at 1280x720.** Every number in Requirements 2 and 3 is a named constant, and a pure layout function proves the rectangles fit. A real-browser look is still required before a look task is done (see Testing strategy).
2. **Correctness is untouched.** Sparks, banners, shakes, nods and the demonstration hand are drawn from structured events (`correct`, `mistake` with `bodyPart`, `uncertain`) that the judges already produce. Nothing drawn is read by judging code. Uncertain frames and tracking loss draw no mistake (correctness.md).
3. **Generic in `/skeleton`.** The board look, bead shape, banner, sparks, door art and word counter know no app. The abacus app supplies its lesson data and nothing else. Door art is chosen by a generic manifest field, not by app id (skeleton-boundary.md).
4. **Small.** Reuse `leanFrame`, `toolsTray`, `topBar`, the board layout, the demo player, the ambient layer, the sound output and the Info sheet. New modules are listed below and are few.
5. **Accessible.** Every touch response has a visible part that does not depend on sound or motion. Icon buttons have names. Reduced motion changes state at once.

Steering followed: theme.md (tokens, no literal colours, Look bar), accessibility.md, correctness.md (named constants with a rationale; tracking loss never a mistake), skeleton-boundary.md, tech.md (2D canvas, pure judging, no secrets), product.md (Phantom Abacus and Photo Run only on the Hub).

Out of scope: Photo Run's game canvas (it keeps its brief in `photo-run-polish`), the other apps' layouts, any judging code, any AWS resource.

## Architecture

### Module layout

New (all under `/skeleton`, no app names):

```
skeleton/
  board/
    look.ts            # lookGeometry(rect, columns): every pixel rectangle of the soroban (pure)
    lozenge.ts         # lozengePath(w, h): the flattened-hexagon bead outline (pure)
    shade.ts           # shade(rgb, factor), restBrightness: the dimmer shade of a colour (pure)
    draw.ts            # drawBoard(ctx, geometry, state, fx): frame, board, rods, beam, beads (canvas 2D)
    slide.ts           # beadSlide(from, to, t): eased position over LOOK_BEAD_SLIDE_MS (pure)
  ui/
    components/
      valueReadout.ts  # the one large number above the board (reads BoardState)
      popBanner.ts     # 'Correct!' banner for LOOK_BANNER_MS, with sparks
      bubbleLines.ts   # two-line clamp for the bubble (CSS class + title)
      doorArt.ts       # small live preview art for a door: 'board' and 'road' (inline SVG)
    look.css           # board stage layout, door, banner, shake, nod, tilt, reduced-motion rules
  fx/
    sparks.ts          # sparkPositions(seed, rect): a few spark offsets (pure, seeded)
  demo/
    handOverlay.ts     # translucent hand drawn at a CounterRef position, driven by the demo player
  a11y/
    wordCount.ts       # visibleWords(root, exclude): counts words a screen shows at rest (pure over a DOM)
  stage/
    lookLayout.ts      # lookLayout(vw, vh): every rectangle of the abacus screen (pure)
```

Changed (small edits only):

```
skeleton/constants.ts                 + LOOK_* constants below
skeleton/ui/tokens.css                + wood, brass, pumpkin tokens (decorative, not text)
skeleton/ui/components/topbar.ts      BarControlId adds 'sound' | 'info'
skeleton/ui/characters/bones.ts       + nod and tilt pose classes (decorative)
skeleton/sound/cues.ts                + cue 'click' (a soft wooden tick), generic
skeleton/manifest/*                   + optional field "doorArt": "board" | "road" (generic)
skeleton/shell/home.ts                two doors, scene, title, one line, Bones, About link
skeleton/shell/lessonScreen.ts        board apps mount into lookLayout slots (move, not rewrite)
skeleton/shell/styleguide.ts          + the new look sections
skeleton/board/render.ts              delegates drawing to draw.ts; hit-testing keeps the same counter model
apps/abacus/lesson.json               + "doorArt": "board", rod labels "100s", "10s", "1s"
apps/run/lesson.json                  + "doorArt": "road"
apps/abacus/theme.css                 only --accent-warm and decoration (theme.md)
.kiro/steering/theme.md               + 'Look bar' section (task 1, Requirement 1)
```

Dependency direction is unchanged: `apps/*` → `skeleton/index.ts`; `skeleton` imports nothing from `apps/*`. Any new type an app needs is exported through `skeleton/index.ts` (for example the manifest field), never through a deep import.

### Runtime data flow

```
touch / key / air commit ─► App Interpreter (unchanged) ─► BoardState (committed JSON)
                                                │
                           ┌────────────────────┼───────────────────────────┐
                           ▼                    ▼                           ▼
                 drawBoard (frame, beads)   valueReadout (sum of        click cue + visible
                 beadSlide 150 ms           column values)              response (< 100 ms)

Check ─► App Checker (unchanged) ─► Check_Result { correct | mistake{bodyPart} | uncertain }
            correct   ─► beads glow mint, popBanner 1.2 s, sparks, Bones nods
            mistake   ─► mistakeColumnFor(bodyPart) ─► rod shakes once, outline + label, Bones tilts
            uncertain ─► bubble text only; nothing drawn as wrong, nothing committed

Show me ─► demo player (unchanged steps) ─► handOverlay moves each bead on the same board
        ─► caption (method name) in the bubble ─► board resets ─► bubble: 'Your turn'
```

The demonstration is a separate draw layer above the board canvas. It never writes `BoardState`, so the checker cannot see it (theme.md, "Demo overlays ... are never read by judging code").

## Named constants

Added to `skeleton/constants.ts`, each with a comment on how it was chosen (correctness.md). Starting values are the brief's; the rest are guesses to confirm by eye in a real browser **(needs human)**.

| Constant | Start value | Rationale |
|---|---|---|
| `LOOK_BAR_PX` | `LEAN_BAR_PX` (56) | Brief: top bar 56 px. Reuses the existing constant; a test checks the two agree. |
| `LOOK_BAR_ICON_PX` | 44 | Hit area (accessibility). Leaves 6 px above and below in the bar. |
| `LOOK_BOARD_WIDTH_FRACTION` | 0.6 | Brief: about 60% of the width. |
| `LOOK_BOARD_HEIGHT_FRACTION` | 0.7 | Brief: about 70% of the height. At 720 that is 504 px. |
| `LOOK_REF_FRAME_H_PX` | 504 | The frame height at 1280x720. All pixel sizes below scale by `frameH / 504`. |
| `LOOK_FRAME_THICK_PX` | 14 | Brief: wooden frame 14 px thick. |
| `LOOK_FRAME_RADIUS_PX` | 18 | Brief: corners 18 px. |
| `LOOK_BEAM_THICK_PX` | 14 | Brief: a thick bone-white bar. Same as the frame so the board reads as one made thing. |
| `LOOK_BEAM_DOT_PX` | 8 | Brief: a small dot on the ones rod. Small enough to be a mark, large enough to see at 1280 wide. |
| `LOOK_ROD_PX` | 3 | Brief: thin brass lines. |
| `LOOK_BEAD_W_PX` | 64 | Brief: about 64 by 40 px. |
| `LOOK_BEAD_H_PX` | 40 | Brief. |
| `LOOK_BEAD_BEAM_GAP_PX` | 6 | Brief: always a clear 6 px gap between beads and the beam, at the reference size. Replaces `BOARD_BEAM_GAP` for the look board; the old constant stays for any other board user. |
| `LOOK_REST_BRIGHTNESS` | 0.55 | Brief: a resting bead is the same colour at about 55% brightness. Applied to RGB by `shade`, so the hue is kept and the bead is never grey. |
| `LOOK_BEAD_SLIDE_MS` | 150 | Brief: a bead slides in 150 ms. The existing `BOARD_MOVE_MS` (600) stays for demonstration pacing. |
| `LOOK_RESPONSE_MS` | 100 | Look bar: a touch gets a visible and audible response within 100 ms. The visible part is set in the same event handler, so it is under one frame. |
| `LOOK_BANNER_MS` | 1200 | Brief: the banner pops for 1.2 s. |
| `LOOK_SPARK_COUNT` | 6 | Brief: "a few sparks". Six is visible but cheap. |
| `LOOK_SHAKE_MS` | 400 | Brief: shake once. Long enough to read, short enough to be a single beat. Under 3 flashes per second (theme.md). |
| `LOOK_TEACHER_PX` | 220 | Brief: Bones about 220 px tall. |
| `LOOK_HOME_TEACHER_PX` | 260 | Brief: Bones about 260 px tall on the Home screen. |
| `LOOK_BUBBLE_FONT_PX` | 22 | Brief: at most two lines at 22 px. |
| `LOOK_BUBBLE_LINES` | 2 | Brief. |
| `LOOK_CHECK_PX` | 64 | Brief: Check, 64 px tall. Above the 56 px primary minimum. |
| `LOOK_ACTION_ROW_PX` | 88 | The Check button (64) plus 12 px above and below. |
| `LOOK_READOUT_STRIP_PX` | 40 | Height of the strip above the frame that holds the value. |
| `LOOK_LABEL_STRIP_PX` | 24 | Height of the strip under the frame that holds the rod labels (16 px text plus padding). |
| `LOOK_WORD_LIMIT` | 25 | Look bar: at most 25 words outside the bubble at rest. |
| `LOOK_DOOR_W_PX` / `LOOK_DOOR_H_PX` | 360 / 300 | Brief: each door about 360 by 300 px. |
| `LOOK_DOOR_GAP_PX` | 48 | Two doors plus gap are 768 px, which fits under 1280 with room for the scene. |
| `LOOK_HOME_GHOSTS` | 3 | Brief: two or three ghosts. Equals `AMBIENT_HUB_GHOSTS`; a test checks it stays in 2 to 3. |
| `LOOK_PHONE_W_PX` / `LOOK_PHONE_H_PX` | 360 / 640 | The phone viewport used by tests (requirements, Decisions). |

New CSS tokens (`tokens.css`, `--bones-` prefix): `--wood-light`, `--wood-dark`, `--board-dark`, `--brass`, `--pumpkin`, `--bead-hi` (highlight). They are decorative fills. No text uses them, so the contrast table is unchanged; one added test checks that a resting bead (the amber at `LOOK_REST_BRIGHTNESS`) stays at least 3:1 against `--board-dark` (non-text contrast). Bead colours come from the tokens `--accent-warm` and `--pumpkin`; an app may override only `--accent-warm` (theme.md).

## Components and interfaces

### Layout (`stage/lookLayout.ts`)

```ts
interface Rect { x: number; y: number; w: number; h: number }          // reuses stage/rect.ts
interface LookLayout {
  bar: Rect; readout: Rect; frame: Rect; labels: Rect;
  teacher: Rect; bubble: Rect; action: Rect;
  scrolls: boolean;                                                    // always false when all rects fit
}
function lookLayout(vw: number, vh: number): LookLayout                // pure, total, positive sizes
```

At 1280x720: `bar` is 56 high. `action` is 88 high at the bottom. The middle is 576 high. `frame` is 768 x 504 (60% by 70%), with `readout` (40) above and `labels` (24) below: 40 + 504 + 24 = 568, which leaves 8 px spare. `frame` is left of centre with `LEAN_PAD_PX * 3` margin; `teacher` (220 tall) and `bubble` sit in the column to its right. `readout` is above the frame and right-aligned to it.

On the phone (360x640) the frame takes the full width less padding and 55% of the height (the Look bar floor), Bones shrinks to the corner (`LEAN_PHONE_TEACHER_PX`) with the bubble beside it, and the action row stays 88 high. The fractions are clamped so that every rectangle is inside the viewport and none overlaps the frame, so nothing scrolls.

### Board geometry (`board/look.ts`)

```ts
interface LookGeometry {
  outer: Rect;                    // the wooden frame, LOOK_FRAME_THICK_PX thick, radius LOOK_FRAME_RADIUS_PX
  inner: Rect;                    // the darker board
  beam: Rect;                     // thick bone-white bar
  beamDot: { x: number; y: number; r: number };   // on the ones rod
  rods: readonly { x: number; x1: number; y0: number; y1: number }[];  // column 0 is rightmost
  beads: readonly BeadRect[];     // { column, kind, index, rect, active }
}
function lookGeometry(frame: Rect, board: BoardState): LookGeometry
```

- `scale = frame.h / LOOK_REF_FRAME_H_PX`. Every pixel constant is multiplied by `scale`, so the screen at 1280x720 uses the brief's numbers exactly.
- An **active** bead (touching the beam) sits exactly `LOOK_BEAD_BEAM_GAP_PX * scale` from the beam edge: the upper bead below-gap above the beam, lower beads below it. This is the same rule as `counterShift` today, in pixels. A **resting** bead sits at the far end of its rod.
- Column order follows the one convention (tech.md): column 0 (ones) is the learner's right. `lookGeometry` uses `convention.ts` helpers through the existing `columnCenterX`. No new `x` flip is written.
- Hit-testing keeps using `counterAt` on the counter model, so touch behaviour is unchanged. Only the drawn size changes; the hit area is at least the drawn bead (64 x 40) and at least 44 px tall on a phone (the hit rectangle grows to 44 and never overlaps its neighbour because the bead pitch is at least 44).

### Drawing (`board/draw.ts`, `board/lozenge.ts`, `board/shade.ts`)

- Frame: rounded rectangle, linear gradient `--wood-light` to `--wood-dark`, 14 px thick, a soft inner shadow (one `shadowBlur` of at most 12, theme.md), then the darker `--board-dark` inside.
- Rods: `LOOK_ROD_PX` lines in `--brass`.
- Beam: `--bone` bar, with a dot of `--bone` darkened 15% on the ones rod. It is drawn as a shape, so it is a mark and not a colour-only signal.
- Beads: `lozengePath(64, 40)` is a flattened hexagon (points at left and right middle, four corner points at about 28% and 72% of the width on the top and bottom edges). Fill is a vertical gradient `--accent-warm` to `--pumpkin`, plus a small light highlight ellipse on the upper half. An active bead is full brightness with one `shadowBlur` glow (at most 12). A resting bead is `shade(fill, LOOK_REST_BRIGHTNESS)` with no glow. `shade` multiplies each RGB channel, so the hue stays and the bead is never grey.
- **Correct** state: the beads' glow colour changes to `--accent-learner` (mint) together with the check banner text, so colour is never the only signal.
- **Mistake** state: the wrong rod gets a `--danger` outline and the text label from `BOARD_MISTAKE_FLAG` (existing), drawn as a rounded label under the rod label, plus the shake.
- Canvas size is set from the layout rectangle times `devicePixelRatio`, capped at 2 to hold 20 fps on a low-end phone.

### Slide and click (`board/slide.ts`, `sound/cues.ts`)

`beadSlide(from, to, t)` returns an eased position (ease-out cubic) for `t` in `[0, LOOK_BEAD_SLIDE_MS]` and `to` after. Under Reduced_Motion the board draws `to` at once.

On a bead commit the handler (a) updates the board and the value readout in the same event turn, and (b) calls `sound.play('click')`. The visible response (the bead starts moving, the glow turns on) is in the same turn, so it is well under `LOOK_RESPONSE_MS`. When sound is off the cue is skipped and the visible response remains. The click is a new generic cue (`click`, 1200 Hz, 25 ms soft sine), played at `CUE_GAIN`. It has a caption through `cueCaption` as the other cues do.

### Value readout (`ui/components/valueReadout.ts`)

`valueReadout(doc, getBoard)` shows the sum of `BoardColumn.value` over columns in use, in the display font, 56 px, right-aligned above the frame. It has `role="status"` and `aria-label="Board shows 215"`, and updates on each commit (not per animation frame). It reads `BoardState` only; it makes no judgement.

### Bones and bubble (`ui/characters/bones.ts`, `ui/components/bubbleLines.ts`)

- Bones is `LOOK_TEACHER_PX` (220) tall, beside the board, bone-white, `aria-hidden`.
- One bubble, `aria-live="polite"`, 22 px, clamped to two lines by CSS (`-webkit-line-clamp: 2`). The full text is also in the element's text content and in the captions sheet, so nothing spoken is lost (accessibility.md). A small replay button sits on the bubble (an icon button with name "Replay the demonstration", 44 px hit area, visible only while the lesson has a demonstration).
- Pose: `nod` on a `correct` coach event, `tilt` on `mistake`, neither on `uncertain`. The pose class is chosen from the event type in a pure function `poseFor(eventType)`; model output never chooses it. Both poses last once (about 600 ms) and are static classes under Reduced_Motion (a held small tilt or none).

### Banner and sparks (`ui/components/popBanner.ts`, `fx/sparks.ts`)

`popBanner(doc, host, text)` shows "Correct!" over the board for `LOOK_BANNER_MS`, then removes itself. It is `role="status"`, has a check icon and the word, and never takes focus or pointer events. `sparkPositions(seed, rect)` returns `LOOK_SPARK_COUNT` offsets inside the rect, with a seeded generator so tests are deterministic. Sparks are small stars (shape) in `--accent-learner`, animated once with a 600 ms rise. Under Reduced_Motion the banner appears with no pop, there are no sparks, and the rod does not shake: the state changes at once.

### Tools tray and top bar

- Top bar (`topBar`): logo left. Right: `sound`, `captions`, `info`, `back`, as icon buttons with accessible names and tooltips (`title` plus a visible label on focus), 44 px hit area, `aria-pressed` on `sound` and `captions`. Nothing else is in the bar on this screen.
- One **Tools** button at the right of the action row opens the existing `toolsTray`. Voice, air mode, typed answer, speed, keyboard help, Motion, Pause, Retry, Undo, Redo and the demonstration controls are rows inside it. The tray is collapsed by default, scrolls inside itself, and never covers the board (existing rule). Esc closes it and focus returns to the button.
- The tray rows are the existing controls, moved; none is deleted (Requirement 2.23).

### Action row

`Check` (primary, 64 px, amber) centred, with a pill input "Ask Bones a sum" beside it (placeholder text; it has a visible label for screen readers via `aria-label`). The existing ask feature handles the text; this design only moves the input. While the demonstration plays, Check is disabled and the text "Watch first" shows in its `title` and in the bubble (Requirement 2.27).

### Demonstration on the same board (`demo/handOverlay.ts`)

The existing demo player yields steps (`CounterRef` moves with a method name). `handOverlay` draws a translucent bone-white hand (`--bone` at 45% alpha, rounded fingers, the soroban technique: thumb sets or raises lower beads, index removes lower beads and moves the upper bead) at the bead's position and moves it to the bead's target in `LOOK_BEAD_SLIDE_MS` plus a short hold. The caption with the method name goes to the bubble for each step. At the end the board is reset to the start state and the bubble says "Your turn". The replay button runs it again. The overlay canvas is `pointer-events: none` and is not read by judging code. Under Reduced_Motion the hand jumps from bead to bead with no slide.

### Home screen (`shell/home.ts`, `ui/components/doorArt.ts`, `ui/scene.ts`)

- Scene: the existing `sceneSvg` (moon, fog, hills) plus one new element, a crooked schoolhouse silhouette (inline SVG, token fills), all `aria-hidden`.
- Ghosts: the existing ambient layer with `LOOK_HOME_GHOSTS` (3) ghosts, keep-out rectangles for the title, Bones and both doors.
- Title "Ghost Tuition" in the display font at 64 px; one line under it: "Bones shows you. You try. The help fades." (host copy in `brand.ts`, passed through the existing `subline`). Bones at `LOOK_HOME_TEACHER_PX` (260), waving (existing happy pose with wave).
- Two doors from the registry (non-hidden apps, existing order rule). Each is one `<a>` with `href="#/<id>"`, 360 x 300 px, an accessible name equal to the app title, a title line, and the art from `doorArt(kind)` where `kind` is the manifest field `doorArt` (`board` or `road`; absent gives a plain door icon). The text on a door is the title only. No "who it's for" line, no description, no paragraph.
- `doorArt('board')`: a small soroban (inline SVG, three rods, five beads each) whose beads tick through a fixed sequence on a 3 s loop (CSS transform on a few `<g>`), static under Reduced_Motion. `doorArt('road')`: a small road in perspective and a sticker (a small rounded square with a smiling face) that runs along it on a 4 s loop, static under Reduced_Motion. Neither uses the Photo Run canvas or its code.
- Hover and focus lift the door by 6 px (translate), add a glow (`--glow-bone`, then `--glow-success` on focus), and show the focus ring. One click or Enter follows the link. Under Reduced_Motion there is no transition; the outline and shadow show at once.
- Corner: a small "About" button (44 px hit area) opens the existing Info sheet, which holds the practice-companion line. The Hub footer line is removed from the screen; it lives in the sheet.
- The Hub drops the "Make your own lesson" door and the hero paragraph. The `#/author` route still works by direct link.
- Layout is a column: title block, Bones, doors. On 1280x720 the title block is about 120 px, the doors 300, Bones overlaps the scene at the left of the doors (it is not behind the doors), and the total is under 720. On the phone the doors stack and shrink with `min()` so the screen still fits (doors become 160 px tall previews with the title).

### Word counter (`a11y/wordCount.ts`)

```ts
function visibleWords(root: Element, excludeSelector: string): number
```

Counts words in text nodes and in `aria-label`/`placeholder`/`alt` of elements that are rendered (not `hidden`, not `aria-hidden` decorations, not inside a closed tray, sheet or dialog), excluding the bubble. Used by tests for Requirements 2.19 and 3.9. A word is a whitespace-separated token with a letter or digit.

### How it uses the skeleton API

Apps change only data: `lesson.json` gains `doorArt` and rod labels (`100s`, `10s`, `1s` as `BoardColumn.label`), and `theme.css` keeps its allowed overrides. The abacus app registers its Interpreter and Checker as before. It does not touch the canvas, the camera, audio or the relay (skeleton-boundary.md). `skeleton/index.ts` gains only the exported manifest type change; a test checks the existing exports are unchanged. No file in `/skeleton` names an app; the name-scan tests cover the new directories.

## Correctness properties

Tests are `*.test.ts` beside the module. DOM tests use `// @vitest-environment jsdom`. fast-check is used where the input space is real. Independent references are plain functions written in the test file. R-numbers refer to `requirements.md` (for example R2.4 is Requirement 2, criterion 4).

| ID | Property | Test | Requirement |
|---|---|---|---|
| P1 | **Steering.** `theme.md` has a "Look bar" section containing each of the seven rules and the 55%, 25, 100 ms and 1280x720 numbers, and names the conflicting older lines it overrides. | `tests/lookSteering.test.ts` (reads the file) | R1.1 to R1.10 |
| P2 | **Constants match the brief.** Each `LOOK_*` constant has the brief's value (56, 14, 18, 64 by 40, 6, 150, 1200, 220, 260, 22, 64, 360 by 300) and is exported with a comment line above it. | `constants.test.ts` | R4.5, R2.2 to R2.11 |
| P3 | **Layout fits at 1280x720.** `lookLayout(1280, 720)`: bar height 56; frame about 60% by 70% (within 2 px of 768 by 504); readout above and right-aligned to the frame; labels under it; teacher height 220; action row at the bottom; every rectangle inside the viewport; none overlaps the frame; `scrolls` is false. | `stage/lookLayout.test.ts` | R2.1, R2.2, R2.3, R2.9, R2.11, R2.21, R2.22 |
| P4 | **Layout is total and disjoint.** For random `vw` 320 to 1920, `vh` 480 to 1080: positive sizes, all rectangles inside the viewport, none overlaps the frame (except decoration), content height is at most `vh`, and the frame covers at least 55% of the middle zone's area. | `stage/lookLayout.test.ts` (fast-check) | R2.21, R2.22, Look bar |
| P5 | **Phone fits.** `lookLayout(360, 640)` has the same properties, the Check button is still `LOOK_CHECK_PX` tall, and Bones is in the corner and never covers the frame. | `stage/lookLayout.test.ts` | R2.22, R3.8 |
| P6 | **Beam gap.** For random board states: every active bead is exactly `LOOK_BEAD_BEAM_GAP_PX * scale` from the beam edge, no bead rectangle ever intersects the beam, and at the reference size the gap is 6 px. Independent reference: gap computed from raw rectangles in the test. | `board/look.test.ts` (fast-check) | R2.5 |
| P7 | **Bead shape and size.** `lozengePath(64, 40)` has six points, is symmetric left to right and top to bottom, lies inside 64 by 40, and is a flattened hexagon (left and right points at mid height). | `board/lozenge.test.ts` | R2.4 |
| P8 | **Dimmer shade, never grey.** `shade(rgb, 0.55)` scales brightness by 0.55 within 1 unit per channel, keeps the hue (channel ratios) and never gives equal r, g and b for the amber token. A resting bead against `--board-dark` has at least 3:1 contrast. | `board/shade.test.ts` (fast-check) | R2.4, R2.26, Look bar |
| P9 | **Active versus resting.** For random board states, a bead is drawn active (bright, glow) exactly when it touches the beam, using the counter model as an independent reference. | `board/draw.test.ts` (fake canvas context) | R2.4 |
| P10 | **Column order.** Rod labels read `100s`, `10s`, `1s` from left to right, and column 0 (ones) is the rightmost rod, matching `convention.ts`. The beam dot is on the ones rod. | `board/look.test.ts` | R2.3, R2.7 |
| P11 | **Value readout.** For random board states, the readout number equals the sum of the in-use column values (reference computed in the test) and updates on each commit. | `ui/components/valueReadout.test.ts` (fast-check) | R2.8 |
| P12 | **Slide timing.** `beadSlide` is at `from` at t=0, at `to` at `LOOK_BEAD_SLIDE_MS` and after, monotonic in between, and jumps to `to` under Reduced_Motion. | `board/slide.test.ts` (fast-check) | R2.6, R2.18 |
| P13 | **Response within 100 ms.** A commit event updates the board model, the readout and the click cue call in one synchronous turn (fake clock shows 0 ms elapsed); with sound off the visible update still happens and the cue is not called. | `shell/lookResponse.test.ts` | R2.6, R2.25 |
| P14 | **Correct feedback.** On a `correct` event: the beads get the mint glow class, the banner shows "Correct!" with a check icon, it is removed after `LOOK_BANNER_MS` (fake timers), there are `LOOK_SPARK_COUNT` sparks, and Bones gets the `nod` pose. | `shell/lookFeedback.test.ts` | R2.10, R2.15 |
| P15 | **Mistake feedback.** On a `mistake` event with a `bodyPart`: exactly the matching rod gets the shake class, an outline class and the text label; Bones gets `tilt`. On `uncertain` or tracking loss: no rod is marked, no pose, no banner, nothing committed. | `shell/lookFeedback.test.ts` | R2.10, R2.16, R2.28 |
| P16 | **Reduced motion.** With Reduced_Motion: no sparks, no shake class, no banner pop class, no slide, no hand slide, no door transition, the stylesheet's loops and transitions are inside the `--motion-ok` gate, and every state change is applied at once. | `shell/lookFeedback.test.ts`, `ui/look.css.test.ts` | R2.18, R3.11, R3.12, R3.16 |
| P17 | **Abacus must-not-appear.** The mounted screen with the tray closed has none of: the "You" card, the "Bones shows you" card, a second abacus, "Pen up", "Done", "Type your answer", "Say your answer", the Start, Retry, Undo, Redo row, the step back, play, speed row, the keyboard key list, the disclaimer and sources lines. The disclaimer, sources and key list are present in the Info sheet. | `shell/lookAbacus.test.ts` | R2.17, R2.23, R4.1 |
| P18 | **Abacus must-appear.** Top bar 56 px class with the logo and exactly four icon buttons (sound, captions, info, back), each with an accessible name; exactly one board; one bubble with `aria-live`; one primary button named Check; the pill input with the text "Ask Bones a sum"; one Tools button with `aria-expanded`. | `shell/lookAbacus.test.ts` | R2.2, R2.11, R2.12, R2.24 |
| P19 | **Tray holds the rest.** Opening the tray shows voice, air mode, typed answer, speed and keyboard help; closing it removes them from view; Esc returns focus to the Tools button; the tray never intersects the frame rectangle. | `shell/lookAbacus.test.ts` | R2.12, R2.23 |
| P20 | **Word limit.** `visibleWords` over the abacus screen at rest (tray closed, no dialog), excluding the bubble, is at most `LOOK_WORD_LIMIT`; same for the Home screen. `visibleWords` is itself tested with a table of small DOMs (hidden nodes, `aria-hidden`, closed tray, bubble exclusion). | `a11y/wordCount.test.ts`, `shell/lookAbacus.test.ts`, `shell/lookHome.test.ts` | R2.19, R3.9, R4.4 |
| P21 | **No grey panel.** The board's host element and its ancestors up to the stage have no `border` and no `--bg-panel` background in the look stylesheet; the wooden frame is drawn by `draw.ts` as the only border. | `ui/look.css.test.ts` | R2.20, Look bar |
| P22 | **No scroll rule.** `look.css` and `lean.css` set `height: 100dvh` and `overflow: hidden` on the screen root; no child has a fixed height larger than the layout allows at 1280x720 or 360x640; `lookLayout` reports `scrolls: false` for both viewports and for every size in P4, with the tray closed and open. A browser check complements this (see Testing strategy). | `ui/look.css.test.ts`, `stage/lookLayout.test.ts` | R2.1, R2.22, R3.1, R3.8, R4.3 |
| P23 | **Demonstration on the board.** The hand overlay is a layer over the board canvas, `pointer-events: none`; for a fixed demo script it visits each bead in order with the method caption sent to the bubble; at the end the board state equals the start state and the bubble says "Your turn"; `BoardState` is never written by the overlay (the interpreter spy sees no call); a replay button exists on the bubble and replays the same sequence; Check is disabled during the demo. | `demo/handOverlay.test.ts`, `shell/lookAbacus.test.ts` | R2.13, R2.14, R2.27 |
| P24 | **Home must-not-appear.** The Hub has no "Make your own lesson", no Bones Sign door, no Ghost Writer or Air Braille door (names scanned from the real manifests), no `<p>` element outside the Info sheet, no footer disclaimer, and no camera control or load error. | `shell/lookHome.test.ts` | R3.7, R3.15, R4.2 |
| P25 | **Home must-appear.** The title "Ghost Tuition" in the display font class, the one line, the scene (moon, schoolhouse, hills, fog) as `aria-hidden` SVG with token fills, 2 to 3 ghosts, Bones at 260 px, exactly two doors that are focusable links to `#/abacus` and `#/run`, each named by its app title, sized 360 by 300 at 1280 wide, and one small About button. | `shell/lookHome.test.ts`, `ui/scene.test.ts` | R3.2 to R3.6, R3.10, R3.14, R4.7 |
| P26 | **Doors follow the manifests.** For random manifest sets, the doors are exactly the non-hidden apps (featured first, then `(order, id)`), `doorArt` is passed through, an unknown `doorArt` value is a manifest error naming the field, and a hidden app never has a door while its direct route still resolves. | `shell/lookHome.test.ts` (fast-check), `manifest` parser test | R3.5, R3.10, R3.17 |
| P27 | **Door art is live and decorative.** Both door previews are `aria-hidden`; the board art has beads that change position over its loop (inline style or class sequence), the road art has a moving sticker; under Reduced_Motion both are in a fixed pose with no animation; neither imports the game canvas. | `ui/components/doorArt.test.ts` | R3.5, R3.11, R3.12, R3.13 |
| P28 | **Hover and focus.** The door stylesheet has `:hover` and `:focus-visible` rules that lift and glow, a 3 px focus ring, and no `outline: none` without replacement; Reduced_Motion removes the transition but keeps the outline and shadow. | `ui/look.css.test.ts` | R3.6, R3.16 |
| P29 | **Ambient keep-out.** For random seeds and steps, no Home ghost rectangle intersects the title, Bones, either door or the About button, and the ghost count is within 2 to 3. | `ambient/sprites.test.ts` | R3.2, R3.13 |
| P30 | **Info sheet holds the notices.** The Info sheet opened from the Hub About button contains the practice-companion line; the info icon on the abacus screen opens the sheet with the disclaimer, sources and key list. | `shell/lookHome.test.ts`, `shell/lookAbacus.test.ts` | R2.17, R3.14 |
| P31 | **Boundary and scope.** No file under `skeleton/` imports from `apps/`; the name scan finds no app name in the new directories; no judging file (checker, gate, lesson engine, abacus engine) is changed; `skeleton/index.ts` exports are unchanged except the manifest type; no credential pattern in any file. | `skeleton/publicApi.test.ts`, `shell/noAppNames.test.ts` | R2.31, R3.17, Look bar |
| P32 | **Nothing existing breaks.** The full suite and `tsc --noEmit` pass. The only edits to existing tests are the Hub expectations (door count, footer, "Make your own lesson") and the abacus screen expectations for removed controls, each listed in the task that makes it. | whole suite | R4.7 |

## Error handling

- **Canvas 2D unavailable (jsdom, old browsers):** `drawBoard` returns without drawing; the board keeps an `aria-label` and the value readout still updates, so the screen is usable by keyboard and the tests run. A dev-only diagnostic notes it.
- **Board state has more or fewer columns than three:** `lookGeometry` draws the columns it has, and the rod labels come from the board data. Zero columns draw the frame only.
- **Missing rod label:** the label strip shows the column number as a number-only text (for example "3"), never an empty string.
- **Sound unavailable or autoplay blocked:** the cue is skipped silently; the visible response still happens; the click has a caption through `cueCaption` when captions are on.
- **Bubble text too long:** clamped to two lines; the full text is in the element, its `title` and the captions sheet. The page never scrolls.
- **Unknown `doorArt` value:** a manifest error that names the field path and value. The app fails to load into the dev-only list, never the production Hub.
- **App with no `doorArt`:** the door shows the plain manifest icon.
- **Tracking loss or `uncertain` during a check:** the bubble says what Bones cannot see; no rod is marked, no banner, no pose; nothing is committed (correctness.md).
- **`mistake` with a `bodyPart` that maps to no rod:** no rod is outlined; the bubble text from the structured event is shown. No shake.
- **Demonstration interrupted** (Escape, a touch on the board, the tab hidden, tray opened): the hand overlay stops, the board resets to the start state, the bubble says "Your turn", and Check is enabled.
- **A second correct or mistake event while a banner shows:** the banner timer restarts; two banners never stack.
- **Very small viewport (under 320x480):** outside the tested range; `lookLayout` returns clamped positive rectangles and the frame may fall under 55%.
- **Fonts fail to load:** the existing fallbacks apply; the layout does not depend on font metrics except the two-line clamp.
- **`ResizeObserver` missing:** use `resize` and `window.innerWidth/innerHeight`; if neither exists, call `lookLayout(1280, 720)` once (as `leanLayout` does).
- **Hub opened offline:** unaffected; no network call is needed.

## Testing strategy

- **Pure (Vitest + fast-check, at least 100 runs):** `lookLayout`, `lookGeometry`, `lozengePath`, `shade`, `beadSlide`, `sparkPositions`, `visibleWords`, `poseFor`. Generators: viewports 320x480 to 1920x1080, random board states (upper 0 or 1, lower 0 to 4, one to eight columns), random seeds.
- **Independent references:** the beam gap and active-bead tests compute positions from raw rectangles written in the test; the readout test recomputes the sum; the Braille-style rule applies here as a principle (do not test a function against itself).
- **The two canonical viewports** (1280x720 and 360x640) are named constants in the tests with a comment on why they were chosen (a common laptop and a common phone).
- **jsdom:** the mounted abacus screen and Hub, with the fake sound, fake timers, fake `matchMedia` and fake canvas context from existing test helpers. The must-not-appear lists are checked as text, role and attribute scans of the DOM, with the removed texts written in the test as plain strings from Felina's brief.
- **Stylesheet tests:** `look.css` read as text, as `lean.css.test.ts` does: no literal colours, `100dvh`, `overflow: hidden`, `:focus-visible`, the motion gate, loop periods of 3 s or more, no border or panel background on the board host.
- **No-scroll rule:** jsdom has no layout, so the rule is asserted on `lookLayout` (all viewports) and on the stylesheet. This is the same stand-in lean-ui used. A real-browser check remains **(needs human)**.
- **Screen check per look task (the definition of done):** at the end of tasks 2 to 5 the implementer opens the screen at 1280x720 and writes, item by item against the brief, what it shows, including the must-not-appear list. The repo has no browser test runner and adding one is new scope, so the check is by eye in a real browser; if no browser is available to the agent, the task is reported as "tests pass, screen check needs human" and is not marked done.
- **Existing tests:** unchanged except those in P32. `npm test` and `tsc --noEmit` run at the end.
- **Honest limits (needs human):** how the wood, brass and bead gradients look; whether the click sounds like wood and is not annoying; real scroll behaviour on a phone; the hand overlay's anatomy; Tamil and other fonts do not appear on these screens, so no font check is needed.
- **No AWS calls, no deployment, no secrets** in any test or file.

## Decisions made without the user

1. **Photo Run route.** Photo Run's route is `#/run` (the folder name; `apps/run` has no `route` field). This corrects the `#/photorun` assumed in the requirements' Decisions; the requirements file is approved and stays as written, and this design uses `#/run`.
2. **Door art by a manifest field.** A generic optional `doorArt` (`board` or `road`) in `lesson.json` picks the preview, so `/skeleton` names no app. The simplest alternative, a switch on the app id, is forbidden by skeleton-boundary.md.
3. **Pixel sizes scale from the 1280x720 reference.** Every brief number is exact at the reference frame height (504 px) and scales with the frame at other sizes. The other option, fixed pixels, would overflow a phone.
4. **The 55% rule** is applied to the work zone (readout, frame, labels), as the requirements' Decisions say. At 1280x720 that zone is 768 by 568, about 47% of the screen by area, and the frame itself is 42%. The brief's 60% by 70% and the Look bar's 55% cannot both hold literally on a 16:9 screen with a 56 px bar and a 88 px action row. I follow the brief's numbers and test the 55% on phone and in the property over the middle zone; if Felina wants 55% by area on a laptop, the frame must grow to about 85% of the width, which is a decision for her **(needs human)**.
5. **Vertical budget is tight.** 56 + 40 + 504 + 24 + 88 = 712, 8 px under 720. I keep it exact rather than shrink the frame; the frame height has priority and the readout strip gives way first if a taller bar is ever needed.
6. **Bubble clamps to two lines, with the full text in the captions sheet** instead of limiting every message to a character count. The existing messages stay unchanged.
7. **Bead geometry in pixels, not board width units.** The existing board is square in width units and its `BOARD_BEAM_GAP` is a third of a counter. The new board is wide, so the look board has its own px constants. The old constants stay for any other user of the board.
8. **Resting bead brightness is a channel multiply (`shade`)**, not CSS `filter` or canvas `ctx.filter`, because the filter is not supported everywhere (Safari) and a multiply is testable.
9. **Value readout is the sum of column values** from `BoardState`, so no new interface is added. The app already sets each column's `value`.
10. **One new sound cue, `click`,** is added to the generic cue list instead of a separate audio file. It follows the existing no-audio-files rule.
11. **Sparks are drawn once as small stars** (a shape, not only colour), `LOOK_SPARK_COUNT` of them, seeded for tests.
12. **Top bar controls on the abacus screen:** Motion, Pause and Settings move into the tray. The Motion preference still resolves through the same store, so Reduced_Motion works without the control.
13. **"About" link is a button that opens the existing Info sheet,** not a new page. One sentence in the sheet is the Hub disclaimer.
14. **The Hub keeps the ambient layer** with 3 ghosts, the upper end of the brief's two or three, because the ambient code already supports it. A bat is not used.
15. **The schoolhouse is a small inline SVG silhouette** added to the existing scene. No image file.
16. **Phone Home:** doors stack and shrink; the brief gives no phone layout, so the simplest fit-the-screen rule is used.
17. **Screen check method.** No browser test runner is added (new scope). Each look task ends with a written item-by-item check from a real browser look; when the agent cannot open one, the task is reported with "screen check needs human" and not marked done.
18. **Task plan (next step).** The 7 planned tasks of the requirements, unchanged: steering; board look pieces; abacus layout; abacus motion and feedback; Home screen; DOM tests; final check. Each look task ends with the written screen check.
