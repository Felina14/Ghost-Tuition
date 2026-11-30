# Bugfix Design: Camera mirror fix

## Overview

Felina's first real camera test of Phantom Abacus (Mon 30 Nov 2026, 23:06 IST) showed six problems that share one cause: the code has no single statement of what "left", "right" and "ones" mean on screen, so the video, overlay, zone bands, hand labels and rod order each apply their own flip. This design defines the convention once, routes every consumer through it, and fixes the layout points (zone height, message placement, touch-first page).

All fixes are generic and live in `/skeleton`, or in an app's own `lesson.json`, checker or copy. No app names or ids go into `/skeleton` (skeleton-boundary.md). Judging stays deterministic code, and a lost or uncertain hand is never a mistake (correctness.md). The language model only phrases text from structured events. I read the code for every root cause below. Nothing was run with a camera, so anything that depends on a real camera is marked **(needs human)**.

Scope kept: first-run-fixes (per-item required hands, compact banner logic), step 0 (two apps on the hub), the hand-hold and overlap logic, and the abacus-solver work in progress (it only changes if it reads rod order or zone thresholds directly, and then it calls the shared helpers).

## Glossary

- **Raw frame**: what the tracker sees. Not mirrored. `xRaw` runs 0 to 1, left to right in the image.
- **Displayed frame (preview)**: what the learner sees, mirrored like a mirror: `xDisplay = 1 - xRaw` when `mirrored` is true.
- **Side**: the learner's own `left` or `right` hand, whatever the preview does.
- **Zone index**: position of an Air_Zone. Zone 0 is the learner's right (rod 0, ones). It is the image-left third of the raw frame and the right third of the mirrored preview.
- **Frame rect**: where the raw frame sits inside the preview box (`{x, y, w, h}` as fractions of the box). It is the whole box unless the box is letterboxed.
- **Dock**: a strip in the page flow directly below the work area (video box and board). Status messages live there.
- **Air mode**: the optional camera path of an app that sets `airOptIn`.

## Bug Details

### Where each root cause is

| Bug | File and function | Cause |
|---|---|---|
| 1 | `skeleton/avatar/geometry.ts`, `HAND_SLOT`, `placedHands`, `skeletonGeometry` (hand branch) | In `hand` mode normalisation removes position, so each hand is drawn at `HAND_SLOT[side]` (left at x = -2.4, right at x = +2.4). The slot comes from the label, so the overlay never follows the video. |
| 1 | `skeleton/avatar/renderer.ts`, `recompute` | `mirrorForPreview` flips `x`, then `normalise(src, mode)` in hand mode throws that `x` away. The flip has no effect on placement. |
| 2 | `skeleton/tracker/hands.ts`, `toAnatomicalSide` and tier 3 of `resolveHands` | The label is swapped (`Left` becomes `right`) because the video is fed un-mirrored. With only `hands` declared there are no pose wrists, so a single hand depends on this swap alone. Felina's right hand arrived as `left`. The two-hand rule in the same function (larger wrist x is `left`) is geometric and has the opposite orientation to the swapped label. |
| 2 | `skeleton/tracker/convert.ts`, hand branch | Passes the label unchanged to `resolveHands`, so the swap is the only conversion. |
| 2 | `skeleton/shell/requiredForItem.ts` and the gate | Not wrong. A `right` requirement finds no `right` hand and pauses with "I lost your right hand". A symptom of the label. |
| 3 | `apps/abacus/layout.ts`, `rodAtRawX` (own thresholds `ZONE_EDGE_1`, `ZONE_EDGE_2`) | Correct for the raw frame, but it is a second copy of the convention. |
| 3 | `skeleton/zones/guide.ts`, `zoneGuide` | Mirrors the bands with `[1 - hi, 1 - lo]` on its own, as fractions of the box. |
| 3 | `skeleton/ui/components.css`, `.bones-preview`, `.bones-you-stack` | The video uses `object-fit: cover` in an 8:7 box, so the box shows a crop of the raw frame. A drawn third of the box is not a third of the frame the tracker judges. |
| 3 | `apps/abacus/hints.ts`, `wrongRodHint` | Built from the expected rod only. It says "Move your hand over the Rod for the ones" with no check that the hand is already there. |
| 4 | `skeleton/zones/render.ts`, `.bones-zone` CSS, `ZoneGuideSpec` in `skeleton/types/lesson.ts` | Bands have no vertical range, so they run the full height over the face. |
| 5 | `skeleton/ui/components/banner.ts` and `.bones-pause-banner` (absolute, inside `.bones-you-stack`); the manual pause card in `skeleton/shell/lessonScreen.ts`; the wrong-rod text in the "You" panel | All three are drawn over the video or the stage. |
| 6 | `skeleton/shell/lessonScreen.ts` (`hasCamera`, `youStack` built before `inputHost`), `skeleton/shell/shell.ts` (`selectApp`, `startCamera`) | The camera stack is first whenever landmarkers exist. There is no opt-in switch, and the board and key hints are below it. |

### Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT:  X = a lesson screen with a tracked hand, in either preview setting
  OUTPUT: boolean

  RETURN (X draws a hand overlay at a horizontal place that differs from where the hand is in the displayed video)   // 1.1, 1.2
      OR (X labels a hand with the side that disagrees with its position in the frame)                              // 1.4, 1.5
      OR (X selects a rod, zone band or hint column that disagrees with the side the learner sees)                  // 1.7 - 1.9
      OR (X draws zone bands over the upper part of the frame)                                                      // 1.10
      OR (X places a status message, banner or pause card over the video or board)                                  // 1.11, 1.12
      OR (X opens the camera before the learner asks, or hides the board below the camera)                          // 1.13, 1.14
END FUNCTION
```

### Examples

- Right hand held up at the learner's right (`xRaw = 0.2`, `xDisplay = 0.8`), mirrored preview. Today: label `left`, overlay at the left slot, rod 0 never selected, pause "I lost your right hand". Expected: label `right`, overlay at about 80% of the box width over the Ones band, rod 0.
- Left hand at `xRaw = 0.8` (`xDisplay = 0.2`). Expected: label `left`, overlay on the left, zone 2 (Hundreds).
- Same right hand, preview unmirrored. Expected: label `right` and rod 0 unchanged; the overlay, the video and the bands now all sit on the left.
- Hand at `xRaw = 0.34` (within `SIDE_BORDER_TOLERANCE` of the 1/3 edge). Expected: no rod is selected, the result is `uncertain`.
- Face at the top of the frame. Expected: no band outline, label or message over the top part.
- Page opens: board and key hints visible, camera off, "Air mode (beta)" switch off. No permission prompt.

## The convention (single source)

New module `skeleton/tracker/convention.ts`, exported from `skeleton/index.ts`. Pure functions, no DOM, no `any`.

```ts
/** The preview is mirrored by default. */
export const MIRRORED_PREVIEW = true;
/** Whether MediaPipe's Left/Right label is the opposite of the learner's side for the un-mirrored feed. */
export const HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT = false;

