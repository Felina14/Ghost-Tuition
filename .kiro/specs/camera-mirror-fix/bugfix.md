# Bugfix Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

## Introduction

Felina's first real camera test of Phantom Abacus (Mon 30 Nov 2026, 23:06 IST) failed. Her screenshots show the tracked-hand overlay on the wrong side, left and right hand labels swapped, and a guide message that told her to move to a rod she was already over. I read the code for each point. The root causes below are what the code shows. Where a cause could only be confirmed on a real camera, it is marked **(needs human)**.

Scope:

1. The tracked-hand overlay is drawn on the opposite side of where the real hand appears in the mirrored preview.
2. Hand labels are inverted: a real right hand is reported as the left hand, so the app pauses with "I lost your right hand".
3. Rod zones and rod order do not line up with what the learner sees, so "Move your hand over the Rod for the ones" appears while the hand is over the ones side.
4. The zone grid covers the whole frame, including the face.
5. The "wrong rod" message and the pause card cover the work area.
6. Touch and keyboard are not the clearly working primary path on the abacus page.

The fix is generic and lives in `/skeleton`, with no app names or ids (skeleton-boundary.md). Apps change only their `lesson.json`, checker, copy and theme. Judging stays deterministic code, and a lost hand is never a mistake (correctness.md). Nothing here uses git, deploys anything, creates AWS resources or touches credentials.

Out of scope: the abacus-solver work in progress (beyond what this fix needs), Bones Sign recordings, left-handed learners, changes to `HAND_HOLD_MS` and the overlap logic.

### What I found in the code

| Where | What it does today |
|---|---|
| `skeleton/ui/components.css` `.bones-preview` | The `<video>` is mirrored with `transform: scaleX(-1)`, with `object-fit: cover` inside an 8:7 box. The tracker feeds the un-mirrored stream (`frameLoop.ts` passes the `video` element to `detectForVideo`). |
| `skeleton/tracker/mirror.ts` `mirrorForPreview` | Flips `x` to `1 - x` on a copy. Side keys are not swapped. `avatar/renderer.ts` `recompute()` runs it, then `normalise(src, opts.mode)`. |
| `skeleton/avatar/geometry.ts` `HAND_SLOT`, `viewFor` | In hand mode (`normalisation: "hand"`, used by abacus) normalisation removes position. Each hand is drawn at a fixed slot chosen by its side key: `left` at x = -2.4, `right` at x = +2.4, never where the hand is in the image. The overlay therefore ignores the mirror flip and shows only the side label. |
| `skeleton/tracker/hands.ts` `toAnatomicalSide` | Swaps MediaPipe's label (`Left` becomes `right`) because the video is un-mirrored. The abacus declares only `hands`, so there are no pose wrists and a single hand is always labelled by this swap (tier 3, "one unassigned hand"). Two hands use a position rule instead: the larger wrist x is the left hand, which is correct for un-mirrored images. |
| `skeleton/tracker/hands.ts` comment and `.kiro/specs/hand-overlap-tracking/design.md` line 43 | The MediaPipe docs say `handedness` "corresponds to the subject's hands, not the viewer; passing a horizontally mirrored image inverts these labels". The design notes that "a literal reading of the docs would not swap" and kept the swap because it was "confirmed on a real camera". |
| `apps/abacus/layout.ts` `rodAtRawX` | Rod 0 (ones) is the image-left third of the raw frame, which is the learner's right. This is anatomically correct, but it is a second, separate statement of the convention. |
| `skeleton/zones/guide.ts`, `render.ts` | Bands are drawn as fractions of the preview box, mirrored with `[1 - hi, 1 - lo]`. The box shows a cropped video (`object-fit: cover`), so a third of the box is not a third of the raw frame the tracker sees. Each band has full height. |
| `skeleton/board/layout.ts` | Board column 0 is the rightmost column. Correct, and independent of the camera. |
| `apps/abacus/hints.ts` `wrongRodHint` | "Move your hand over the Rod for the {ones|tens|hundreds}." Built from the expected rod only. |
| `skeleton/ui/components/banner.ts`, `.bones-pause-banner` | The banner is absolute inside `.bones-you-stack`, over the video. The "wrong rod" message appears in the same panel. |
| `skeleton/shell/lessonScreen.ts` | The camera preview and zone guide are created whenever the manifest has landmarkers and the camera is on. There is no air-mode toggle. The board and keyboard hints sit in `inputHost` under the "You" stack. |

## Bug Analysis

### Current Behavior (Defect)

**Bug 1: overlay on the wrong side**

