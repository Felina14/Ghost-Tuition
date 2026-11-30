# Requirements Document

## Introduction

Felina reviewed the UI in the browser. It works, but it looks like a form, not a Halloween experience. This spec turns the shell into an immersive night scene: a haunted hub on the home route, one full-screen route per app, one interactive stage per lesson with the teacher character on the stage, ambient Halloween motion, progressive disclosure of controls, candle and pumpkin progress, a reward system and a spell-book recap.

The product is called **Ghost Tuition** in all user-facing text (hub hero, page titles, recap). Bones stays the teacher character. App names stay Phantom Abacus, Bones Sign, Ghost Writer and Air Braille. Hero tagline: "Free after-school lessons from a skeleton who never goes home."

This spec implements the updated `.kiro/steering/theme.md` (the Theme_Spec). It keeps everything from `first-run-fixes`: required hands only, the compact tracking-loss banner, the placeholder demo, the speech bubble, generated demos and compact cards. It supersedes the two-panel layout of `visual-design` (Requirement on "Demo_Panel" and "You_Panel") and the single-page home with app UI on it. Tokens and fonts from `visual-design` are unchanged.

Scope limits:

- Presentation, routing and the generic data presentation needs only. No change to judging, gates, checkers, interpreters, the lesson engine's verdicts, relay protocol or recap data (correctness.md).
- Generic stage, ambient, routing and reward pieces live in `/skeleton` with no App names or ids (skeleton-boundary.md). App-specific art (beads, Braille cell, sign overlay, stroke guide) lives in `/apps/*` and reaches the stage only through the `/skeleton` public API. Apps still never touch the camera, audio or voice.
- No deployment and no AWS resources. No credentials or secrets in files.
- Anything that needs a real camera, a person or a screen reader to verify is marked **(needs human)**.

## Glossary

- **Theme_Spec**: `.kiro/steering/theme.md`. Where this document and the Theme_Spec differ, the Theme_Spec wins.
- **Hub**: The home route `#/`. It shows the haunted scene and the Doors, and nothing else of any app.
- **Door**: A single focusable link on the Hub, drawn as a glowing door or tombstone, one per App plus one for authoring.
- **App_Route**: A hash route that opens one App full screen: `#/abacus`, `#/sign`, `#/ghostwriter`, `#/braille`, and `#/author` for authoring. The route-to-App mapping comes from the App registry, not from names in `/skeleton`.
- **Intro**: The first screen of an App_Route, before the lesson starts. It holds the title, the audience line, the Start button, the Camera_Free_Toggle and the Info_Sheet link.
- **Info_Sheet**: A dialog opened from an App's Intro and stage. It holds the full practice-companion disclaimer and the App's limits.
- **Footer_Line**: The one short disclaimer line in the page footer.
- **Scene**: The layered night background of the Hub: moon, fog, hills and graveyard silhouettes.
- **Lesson_Stage**: The single large interactive area of a lesson. It replaces the Demo_Panel and You_Panel pair.
- **Work_Area**: The rectangle inside the Lesson_Stage where the learner's tracked hands, drawing, abacus or Braille cell are. Ambient sprites never enter it.
- **Teacher_Character**: Bones or the Ghost, drawn on the Lesson_Stage beside the Work_Area.
- **Demo_Overlay**: A demonstration drawn on the same surface as the work: a ghost hand tracing a stroke on the drawing canvas, Bones' hand moving beads on the abacus, dots lighting on the Braille cell, or the sign demo as a ghost overlay next to the learner.
- **Coach_Bubble**: The large speech bubble that comes from the Teacher_Character. It always shows the caption text.
- **Ambient_Layer**: The decorative layer of ghosts, bats, candle and pumpkin glow and fog.
- **Ambient_Sprite**: One moving element of the Ambient_Layer.
- **Motion_Toggle**: The visible Motion on/off control.
- **Motion_State**: `on` or `off`, resolved from Reduced_Motion, the Motion_Toggle and the FPS_Governor.
- **FPS_Governor**: The generic monitor that pauses ambient motion when the camera loop falls below its target FPS.
- **Primary_Step_Action**: The one or two large buttons for the current step (for example "Show me" and "I'm done").
- **Tool_Tray**: A collapsible tray of secondary controls: Retry, Undo, Redo, Clear, typing, language, Ask, the captions log and per-finger settings.
- **Settings_Sheet**: A dialog for settings that are not part of a step.
- **Progress_Row**: The row of candles or pumpkins at the top of a lesson, one per item. A candle or pumpkin is lit when its item is passed.
- **Reward**: The feedback for a `correct` verdict: swirling ghosts, a lit pumpkin, a short animation and an optional sound.
- **Near_Miss_Pointer**: The Teacher_Character pointing at the exact body part or element to fix on the Lesson_Stage after a `mistake` verdict.
- **Uncertain_Bubble**: The gentle "I can't see your hand" Coach_Bubble shown on `uncertain` or tracking loss.
- **Spell_Book**: The end-of-lesson recap page, drawn as an open book with stars per item.
- **Dev_Panel**: A panel shown only in development builds, holding load errors.
- **Reduced_Motion**: `prefers-reduced-motion: reduce`.
- **Verdict**: `correct`, `mistake` or `uncertain` (correctness.md).
- **Token**, **Motion_Token**: As in `visual-design`.

