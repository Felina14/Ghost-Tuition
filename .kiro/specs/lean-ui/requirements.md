# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Ghost Tuition is two apps on one skeleton: **Phantom Abacus** (learn) and **Photo Run** (play). Bones shows it, you try it, code checks it, the help fades. This spec, `lean-ui`, makes the screens match that: a two-door Hub, one no-scroll screen per app, a small camera window, and a few ghosts that never cover the work.

It is a small change on top of `.kiro/specs/immersive-ui` (tasks 1 and 2: constants, tokens, manifest fields `route`, `infoSheet`, `cameraFreePath`, the router), `first-run-fixes` and `camera-mirror-fix`. It reuses them and adds no new scope. Nothing here changes judging, tracking, voice or any Checker. Every generic piece lives in `/skeleton` and names no App (skeleton-boundary.md). Where a requirement here conflicts with a later immersive-ui requirement (for example four doors on the Hub), this spec wins for the current release, and the other doors return when their Apps leave `hidden`.

Terms from skeleton-core, skeleton-extensions and immersive-ui keep their meaning here.

## Glossary

- **Door**: One focusable Hub link to an App route.
- **Visible_Apps**: The Apps whose manifest does not set `hidden: true`.
- **Screen**: The full-height page of one route (`#/abacus`, `#/run`, `#/author`).
- **Work_Area**: The element the learner works on: the abacus board or the runner canvas. Its bounding rectangle is the **Work_Rect**.
- **Corner_Camera**: The small camera preview window shown only while Air mode is on.
- **Primary_Action**: The one large button for the current step (for example "Show me", "I'm done", "Start").
- **Tools_Tray**: The collapsible tray from immersive-ui that holds every other control.
- **Ghost_Sprite**: One drifting ghost of the ambient layer (an SVG moved by CSS transforms).
- **Motion_Setting**: The resolved on/off value of `--motion-ok`, from `prefers-reduced-motion` and the Motion toggle.
- **Viewport_Set**: The two test viewports `1280x720` (desktop) and `390x844` (phone).

## Requirements

### Requirement 1: Two-door Hub

**User Story:** As a learner, I want to see only the two things Ghost Tuition does today, so that I know where to go.

#### Acceptance Criteria

1. THE Hub SHALL show one Door per Visible_App and one more Door, "Make your own lesson", linking to `#/author`.
2. THE Hub SHALL order the Visible_Apps with Phantom Abacus first and Photo Run second, using the existing `featured` manifest ordering and no App name in `/skeleton`.
3. THE manifest of Bones Sign SHALL set `hidden: true`, and the Hub SHALL NOT show a Door for it, Ghost Writer or Air Braille.
4. WHILE an App is `hidden`, THE direct route of that App SHALL still open (development use) and ALL code and tests of that App SHALL stay.
5. THE README of Bones Sign SHALL state at its top that Bones Sign is experimental and not in the current release, and SHALL keep its practice-companion statement.
6. THE Hub SHALL show the product name "Ghost Tuition", the one-line tagline and exactly one footer line: "Ghost Tuition is a practice companion, not a replacement for teachers."
7. THE Hub SHALL draw a simple night scene of a moon, hills and a little fog, in inline SVG from the Tokens, behind the content. Text SHALL sit on a `--bg-panel` surface.
8. THE Hub SHALL NOT show app UI, camera controls or load errors.
9. WHEN the Hub is built, THE Skeleton SHALL show Doors for Visible_Apps only, so adding a third Visible_App adds a Door with no code change.
10. THE hero sub-line SHALL name only the Visible_Apps, as "Abacus and Photo Run, taught by Bones, for anyone your hands can learn." (supplied by the host, not by `/skeleton`), and SHALL NOT mention sign, writing or Braille.
11. THE Hub SHALL NOT show the title, id, icon or description of any hidden App anywhere on the page (hero, Doors, status line, footer or scene), so the Hub and the hidden Apps' names never meet.

### Requirement 2: One route per screen, back works

**User Story:** As a learner, I want each app on its own address, so that the Back button and a shared link work.

#### Acceptance Criteria