1.1 WHEN the abacus is in hand mode THEN the overlay's horizontal position comes only from `HAND_SLOT[side]` and never from where the hand is in the frame, so the overlay does not follow the mirrored video at all.

1.2 WHEN a hand is labelled with the wrong side (see 1.4) THEN `HAND_SLOT` draws it on the opposite side, so Felina's real hand (left of the mirrored preview, over Hundreds) is drawn on the right over Ones.

1.3 WHEN the preview is mirrored THEN there is no single place that says how a point in the raw frame becomes a point on screen. The video flip (CSS), the landmark flip (`mirrorForPreview`), the zone flip (`zoneGuide`) and the rod order (`rodAtRawX`, `columnAtX`) each apply the flip on their own. Nothing tests that they agree.

**Bug 2: left/right hand labels swapped**

1.4 WHEN a single hand is the only hand in view and no pose wrist exists THEN `toAnatomicalSide` swaps the MediaPipe label. Felina's right hand, on the right of the mirrored preview, ended up as `left`. The swap also contradicts the two-hand rule in the same file, where the hand with the larger wrist x is assigned `left` by position alone, with no swap. The swap is a guess about the orientation of the label with no second source in the abacus. **(needs human)** to confirm on a real camera after the fix.

1.5 WHEN the required hand is reported as the other side THEN `requiredParts` for `requiredHands: ["right"]` finds no right hand and the gate pauses with "I lost your right hand" while the learner holds that hand up.

1.6 WHEN labels are decided THEN the convention lives in a comment ("un-mirrored video, so swap") in `hands.ts`, with no named constant and no test that fails if the swap and the geometry rule disagree.

**Bug 3: rod zones and rod order**

1.7 WHEN the zone bands are drawn THEN each band is a third of the preview box, but the video is cropped by `object-fit: cover` and the tracker reads thirds of the raw frame. On a 16:9 camera the drawn thirds and the judged thirds differ.

1.8 WHEN the hand is labelled on the wrong side and the overlay is drawn at its slot THEN the learner sees her hand over Ones while the app reports "hundreds". `wrongRodHint` then tells her to move to a rod she is already over.

1.9 WHEN rods and bands are named THEN "Ones, Tens, Hundreds" is the manifest order, "image-left first". The words mean raw-frame left, not what the learner sees. Nobody reading `lesson.json` can tell that Ones is the learner's right.

**Bug 4: zone grid covers the face**

1.10 WHEN the zone guide is drawn THEN every band spans the full height of the frame (`.bones-zone`), so the three outlined columns and their labels sit over the learner's face and head.

**Bug 5: messages cover the work area**

1.11 WHEN the "wrong rod" message appears THEN it is drawn inside the "You" panel over the video and skeleton.

1.12 WHEN tracking is lost THEN the pause banner is positioned `absolute` at the bottom of `.bones-you-stack`, over the video and skeleton, and the manual Pause card is a modal over the whole stage. Both hide the board and the learner.

**Bug 6: touch and keyboard are not the clear primary path**

1.13 WHEN the abacus page opens THEN the camera and zone guide are the first thing in the "You" panel (the camera stack is created before the input host). The tappable board and the keyboard hints are below it and smaller, so a learner without a working camera test sees a camera view and no clear way to play.

1.14 WHEN a learner wants to use the camera THEN there is no on/off control for air mode. The camera runs whenever the app declares landmarkers, so it cannot be left off by default and the labels do not say it is unfinished.

### Expected Behavior (Correct)

**One coordinate convention (defines everything below)**

2.1 The skeleton SHALL define one convention, once, in one module (`skeleton/tracker/convention.ts`, public through `skeleton/index.ts`):

- **Raw frame**: what the tracker sees. Not mirrored. `x` runs 0 to 1, left to right in the image.
- **Displayed frame ("the preview")**: what the learner sees. Mirrored, like a mirror: `xDisplay = 1 - xRaw`. The learner's right hand appears on the right of the preview.
- **Anatomical side**: the learner's own right and left, regardless of how the preview is drawn.
- In the raw frame the learner's right hand is on the image's left, so it has `xRaw < 0.5` when it is on the learner's right. In the preview it has `xDisplay > 0.5`.
- **Rod order**: rod 0 (ones) is the learner's right, and the rightmost column of the displayed preview. Rod 2 (hundreds) is the learner's left. The same order holds on the board.
- A named constant records which orientation the hand labels use (see 2.5), with a comment saying how it was chosen.

