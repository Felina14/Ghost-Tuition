# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them in older specs are historical.

## Introduction

Approved by Felina on 3 Dec 2026, after reading the `/skeleton` usage audit (`_planning/skeleton-audit.md`, not in git). Her words: "The skeleton can't have a soroban. The abacus app can. If the skeleton contains it, it is not a skeleton at all."

The audit found three kinds of code in `/skeleton` that do not belong there:

1. **Dead code** that neither app uses: checker parts for poses, sequences and landmarks, the camera-frame types, the pose, hand and DTW constants, the file player, unused exports, files with no importer, the unused `keys` manifest field, the illustration module, the styleguide page and the empty `reward` folder.
2. **Photo Run code**: the still-image picker, the playfield layout and the MediaPipe segmenter loader.
3. **Phantom Abacus code**: the board, the demonstration panel and step player, the bone hand overlay, strokes, typed answer, practice, free practice, prompt, the look layout and its CSS, the value readout, the pop banner, effects and the transcript.

This spec removes the first kind, moves the second and third into `/apps/run` and `/apps/abacus`, and adds a build check so the rule cannot be broken again. The look and behaviour of the Hub, Phantom Abacus and Photo Run do not change.

**The rule:** `/skeleton` holds only what both apps use, or what the host page and the Hub need for both. Nothing in `/skeleton` may know what a rod, a bead, a sum, a lane, a photo or a sticker is.

The abacus screen becomes the app's own work area through `stageArt.mountWork`, the way Photo Run already works.

**Re-slicing approved (3 Dec 2026).** Felina approved the re-slicing proposed in the `TANGLED:` lines under tasks 3, 4 and 5: the abacus groups could not move one at a time, so the work is done as three generic hooks first, then one task that rebuilds the abacus screen as the app's own work area and deletes the Look bar branch. Her decision stands: the skeleton must not contain a soroban. Moves are plain file moves in the working tree. The driver commits with git, which records them as renames. Terms defined in skeleton-core, skeleton-extensions and lean-skeleton keep their meaning here.

## Glossary

- **Skeleton**: the code in `/skeleton`, the template both apps run on.
- **Public_API**: `skeleton/index.ts`, the only import surface for apps.
- **Work_Area**: the part of the lesson stage an app draws and owns, mounted through `stageArt.mountWork`.
- **Dead_Code**: a module, export, constant, type, manifest field, route or file that no non-test code outside itself uses.
- **Domain_Word**: any of `rod`, `bead`, `soroban`, `abacus`, `lane`, `sticker`, `photo`, matched as whole words, case-insensitive, with plurals (`rods`, `beads`, `lanes`, `stickers`, `photos`).
- **Boundary_Check**: `scripts/check-boundaries.mjs`, run by the build.
- **Allow_List**: an explicit list in the Boundary_Check of permitted Domain_Word occurrences, each with a written reason.
- **Baseline**: the screenshots in `_planning/shots/baseline`, taken at 1280x720 by the driver.
- **Driver**: the person or script that commits each task with git and re-takes the screenshots.
- **Green**: `npm test` and `npm run build` both pass.

## Requirements

### Requirement 1: The rule and the safe order

**User Story:** As Felina, I want the skeleton to contain only what both apps share, so that it is a real template and not an abacus with a second app attached.

#### Acceptance Criteria

1. THE Skeleton SHALL contain only code that both apps use, or that the host page and the Hub need for both apps.
2. THE Skeleton SHALL contain no code that knows what a rod, a bead, a sum, a lane, a photo or a sticker is.
3. THE work SHALL proceed in this order: remove Dead_Code, move the Photo Run code, add the three generic hooks, rebuild the abacus screen as the app's own Work_Area in one task, extend the Boundary_Check, update the scaffold hook, update the docs, run the final check.
4. WHEN a task ends, THE repository SHALL be Green.
5. WHEN a module moves, THE tests of that module SHALL move with it and keep passing.
6. THE work SHALL move files as plain file moves in the working tree and SHALL NOT copy a file and delete the original in a way that loses its history. The Driver commits with git.
7. THE work SHALL NOT run git, deploy anything to AWS, create AWS resources or put credentials in any file.
8. THE work SHALL NOT add features, change the Look bar, change copy or change behaviour.

