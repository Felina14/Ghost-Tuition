# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Ghost Tuition is two apps on one skeleton: Phantom Abacus (learn) and Photo Run (play). The shared idea is: Bones shows it, you try it, code checks it, the help fades.

Photo Run (`/apps/run`, shown to users as "Photo Run") lets a player take or upload a photo, tap three things in it (a Hero, a Monster to dodge, a Treasure to grab), and turns each tap into a cut-out Sticker. The photo becomes the backdrop of a 3-lane endless runner on a 2D canvas. Bones runs the first stretch as a demo, then the player runs. Code judges every hit. The skeleton's `supportLevels` fade the help.

This spec adds one generic part to `/skeleton` (tap-to-cut on a still image, a sound-cue output, and a still-image picker) and one app in `/apps/run`. Nothing else is added. All code is written fresh from this spec. Terms from `skeleton-core` and `skeleton-extensions` keep their meaning. Hidden apps (Bones Sign, Ghost Writer, Air Braille) are not touched.

Rules that apply throughout: `skeleton-boundary.md` (no app names in `/skeleton`; the app uses only the public API), `correctness.md` (deterministic judging, named constants), `accessibility.md`, `theme.md`, `tech.md`.

## Glossary

- **Photo**: The image the player takes or uploads. It stays in memory on the device.
- **Scene**: A Photo or a Sample_Scene, plus its three Tap_Points.
- **Sample_Scene**: One of three original Halloween scenes drawn as SVG by this project, with default Tap_Points.
- **Tap_Point**: A normalised point `{x, y}` (0..1 of the image) for one Role.
- **Role**: `hero`, `monster` or `treasure`.
- **Cutter**: The skeleton part that turns an image and a Tap_Point into a Sticker.
- **Mask**: The per-pixel foreground result of the MediaPipe Interactive Segmenter for one Tap_Point.
- **Sticker**: A transparent image of the cut-out with a white outline.
- **Mask_Verdict**: The pure function `(maskStats | failure) -> use_mask | rounded_crop`.
- **Rounded_Crop**: The fallback Sticker: a rounded-rectangle crop around the Tap_Point with the same white outline.
- **Lane**: An integer `-1`, `0` or `1` (left, centre, right as the player sees them).
- **Row**: One spawn: a set of Lane contents (empty, monster, treasure).
- **Safe_Lane**: A Lane in a Row that holds no monster.
- **Run_State**: `{seed, lane, lives, score, speed, distance, rows, status}`. Updates are a pure function `step(state, input, dt)`.
- **Seed**: An integer that makes spawning deterministic through a seeded pseudo-random generator.
- **Demo_Stretch**: The first Rows, played by Bones.
- **Sound_Cue**: A named short beep (`grab`, `hit`, `lane`, `end`) played by the skeleton.

## Requirements

### Requirement 1: Tap-to-cut (task 1)

**User Story:** As a player, I want to tap a thing in my photo and get a clean sticker of it, so that the game uses my own picture.

#### Acceptance Criteria

1. THE Cutter SHALL run the MediaPipe Interactive Segmenter from the `@mediapipe/tasks-vision` package already in the repository, in the browser, with no server and no upload.
2. THE Cutter SHALL load the segmenter wasm and model through the same pinned, overridable URL configuration and loading path as the existing landmarkers (`skeleton/tracker/config.ts` and `landmarkers.ts`), adding one model URL entry.
3. WHEN given an image and a Tap_Point, THE Cutter SHALL return a Sticker and a record `{usedFallback, reason, maskCoverage}`.
4. THE Mask_Verdict SHALL return `rounded_crop` WHEN the segmenter throws, fails to load, or returns no mask, with reason `failure`.
5. THE Mask_Verdict SHALL return `rounded_crop` WHEN the Mask covers less than `MASK_MIN_COVERAGE` of the image, with reason `tiny`.
6. THE Mask_Verdict SHALL return `rounded_crop` WHEN the Mask covers more than `MASK_MAX_COVERAGE` of the image, with reason `whole_photo`.
7. OTHERWISE THE Mask_Verdict SHALL return `use_mask`.
8. THE Cutter SHALL define `MASK_MIN_COVERAGE`, `MASK_MAX_COVERAGE`, the Rounded_Crop size and corner radius, and the outline width as named constants, each with a comment on how the value was chosen.
9. THE Cutter SHALL draw the same white outline on a mask Sticker and on a Rounded_Crop.
10. THE Cutter SHALL release the segmenter and image data when the Scene is closed and SHALL send nothing to any server.
11. THE project SHALL include a dev-only check page, not linked from the hub and absent from production builds, that loads two or three test images, applies fixed Tap_Points, and shows side by side the Sticker, the Mask and whether the fallback was used and why, so the cut-outs can be judged by eye.