1. THE Skeleton SHALL serve the Hub at `#/`, Phantom Abacus at `#/abacus`, Photo Run at `#/run` and Author Mode at `#/author`, using the immersive-ui `parseRoute` and `startHashRouter` unchanged.
2. WHEN the hash changes, THE Skeleton SHALL show exactly one Screen, tear down the previous one first, and set the document title with `routeTitle`.
3. WHEN the learner presses the browser Back button after opening a Door, THE Skeleton SHALL return to the Hub.
4. IF the hash names an unknown or reserved route, THEN THE Skeleton SHALL show the Hub with the existing unknown-route message.
5. THE route id of Photo Run SHALL be `run` (its folder name, with no new manifest field).

### Requirement 3: One Screen, no scrolling

**User Story:** As a learner on a laptop or a phone, I want everything on one screen without scrolling, so that I never lose the board.

#### Acceptance Criteria

1. THE Screen of each App SHALL have no page scroll at 1280x720 and at 390x844: the document scroll height SHALL NOT exceed the viewport height and its scroll width SHALL NOT exceed the viewport width.
2. THE Work_Rect SHALL lie fully inside the viewport (all four edges) at both Viewport_Set sizes, with the Screen at rest and with the Tools_Tray closed.
3. THE Work_Area SHALL be the centre of the Screen and the largest element on it.
4. WHILE the viewport is 900px wide or more, THE Skeleton SHALL place Bones and his speech bubble beside the Work_Area.
5. WHILE the viewport is narrower than 900px, THE Skeleton SHALL place Bones and his speech bubble below the Work_Area, and the Work_Area SHALL keep its full size.
6. THE Skeleton SHALL size the Screen with `100dvh` and `overflow: hidden` on the Screen shell, and SHALL size the Work_Area by flex, so the Work_Area shrinks to fit and is never clipped.
7. THE Skeleton SHALL show ONE Primary_Action at a time, and every other control (Retry, Undo, Clear, typing, language, captions log, settings) SHALL live in the Tools_Tray.
8. WHEN the Tools_Tray opens, THE Skeleton SHALL show it as an overlay panel that does not move or resize the Work_Area, and Esc SHALL close it and return focus to its toggle.
9. THE layout rules SHALL be one pure function in `/skeleton` that returns the Work_Rect and teacher placement from the viewport size, so they are unit-testable without a browser.
10. Nothing on the Screen SHALL overflow horizontally at 320px width.
11. THE Skeleton SHALL show a control for an input only when the active App declares that input in its manifest `inputs`: the pen control, Done and Clear for `air` or `touch` strokes, the typed-answer field and Submit for `typed` answers, and the language selector and hold-to-talk control for `voice`. An App that declares none of them SHALL show none of them. A control that does apply SHALL be in the Tools_Tray unless it is the one Primary_Action.
12. WHILE the viewport is 1280x720 or larger, THE Skeleton SHALL show the Work_Area, the result feedback of the current attempt (for example "Correct!"), Bones's speech bubble and the control that asks Bones a question, all inside the viewport without scrolling, with the feedback, bubble and ask control beside the Work_Area. Under 900px wide they SHALL be directly below the Work_Area.
13. THE counter board SHALL leave a clear gap of `BOARD_BEAM_GAP` (a named constant in the board layout, with a comment on how its value was chosen) between the beam and the nearest bead of the upper and of the lower section, so that no bead rectangle overlaps the beam or another bead in any board state.

### Requirement 4: Corner camera in Air mode

**User Story:** As a learner who turns on Air mode, I want a small camera window, so that the camera does not take the screen.

#### Acceptance Criteria

1. WHILE Air mode is off, THE Skeleton SHALL NOT show the Corner_Camera, zones, calibration or tracking messages, and SHALL NOT start the camera (immersive-ui "Touch first, camera optional").
2. WHILE Air mode is on, THE Skeleton SHALL show the camera preview mirrored and dimmed in a Corner_Camera of at most 25% of the viewport width and at most 25% of the viewport height, anchored to a screen corner.
3. THE Corner_Camera SHALL NOT overlap the Work_Rect at either Viewport_Set size, and SHALL NOT add scrolling.
4. THE Corner_Camera SHALL keep the one coordinate convention of camera-mirror-fix: the preview is mirrored visually, and left and right anatomy, zones and rods are decided only by `convention.ts`.
5. IF the camera is off or denied, THEN THE Skeleton SHALL show the existing text placeholder and the non-camera path, with no Corner_Camera.
6. THE pause and tracking-loss messages SHALL stay in the status dock of camera-mirror-fix and SHALL NOT sit over the Work_Area or the Corner_Camera.

### Requirement 5: A few drifting ghosts

**User Story:** As a child, I want a few friendly ghosts floating around, so that the place feels haunted but calm.

