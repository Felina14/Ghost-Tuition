# Requirements Document

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

This spec polishes Photo Run (`/apps/run`, route `#/run`) after the first real play test. It adds no new feature. It covers four things, in this order, and each maps to the tasks listed under "Task order".

1. **Difficulty.** Felina lost all 3 lives in about 6 seconds with one key press on Level 1. Level 1 becomes slow enough for a first-time player, and a collision costs exactly one life.
2. **Drawing.** The run scene is repainted in layers (photo backdrop that melts into a ground, road, speed bands, shadows, bobbing stickers, canvas HUD and canvas overlays). Generic canvas pieces go in `/skeleton`.
3. **Cutter and flow.** Masks are cleaned before each sticker, the fallback to a rounded crop is stricter, each sticker can be redone with "Tap again", and the whole flow (choose photo, tap three stickers, Play) lives inside `#/run`.
4. **Screen clean-up.** Panels and controls that do not belong on the Photo Run screen are removed through a generic app setting.

The steering files apply and are not repeated: skeleton-boundary (no app names or ids in `/skeleton`, apps use only the public API), correctness (judging is deterministic and unit-tested, thresholds are named constants with a comment, property tests with fast-check), accessibility (keyboard, captions, reduced motion, colour never the only signal), theme and Look bar (tokens, one screen, no scrolling at 1280x720 and on a phone, at most 25 words at rest outside Bones's bubble, the work object fills at least 55% of the screen). Everything in lean-ui stays: one screen, no scrolling, Tools tray, ambient ghosts outside the work area. Every file is written fresh by Kiro. No git commands are run, nothing is deployed to AWS, no AWS resource is created and no credential or secret is written to any file.

Terms defined in `.kiro/specs/photo-run` keep their meaning here. Checks marked **(needs human)** cannot be judged by a unit test and must be done by a person on a real device or by eye.

## Glossary

- **Run_Screen**: The Photo Run screen at `#/run` from intro to recap.
- **Playfield**: The generic skeleton canvas stage that Photo Run draws into (`skeleton/stage/playfield.ts`).
- **Draw_Surface**: The narrow canvas-context type the skeleton exposes for pure painting (a `Pick` of `CanvasRenderingContext2D`).
- **Paint_Run**: The pure function `paintRun(surface, inputs)` in `apps/run/draw` that paints one frame. It reads only its inputs and never the clock, random numbers or the DOM.
- **Visual_Lane**: A number, eased by the stage towards `state.lane` at about `VISUAL_LANE_RATE` (16 per second). View-only. Never part of Run_State and never read by judging code.
- **Horizon**: The y position of the far end of the road on the Playfield.
- **Layer**: One numbered painting step of Paint_Run, back to front (Requirement 5).
- **Invulnerability_Window**: The short time after a collision in which further collisions cost nothing.
- **Level_Speed**: The road speed of a level in Playfield heights per second or the unit the existing `levels.ts` uses.
- **Mask_Cleaner**: The pure function that turns a Mask and a Tap_Point into a cleaned Mask.
- **Ragged_Ratio**: `perimeter^2 / area` of the cleaned Mask, in pixels of the mask grid.
- **Tray_Slot**: One sticker (hero, monster or treasure) in the setup tray.
- **Chrome_Setting**: A manifest setting that hides the generic lesson controls and panels for an app (Requirement 12).
- **Synthetic_Image**: A small test mask or image built in code by a test, not a photo file.

## Task order

| Task | Subject | Requirements |
|---|---|---|
| 1 | Difficulty and one life per monster | 1, 2 |
| 2 | Skeleton: generic drawing support | 3, 4 |
| 3 | Run scene layers, road, arrow, tokens | 5, 6 |
| 4 | View effects, canvas HUD, canvas overlays, reduced motion | 7, 8 |
| 5 | Mask clean-up | 9 |
| 6 | Stricter fallback | 10 |
| 7 | "Tap again" | 11 |
| 8 | One flow inside `#/run` | 12 |
| 9 | Screen clean-up and final check | 13, 14 |

## Requirements

### Requirement 1: Level 1 is survivable (task 1)

**User Story:** As a first-time player, I want Level 1 to be slow, so that I can learn the game before I lose.

#### Acceptance Criteria

1. THE Run_State level table SHALL give Level_Speed values with L1 < L2 < L3 < L4 strictly.
2. THE Level 1 speed, row spacing and first-row delay SHALL be set so that the scripted first-time player of criterion 3 survives at least `MIN_FIRST_TIME_SURVIVAL_S` (30 seconds).
3. THE test suite SHALL include a scripted first-time player that stays in one lane, presses nothing until a monster Row is within a reaction delay of `FIRST_TIME_REACTION_S` (named constant, chosen from a slow human reaction time of about 0.6 s), then moves one lane, and SHALL assert that this player has lives left after 30 simulated seconds at Level 1 from several fixed seeds.
4. THE speed, spacing, reaction delay and survival constants SHALL be named constants with a comment on how each value was chosen.
5. THE test suite SHALL assert, with a property test over seeds, that no Level 1 Row set makes both outer lanes and the centre lane monsters at once (a Safe_Lane always exists), as in the existing spawn rules.

### Requirement 2: One monster costs one life (task 1)

**User Story:** As a player, I want one monster to cost one life, so that a single mistake does not end the run.

#### Acceptance Criteria

1. WHEN the hero collides with a monster, THE step function SHALL reduce `lives` by exactly 1 and SHALL start an Invulnerability_Window of `INVULNERABLE_S` seconds.
2. WHILE the Invulnerability_Window is running, THE step function SHALL NOT reduce `lives` and SHALL NOT remove a treasure grab, and SHALL still allow treasure to be collected.
3. THE test suite SHALL include a property test over seeds, lanes and time steps (including large `dt`) that one monster Row causes at most one life lost, and that `lives` never falls by more than 1 within any `INVULNERABLE_S` interval.
4. THE test suite SHALL assert that holding a key (repeated lane input) does not cause more than one life lost per monster.
5. THE Invulnerability_Window SHALL be a named constant with a comment, shall be at least the time one Row needs to pass the hero at Level 4 speed, and SHALL be stored in Run_State so that Paint_Run can show a blink (a static dimmed hero under reduced motion).
6. THE hit SHALL still produce the existing sound cue, shake and flash, once per life lost.

### Requirement 3: Skeleton drawing support (task 2)

**User Story:** As an app author, I want the generic drawing surface to support gradients, curves and rotation, so that an app can paint a richer scene through the public API.

#### Acceptance Criteria

1. THE Draw_Surface type SHALL include `createLinearGradient`, `ellipse`, `rotate` and `quadraticCurveTo` in addition to the members it has now.
2. THE Playfield SHALL accept an aspect ratio option, and Photo Run SHALL pass `16/10`.
3. THE Playfield SHALL accept a generic `maxWidth` option in CSS pixels, and Photo Run SHALL pass `1120`.
4. WHEN the viewport is narrower than `maxWidth`, THE Playfield SHALL be as wide as the viewport allows and keep its aspect ratio, with no horizontal overflow at 320 px.
5. THE Playfield SHALL be sized so that the Run_Screen has no scrolling at 1280x720 and on a phone viewport, and so that the Playfield fills at least 55% of the screen.
6. THE Draw_Surface and Playfield additions SHALL contain no App name, App id or App-specific branch, SHALL use no `any` type, and SHALL be exported only through `skeleton/index.ts`.
7. THE tests SHALL assert the new members exist on the type (a compile-time check or a fake surface that implements exactly the Pick), that the aspect and `maxWidth` options change the computed size, and that existing callers without the options keep their present size.

### Requirement 4: Run-specific drawing helpers stay pure (task 2)

**User Story:** As a maintainer, I want the painting to be testable without a browser, so that layer order and sizes stay right.

#### Acceptance Criteria

1. Paint_Run SHALL remain a pure function of its inputs: the state, the images, the size, `visualLane`, a `reducedMotion` flag and a time value passed in by the caller, with no clock, random or DOM access inside it.
2. THE tests SHALL use a recording fake Draw_Surface that logs each call, so that layer order, fill styles, alpha values and sizes can be asserted.
3. WHEN called twice with equal inputs, Paint_Run SHALL produce identical call logs.
4. THE `apps/run/draw` code SHALL import only the `/skeleton` public API (skeleton-boundary).

### Requirement 5: Scene layers (task 3)

**User Story:** As a player, I want a scene that looks like a place I run through, so that the game feels alive.

#### Acceptance Criteria

Paint_Run SHALL paint these Layers in this order, back to front:

1. Layer 1: fill the whole canvas with the background colour (`--bg-night` token value).
2. Layer 2: the photo at full opacity (`BACKDROP_ALPHA` becomes 1), cover-fitted into the band from the top to Horizon plus 20% of the canvas height only, shifted sideways by `PARALLAX_PX` (14 px) times Visual_Lane.
3. Layer 3: a vertical gradient from transparent background colour to solid background colour between Horizon minus 12% and Horizon plus 8% of the canvas height, and solid background colour from there to the bottom, so that the photo melts into the ground and never shows behind the road.
4. Layer 4: the ground, from Horizon to the bottom, a gradient from dark blue to dark green.
5. Layer 5: the road as one filled, opaque shape built from `roadEdges`, from the far end to below the bottom edge, with a gradient from dark purple (far) to lighter purple (near).
6. Layer 6: `SPEED_BAND_COUNT` (about 14) translucent white bands (alpha 0.045) across the road, spaced evenly in depth, sliding towards the player as `state.distance` grows, computed purely from the state.
7. Layer 7: the road edges as amber lines `ROAD_EDGE_PX` (6) wide, and two lane dividers as white dashes (alpha 0.55) that move with `state.distance` and get thicker near the player.
8. Layer 8: the Rows from far to near. Under every sticker a dark ground shadow (ellipse, alpha 0.45). Sticker heights at the player line are a share of the canvas height: monster `0.42`, hero `0.38`, treasure `0.20`. Treasure has an amber glow (`shadowBlur` about 24) and bobs gently. Monsters sway a few degrees. Stickers fade in over the first tenth of the road (alpha ramps from 0 to 1).
9. Layer 9: the hero, which bobs while running and leans towards the lane it is moving to, using Visual_Lane.

THE sizes, alphas, band count, parallax and fade fractions SHALL be named constants with a comment on how each was chosen. Colours SHALL come from design tokens where one exists (Requirement 6).

THE tests SHALL assert, on the call log, the order of Layers, that Layer 2 is drawn with alpha 1 and is clipped above `Horizon + 20%` of the height, that Layer 5 is opaque and extends below the bottom edge, that no photo draw happens after Layer 3, that each sticker has a shadow call before its image, and that the sticker size shares are 0.42, 0.38 and 0.20.

THE tests SHALL assert with a property test that Layer 6 positions are a pure function of `state.distance`, repeat with the band spacing, and move towards the player as `distance` grows.

### Requirement 6: Tokens, road shape, arrow (task 3)

**User Story:** As a maintainer, I want the colours in tokens and the safe-lane arrow on the road, so that the theme stays consistent and the player knows where to go.

#### Acceptance Criteria

1. THE colours used by Paint_Run SHALL come from the design tokens in `skeleton/ui/tokens.css` where one exists (background, bone, amber, danger, mint and so on).
2. WHERE no token exists (ground blue and green, road purples, band white, shadow), THE app theme SHALL define run-specific tokens, and Paint_Run SHALL read them through the theme and not hard-code them.
3. THE app theme SHALL override only the allowed `--accent-warm` and decoration, and the new run tokens SHALL be decoration.
4. THE contrast test over text and background pairs SHALL keep passing, and the HUD text colour on the darkest and lightest scene colours SHALL be at least 4.5:1 (the dark outline of Requirement 7 counts as the background).
5. THE `roadEdges` tests SHALL be updated to the new Playfield size and 16/10 aspect, and SHALL assert that the road is wider near the player than at the horizon and that the near edge lies below the bottom edge.
6. THE arrow SHALL be drawn on the road surface in the Safe_Lane, larger than now, and SHALL stay deterministic, with its arrow tests updated to the new sizes. THE arrow SHALL also have a text equivalent in the live region.

### Requirement 7: View-only effects, HUD and overlays (task 4)

**User Story:** As a player, I want clear feedback when I grab or get hit and a score I can see on the game itself, so that I never look away from the road.

#### Acceptance Criteria

1. THE view-only effects SHALL live in `apps/run/play/stage.ts` and SHALL NOT be stored in Run_State or read by judging code.
2. WHEN the player grabs treasure, THE stage SHALL emit about `SPARK_COUNT` (14) amber sparks and a pop text `+10` that rises and fades, or `+10 x3` (with the real streak number) on a streak of 3 or more.
3. WHEN the player is hit, THE stage SHALL show a rising red `Ouch!` pop text and keep the existing shake and flash. THE text SHALL be placed with an outline or a label so that colour is not the only signal.
4. THE canvas SHALL show hearts at the top left (filled and empty, red with a dark outline, filled differs from empty by shape or fill and not only colour), the score at the top right, and a thin speed bar under the score, all in the display font at about 26 px with a 6 px dark outline.
5. THE DOM header SHALL stay for screen readers and be hidden visually (not `display: none` and not `aria-hidden`).
6. THE live region SHALL announce lives, score and the end result as text, and SHALL not depend on the canvas.
7. BEFORE the run, THE canvas SHALL show a dim overlay of alpha `OVERLAY_ALPHA` (0.62), the text `Run, monster, run!` and the text `Press an arrow key or tap to start`. AFTER the run it SHALL show `Caught!` or `You made it!` with the score.
8. THE overlay text SHALL also exist as caption or live-region text, because the canvas is not accessible. Every spoken prompt SHALL keep its on-screen caption.
9. THE overlay and HUD together SHALL show at most 25 words at rest outside Bones's speech bubble, and THE overlay SHALL not cover the pointer targets needed to start.
10. THE tests SHALL assert the pop text strings for streaks of 1, 2, 3 and 5, the spark count, that effects expire after a fixed lifetime, that effects do not change Run_State, and that the HUD draws the right number of filled and empty hearts for each `lives` value.

### Requirement 8: Reduced motion (task 4)

**User Story:** As a player who is sensitive to motion, I want the scene calm, so that the game is comfortable.

#### Acceptance Criteria

1. WHEN reduced motion is on (OS setting or the Motion toggle), THE scene SHALL show no bob, no sway, no lean, no sparks, no shake and no sliding bands.
2. WHEN reduced motion is on, pop texts SHALL appear and fade without moving, and the Invulnerability_Window SHALL show a static dimmed hero and not a blink.
3. THE bands, dividers and parallax under reduced motion SHALL be drawn at a fixed phase and with parallax 0, and the road SHALL still convey the lanes.
4. THE tests SHALL assert on the call log that with `reducedMotion` true there is no `rotate` call for sway or lean, no spark draws, and that two frames with different `distance` and time differ only in the Rows and not in band, bob or sway offsets.
5. THE Motion toggle SHALL keep working during the run and SHALL be able to turn motion off but never on against the OS setting.

### Requirement 9: Mask clean-up (task 5)

**User Story:** As a player, I want the cut-out to be one clean shape, so that the sticker does not carry bits of the background.

#### Acceptance Criteria

1. BEFORE each sticker is made from a Mask, THE Mask_Cleaner SHALL keep only the connected region (4-connected) that contains the Tap_Point, or when the Tap_Point is not in the Mask, the region nearest to the Tap_Point.
2. THE Mask_Cleaner SHALL drop every other region, fill holes smaller than `MASK_HOLE_FILL_MAX_PX` (in mask pixels, or as a fraction of the region area, whichever the constant is named for), and smooth the edge with a small fixed-size morphological step of `MASK_SMOOTH_RADIUS_PX`.
3. THE constants SHALL be named with a comment on how each was chosen.
4. THE Mask_Cleaner SHALL be a pure function, in `/skeleton` (generic, no app names), exported through the public API, and SHALL run on the device only.
5. THE property tests SHALL assert: (a) the result is one connected region that contains the Tap_Point or, when the Tap_Point is outside the input Mask, is the nearest region; (b) the result has no hole smaller than the fill limit; (c) cleaning is idempotent (`clean(clean(m, p), p)` equals `clean(m, p)`); (d) the result is a subset of the input Mask plus filled holes and edge smoothing only, and no new region is created; (e) an empty Mask gives an empty result.
6. THE tests SHALL include Synthetic_Images with loose fragments and with small holes that show these properties by example, so that the property tests are not the only evidence.
7. IF the cleaned Mask is empty, THEN THE Cutter SHALL treat it as no mask (reason `failure`) and use the Rounded_Crop.

### Requirement 10: Stricter fallback (task 6)

**User Story:** As a player, I want a rounded crop when the automatic cut is a messy blob, and a clear reason, so that I do not see a bad cut labelled "cut out".

#### Acceptance Criteria

1. THE Mask_Verdict SHALL work on the cleaned Mask and SHALL return `rounded_crop` WHEN the Ragged_Ratio is above `MASK_MAX_RAGGED_RATIO`, with reason `ragged`.
2. THE Mask_Verdict SHALL return `rounded_crop` WHEN the bounding box of the cleaned Mask covers more than `MASK_MAX_BBOX_COVERAGE` (about 0.40) of the photo, with reason `too_big`.
3. THE existing verdicts (`failure`, `tiny`, `whole_photo`) SHALL keep working and keep their reasons.
4. THE reason SHALL be shown to the player in plain text next to the sticker, for example "Rounded crop: the cut-out was too ragged", and the sticker SHALL NOT be labelled "cut out" when a Rounded_Crop was used.
5. THE constants SHALL be named with a comment on how they were chosen. `MASK_MAX_RAGGED_RATIO` SHALL be tuned so that the Synthetic_Image of a ragged blob (many thin arms, like a spider tapped on a house with lights and pumpkins) falls back with reason `ragged`, and the Synthetic_Image of a clean object (a filled disc, a rounded blob such as a cloth ghost or a pile of pumpkins) is still cut. A perfect disc has a Ragged_Ratio of `4*pi`, about 12.6; the limit SHALL be chosen well above the clean objects and below the ragged blob, and the values used SHALL be written in the comment.
6. THE tests SHALL assert the Ragged_Ratio of a disc, a square and a ragged shape, that the verdict is a pure function of the mask stats, and a property test that the verdict does not change when the cleaned Mask is translated inside the photo.
7. THE tests SHALL cover each reason with one example and SHALL assert that the verdict order is deterministic when more than one limit is crossed (the order is `failure`, `tiny`, `whole_photo`, `too_big`, `ragged`).
8. Real-photo evidence: on a night photo of a decorated house a tapped spider came out as a ragged blob and was labelled "cut out", while a cloth ghost and a pumpkin pile cut cleanly. Judging the tuned limits on those real photos is **(needs human)**; the unit tests use Synthetic_Images only and make no claim about real photos.

### Requirement 11: "Tap again" (task 7)

**User Story:** As a player, I want to redo just one sticker, so that I do not start over when one cut is bad.

#### Acceptance Criteria

1. EACH Tray_Slot in the setup tray SHALL have a button labelled "Tap again" with an accessible name that includes the role (for example "Tap again for the monster").
2. WHEN the button is activated, THE setup SHALL ask for one new tap on the photo for that Role only, keep the other stickers and Tap_Points unchanged, and replace only that sticker after the new tap.
3. WHILE a re-tap is pending, THE setup SHALL show text saying which role is waited for, and Escape SHALL cancel the re-tap and keep the old sticker.
4. THE button SHALL be reachable and operable by keyboard with a visible focus ring, SHALL have a hit area of at least 44 px, and SHALL be disabled with a text reason while the cutter is busy.
5. THE re-tap SHALL go through the same Mask_Cleaner and Mask_Verdict path as the first tap.
6. THE tests SHALL assert that redoing one slot leaves the other two Tray_Slot stickers and Tap_Points identical, and that Escape restores the old sticker.

### Requirement 12: One flow inside `#/run` (task 8)

**User Story:** As a player, I want to choose a photo, tap three stickers and press Play on one screen, so that I do not need a developer page.

#### Acceptance Criteria

1. THE Run_Screen intro SHALL show "Use your own photo" as an obvious control next to the three sample scenes, with the same visual weight as one scene card, keyboard operable, and with one sentence that the photo stays on the device.
2. WHEN the player picks a photo, THE flow SHALL ask for three taps (hero, monster, treasure) with a caption for each, and SHALL show each sticker with its reason text and its "Tap again" button.
3. AFTER the three stickers exist, THE flow SHALL show one clear primary "Play" button. WHEN activated, THE run SHALL start with that photo as the backdrop and those stickers as hero, monster and treasure.
4. WHEN a sample scene is chosen, THE flow SHALL use its default Tap_Points and the same "Play" step.
5. THE "Play" button SHALL be disabled with a text reason until all three stickers exist, and a missing camera SHALL never block it (the app needs no camera).
6. THE flow SHALL work on touch, mouse and keyboard, and SHALL NOT depend on the dev page. The dev page and its route SHALL stay as they are, dev-only.
7. THE photo SHALL stay in memory on the device and SHALL NOT be uploaded or stored.
8. THE flow SHALL put no more than one primary button on a screen (Look bar) and SHALL keep the tools in the Tools tray.
9. THE tests SHALL cover the step sequence (choose, tap three times, Play), that Play is disabled before three stickers, that "Tap again" returns to the right step, and that the run state starts from the chosen photo and stickers, using fake images and a fake cutter.

### Requirement 13: Screen clean-up through a generic setting (task 9)

**User Story:** As a player, I want the game to be the first thing I see, so that I am not looking at panels and controls that do not apply.

#### Acceptance Criteria

1. THE manifest SHALL accept an optional generic setting (named `chrome`, with a list of parts to hide, or a boolean `minimalChrome`; the simplest that fits the manifest parser) that hides the generic lesson parts, and THE manifest parser SHALL return an error naming the field path for an unknown value.
2. WHEN the setting is on for an app, THE shell SHALL not render: the "Bones hasn't learned this one yet - record it in Author Mode" panel, the empty "No camera needed here" box, and the generic Retry, Undo, Redo, Ask Bones and Start controls (including a disabled Start).
3. THE setting SHALL be generic: `/skeleton` SHALL name no app and SHALL contain no app id or app-specific branch for it.
4. THE Photo Run manifest (`lesson.json`) SHALL turn the setting on.
5. WHEN the setting is off or absent (every other app), THE shell SHALL render exactly what it renders now, which a regression test SHALL assert for at least one other manifest.
6. THE game canvas SHALL be the first thing on the Run_Screen after the intro and the setup flow, and Bones's demo SHALL be the opening stretch of the run (the Demo_Stretch of the photo-run spec) and not a separate panel.
7. THE tests SHALL assert, with a manifest that has the setting and a manifest that does not, which elements exist in the rendered shell, and the parser error for an unknown value.
8. THE Tools tray, Settings sheet, info sheet, Motion toggle, voice toggle and pause control SHALL stay available as before.

### Requirement 14: Final screen check (task 9)

**User Story:** As Felina, I want the finished screen to match its brief, so that I can show it.

#### Acceptance Criteria

1. THE final report SHALL check the Run_Screen against its brief at 1280x720 and SHALL state what the screen shows: what fills the screen, sizes, colours, motion, and what must NOT appear.
2. AT 1280x720 the Playfield SHALL be the largest element, SHALL fill at least 55% of the screen, SHALL have no bordered grey panel around it, and the page SHALL NOT scroll, on the intro, the setup, the run and the end screens.
3. AT 1280x720 AND on a phone viewport (360x640) THE screen SHALL NOT show the removed items of Requirement 13, and SHALL show no horizontal overflow at 320 px.
4. THE screen SHALL keep ghosts and the bat outside the Playfield keep-out rectangle, and the FPS governor SHALL keep working.
5. THE `npm test` and the type check SHALL pass, and the `stats` script SHALL still run.
6. THE following SHALL be marked **(needs human)** in the report and are not claimed as verified by tests: the look of the scene and the stickers on a real screen, frame rate on a real phone, the cutter result on real photos (including the night house photo), Level 1 feel for a first-time player on real input, touch on a real phone, and sound.
7. THE tests SHALL include a layout check using the existing viewport helper or a DOM size check for the Run_Screen at 1280x720 and 360x640 for the structural claims above, and SHALL not claim to prove pixels.

## Decisions made without the user

1. **Task count.** Nine top-level tasks, in the order you gave (difficulty, drawing, cutter and flow, clean-up), with the drawing work split into three tasks (skeleton, scene, effects and HUD) and the cutter work into four (clean-up, fallback, Tap again, flow).
2. **Numbers not in the brief.** Level 1 survival is 30 s; the first-time player's reaction delay is about 0.6 s; the invulnerability window is a named constant at least as long as one Row takes to pass at Level 4. The exact values are chosen in the design, with a comment.
3. **Where the invulnerability lives.** In Run_State, so the pure step function enforces "one monster, one life" and Paint_Run can show it. It is not a view-only effect.
4. **Mask regions.** 4-connected, kept by the tap, nearest region if the tap is outside the mask. Hole fill and smoothing use fixed-size steps with named constants.
5. **Fallback order.** `failure`, `tiny`, `whole_photo`, `too_big`, `ragged`. The ragged limit is tuned on Synthetic_Images; a disc is about 12.6. Tuning on real photos is left to a human.
6. **Cleaner location.** The Mask_Cleaner is generic and sits in `/skeleton` next to the Cutter, exported through the public API.
7. **Setting name.** One generic manifest setting for hiding generic lesson parts; the simplest form that the manifest parser accepts is used (a boolean `minimalChrome` if a list is not needed).
8. **Paint_Run time input.** The caller passes a time value and a `reducedMotion` flag, because bob and sway need time and Paint_Run must stay pure.
9. **Pop text and sparks** are view-only and live in `play/stage.ts`, as you specified, with fixed lifetimes. Their exact lifetimes and the spark speed are named constants.
10. **Run tokens.** Ground, road, band, shadow and glow colours become run-specific tokens in the app theme as decoration; colours with an existing token reuse it.
11. **Dev page** stays as the dev-only check page. The player flow in `#/run` is built fresh and does not import the dev page.
12. **Scope of the report.** Visual, real-photo, real-device and sound checks are marked (needs human) and nothing here claims them as verified.
13. **No `tasks.md` or `design.md`** is written yet, because the brief asked for the requirements file and the config file only; the task table above is the plan for them.