The module SHALL export pure helpers, and every consumer SHALL use them and no consumer SHALL flip `x` itself: `toDisplayX(xRaw, mirrored)`, `sideOfDisplayX(xDisplay)`, `sideOfRawX(xRaw)`, `zoneIndexAtRawX(xRaw, zoneCount)` (zone 0 is the learner's right), `displayBand(zoneIndex, zoneCount, mirrored)` and `cropToFrame(...)` (2.8).

**Bug 1**

2.2 WHEN a hand is in view and the preview is mirrored THEN the overlay SHALL be drawn at the horizontal position that matches the video: a hand at the learner's right of the preview SHALL be drawn on the right of the displayed overlay, and a hand at the learner's left on the left. In hand mode, where the normalised landmarks carry no position, the horizontal anchor SHALL come from the wrist's displayed x (through `toDisplayX`), not from a fixed slot chosen by the label. A hand appearing over a zone column SHALL be drawn over that column.

2.3 WHEN the preview is set to unmirrored (the existing `mirror: false` renderer option) THEN the same helpers SHALL put the hand's overlay, the video, the zone bands and the rod labels in the raw order, all together. The preview setting changes only drawing. It never changes the side label of a hand or the rod a hand selects (correctness.md).

**Bug 2**

2.4 WHEN a hand is assigned a side THEN the label SHALL agree with the geometry: a hand whose wrist is on the learner's right (displayed right of centre) SHALL be `right`, and a hand on the learner's left SHALL be `left`. For one hand with no pose wrist, the MediaPipe label SHALL be converted with the single constant from 2.1, set so that the result agrees with the position rule in the two-hand case. A property test (see 2.17) SHALL fail if the label conversion and the position rule can disagree for well-separated hands.

2.5 The constant in 2.1 SHALL be set from the evidence of Felina's real test: her real right hand reached the app as `left`. The label conversion therefore SHALL NOT swap when the un-mirrored video is fed to the tracker (the docs' literal reading, "corresponds to the subject's hands"). This reverses the swap recorded in skeleton-core decision 6 and hand-overlap-tracking design line 43. **(needs human)** Re-check on a real camera: hold up the right hand alone, then the left alone, then both. If it still disagrees, that constant is the only line to change.

2.6 WHEN the required hand is the learner's right hand and it is held up THEN the gate SHALL see it as detected and SHALL NOT pause. The message "I lost your right hand" SHALL appear only when the learner's right hand is genuinely not in view. The first-run-fixes rules (per-item `requiredHands`, compact banner) SHALL stay as they are.

**Bug 3**

2.7 WHEN the hand tip or wrist is at raw x (learner right = low raw x) THEN `zoneIndexAtRawX` SHALL select the zone, and the abacus SHALL select rod 0 (ones) for the learner's right third, rod 1 for the middle and rod 2 (hundreds) for the left third. `rodAtRawX` SHALL call the helper and not keep its own thresholds.

2.8 WHEN the zone bands are drawn over the preview THEN their edges SHALL be computed in the raw frame and mapped through `cropToFrame` to the visible, cropped video box, so a drawn third is the same third the tracker judges (a documented camera aspect, with a fallback to the full box when the video size is unknown). Bands SHALL show their labels in the order the learner sees them: Ones on the right, Hundreds on the left, when mirrored.

2.9 WHEN the "wrong rod" hint is shown THEN it SHALL be chosen from the structured event (expected rod, actual rod) and SHALL NOT be shown when the hand's rod equals the expected rod. It SHALL name the side the learner sees ("the Ones column, on your right"), so the words match the screen.

2.10 The convention SHALL be written in `lesson.json` copy and zone `bands` comments so that "Ones" means the learner's right. The manifest `bands` order (Ones, Tens, Hundreds) is the order of zone indices, with zone 0 on the learner's right (`design.md` states this).

**Bug 4**

2.11 WHEN air zones are shown THEN they SHALL be drawn only in the lower part of the frame, around the beam line (a band of the frame height, for example from the beam line down, with the labels inside it). The upper part, where the face is, SHALL have no outlines and no labels. The manifest zone spec gets a generic optional vertical range (`from`, `to`, fractions of the frame height, defaulting to the full height for other apps). Judging SHALL use the same range through the same helpers, so what is drawn is what is judged.

2.12 WHEN a message, banner or label has to be shown during air mode THEN it SHALL NOT be placed over the face area (the top half of the camera box).

**Bug 5**

2.13 WHEN the "wrong rod" message is shown THEN it SHALL be a small card (at most about 15% of the stage height, one or two lines, body text at least 16px) placed below the work area (below the video and the board), in a live region (`role="status"`, `aria-live="polite"`). It SHALL NOT overlap the video, the overlay or the board.