### Requirement 2: Remove code that neither app uses

**User Story:** As a maintainer, I want dead code gone, so that the skeleton's line count shows what it really does.

#### Acceptance Criteria

1. THE work SHALL delete `checker/pose`, `checker/sequence`, `checker/features`, `checker/landmarks` and `checker/collector` with their tests, and SHALL remove their wiring from the session controller and the `features` option from the app registry.
2. THE work SHALL delete `player/player.ts` and its tests, and SHALL keep only the types that `player/controls.ts` needs, moved into `controls`.
3. THE work SHALL delete `types/frame.ts` and `types/handFlags.ts`.
4. THE work SHALL delete every constant with no non-test user, including `POSE_*`, `HAND_*`, `DTW_*`, `CONFIDENCE_THRESHOLD`, `RECORDING_FRAME_RATE_HZ`, `MIN_SEQUENCE_FRAMES`, `MIN_FEATURE_VISIBLE_FRAMES`, `DEFAULT_POSE_TOLERANCE` and `UNCERTAIN_MARGIN`, and the constant tests that only covered them.
5. THE work SHALL remove every export from `skeleton/index.ts` that no app and no skeleton module uses.
6. THE work SHALL delete files with no importer, among them `a11y/shortcutKey.ts`, `board/move.ts` (unless the abacus board uses it, in which case it moves with the board), `home/tabOrder.ts`, `ui/components/badge.ts`, and `manifest/print.ts` if only tests use it.
7. THE work SHALL delete the empty `skeleton/reward` folder.
8. THE work SHALL delete `illustration/` and the illustration half of `manifest/keysIllustration.ts`.
9. THE work SHALL remove the unused `keys` field from the manifest type, parser and every `lesson.json`.
10. WHEN the `keys` field is removed, THE keyboard delivery in `session/keys.ts` SHALL keep delivering Left, Right, Up, Down, B, Enter, Backspace and Escape to the abacus.
11. IF the ghost coach skin has no user, THEN THE work SHALL delete it, and THE ambient ghosts and the paused-card ghost character SHALL stay.
12. THE work SHALL delete the styleguide page and its route.
13. WHEN a deletion makes a test file empty or meaningless, THE work SHALL delete that test file.
14. THE Hub, Phantom Abacus and Photo Run SHALL look and behave as in the Baseline.

### Requirement 3: Photo Run owns its photo, playfield and model loader

**User Story:** As Felina, I want the skeleton to have no MediaPipe, so that the template stays small and an app that needs a model loads it itself.

#### Acceptance Criteria

1. THE work SHALL move `skeleton/stillImage` into `apps/run`.
2. THE work SHALL move `skeleton/stage/playfield.ts` and its test into `apps/run`.
3. THE work SHALL move the segmenter loader in `skeleton/mediapipe` and its tests into `apps/run`.
4. WHEN the moves are done, THE Skeleton SHALL contain no `@mediapipe/*` import and no `mediapipe` folder.
5. THE Public_API SHALL no longer export the moved modules, and `apps/run` SHALL import them from its own files.
6. THE skeleton-boundary steering file SHALL say: the skeleton has no MediaPipe, and an app that needs a model loads it itself.
7. THE skeleton-boundary steering file SHALL drop the exception that lets an app reach MediaPipe through the skeleton loader, and `apps/run` SHALL be allowed to import `@mediapipe/*` itself.
8. THE photo cutting, the picker, the three Halloween scenes and the run SHALL look and behave as in the Baseline.

### Requirement 4: The abacus screen is the app's own Work_Area

**User Story:** As an app author, I want each app to draw its own work through `mountWork`, so that the lesson screen stays generic.

#### Acceptance Criteria