## Requirements

### Requirement 1: One full-screen route per app

**User Story:** As a learner, I want each app to open on its own screen and the back button to work, so that I always know where I am.

#### Acceptance Criteria

1. THE Skeleton SHALL provide a hash router with the routes `#/` (Hub), one App_Route per registered App at `#/<route-id>`, `#/author` and `#/styleguide`.
2. THE App_Routes `#/abacus`, `#/sign`, `#/ghostwriter` and `#/braille` SHALL open Phantom Abacus, Bones Sign, Ghost Writer and Air Braille. The route id SHALL come from the App's manifest `route` field (default: the App's folder name), and `/skeleton` SHALL contain no App names or ids.
3. WHEN an App_Route is opened, THE Skeleton SHALL render only that App full screen, with the Top_Bar and no Hub content.
4. THE Hub route SHALL render only the Scene, the Doors, the hero and the Footer_Line. It SHALL NOT render any App lesson UI, camera, calibration, checklist or controls of an App.
5. WHEN the learner uses the browser back or forward buttons, THE Skeleton SHALL show the matching route, release the camera and stop voice and timers of the route being left, and restore focus to the Door the learner came from.
6. WHEN the URL hash names an unknown route, THE Skeleton SHALL show the Hub and one polite status line "That door is locked. Pick another one."
7. WHEN the page loads with an App_Route in the URL, THE Skeleton SHALL open that route directly, without requesting the camera until the learner presses Start.
8. THE document title SHALL be set per route and SHALL start with "Ghost Tuition" (for example "Ghost Tuition: Air Braille").
9. WHEN a route changes, THE Skeleton SHALL move focus to the new route's main heading and announce the route title to screen readers.

### Requirement 2: Haunted hub

**User Story:** As a learner, I want the home page to be a spooky-friendly night scene with a door for each lesson, so that choosing a lesson feels like an adventure.

#### Acceptance Criteria