2.14 WHEN tracking is lost THEN the existing compact banner SHALL be placed below the work area (below the video box, in the page flow) with the same text. WHEN the learner pauses by hand THEN the "Paused" card SHALL be smaller than today (not a full-stage modal), positioned below the work area, with focus moved into it, Esc and a Resume button. It still carries `role="dialog"` and `aria-modal` only if it blocks the page, otherwise `role="region"` with a label (decision below). It SHALL still read as a pause and never as a mistake: no `--danger` colour and no outline on body parts (theme.md).

**Bug 6**

2.15 WHEN the abacus page opens THEN the big, visible, tappable board SHALL be the first and largest element (at least about two thirds of the stage width on desktop, full width on mobile), and the keyboard hints (which keys move which beads, and how to switch rods) SHALL be visible as text beside or below it, not hidden in the Tools tray. Touch and keyboard SHALL work with no camera, no microphone and no permission prompt (accessibility.md).

2.16 WHEN the page opens THEN the camera SHALL be off and not requested. A switch labelled **"Air mode (beta)"** (`role="switch"`, `aria-checked`, off by default, keyboard operable, 44px hit area) SHALL turn on the camera and the zone guide. One sentence beside it SHALL say why the camera is needed before any permission request (theme.md). Turning it off SHALL stop the stream and hide the video, overlay, zones and tracking banners. A generic manifest flag (for example `airOptIn`) SHALL let an app ask for this, with no app name in the skeleton.

**Tests**

2.17 The tests SHALL use synthetic frames and no camera, and run with both `mirror: true` and `mirror: false` preview settings:

- A right hand synthesised at the learner's right (raw x about 0.2) SHALL draw on the right of the displayed overlay when mirrored, be labelled `right`, and select rod 0 (ones).
- A left hand at the learner's left (raw x about 0.8) SHALL draw on the left of the displayed overlay when mirrored, be labelled `left`, and select rod 2 (hundreds).
- With `mirror: false`, the drawn side flips, the label and the rod stay the same.
- A hand at raw x on a zone border, or a frame with no hand, SHALL be `uncertain` or paused, never `mistake` (correctness.md).
- A **property test (fast-check)** over random hand x positions, in both preview settings, SHALL check that overlay side, label and selected rod always agree: for any raw x outside the border tolerance, `sideOfDisplayX(toDisplayX(x))` equals the label equals the side implied by `zoneIndexAtRawX(x)` (right for zone 0, left for the last zone, with the middle zone centred), and that drawing never changes the label or the rod.
- An independent reference table (not generated from the code under test) of x ranges to side and rod SHALL back the property.
- A test that no module other than `convention.ts` contains `1 - x` style flips for landmarks, bands or rods (a grep-style check over the skeleton and the abacus app).
- Zone guide: the drawn band edges equal the judged edges after the crop mapping, for several camera aspects.
- Layout: the zone guide has no element in the upper part of the frame; the wrong-rod card and the pause card are not inside the video box; the air toggle is off at start and requests no stream until switched on; the keyboard hints are present with the camera off.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a lesson is judged THEN judging SHALL CONTINUE TO be pure and deterministic. The language model SHALL CONTINUE TO only phrase text from structured events. Results SHALL CONTINUE TO be `correct`, `mistake` or `uncertain`, and tracking loss SHALL CONTINUE TO never count as a mistake or as correct (correctness.md).

3.2 WHEN the first-run-fixes behaviours run THEN the per-item `requiredHands` rule, the loss debounce, the resume hold, the compact non-modal tracking banner (text, calm wording, no focus trap) and the manual Pause dialog behaviour SHALL CONTINUE TO work. Only their position and size change.

3.3 WHEN hands come together THEN `HAND_HOLD_MS`, overlap flags, duplicate-label flags and the pose-wrist tier SHALL CONTINUE TO work. The geometric tiers (pose wrists, continuity, two-hand position rule) keep their order and thresholds.

3.4 WHEN Bones Sign runs (pose and hands, `normalisation: "body"`) THEN its overlay, labels and checkers SHALL CONTINUE TO work. Body-mode landmarks already carry position, so only the single mirror convention is shared. Sign signs, citations and recordings are untouched (sign-accuracy.md).

3.5 WHEN step 0 (two apps on the hub: Phantom Abacus and Bones Sign) applies THEN the hub, the hidden Ghost Writer and Air Braille apps, and their direct routes SHALL CONTINUE TO work, and their tests SHALL CONTINUE TO pass.

3.6 WHEN the board is used by touch or keys THEN column 0 SHALL CONTINUE TO be the rightmost column, beads SHALL move as now, and the keyboard map and Braille keyboard fallback (F/D/S, J/K/L) SHALL CONTINUE TO work.