#### Acceptance Criteria

1. THE Skeleton SHALL show between 2 and 4 Ghost_Sprites per Screen, using `AMBIENT_HUB_GHOSTS` on the Hub and `AMBIENT_STAGE_GHOSTS` on an App Screen.
2. THE Ghost_Sprites SHALL be inline SVG moved by CSS transforms only, with no per-frame layout reads, `aria-hidden="true"`, `pointer-events: none` and no focus.
3. THE Skeleton SHALL give the ambient layer the keep-out rectangles of the Work_Rect, the Corner_Camera, the speech bubble and any open dialog or tray, each grown by `AMBIENT_KEEP_OUT_MARGIN_PX`.
4. THE Skeleton SHALL place and move Ghost_Sprites so that no Ghost_Sprite rectangle overlaps the Work_Rect, at every placement, at both Viewport_Set sizes. IF no free band fits a sprite, THEN THE Skeleton SHALL show fewer sprites (never fewer than zero) rather than overlap.
5. WHEN the Motion_Setting is off (`prefers-reduced-motion: reduce` or the Motion toggle is off), THE Skeleton SHALL show the Ghost_Sprites static at fixed positions outside the keep-out rectangles, with no animation and no fog drift.
6. THE Motion toggle SHALL be in the top bar (and on the Hub), with an accessible name, `aria-pressed` and an icon change. THE toggle SHALL turn motion off but SHALL NOT turn it on against the OS setting.
7. WHEN the tab is hidden, THE Skeleton SHALL pause the ambient motion.
8. THE ambient layer SHALL show no bat, no more than 4 sprites in total, and no flash faster than 3 per second.

### Requirement 6: Reuse, no new scope

**User Story:** As the maintainer, I want this change to stay small, so that the release stays lean.

#### Acceptance Criteria

1. THE change SHALL reuse the immersive-ui constants, Tokens, manifest fields and router, and the first-run-fixes and camera-mirror-fix pieces (status dock, `convention.ts`, card disclaimer), and SHALL add a constant only where an existing one does not fit, each with a comment on how its value was chosen.
2. THE change SHALL NOT alter any Checker, the gate, tracking, voice, the lesson engine or any lesson content.
3. THE change SHALL add no App name, App id or App-specific branch to `/skeleton`, and SHALL NOT add any import from `/apps/*` into `/skeleton` (skeleton-boundary.md).
4. THE change SHALL add no AWS resource, no deployment step and no credential in any file.
5. THE change SHALL keep every existing test green, and SHALL change an existing test only where it asserts the old four-door Hub, and then only to assert the Visible_Apps rule of Requirement 1.

### Requirement 7: Accessibility of the lean screens

**User Story:** As a learner who uses a keyboard or a screen reader, I want the same lean screen to work for me.

#### Acceptance Criteria

1. THE Screen SHALL be fully operable by keyboard in this tab order: top bar, Work_Area, speech bubble, Primary_Action, Tools_Tray toggle, with a visible focus ring.
2. THE speech bubble SHALL be `aria-live="polite"` and SHALL carry the caption of every spoken prompt.
3. THE Primary_Action SHALL be at least 56px tall, and every other control at least 44px by 44px.
4. THE Doors SHALL each be one focusable link with an accessible name, and the Hub SHALL be usable with the keyboard alone.
5. THE new styles SHALL use only existing Tokens, and the Token contrast test SHALL still pass.

### Requirement 8: Styleguide

**User Story:** As a maintainer, I want to see the new parts in one place.

#### Acceptance Criteria

1. THE `/styleguide` route SHALL show the two-door Hub scene, the lean Screen at desktop and phone widths with the Work_Area, Bones and bubble, one Primary_Action and a closed and an open Tools_Tray, the Corner_Camera with a placeholder image, and the Ghost_Sprites with and without motion.
2. THE styleguide SHALL need no camera, voice or network, SHALL be keyboard-navigable and SHALL name no App in `/skeleton`.

### Requirement 9: Tests

**User Story:** As a maintainer, I want the layout promises checked by tests.

#### Acceptance Criteria