1. THE Hub SHALL draw a Scene with a moon, a drifting fog layer and silhouetted hills and graveyard, using inline SVG and Tokens only.
2. THE Hub SHALL show one Door per registered App and one "Make your own lesson" Door, each glowing, each a single focusable link to its route.
3. EACH App Door SHALL show the App name, one short line and one "who it's for" line, taken from the App manifest. THE "Make your own lesson" Door SHALL be visually distinct (dashed `--bones-accent-warm` border and a plus icon).
4. THE Hub hero SHALL show the product name "Ghost Tuition", the tagline "Free after-school lessons from a skeleton who never goes home." and Bones waving, as an inline SVG.
5. THE Hub SHALL show exactly one disclaimer, the Footer_Line: a single short sentence that Ghost Tuition is a practice companion, not a replacement for teachers. The Hub SHALL NOT repeat it on any Door.
6. THE fuller disclaimer SHALL be inside each App's Info_Sheet. The Bones Sign Info_Sheet SHALL also state that it checks single isolated signs, names the dictionary variant and says it does not replace Deaf teachers (sign-accuracy.md).
7. THE Hub SHALL NOT show the "Practise without the camera" button on any Door.
8. IF an App fails to load, THEN THE Skeleton SHALL show the load error only in the Dev_Panel and SHALL show nothing about it on the Hub. A failed App's Door SHALL be omitted from the Hub in production builds.
9. THE Dev_Panel SHALL render only when the build is a development build, and a production build SHALL contain no Dev_Panel markup.
10. THE Doors SHALL be laid out in a responsive arrangement (four across at wide, two at medium, one on mobile) with nothing overflowing at 320px, and the Scene SHALL stay behind them.
11. THE Hub SHALL be fully usable with the keyboard in a logical order: skip link, Motion_Toggle, Doors, footer.

### Requirement 3: App intro and camera-free toggle

**User Story:** As a learner who cannot or does not want to use the camera, I want a small switch on the app intro, so that I can practise without it.

#### Acceptance Criteria

1. EACH App_Route SHALL open on an Intro with the App title, the audience line, one primary "Start" button, an Info_Sheet link and the Camera_Free_Toggle.
2. THE Camera_Free_Toggle SHALL be a small labelled switch ("Practise without the camera") with `role="switch"` and `aria-checked`, off by default, and SHALL appear only where the App declares a non-camera path.
3. WHEN the toggle is on and the learner presses Start, THE Skeleton SHALL start the lesson on the non-camera path and SHALL NOT request camera permission.
4. THE Intro SHALL explain in one sentence why the camera is needed and that video never leaves the device, before any permission request (accessibility.md).
5. THE Intro SHALL be completable with the keyboard alone, and Enter on the focused Start button SHALL start the lesson.

### Requirement 4: Ambient Halloween motion

**User Story:** As a child, I want little friendly ghosts, bats and glowing pumpkins moving around, so that the app feels alive, without getting in the way of my work.

#### Acceptance Criteria

1. THE Ambient_Layer SHALL show 2 to 4 small ghosts that float and drift across the Hub and across the Lesson_Stage, drawn as SVG moved with CSS transforms or one small canvas.
2. THE Ambient_Layer SHALL show a bat that flits across at most once every 20 seconds, at most one bat at a time, plus candle and pumpkin glow pulses and a slow fog layer.
3. THE Ambient_Layer SHALL be decorative: `aria-hidden="true"`, `pointer-events: none`, never focusable, and never carrying meaning that is not also in text.
4. NO Ambient_Sprite SHALL enter the Work_Area rectangle of the Lesson_Stage, or the rectangle of any tracked-hand overlay, the Coach_Bubble or an open dialog. THE Ambient_Layer SHALL be given the keep-out rectangles by the Lesson_Stage and SHALL clamp or reroute sprite paths so that no sprite rectangle intersects any keep-out rectangle at any frame.
5. WHEN the Work_Area is resized or the window is resized, THE Ambient_Layer SHALL update its keep-out rectangles within one animation frame.
6. THE Ambient_Layer SHALL be cute, never scary: rounded shapes, smiling faces, no gore, no sudden appearance, no sprite speed above a named constant, no flash faster than 3 per second.
7. WHEN Reduced_Motion is set, THE Ambient_Layer SHALL start in Motion_State `off`, with no moving sprites and no pulsing: ghosts, candles and pumpkins SHALL be drawn static in fixed positions outside every keep-out rectangle, and the fog SHALL be a static gradient.
8. THE Skeleton SHALL show a visible Motion_Toggle in the Top_Bar and on the Hub, with `aria-pressed`, an icon change and a text label, reachable by keyboard. THE learner's choice SHALL be kept for the session in memory and in `localStorage`, and the toggle SHALL override only to turn motion off when Reduced_Motion is set (motion can't be turned on against the OS setting).
9. THE FPS_Governor SHALL measure the camera loop frame rate, SHALL set Motion_State to `off` when the measured rate stays below the target FPS (named constant, default 20) for a named number of consecutive frames, and SHALL set it back to `on` only after the rate has stayed above the target for a longer named number of frames (hysteresis). THE constants SHALL have a comment on how they were chosen (correctness.md).
10. WHEN the page is hidden (tab in background), THE Ambient_Layer SHALL pause.
11. THE Ambient_Layer SHALL use no more than a named number of sprites and layers and SHALL use no per-frame layout reads, so that it adds no measurable work to the camera loop.
12. WHEN Motion_State is `off`, THE Skeleton SHALL keep every meaning-carrying animation of Requirement 7 as a static indicator with text (Requirement 7.5).