1. THE Phantom Abacus app SHALL mount its board, hand overlay and look layout through `stageArt.mountWork`, as Photo Run does.
2. THE work SHALL move these into `apps/abacus`: the board, the demonstration panel, the step player and its view, the bone hand overlay, strokes with the touch canvas and the typed answer, practice, free practice, prompt, `stage/lookLayout`, the board styling of `ui/look.css`, `ui/components/valueReadout`, `ui/components/popBanner`, `fx` and the transcript module, each with its tests.
3. WHERE the step player or the pop banner is generic enough for a third app (Bones demonstrates a sequence of steps; a result banner pops), THE work SHALL keep that generic core in the Skeleton with no board knowledge, and SHALL record it as a decision in this spec. OTHERWISE THE work SHALL move it.
4. THE `lessonScreen.ts` file SHALL keep only the generic parts: top bar, progress row, Bones and his bubble, Tools tray, pause, settings and info sheets, and the mounting of the app's Work_Area.
5. THE work SHALL be done in two steps (re-slicing approved by Felina, 3 Dec 2026): first the three generic hooks of design.md (an app-supplied layout, app-supplied chrome, and the display fields of the work state and work view), each with a test and no behaviour change; then one task that rebuilds the abacus screen as the app's own Work_Area, moves the abacus code with its tests, and deletes the Look bar branch of `lessonScreen.ts`.
6. WHEN each of the two steps ends, THE abacus SHALL work from wherever its code now lives, and SHALL NOT be left half moved.
7. WHEN each of the two steps ends, THESE abacus features SHALL look and behave as in the Baseline: bead clicks, the Check button, the keys Left, Right, Up, Down, B, Enter, Backspace and Escape, "Ask Bones any sum", the demonstration of 47 + 38 on the same board, "Your turn", "Correct!", the wrong-rod outline and label, Next, and the Tools tray.
8. THE moved code SHALL import only from the Public_API and from the app's own files, as skeleton-boundary.md requires.
9. IF a new generic hook is needed in the Skeleton (for example a way for the Work_Area to register keyboard keys or Tools tray items), THEN THE work SHALL add it generically with no Domain_Word, and SHALL record it as a decision.
10. IF the move cannot be finished cleanly, THEN THE work SHALL stop at the last Green state, leave the abacus whole, and add a line starting `TANGLED:` to `tasks.md` that says exactly what is tangled.

### Requirement 5: The Boundary_Check enforces the rule

**User Story:** As Felina, I want the build to fail if a domain word comes back into the skeleton, so that the rule keeps holding.

#### Acceptance Criteria

1. THE Boundary_Check SHALL fail the build WHEN a file under `/skeleton` contains a Domain_Word in code, CSS or comments.
2. THE Boundary_Check SHALL scan `.ts`, `.tsx`, `.css`, `.json` and `.html` files in `/skeleton`, tests included.
3. IF an occurrence is truly unavoidable, THEN THE Boundary_Check SHALL accept it only when the file and the word are in the Allow_List with a written reason.
4. THE Allow_List SHALL start empty and SHALL stay empty unless the work finds a case that cannot be rephrased.
5. THE Boundary_Check SHALL fail the build WHEN a file in `/apps/<a>` imports from `/apps/<b>` where a differs from b, by a relative path or by an alias.
6. THE Boundary_Check SHALL keep every check it has today.
7. THE Boundary_Check SHALL expose its matching functions so Vitest can test them without touching the file system.
8. THE tests SHALL cover, for the Domain_Word rule: each word, plural forms, upper and lower case, a hit inside a comment, no hit inside a longer word (for example "photograph" is not "photo", "belane" is not "lane"), and an Allow_List entry passing.
9. THE tests SHALL cover, for the app rule: a cross-app import fails, an import of the same app passes, and an import of the Public_API passes.
10. THE Boundary_Check message SHALL name the file, the line and the word or import.

### Requirement 6: The scaffold hook gives a new app its own Work_Area

**User Story:** As an app author, I want a new app to start with `mountWork`, so that I copy the right pattern.

#### Acceptance Criteria