3.7 WHEN the mirrored preview is shown THEN it SHALL CONTINUE TO be dimmed to about 25% and mirrored by CSS only, and the mirror SHALL CONTINUE TO never change anatomical left and right (correctness.md).

3.8 WHEN the abacus-solver work in progress is used THEN its files, specs and tests SHALL CONTINUE TO be unchanged, except for anything that reads rod order or zone thresholds directly (it SHALL call the shared helpers).

3.9 WHEN the skeleton changes THEN skeleton-boundary rules SHALL CONTINUE TO hold: no app names or ids in `/skeleton`, apps use only `skeleton/index.ts`, no `any` in public API types, and `scripts/check-boundaries.mjs` passes.

3.10 WHEN the UI changes THEN theme.md and accessibility.md SHALL CONTINUE TO hold: tokens only, AA contrast, 48px buttons, visible focus, `prefers-reduced-motion`, text with every colour signal, nothing overflowing horizontally at 320px, and every spoken prompt captioned.

## Root Cause

1. **Bug 1.** In hand mode normalisation discards position, and `HAND_SLOT` places each hand by its label, so the overlay never reflects the mirrored video. The mirror flip applies to `x`, but nothing reads that `x` for placement. The overlay is only as right as the label.
2. **Bug 2.** `toAnatomicalSide` swaps the label on the belief that MediaPipe's label assumes a mirrored image. Felina's run shows the opposite for the un-mirrored feed. With only `hands` declared there is no pose wrist, so a single hand depends entirely on this one swap. The two-hand position rule in the same file already has the opposite orientation, so the code disagrees with itself.
3. **Bug 3.** The convention (raw left is learner's right, rod 0 is rightmost) is repeated in `rodAtRawX`, `zoneGuide`, `mirrorForPreview`, `columnAtX` and the CSS, with a different crop for the drawn bands and the judged frame. The message is built from the expected rod only, so a wrong label produces a wrong-looking hint.
4. **Bug 4.** `.bones-zone` has no vertical range, and the zone spec has only a horizontal list and a line.
5. **Bug 5.** The banner, the "wrong rod" message and the pause card are positioned inside the `.bones-you-stack` or as a stage modal, because the first-run-fixes spec put the banner at the bottom edge of the stack.
6. **Bug 6.** The lesson screen builds the camera stack first whenever landmarkers exist, and has no opt-in switch.

## Decisions made without the user

- **Convention.** The displayed frame is mirrored (`xDisplay = 1 - xRaw`). The learner's right is the right of the preview, rod 0 (ones) is the rightmost column, zone 0 is the learner's right. This is what you asked for, and I kept the current raw-frame fact (learner's right is image-left) because the camera is not mirrored before tracking.
- **Remove the label swap.** Your screenshots show the swapped result for one right hand, and the MediaPipe docs read literally do not swap for un-mirrored input. I chose to make the constant "no swap" instead of adding a second correction. This reverses skeleton-core decision 6. I could not run a camera, so it is **(needs human)**. The constant is the one line to flip if a retest disagrees.
- **Hand-mode overlay position.** I draw the overlay at the wrist's displayed x rather than keeping the label-based slot. The alternative (keeping slots and only fixing the label) is simpler but means the overlay can never sit over the hand in the video, which is what you saw.
- **Zone height range.** I used an optional `from` and `to` on the zone spec instead of an app-specific rule. The exact range (around the beam, lower part of the frame) needs a visual check **(needs human)**.
- **Crop mapping.** I assumed the camera frame is wider than the 8:7 preview box and cropped on the sides. If the video size is unknown, the code uses the full box.
- **Message placement.** All three (wrong rod, tracking banner, manual pause card) go below the work area in the page flow. The manual pause card stays a dialog but is smaller; I chose `role="dialog"` only if it blocks the page. This changes the "Paused state" wording in theme.md; I will update theme.md when the spec is built.
- **Documentation.** The convention goes in this spec's `design.md` (to be written when you approve the requirements) and in `.kiro/steering/tech.md` under Conventions (a short bullet), with a pointer from theme.md's Layout section. I did not edit steering now, because you asked for the spec file only.
- **Air mode opt-in.** The skeleton gets a generic `airOptIn` flag and a switch labelled "Air mode (beta)", off by default. Other apps without the flag keep their current behaviour.
- **Hints wording.** "the Ones column, on your right" uses the app's own copy and the learner-visible side, and only when the mirrored preview is on. With the preview unmirrored, it names the column by its label only.
- **No AWS, no git, no secrets.** Nothing here deploys, creates resources or stores credentials.