### Requirement 5: One interactive stage per lesson

**User Story:** As a learner, I want one big stage where my work is the centre and the teacher stands beside it, so that I can see what to copy right where I do it.

#### Acceptance Criteria

1. THE Lesson_Stage SHALL replace the Demo_Panel and You_Panel pair with one large stage that fills the available height (`min-height: 100dvh` with the Top_Bar and the bottom area inside it).
2. THE Lesson_Stage SHALL have the Work_Area at its centre (camera and skeleton, drawing canvas, abacus board or Braille cell, as the App supplies) and the Teacher_Character beside it, not above or below it, at widths of 900px and up. Below 900px the Teacher_Character SHALL sit in a corner of the stage at a reduced size and SHALL NOT cover the Work_Area.
3. THE Lesson_Stage SHALL show the Teacher_Character chosen by the coach skin: Bones or the Ghost. THE Teacher_Character SHALL use the Expression mapping from the coach event type, never from a judgement made by the model.
4. WHEN a demonstration is requested, THE Teacher_Character SHALL demonstrate in place using a Demo_Overlay on the same surface as the work: for drawing, a ghost hand traces the stroke on the same canvas; for the abacus, Bones' bony hand moves beads on the same abacus; for Braille, the dots light on the same cell; for signs, the recorded demo plays as a ghost overlay next to the learner.
5. THE Lesson_Stage SHALL expose generic slots through the `/skeleton` public API for an App to supply a Work_Area renderer, a Demo_Overlay renderer and a Target_Highlight, so that the App-specific art lives in `/apps/*` and `/skeleton` contains no App names.
6. THE Demo_Overlay SHALL be visually distinct from the learner's own work: translucent bone-white, labelled "Bones shows you" (or the coach's display name), with the learner's skeleton or marks in the learner mint accent.
7. THE Demo_Overlay SHALL never change what the checker sees. Overlay drawing SHALL NOT alter landmarks, canvas strokes or abacus state, and the judging code SHALL NOT read any overlay (correctness.md).
8. THE Coach_Bubble SHALL come from the Teacher_Character with its tail pointing at the character, SHALL be large (body text 20px or larger), SHALL always show the active prompt, and SHALL use `aria-live="polite"`.
9. WHEN voice is off or unavailable, THE Coach_Bubble SHALL show deterministic text built from the structured event, and SHALL NOT depend on any model output.
10. THE mirrored camera preview SHALL stay visual only, with anatomical left and right unchanged (correctness.md), and the "You" label SHALL stay on the Work_Area.
11. THE tracking-loss banner of `first-run-fixes` SHALL keep its compact, non-modal form and appear at the bottom edge of the Work_Area.
12. THE placeholder demo and the generated demos of `first-run-fixes` SHALL keep working, and SHALL render as a Demo_Overlay on the stage.
13. WHEN the camera is off or denied, or the camera-free path is on, THE Lesson_Stage SHALL show the friendly placeholder and the non-camera path in the Work_Area.

### Requirement 6: Progressive disclosure