1. THE route tests SHALL check that `#/`, `#/abacus`, `#/run` and `#/author` each build exactly one Screen, that a Back step returns to the Hub, and that an unknown hash shows the Hub.
2. THE Hub test SHALL check that the Doors are the Visible_Apps in order (Phantom Abacus, Photo Run) plus "Make your own lesson", that Bones Sign, Ghost Writer and Air Braille have no Door, and that the footer line appears once.
3. THE layout test SHALL check, with the pure layout function, that for the Viewport_Set sizes the Work_Rect lies inside the viewport, that total content height does not exceed the viewport height, that the Corner_Camera does not intersect the Work_Rect, and that placement is beside at 900px and up and below under 900px. A property-based test (fast-check) SHALL check the same for random viewports from 320x480 up to 1920x1080.
4. THE reduced-motion test SHALL check that with the Motion_Setting off the ambient layer has no animation and fixed sprite positions, and that the toggle never enables motion against the OS setting.
5. THE ghost test SHALL check, with fast-check over random viewports and Work_Rects, that no Ghost_Sprite rectangle (with its bob amplitude) overlaps the Work_Rect or another keep-out rectangle, and that the sprite count is 2 to 4 or fewer when no space is free.
6. THE manifest test SHALL check that every real `apps/*/lesson.json` still loads through `discoverRegistry` and that `apps/sign/lesson.json` sets `hidden: true`.
7. THE full existing test suite and `tsc --noEmit` SHALL pass.
8. THE controls test SHALL check that the abacus screen shows no pen, Done, typed-answer, Submit, language or hold-to-talk control outside the Tools_Tray, and that an App that declares each input does show its control (in the tray).
9. THE layout test SHALL check, with the pure layout function, that at 1280x720 the feedback, bubble and ask-control rectangles lie inside the viewport and beside the Work_Rect, and that under 900px they lie below it and inside the viewport.
10. THE board geometry test SHALL check, for every one of the 0 to 999 states on a three-rod board (exhaustively, and with an independent reference for the bead positions), that no bead rectangle overlaps the beam or another bead and that the gap to the beam is at least `BOARD_BEAM_GAP`.
11. THE hero test SHALL check that the hero sub-line equals the two-app sentence, that no hidden App's title or id appears anywhere in the Hub's text or attributes, and that the check is derived from the real manifests, so a newly hidden App is covered without editing the test.

### Requirement 10: Plan size

**User Story:** As the maintainer, I want a short plan.

#### Acceptance Criteria

1. THE `tasks.md` of this spec SHALL have 12 top-level tasks or fewer, each small, with the checkpoint of the full test suite and `tsc --noEmit` at the end.

## Decisions made without the user

1. **Spec wins over four doors.** The Hub shows Visible_Apps plus "Make your own lesson", which gives three Doors today. The brief said "two doors only", which I read as two App doors. The Author door stays because the brief also lists `#/author` as a route and theme.md requires it. If the Author door must go, delete it from Requirement 1.1.
2. **No Bat.** Ghosts only (2 to 4 in total), the simplest way to meet "a few ghosts" and the sprite cap.
3. **Photo Run route is `run`.** The App folder is `apps/run`, so the route is `#/run` with no new `route` field.
4. **Photo Run is "visible by default".** Its manifest only needs to be not `hidden`. The spec does not edit its lesson content.
5. **Layout is a pure function.** Rectangles and no-scroll are tested with that function and fast-check, not a real browser, because the repo has no browser test runner and adding one is new scope. The CSS uses `100dvh`, `overflow: hidden` and flex to match.
6. **Corner camera size.** At most 25% of the viewport width and height, anchored to the bottom-right corner on desktop and above the bubble on a phone. The exact size is chosen in design.
7. **Tools tray is an overlay.** It floats over the free edge so it never moves the Work_Area. On a phone it opens as a bottom sheet that may cover the bubble but never the Work_Area.
8. **Fewer sprites, not overlap.** When no free band fits, sprites are dropped rather than overlapping the Work_Area, so the count can go below 2 on tiny viewports.
9. **Plan size.** `tasks.md` and `design.md` are written in the next step, not in this one. The 12-task limit is a requirement here so it is binding then.
10. **Bones Sign README.** A one-line "experimental, hidden" note at the top; no other README change.
11. **Findings of the first browser test (2 Dec, 18:05).** Four issues from Felina's test of Phantom Abacus are added as Req 1.10, 1.11, 3.11 to 3.13 and Req 9.8 to 9.11, with matching sub-tasks in tasks 8 and 9. Req 3.11 shows an input's control only if the manifest declares that input, because the Skeleton must not name an App. The hero sentence is host copy (`brand.ts`), because `/skeleton` may not name Apps.