### Requirement 2: Photo and Scene setup

**User Story:** As a player, I want to use my own photo or a ready-made scene, so that I can play at once.

#### Acceptance Criteria

1. THE skeleton SHALL provide a still-image picker that returns an image from the camera capture input or from an uploaded file, with a keyboard-operable control and a text label for each path.
2. THE picker SHALL NOT use the live tracking camera, MediaPipe landmarkers or any server, and SHALL keep the image on the device.
3. WHEN a Photo is chosen, THE app SHALL ask for three taps in order (Hero, Monster, Treasure), SHALL show a text prompt for each, and SHALL allow a keyboard path that moves a crosshair with the arrow keys and confirms with Enter.
4. THE app SHALL show each resulting Sticker with an Undo control for the last tap.
5. THE app SHALL ship three Sample_Scenes drawn as original SVG by this project, with no third-party image, each with a default Tap_Point for every Role, so the game can be played without a Photo.
6. THE app SHALL offer the Sample_Scenes as the first choice and "Use my photo" as a second choice.
7. THE app SHALL tell the player in one sentence that the photo stays on the device and is never uploaded.

### Requirement 3: Run rules

**User Story:** As a player, I want a simple three-lane runner that is always fair.

#### Acceptance Criteria

1. THE app SHALL provide `step(state, input, dt)` as a pure function with no clock, random or canvas access other than the Seed.
2. THE Lane SHALL stay within -1..1 after every step.
3. THE spawner SHALL leave at least one Safe_Lane in every Row, at every support level.
4. THE Run_State SHALL start with 3 lives and SHALL never hold fewer than 0 lives.
5. WHEN lives reach 0, THE run SHALL end in that same step and SHALL accept no further input.
6. THE score SHALL never decrease.
7. THE speed SHALL rise slowly with distance up to a named maximum.
8. THE same Seed and the same input sequence SHALL give the same run, Row for Row.
9. WHEN the player's Lane holds a monster as the Row reaches the player, THE app SHALL remove one life once for that Row; WHEN it holds a treasure, THE app SHALL add score once for that Row.
10. THE hit test SHALL be deterministic code, and SHALL NOT depend on pixels, the Sticker or the model.

### Requirement 4: Controls and drawing

**User Story:** As a player, I want to steer with keys or taps and see a road in my photo.

#### Acceptance Criteria

1. THE app SHALL accept the Left Arrow and `A` keys to move one Lane left, and the Right Arrow and `D` keys to move one Lane right.
2. WHEN the player taps the left half or right half of the stage, THE app SHALL move one Lane left or right.
3. THE app SHALL work with the keyboard alone and with touch alone, and SHALL NOT require the camera.
4. THE app SHALL draw the Photo as the backdrop and a pseudo-3D road with a vanishing point, on a 2D canvas.
5. THE app SHALL draw the Hero, monsters and treasures as Stickers with their white outline, scaled by distance.
6. THE app SHALL show lives, score and the current support level as text as well as icons.
7. THE skeleton SHALL provide Sound_Cues with Web Audio and no audio files, off when voice and sound are off, and the app SHALL request them only through the public API.
8. WHILE `prefers-reduced-motion: reduce` or Motion off applies, THE app SHALL replace screen shake and flashes with a static indicator and a text line, and SHALL keep the run playable at the same rules.
9. EVERY Sound_Cue SHALL have a matching on-screen caption.
10. THE app SHALL keep a canvas text alternative (an `aria-live="polite"` region) that announces lane contents of the next Row, lives and score changes.

### Requirement 5: Skeleton fit

**User Story:** As a learner, I want Bones to show me first and then let me try, with less help each level.

#### Acceptance Criteria