**User Story:** As a learner, I want to see only what I need for this step, so that the screen is calm and I am never unsure what to press.

#### Acceptance Criteria

1. THE Lesson_Stage SHALL show only the Primary_Step_Action for the current step: at most two large buttons (for example "Show me" and "I'm done"). One of them SHALL be the single primary button of the screen.
2. THE Lesson_Stage SHALL NOT show Retry, Undo, Redo, Clear, text typing, language choice, Ask, the captions log or per-finger settings outside the Tool_Tray or the Settings_Sheet.
3. THE Tool_Tray SHALL be a collapsible region with a toggle button that has `aria-expanded` and `aria-controls`, a visible label ("Tools"), collapsed by default, and a 44px minimum hit area.
4. WHEN the Tool_Tray is open, THE Skeleton SHALL list its controls in a logical Tab order directly after the toggle. WHEN the learner presses Esc inside it, THE Tool_Tray SHALL close and focus SHALL return to its toggle.
5. WHERE a Tool_Tray control is not available in the current step, THE Skeleton SHALL keep it in place, disabled, with a text reason.
6. THE Settings_Sheet SHALL be a modal dialog (`role="dialog"`, `aria-modal="true"`, labelled), with focus moving into it and back on close, and Esc closing it. It SHALL hold voice, captions, motion, sound and App settings such as per-finger options.
7. THE captions log SHALL live in the Tool_Tray. THE active prompt SHALL always show in the Coach_Bubble, and captions control SHALL never hide it (accessibility.md).
8. THE Top_Bar SHALL show only: logo and app name, Progress_Row, and small controls (Motion_Toggle, voice, pause, Tools, Settings, back). Each SHALL keep an accessible name, a visible label or tooltip and a 44px hit area.
9. THE keyboard shortcuts of each App (for example F/D/S/J/K/L for Braille) SHALL keep working with the Tool_Tray closed.

### Requirement 7: Feedback, reward and tracking loss

**User Story:** As a learner, I want a happy reward when I get it right and gentle pointing when I'm close, so that I keep trying.

#### Acceptance Criteria

1. WHEN the Verdict is `correct`, THE Lesson_Stage SHALL show a Reward: ghosts swirl around the Work_Area edge, the item's pumpkin in the Progress_Row lights, a short celebratory animation plays (at most 2 seconds), and the Coach_Bubble says what was right.
2. THE Reward sound SHALL be a short, quiet chime. THE sound SHALL be off by default whenever voice is off, and SHALL be on only when the learner turns sound on in the Settings_Sheet or voice is on. THE sound SHALL be produced by `/skeleton` and never by an App.
3. WHEN the Verdict is `mistake`, THE Teacher_Character SHALL point at the exact body part or element to fix on the Lesson_Stage (the Near_Miss_Pointer), using the structured mistake event `{code, bodyPart, expected, actual, hint}`. THE body part or element SHALL also get an outline and a text label in `--bones-danger` (accessibility.md). THE pointing SHALL be chosen from the event, not from model output.
4. WHEN the Verdict is `uncertain` or tracking is lost, THE Teacher_Character SHALL show the Uncertain_Bubble: a gentle "I can't see your hand" (naming the lost required part) with the line "Nothing counts while I cannot see you.", and it SHALL NOT use `--bones-danger`, SHALL NOT point with an outline, and SHALL NOT count as a mistake, as correct, or commit any answer, bead move or Braille letter (correctness.md).
5. EVERY animation that carries meaning (Reward, pumpkin lit, Near_Miss_Pointer, Uncertain_Bubble) SHALL also have a text equivalent in the Coach_Bubble or a live region, and under Motion_State `off` or Reduced_Motion SHALL render as a static indicator: a steady glow plus a check icon for success, a static arrow plus label for the pointer.
6. THE Reward SHALL be triggered only by the deterministic Verdict `correct`. THE Reward and Near_Miss_Pointer code SHALL NOT feed back into any judgement.
7. NO animation SHALL flash faster than 3 times per second, and the Reward SHALL stay child-friendly and cute.