1. THE scaffold-app hook and its template SHALL create, for a new app, a `lesson.json`, a checker, a theme, an `index.ts` and a minimal Work_Area module mounted through `stageArt.mountWork`.
2. THE template SHALL import only from the Public_API.
3. THE template SHALL contain no Domain_Word in the Skeleton and no code that the Boundary_Check rejects in an app.
4. WHEN the hook runs on a sample lesson, THE generated app SHALL pass the Boundary_Check, type-check and build.

### Requirement 7: Docs state the rule and the real numbers

**User Story:** As a reader, I want the docs to say what the skeleton is and how big it is, so that the claim is honest.

#### Acceptance Criteria

1. THE README, `.kiro/steering/structure.md`, `.kiro/steering/skeleton-boundary.md` and `.kiro/steering/product.md` SHALL state the rule: `/skeleton` holds only what both apps use, and nothing in it knows a rod, a bead, a sum, a lane, a photo or a sticker.
2. THE docs SHALL list the new module layout of `/skeleton`, `apps/abacus` and `apps/run`.
3. THE docs SHALL give the line counts, the bundle size and the tracked file count that the final task measured, each with how it was measured.
4. THE docs SHALL say that the abacus is the app's own, mounted through `mountWork`.
5. THE docs SHALL NOT claim a number that was not measured.

### Requirement 8: Final check

**User Story:** As Felina, I want evidence that the skeleton shrank and nothing broke.

#### Acceptance Criteria

1. THE final task SHALL run the tests, the build and the Boundary_Check, and all three SHALL pass.
2. THE final task SHALL report the bundle size against 564407 bytes before.
3. THE final task SHALL report the tracked file count against 679 before, using the number the Driver supplies.
4. THE final task SHALL report non-blank, non-comment line counts for `/skeleton` (16,638 before), `apps/abacus` (1,150 before) and `apps/run` (3,571 before), measured with `scripts/stats`.
5. THE Driver SHALL put the final screenshots next to the Baseline.
6. THE final screens at 1280x720 SHALL match the Baseline: the Hub, the abacus at rest, mid-demonstration of 47 + 38, "Your turn", "Correct!", a wrong answer with the rod outlined and labelled, the Tools tray, the Photo Run picker, the sticker screen, a run in play and the "Caught!" overlay.

## Decisions made without the user

1. **Spec shape.** Requirements, tasks and `.config.kiro` only, with no `design.md`, because the work is moves and deletions and the brief asks for no design. Tasks are 9 top-level tasks.
2. **Scan scope of the Domain_Word rule.** It scans `.ts`, `.tsx`, `.css`, `.json` and `.html` including tests, because a leaked word in a test is still a skeleton that knows the word. The Allow_List starts empty.
3. **Cross-app imports.** Detected by path (a relative path or alias that resolves into another `/apps/<name>`), the simplest check that needs no parser.
4. **Generic step player and pop banner.** Decided in the task that moves them: if, after removing board knowledge, fewer than about 40 lines of generic logic remain, they move whole. Otherwise the generic core stays and the board parts move. Either way the choice is recorded in `tasks.md`.
5. **New generic hooks.** Added only when a move would otherwise break the lesson screen (for example for keys or Tools tray items). Each is named generically and recorded in `tasks.md`.
6. **`board/move.ts`.** Treated as dead unless the abacus board imports it, then it moves with the board.
7. **Ghost coach skin.** Deleted only if a search shows no importer outside its own folder and tests. The ambient ghosts and the paused-card ghost stay.
8. **Mention of "lane" and similar words in unrelated meanings** (for example "lane" in CSS comments) are rephrased, not allow-listed.
9. **Line counts.** Measured with the existing `scripts/stats`, so they are comparable with the "before" numbers.
10. **Screenshots.** The Driver compares after every task, not only after the abacus tasks, because Section (a) also touches shared wiring.
11. **Styleguide.** Removed whole, with its route and its tests, because the brief lists it as dead.
12. **The `keys` field.** Removed from the manifest and from `lesson.json`. Keyboard delivery stays in `session/keys.ts` with a fixed key set, the simplest option that keeps the abacus keys working.