toDisplayX(xRaw: number, mirrored: boolean): number          // mirrored ? 1 - xRaw : xRaw
sideOfRawX(xRaw: number): Side | null                        // xRaw < 0.5 - tol: 'right'; > 0.5 + tol: 'left'; else null
sideOfDisplayX(xDisplay: number, mirrored: boolean): Side | null  // the side of a point on the preview
zoneIndexAtRawX(xRaw: number, zoneCount: number): number | null   // 0 for the learner's right; null within tolerance of an edge
displayBand(zoneIndex: number, zoneCount: number, mirrored: boolean): readonly [number, number]
frameRect(streamAspect: number | null, boxAspect: number): FrameRect   // contain-fit rect of the frame inside the box
rawXToBoxX(xRaw: number, rect: FrameRect, mirrored: boolean): number
zoneAt(xRaw: number, yRaw: number, zones: ZoneRange): number | null    // x and the vertical range together
```

Rules:

- `toDisplayX` is the only code in the skeleton or apps allowed to compute `1 - x` for a landmark, band or rod. `mirrorForPreview`, `zoneGuide`, `rodAtRawX` and the renderer call it. (The board's `columnAtX` works in board coordinates, not camera coordinates, and stays: it already puts column 0 on the right.)
- The learner's right hand has `xRaw < 0.5` and `xDisplay > 0.5` when mirrored. Zone 0 and rod 0 are the learner's right. For `n` bands, `zoneIndexAtRawX` is `floor(xRaw * n)`, clamped to `n - 1`. `displayBand(i, n, true)` is `[1 - (i + 1) / n, 1 - i / n]`, so band 0 is the rightmost on screen.
- A point within `SIDE_BORDER_TOLERANCE` of a side or zone edge returns `null`. Callers treat `null` as "not decided": no rod, no event, result `uncertain` where a result is needed (correctness.md).
- `mirror: false` in the renderer changes only drawing. It never changes `sideOfRawX`, `zoneIndexAtRawX` or any label.
- The convention is documented in this design, in the module's header comment, and as a short bullet in `.kiro/steering/tech.md` ("Conventions"). A pointer from theme.md "Layout" is added too. Steering is edited as the first implementation task, not by this spec.

## Expected Behavior (design level)

### Correctness properties

Each is one fast-check property (at least 100 runs, from `tests/setup.ts`) or one example-based test where noted. Constants are imported from `skeleton/constants.ts`, never hard-coded in tests. "Clause" is the bugfix.md clause the test covers. Synthetic frames use a helper `syntheticHand(side, xRaw, yRaw)` in `tests/arbitraries.ts` that places all 21 landmarks within 0.03 of the given point and gives a MediaPipe-style label.

| ID | Property or test | Clauses |
|---|---|---|
| **P-M1** | *Right hand at the learner's right (example-based, both preview settings).* A synthetic right hand at `xRaw = 0.2`. Mirrored: the overlay's wrist is drawn at 70% to 90% of the box width, i.e. the right half. Unmirrored: drawn in the left half. In both: label `right`, `zoneAt` returns 0, the abacus selects rod 0. | 2.2, 2.3, 2.4, 2.7, 2.17 |
| **P-M2** | *Left hand at the learner's left (example-based, both preview settings).* A synthetic left hand at `xRaw = 0.8`. Mirrored: drawn in the left half. Unmirrored: right half. In both: label `left`, zone 2, the abacus selects rod 2 (hundreds). | 2.2, 2.3, 2.4, 2.7, 2.17 |
| **P-M3** | *Overlay, label and rod always agree (property).* For any `xRaw` in 0 to 1 outside the border tolerance, any `y`, and either `mirrored` value: let `side = sideOfRawX(xRaw)`, `z = zoneIndexAtRawX(xRaw, 3)`. Then the label produced by the real conversion path (`convert` of a result with a MediaPipe-style label for that real hand) equals `side`; the overlay's drawn side (from the real geometry) equals `side` when `mirrored` and the opposite side when not; and `z` is 0 for `right`, 2 for `left`, and the abacus rod equals `z`. Changing `mirrored` never changes the label or the rod. | 2.2, 2.3, 2.4, 2.7, 2.17 |
| **P-M4** | *Independent reference table.* The test file holds a hard-coded table of `xRaw` ranges to `(side, zone, rod, displaySide)` for 3 zones, written by hand from the convention and not computed from the code under test. P-M3 compares against it as well. | 2.7, 2.17 |
| **P-M5** | *The label conversion and the position rule cannot disagree.* For any two well-separated hands (wrist x differing by at least `SIDE_BORDER_TOLERANCE * 2`) with any MediaPipe labels that are the real ones for those hands, the two-hand position rule and the one-hand label rule give the same side for each hand. This fails if the constant has the wrong orientation. | 2.4, 2.5 |
| **P-M6** | *Single flip point.* A source scan over `skeleton/**` and `apps/**` (excluding tests and `convention.ts`) finds no `1 - ` applied to a landmark or band x, and no `scaleX(-1)` outside `components.css`'s preview rule. | 2.1 |
| **P-M7** | *Borders are undecided, never wrong.* For any `xRaw` within `SIDE_BORDER_TOLERANCE` of 0.5 or of a zone edge, `sideOfRawX` and `zoneIndexAtRawX` return `null`, the abacus emits no move for a gesture starting there, and a frame sequence of such points yields `uncertain` and never `mistake` or `correct`. | 2.17, 3.1 |
| **P-M8** | *Drawn bands equal judged bands.* For any stream aspect (0.5 to 3) and box aspect, the box-space edges of band `i` equal `rawXToBoxX` of the raw edges `i/n` and `(i+1)/n`, within 1e-9, mirrored or not. | 2.8 |
| **P-M9** | *Zone range is drawn where it is judged.* For any `from < to` (at least `ZONE_RANGE_MIN_HEIGHT` apart), the drawn band top and height equal `from` and `to - from`; `zoneAt` returns `null` for any `y` outside the range and equals `zoneIndexAtRawX` inside it. No band element starts above `from`. | 2.11 |
| **P-M10** | *Manifest `zones` range round-trips and is validated.* `parseManifest(printManifest(m))` equals `m` for any manifest with `zones.from`/`to`; a range with `from >= to`, a span under `ZONE_RANGE_MIN_HEIGHT`, or a value outside 0 to 1 is rejected at `zones.from` or `zones.to` with a plain message. A manifest with no range prints and parses byte-identically to today. | 2.11, 3.1 |
| **P-M11** | *Wrong-rod hint is never shown for the right rod.* For any (expected rod, actual rod), the hint exists iff they differ, names the expected column, and (mirrored) says its side as the learner sees it ("on your right" for rod 0, "on your left" for the last). Unmirrored, it names only the label. | 2.9 |
| **P-M12** | *Messages sit below the work area (rendered).* On a rendered lesson screen with the fake window used by `lessonStage.test.ts`: the dock is after the work area in document order and is not a descendant of `.bones-you-stack` or the board; the tracking banner, the wrong-rod card and the pause card are descendants of the dock; none is `position: absolute` or `fixed` over the stack (CSS rule test); none has a z-index above the stack's. | 2.13, 2.14 |
| **P-M13** | *Message size and roles.* The wrong-rod card has `role="status"` and `aria-live="polite"`, text of at least 16 px, and `max-height` of `STATUS_CARD_MAX_HEIGHT_RATIO`. The tracking banner keeps the first-run-fixes P-F11 properties (no modal, no focus, no backdrop) and now has `max-height` of `PAUSE_BANNER_MAX_HEIGHT_RATIO`. The manual pause card has no backdrop, is a labelled region, moves focus to Resume, and Esc resumes. None uses `--danger` or a body-part outline. | 2.13, 2.14, 3.2, 3.10 |
| **P-M14** | *No message over the face.* No zone label, band outline or message element is positioned in the top `ZONE_FACE_SAFE_TOP` of the video box. | 2.11, 2.12 |
| **P-M15** | *Air mode is opt-in and off at start.* On an app with `airOptIn`: before the switch is on, no `getUserMedia` call is made (a fake `mediaDevices` records zero calls), no preview, no zone guide and no tracking banner exist, the board and key hints are present, and the first board counter is reachable by Tab. The switch has `role="switch"`, an accessible name "Air mode (beta)", `aria-checked="false"`, and a 44 px hit area. Turning it on requests the stream once; turning it off stops the tracks and hides the preview, zones and banners. Touch and keyboard moves work in both states. | 2.15, 2.16 |
| **P-M16** | *Board first.* In the opt-in layout the board is before the camera block in DOM and tab order, and the CSS gives it at least `BOARD_MIN_WIDTH_RATIO` of the stage width at 900 px and wider, and the full width below 900 px, with no horizontal overflow at 320 px. | 2.15 |
| **P-M17** | *Unchanged first-run-fixes and hand logic.* The existing tests for per-item required hands, the gate, `HAND_HOLD_MS`, overlap and duplicate-label flags and the pose-wrist tier all pass unchanged; the one allowed change is the two single-hand label tests that encoded the swap, which are rewritten to the new constant with the reason in a comment. | 3.2, 3.3 |
| **P-M18** | *Sign still works (example-based).* Bones Sign body-mode frames draw, label and judge as before: the overlay geometry for `body` mode is byte-identical to the old output for a golden frame, and the sign checker tests pass. | 3.4 |
| **P-M19** | *Hub unchanged.* The hub shows exactly Phantom Abacus and Bones Sign, with hidden apps off the hub and their routes working. | 3.5 |
| **P-M20** | *Boundary holds.* `scripts/check-boundaries.mjs` passes, and a grep-style test (the existing `noSignWords` / `noGhostwriterNames` pattern) finds no app name or id in the new skeleton files. | 3.9 |

### Fix Implementation

#### New named constants (`skeleton/constants.ts`, each with a rationale comment)

| Constant | Start value | Rationale |
|---|---|---|
| `MIRRORED_PREVIEW` | `true` | The learner sees a mirror (theme.md). One place instead of `true` literals in `lessonScreen.ts` and the renderer default. |
| `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT` | `false` | From Felina's test: a real right hand reached the app as `left` while the code swapped. The MediaPipe docs read literally ("corresponds to the subject's hands") also say no swap. **(needs human)** Check with a camera. The only line to flip if it is wrong. |
| `SIDE_BORDER_TOLERANCE` | 0.02 (fraction of frame width) | Wrist jitter at 20 to 30 fps is about 0.005 to 0.01 of the frame width. Twice that avoids flicker between zones at an edge. A hand this close to an edge is undecided. Start value **(needs human)**. |
| `ZONE_RANGE_MIN_HEIGHT` | 0.2 | A band shorter than a fifth of the frame is too small to hold a hand. Parser limit for `zones.from`/`to`. |
| `ZONE_FACE_SAFE_TOP` | 0.3 | The head and face of a learner sitting at a desk fill the top of the frame down to about this line. Nothing from the zone guide or the dock goes above it. Start value **(needs human)**. |
| `HAND_ANCHOR_MARGIN_UNITS` | 1.6 (wrist-to-knuckle units) | Half the width of a spread hand in hand-mode units. The overlay anchor is clamped this far from the view edge so the hand stays inside the box. |
| `STREAM_ASPECT_FALLBACK` | 4 / 3 | Common webcam aspect, used until the video reports its size. |
| `STREAM_ASPECT_MIN`, `STREAM_ASPECT_MAX` | 0.5, 2.5 | Portrait phones (about 0.56) up to ultra-wide webcams; the box stays usable at both ends. |
| `STATUS_CARD_MAX_HEIGHT_RATIO` | 0.15 | "At most about 15% of the stage height" (2.13). |
| `PAUSE_BANNER_MAX_HEIGHT_RATIO` | 0.2 (unchanged) | Kept from first-run-fixes. Now measured against the work area, since the banner is below it. |
| `BOARD_MIN_WIDTH_RATIO` | 2 / 3 | "At least about two thirds of the stage width" (2.15). CSS grid `2fr 1fr` at 900 px and wider. |

Not changed: `HAND_HOLD_MS`, `HAND_POSE_WRIST_MAX_DIST`, `LOSS_DEBOUNCE_WINDOW_MS`, `RESUME_HOLD_DURATION_MS`, `HAND_OVERLAP_IOU`, `HAND_LABEL_MIN_SCORE`.

#### Bug 2 first, because 1 and 3 depend on it: labels (`skeleton/tracker/hands.ts`)

- `toAnatomicalSide(label)` reads `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT`: with `false` it returns `Left` as `left`, `Right` as `right`. It stays the only place the label is converted. The two-hand position rule (`ax > bx` is `left`) is unchanged and now agrees with it.
- A comment in `hands.ts` and an edit to `hand-overlap-tracking/design.md` line 43 and skeleton-core decision 6 ("Superseded by camera-mirror-fix") record the reversal. The previous "confirmed on a real camera" claim is dropped.
- `HAND_LABEL_MIN_SCORE` still applies to a single hand. A single hand below it is omitted, which pauses only if it is required, as today.
- I do not add a position override for a single hand. Arms can cross, so position is not proof of side.
- **(needs human)**: hold the right hand alone, then the left alone, then both, with no pose.

#### Bug 1: overlay position (`skeleton/avatar/geometry.ts`, `renderer.ts`)

- `skeletonGeometry(frame, anchors?)` and `placedHands(frame, anchors?)` take an optional `anchors: { left?: number; right?: number }`, the wrist's x in view units. The `body` branch ignores it (pose carries position), so Bones Sign is unchanged (P-M18). The `hand` branch uses `anchors[side]` when present, else the old `HAND_SLOT[side].x`. Vertical slot stays.
- `recompute()` in the renderer computes the anchors from the preview copy of the raw frame (the same copy `mirrorForPreview` builds, through `toDisplayX`): for each side `anchor = lerp(view.minX + HAND_ANCHOR_MARGIN_UNITS, view.maxX - HAND_ANCHOR_MARGIN_UNITS, boxX)`, where `boxX = rawXToBoxX(wristRawX, frameRect, mirrored)`. Because `fitView` is width-limited for the 8:7 box and the stage box takes the stream aspect (below), view x maps linearly to the box width.
- The renderer reads the mirror flag from `opts.mirror`, default `MIRRORED_PREVIEW`. `setMirror` stays.
- The label is never used for position when the anchor exists. If the label is ever wrong, the hand is drawn at the true place with the wrong colour label, never on the wrong side.

#### Bug 3: zones, rods and hints

- `zoneGuide` and `renderZoneGuide` take a `FrameRect` and call `displayBand` and `rawXToBoxX`. Their own `1 - hi` flip goes away. The label order on screen is Ones on the right when mirrored (zone 0).
- `apps/abacus/layout.ts` `rodAtRawX(x)` becomes `zoneIndexAtRawX(x, 3)` (null stays null). `ZONE_EDGE_1` and `ZONE_EDGE_2` are removed. A new `rodAtRaw(x, y)` calls `zoneAt(x, y, zones)` with the manifest range (see Bug 4) and `airGesture.ts` uses it. A `null` rod yields no event, never a mistake.
- **Stage box and video** (`components.css`, `lessonScreen.ts`): the video uses `object-fit: contain` and the box takes the stream's real aspect (`videoWidth / videoHeight`, clamped to `STREAM_ASPECT_MIN..MAX`, fallback `STREAM_ASPECT_FALLBACK`) through `aspect-ratio` set on `loadedmetadata`. The frame therefore fills the box and `frameRect` is the whole box. It stays as a function for the clamped case, where the contain-fit letterbox is returned, so drawn thirds equal judged thirds in every case (P-M8). The CSS mirror `scaleX(-1)` stays on `.bones-preview`, the only one.
- `wrongRodHint(expectedRod, actualRod | null, mirrored)`: returns `null` when `actualRod === expectedRod`. Otherwise "Move your hand over the Ones column, on your right." (side words only when mirrored and the zone is the first or last; the middle zone says "in the middle"). Built from the structured event (`expected`, `actual`) and phrased by the app's deterministic copy table. The model never sees the rod decision.
- `lesson.json` (abacus): JSON has no comments, so `zones.bands` stays `["Ones", "Tens", "Hundreds"]` and the abacus README and this design state that zone 0 is the learner's right. No schema change is needed for this.

#### Bug 4: zone height and face-safe placement

- `ZoneGuideSpec` gets optional `from` and `to` (fractions of frame height, `0 <= from < to <= 1`, `to - from >= ZONE_RANGE_MIN_HEIGHT`). Absent means 0 and 1, so other apps are unchanged (P-M10). `parse.ts` and `print.ts` handle them in a fixed position after `line`.
- The abacus manifest sets `from: 0.35`, `to: 0.95` (the beam is at 0.5, upper bead above it, lower beads below). Start values **(needs human)** with a real learner at a desk.
- `renderZoneGuide` sets each band's `top` and `height` from the range. The beam line stays at `at`. Labels sit inside the band at its top edge.
- Judging uses the same `from`/`to` through `zoneAt` (P-M9). A gesture that starts outside the range gives no event and the coach may say "Bring your hand down into the zones" as a hint, never as a mistake.
- Nothing from the zone guide or the dock is placed above `ZONE_FACE_SAFE_TOP` (P-M14). A manifest range with `from < ZONE_FACE_SAFE_TOP` is allowed (some apps may need it) but the labels are then clamped to the safe line.

#### Bug 5: the dock

- A new `statusDock` element is created in `lessonScreen.ts` in the "You" panel body, directly after `youStack` (so after the video and, in the opt-in layout, after the board). It is a live container with a flow layout, no `position: absolute`.
- `pauseBanner` keeps its API (`show(detail)`, `hide`, `isShown`, `destroy`) but is appended to the dock, not to `youStack`. CSS `.bones-pause-banner` loses `position: absolute`, `inset-inline` and `bottom`; it keeps `max-height` (`PAUSE_BANNER_MAX_HEIGHT_RATIO` of the work area), the Ghost and the text. It slides in only when motion is allowed (unchanged).
- New `statusCard(doc)` (in `skeleton/ui/components/statusCard.ts`): a small card, `role="status"`, `aria-live="polite"`, at least 16 px text, `max-height` `STATUS_CARD_MAX_HEIGHT_RATIO`, one or two lines. It shows a mistake hint whose structured event names no drawable body part (a rod, a column, a zone). Events with a body part keep the outline and label on the skeleton (theme.md), and their sentence goes to the bubble as today.
- The manual pause card becomes a compact card in the dock: a small Ghost, "Paused", one sentence and a Resume button (48 px). It has no backdrop. Because it no longer blocks the page, it is a `role="region"` with an `aria-label` and not `role="dialog"`. Focus moves to Resume, Esc resumes, and focus returns to the Pause control, as today. The gate still stops everything while it is shown, so nothing is judged (correctness.md). Reduced motion: no slide.
- Only one dock message shows at a time: pause card, then tracking banner, then wrong-rod card. A new higher-priority one replaces the lower. Priority is a pure function (`dockPriority`).
- theme.md "Paused state" is updated at implementation time to say the manual pause and tracking-loss messages sit below the work area. This is an intended change (clause 2.14), not a regression of 3.2.

#### Bug 6: touch and keyboard first

- Manifest: optional boolean `airOptIn` (default `false`, so other apps are unchanged). Abacus sets `true`. Parser and printer handle it; unknown fields stay errors.
- Layout for an `airOptIn` app: a two-column grid at 900 px and wider (`2fr 1fr`, board column first), one column below. The board is the largest element, tappable, with its keyboard hints shown as text directly under it, built from the manifest `keys` list and the same strings as the existing key pad. The coach and the "Bones shows you" panel are in the second column.
- The camera block (preview, overlay, zone guide, calibration list, dock) exists only while air mode is on. It sits after the board.
- The switch "Air mode (beta)" is a labelled `role="switch"` with one sentence beside it ("The camera lets me see your hand. It stays on your device. Off by default."). It is operable by Space and Enter, has a 44 px target and a visible focus ring. Its state is never colour only (text "On" or "Off" beside it).
- Behaviour: switch on starts the tracker through the same shell function the camera path uses today (`startCamera`), which runs calibration. Switch off stops the tracks and returns to the touch layout. The preferred wiring attaches the tracker to the mounted lesson screen with no remount, so bead state and progress stay. If the shell cannot attach a tracker after mount, the fallback is a remount at the same item (not the same lesson). A short implementation spike in task 1 decides which; this design does not hide that risk.
- Camera permission denied or unavailable: the switch returns to off, a card in the dock says so in one sentence, and touch and keyboard keep working. This reuses the existing `renderUnavailable` wording where possible.
- Apps without `airOptIn` (Bones Sign) keep the current camera-first flow and the existing calibration. They get the convention and the dock, but not the switch.

### Testing Strategy

- **Exploration tests (fail before the fix), written first:**
  - P-M1 and P-M2 fail today: the right hand is labelled `left`, the overlay is on the wrong half, rod 0 is not selected.
  - P-M5 fails today: the one-hand label rule and the two-hand position rule disagree.
  - A lesson-screen test for a zone guide asserts a band in the top 30% of the box; it fails today (bands are full height).
  - P-M12 fails today: the banner is inside `.bones-you-stack`.
  - P-M15 fails today: the camera is requested on mount.
- **Preservation tests (pass before and after):** clauses 3.1 to 3.10: first-run-fixes banner, per-item hands, gate, hand-hold, overlap and pose-wrist tier tests; Bones Sign body-mode golden frame; board column order and key map; the hub with two apps; boundary script; solver tests unchanged.
- **Property tests** P-M3, P-M5, P-M7 to P-M11, at least 100 runs, using `tests/arbitraries.ts` (arbitraries added: `rawX` with border-biased values, stream and box aspects, zone ranges, expected and actual rods, mirror flag).
- **Unit tests:** each helper in `convention.ts` (edges at 0, 1/3, 2/3, 0.5, 1), `displayBand` for 1 to `ZONE_MAX_BANDS` bands, `frameRect` for narrow, wide and equal aspects, `toAnatomicalSide` with the constant true and false (a test uses the constant, so the opposite orientation is also covered), `dockPriority`, `wrongRodHint` wording with and without the mirror, `zones` parse and print.
- **Source scan tests:** P-M6 and P-M20.
- **Needs a real camera or person: (needs human).**
  - Right hand alone, left alone, both: the overlay sits over the real hand in the mirrored preview, labels match, and "I lost your right hand" shows only when the right hand is out of view. If the labels are inverted, flip `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT`.
  - Move the hand across the three zones: the band under the hand is the one named, and the rod follows (Ones on the right).
  - Check the band range `0.35` to `0.95` against the beam and a real face at normal and close distance. Tune `from`, `to` and `ZONE_FACE_SAFE_TOP`.
  - Check wording and size of the dock cards at 320, 600 and 1280 px.
  - Check the Air mode switch with a screen reader (announced name and state) and on a phone (touch target, portrait aspect).
  - Check the camera on a 16:9 laptop and a 4:3 external camera: drawn bands and judged zones match.
- **Out of the tests:** AWS, the voice relay and Nova Sonic are not contacted. Nothing is deployed.

## Decisions made without the user

- **No label swap for the un-mirrored feed.** Chosen from Felina's screenshots and the literal MediaPipe docs. It reverses skeleton-core decision 6 and the note in hand-overlap-tracking. The alternative, a calibration step where the learner shows the right hand and the app learns the orientation, is more robust but adds a screen and a stored setting; I left it out. **(needs human)** to confirm.
- **One constant, not a user setting.** The orientation is a named constant, not a toggle, because a learner cannot judge which is right and a wrong choice would pause lessons.
- **No position override for a single hand's label.** Arms can cross, so position alone could be wrong in the other direction.
- **Hand-mode overlay is anchored at the wrist.** The alternative, switching abacus to `body` normalisation, would need a pose landmarker and shoulders in view, which a learner at a desk may not have. The anchor needs no new tracker.
- **The video box takes the stream's aspect and the video is letterboxed, not cropped.** This makes drawn zones equal judged zones in every case. The cost is some blank space on very wide or tall streams. `object-fit: cover` stayed as an option for the preview only if the zones were removed.
- **Borders are undecided, not guessed.** `SIDE_BORDER_TOLERANCE` is 0.02. Hands near an edge give no rod and no mistake. A slightly larger value is safer for children's shaky hands but narrows the zones; the start value needs a camera check.
- **Vertical range for judging.** A gesture that starts outside `from`/`to` makes no move. This matches the drawn zones (2.11), and it never counts as a mistake. A kind hint says where to put the hand.
- **Zone range lives in the manifest** (`zones.from`, `zones.to`), not in an app constant, so the skeleton stays generic and other apps can set their own.
- **Which messages go to the dock.** Mistakes with no drawable body part (rod, column, zone) show in the dock card. Mistakes with a body part keep the outline and label on the skeleton, as theme.md says. I have not read every call site of the feedback path; the first task confirms it, and the rule may need a small adjustment.
- **Manual pause is a region, not a dialog.** It no longer covers the page, so a modal would be wrong. The gate still stops judging and Resume and Esc still work. This changes theme.md's "Paused state" wording, which I will update when I implement.
- **Air mode attaches in place if the shell allows it.** If not, it remounts at the same item. The choice is decided by a short spike, not guessed here.
- **Air mode is a manifest flag (`airOptIn`), default off.** Bones Sign keeps its camera-first flow because its lessons are camera-only. Whether Sign should get the same switch is your call.
- **Convention documentation.** It goes in the module header, this design, `tech.md` (Conventions) and a pointer in `theme.md`. Steering files are edited when the work starts, not by this spec.
- **Existing tests that encoded the swap are rewritten**, not deleted, with the reason in a comment. They are the only existing tests allowed to change.
- **No AWS, no git, no secrets.** Nothing here deploys, creates resources or stores credentials.