### Requirement 8: Candle and pumpkin progress

**User Story:** As a learner, I want to see my progress as little candles or pumpkins lighting up, so that I can see how far I am without reading numbers.

#### Acceptance Criteria

1. THE Progress_Row SHALL show one candle or pumpkin per item of the lesson, at the top of the Lesson_Stage, in item order.
2. EACH icon SHALL be lit when its item is passed and unlit otherwise, derived only from the lesson engine's recorded item results.
3. EACH icon SHALL carry a text equivalent: the row SHALL be a list with an accessible name such as "Progress: 3 of 8 lit", and each icon SHALL expose "Item 3, lit" or "Item 3, not yet".
4. THE lit state SHALL be shown by shape as well as colour (flame or carved glow versus plain), and SHALL be static under Motion_State `off`.
5. THE current item SHALL be marked with an outline and `aria-current="step"`.
6. THE Progress_Row SHALL not overflow at 320px: for lessons with more items than fit, it SHALL compact to a count with the icons that fit.

### Requirement 9: Spell-book recap

**User Story:** As a learner, I want my results at the end to look like a magic spell book with stars, so that finishing feels like a reward.

#### Acceptance Criteria

1. WHEN a lesson ends, THE Skeleton SHALL show the Spell_Book: an open book with one page entry per item, a star count per item (derived deterministically from the recap data already produced by the lesson engine), and the product name "Ghost Tuition" in the title.
2. THE Spell_Book SHALL NOT be a text log. Each entry SHALL show the item label, its stars as shapes, and a short text line (for example "3 of 3 stars").
3. THE star rule SHALL be a pure function of the engine's recorded attempts, with named constants, covered by unit and property tests, and SHALL give the same output for the same input.
4. THE Spell_Book SHALL give every item a text alternative, and the whole page SHALL be readable by a screen reader in item order, with a total line ("You earned 14 of 18 stars.").
5. THE Spell_Book SHALL offer one primary button ("Practise again" or "Back to the hub") and keep the recap's existing data, including the items to revisit.
6. THE Spell_Book SHALL not change the recap logic or what is stored.
7. UNDER Motion_State `off`, THE Spell_Book SHALL show all stars at once and statically.

### Requirement 10: Accessibility unchanged or better

**User Story:** As a learner who uses a keyboard, a screen reader or voice, I want every new screen to work for me, so that the new look doesn't lock anyone out.

#### Acceptance Criteria

1. EVERY new screen (Hub, Intro, Lesson_Stage, Info_Sheet, Settings_Sheet, Tool_Tray, Spell_Book) SHALL be fully operable with the keyboard, with a visible `:focus-visible` ring, and with a logical Tab order.
2. EVERY spoken prompt SHALL have an on-screen caption in the Coach_Bubble.
3. THE Air Braille App SHALL remain fully usable by screen reader, voice and keys with no visuals: each Braille cell state, the typed letter and the answer SHALL be in live regions, and the F/D/S/J/K/L keys SHALL work on the new stage with the Tool_Tray closed.
4. COLOUR SHALL never be the only signal. Doors, candles, stars, pointer and bubble states SHALL also use shape, text, icon or position.
5. EVERY text and background pair, including text over the Scene, SHALL be at least 4.5:1 (3:1 for large text and component borders), checked by the existing token contrast test. THE Scene SHALL keep text on a `--bones-bg-panel` surface or an equivalent verified scrim.
6. EVERY dialog (Info_Sheet, Settings_Sheet) SHALL use `role="dialog"`, `aria-modal="true"`, a label, focus move in and return, and Esc to close.
7. THE Hub SHALL provide a "Skip to the doors" link and landmarks (`header`, `main`, `footer`).
8. THE Skeleton SHALL give every feature a non-camera or non-voice path where one is feasible.

### Requirement 11: Generic skeleton, app-specific art in apps