1. THE app SHALL be a `lesson.json`, a checker or interpreter module, a theme and `index.ts`, and SHALL import only from the `skeleton` public API (`skeleton-boundary.md`).
2. THE skeleton additions in Requirement 1 and 2 and the Sound_Cue output SHALL be generic, SHALL be exported from `skeleton/index.ts`, and SHALL contain no app names or ids.
3. THE app SHALL declare `supportLevels` L1 to L4 in its manifest with these settings: L1 slow with a glowing arrow on the Safe_Lane; L2 slow with a faint arrow; L3 no arrow; L4 faster with two monsters per Row (still at least one Safe_Lane).
4. THE app SHALL reuse the lesson loop, the coach bubble and the recap, and SHALL map mistakes and successes through the existing structured events, with the bubble text built deterministically.
5. THE Demo_Stretch SHALL be played by Bones on the same stage as a labelled demo ("Bones shows you"), SHALL end before the player runs, and SHALL NOT change the player's score or lives.
6. WHEN the player ends a run with 0 lives or reaches the item goal, THE skeleton recap SHALL show the result as stars computed by a pure function of recorded attempts.
7. Support level changes SHALL follow the existing rule (mistakes move towards L1, a streak of clean runs moves away from it).
8. THE arrow cue SHALL use a shape and a text label as well as colour, and SHALL be removed (not dimmed) at L3 and above.
9. THE app SHALL carry `order` 2 and SHALL NOT be `hidden`, so that it appears on the hub after Phantom Abacus. Bones Sign, Ghost Writer and Air Braille SHALL remain `hidden`.
10. THE app's info sheet SHALL state that the photo never leaves the device, that Photo Run is a game and a practice companion, and the limits of the cut-out.

### Requirement 6: Tests

**User Story:** As a maintainer, I want the rules proven, so that the game never cheats a player.

#### Acceptance Criteria

1. THE project SHALL include fast-check property tests, each with at least 100 runs, for these properties: a spawned Row always leaves at least one Safe_Lane; Lane never leaves -1..1; lives never go below 0 and the run ends exactly when lives reach 0; score never decreases; the same Seed gives the same run.
2. THE project SHALL include property tests for the Mask_Verdict: failure, tiny and nearly-whole-photo inputs give `rounded_crop`, and any coverage between the two thresholds gives `use_mask`, compared with an independent reference written separately from the implementation.
3. THE project SHALL include a unit test that the app imports only from the public API and that `/skeleton` names no app.
4. THE project SHALL include a test that every Sample_Scene has a Tap_Point for each Role inside 0..1.
5. THE Cutter's image work SHALL be tested through pure helpers (coverage, outline geometry, crop bounds) that need no browser; the segmenter call SHALL be reviewed on the dev-only check page.

## Task order (at most 9 top-level tasks)

1. Tap-to-cut: Cutter, Mask_Verdict, segmenter model entry, outline, Rounded_Crop, dev-only check page, and their tests (Requirement 1, 6.2, 6.5).
2. Still-image picker and tap setup flow, with undo and keyboard path (Requirement 2, except Sample_Scenes).
3. Three SVG Sample_Scenes with default Tap_Points, and their test (Requirement 2.5, 6.4).
4. Run rules: seeded spawner, `step`, hit test, and property tests (Requirement 3, 6.1).
5. Controls, pseudo-3D road drawing, Stickers on the road, live-region text (Requirement 4.1 to 4.6, 4.10).
6. Sound_Cues in the skeleton, captions, reduced-motion behaviour (Requirement 4.7 to 4.9).
7. Lesson manifest, support levels L1 to L4, arrow cue, Bones demo stretch (Requirement 5.1 to 5.5, 5.7, 5.8).
8. Recap, info sheet, hub registration after Phantom Abacus (Requirement 5.6, 5.9, 5.10).
9. Boundary and accessibility checks, README line, final test run (Requirement 6.3).

## Decisions made without the user

- Cutting lives in `/skeleton` (generic "tap a point on a still image, get a sticker"), because apps may not use MediaPipe directly. Sound_Cues and the still-image picker are also generic skeleton additions.
- The still-image picker uses a plain `<input type="file" accept="image/*">` with and without `capture`, not the tracking camera, so the tracker is never started for Photo Run.
- The interactive segmenter model URL is added beside the existing model URLs in `config.ts` (the model name and version are confirmed in the design step with Context7).
- Threshold values for `MASK_MIN_COVERAGE` and `MASK_MAX_COVERAGE` are set in the design from the dev-only check page results, not guessed here.
- Photo Run has no camera input, so `landmarkers` is empty and tracking loss never applies (as allowed by skeleton-extensions Requirement 1.5).
- Checking hits is a pure function on Lane and Row position, so the Sticker image never affects judging.
- `order` 2 puts the app right after Phantom Abacus; the hub filter already hides `hidden` apps.
- Only `requirements.md` and `.config.kiro` are written now; `design.md` and `tasks.md` follow after review, with tasks capped at the 9 listed above.
- The "item goal" for the recap is a fixed number of Rows per run, set in the lesson manifest.