**User Story:** As a developer, I want stage, ambient and routing code to be generic, so that a new app only supplies a manifest, a checker, a theme and its own art.

#### Acceptance Criteria

1. THE Stage, Ambient_Layer, router, Progress_Row, Tool_Tray, Settings_Sheet, Info_Sheet, Reward and Spell_Book code SHALL live in `/skeleton`, SHALL be exported only through `skeleton/index.ts`, and SHALL contain no App names or ids.
2. THE App-specific art (abacus beads and Bones' hand, the Braille cell, the sign overlay, the stroke guide and the ghost hand) SHALL live in `/apps/<name>/` and reach the stage through the slots of Requirement 5.5, using only the `/skeleton` public API.
3. THE manifest SHALL gain only generic optional fields needed by this spec (for example `route`, `infoSheet`, `teacher`, `cameraFreePath`), parsed by the existing strict manifest parser, with every existing `lesson.json` still valid.
4. THE import-boundary test of skeleton-boundary.md SHALL keep passing: no forbidden imports in `/apps/**`, and no import from `/apps/*` in `/skeleton`.
5. A scaffolded app (via the scaffolder and `create-bones-app` skill) SHALL get a route, a Door, an Intro and a stage with no extra wiring.

### Requirement 12: Theme steering and tokens

**User Story:** As a designer, I want the steering to describe the new direction and keep the tokens, so that future work follows it.

#### Acceptance Criteria

1. THE Theme_Spec SHALL describe the haunted hub, the single interactive stage, ambient motion rules, progressive disclosure, candle and pumpkin progress and the spell-book recap, and SHALL replace the two-panel layout and the home card grid.
2. THE Theme_Spec SHALL keep the existing Token table and fonts unchanged.
3. THE Skeleton SHALL add only decoration Tokens needed for the new scene (for example `--bones-moon`, `--bones-flame`) if they are not expressible with existing Tokens, and every new text pair SHALL pass the contrast test.
4. THE motion rules SHALL all sit behind `--bones-motion-ok` and the Motion_State.

### Requirement 13: Tests

**User Story:** As a maintainer, I want automated checks for the new behaviour, so that the immersive UI doesn't regress.

#### Acceptance Criteria

1. THE route tests SHALL cover: each App_Route opens only that App, the Hub shows no App UI, an unknown hash shows the Hub with the status line, browser back and forward restore the previous route, the camera is released on leaving a route, focus moves to the heading, and the document title starts with "Ghost Tuition". A property-based test (fast-check) SHALL check that for any sequence of navigations the rendered route equals the last hash.
2. THE reduced-motion test SHALL assert that under Reduced_Motion the Ambient_Layer starts in `off`, no CSS animation or transition loop applies to ambient elements, sprites are static, and the Motion_Toggle cannot turn motion on.
3. THE keep-out test SHALL assert, for the Hub and for every Lesson_Stage layout (at 320, 600, 900 and 1280px wide), that no Ambient_Sprite rectangle overlaps the Work_Area rectangle, the Coach_Bubble or an open dialog, at every simulated frame. A fast-check property SHALL generate random Work_Area rectangles, sprite paths and window sizes.
4. THE FPS_Governor test SHALL assert that sustained low FPS turns motion off, that recovery needs the longer streak, and that a single slow frame does not flip the state (property-based).
5. THE Verdict tests SHALL assert that `correct` triggers the Reward, `mistake` triggers the Near_Miss_Pointer with the event's body part, and `uncertain` and tracking loss trigger the Uncertain_Bubble and commit nothing.
6. THE Progress_Row test SHALL assert lit icons equal the passed items, and the accessible names.
7. THE star-rule tests SHALL be property-based: the same attempts give the same stars, stars are within bounds and a better attempt record never gives fewer stars.
8. THE Tool_Tray and progressive-disclosure test SHALL assert that Retry, Undo, Redo, Clear, typing, language, Ask, the captions log and per-finger settings are not outside the tray or sheet, and that `aria-expanded`, Esc and focus return work.
9. THE Hub test SHALL assert exactly one disclaimer line on the Hub, the hero text and tagline, every Door's name, short line and audience line, no camera-free button on a Door, and no load error text on the Hub.
10. THE accessibility tests SHALL assert accessible names on the Top_Bar controls, `aria-hidden` on the Ambient_Layer, labelled dialogs, a `:focus-visible` rule, and the reduced-motion media query.
11. THE `/styleguide` SHALL render every new component (Requirement 14) and have a test that it renders with no camera, voice or network.
12. ALL existing tests SHALL stay green, and the boundary test SHALL pass.

### Requirement 14: Styleguide

**User Story:** As a designer, I want to see every new component in one place, so that I can review the look without a camera.

#### Acceptance Criteria

1. THE `/styleguide` route SHALL additionally render: a Door in its states (default, focus, hover), a Door for authoring, the Hub Scene, the hero with waving Bones, the Footer_Line, the Ambient_Layer with a visible Motion_Toggle, a Lesson_Stage with placeholder content, a Teacher_Character with the Coach_Bubble, a Demo_Overlay sample, the Progress_Row (unlit, partly lit, all lit), the Tool_Tray closed and open, the Settings_Sheet, the Info_Sheet, the Reward, the Near_Miss_Pointer, the Uncertain_Bubble and the Spell_Book.
2. THE Styleguide SHALL need no camera, voice or network, SHALL be keyboard navigable and SHALL name no App in code.

## Decisions made without the user

1. **Route ids come from a manifest `route` field** (default: folder name), so `#/abacus`, `#/sign`, `#/ghostwriter`, `#/braille` match the brief and `/skeleton` holds no names. `#/author` is a skeleton route.
2. **Hash routing**, not History API routing. It works on static hosting (S3 + CloudFront) with no rewrite rules, and gives back-button support.
3. **Failed apps are omitted from the production Hub** and shown only in the Dev_Panel, because the brief says load errors never reach the main page.
4. **Motion can't be forced on against Reduced_Motion.** The toggle can only turn it off in that case. The learner's choice persists in `localStorage` (a non-sensitive preference).
5. **Ambient limits are my numbers.** 2 to 4 ghosts, one bat at a time and at most one per 20s, default target 20 FPS (from tech.md). Exact hysteresis constants are chosen in design with comments.
6. **Keep-out rectangles** are the Work_Area, the tracked-hand overlay, the Coach_Bubble and open dialogs. Sprites are clamped or rerouted. This is simpler than predicting hand positions.
7. **Stars (1 to 3 per item) are derived from existing recap attempt data**, not stored anew. The exact rule is set in design and kept pure.
8. **Reward sound:** a single short quiet chime made by the skeleton, off by default when voice is off, switch in the Settings_Sheet.
9. **Camera-free toggle** appears only where an App declares a non-camera path (`cameraFreePath`), instead of showing a disabled switch everywhere.
10. **Teacher character** is chosen by the coach skin (Bones or Ghost), which already exists, not by a new manifest rule.
11. **Candles vs pumpkins:** one generic Progress_Row with a skin (candle or pumpkin) chosen by the App theme's decoration, defaulting to pumpkin.
12. **Below 900px** the teacher shrinks into a stage corner rather than stacking, so the Work_Area keeps the full width.
13. **The Spell_Book keeps the existing recap data** and only changes presentation; no new storage.
14. **Authoring (`#/author`)** gets the route and the Top_Bar only. Its internal redesign is out of scope.
15. **Footer_Line wording:** "Ghost Tuition is a practice companion, not a replacement for teachers."
16. **Info_Sheet content** comes from a manifest `infoSheet` text field with a generic default; the Sign app supplies the sign-accuracy details.
17. **Supersession:** this spec replaces the visual-design two-panel and card-grid layout; tokens, fonts, buttons, focus, paused state and characters from visual-design stay.
18. **Existing steering was edited** (theme.md) as asked. product.md still says "Ghost Tuition"; no other steering file changed.
