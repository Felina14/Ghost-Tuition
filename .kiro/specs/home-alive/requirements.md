# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

## Introduction

Felina: the new home page is clean but bland and basic. She wants it alive and interactive. This spec changes only the Hub (`#/`). It adds no app, no route, no judging logic and no server code. All art is original SVG and all code is written fresh.

The home screen must feel like a place you can poke. Nothing scrolls. The two doors (Phantom Abacus and Photo Run) stay the main thing.

Each requirement below starts with Felina's brief item **word for word** as criterion 1. That criterion is the acceptance test. The EARS criteria after it only make it testable. A UI task is done only when the screen matches the brief at 1280x720 (theme.md, Look bar), not when tests pass.

Boundary (skeleton-boundary.md): the scene, Bones, ghosts, pumpkins, bell, parallax, arrival, sound and the door frame are generic and live in `/skeleton` with no app names. The live preview inside each door is supplied by the app, through the `/skeleton` public API only. Sounds are synthesised with Web Audio inside `/skeleton`. No audio files. The existing Look bar rules in `theme.md` still apply.

## Glossary

- **Home**: The Hub screen at `#/`.
- **Layer**: One of five parallax groups: Stars, Moon, Far_Hills, Schoolhouse (with the tree) and Near_Ground (ground, fence, gravestones, pumpkins, fog).
- **Parallax_Offset**: The pixel shift of a Layer from its rest position, caused by the pointer.
- **Motion_Allowed**: True only when the OS does not ask for reduced motion, the Motion toggle is on, and the document is visible.
- **Trick**: One of four short Bones animations: `spin`, `collapse`, `juggle`, `hat`.
- **Ghost**: A small floating ghost on Home. **Pop** is its burst (soft "boo" and a puff).
- **Door**: One of the two doors. **Door_Preview** is the live view inside an open Door.
- **Arrival**: The first-load sequence (title letters, Bones rising, lanterns lighting).
- **Visit**: One browser session (`sessionStorage`).
- **Sound_Gate**: Sound is allowed only after the first click or key and while the sound toggle is on.

## Requirements

### Requirement 1: Depth

**User Story:** As a visitor, I want the scene to have depth, so that it feels like a place and not a flat picture.

#### Acceptance Criteria

1. The brief: "DEPTH: five layers that shift a little with the pointer (parallax, at most 24 px): stars, moon, far hills, schoolhouse and tree, near ground and fog. The sky is a gradient from deep violet to near black; stars twinkle; now and then a shooting star; slow fog drifts across the ground; a few fireflies."
2. WHEN the pointer moves over Home, THE Home SHALL shift each Layer by a Parallax_Offset that grows with the Layer's depth, in the direction opposite the pointer from the centre.
3. THE Home SHALL clamp every Parallax_Offset, on both axes, to at most 24 px for any pointer position, including positions outside the window.
4. THE Home SHALL draw the sky as a gradient from `--bg-night-2` (deep violet) at the top to `--bg-night` (near black) at the bottom, using tokens only.
5. WHILE Motion_Allowed, THE Home SHALL twinkle the stars, show a shooting star at most once every 20 seconds, drift the fog, and move at most 6 fireflies.
6. THE Home SHALL draw at most 60 stars, each at opacity 0.5 or less (theme.md).
7. THE Home SHALL animate with `transform` and `opacity` only, and SHALL NOT read layout in an animation frame.

### Requirement 2: Richer art

**User Story:** As a child, I want a spooky but friendly school at night, so that I want to look around.

#### Acceptance Criteria

1. The brief: "RICHER ART, all original SVG: the moon with soft craters and a glow, and bats that cross it every 20 seconds or so; a larger crooked schoolhouse with a bell tower, lit windows that flicker and a door ajar; a bare twisted tree; a leaning fence; three or four glowing pumpkins; two gravestones."
2. THE Home SHALL contain inline SVG for each named item: moon with craters and glow, bat, schoolhouse with bell tower and ajar door, tree, fence, pumpkins (three or four), and exactly two gravestones.
3. WHILE Motion_Allowed, THE Home SHALL send one bat across the moon about every 20 seconds, one at a time, and SHALL flicker the schoolhouse windows no faster than 3 times per second.
4. THE Home SHALL draw all art from tokens and `currentColor`, with no raster image and no external file.
5. THE Home SHALL keep a friendly-spooky look: rounded shapes, smiling faces, no gore, no sudden appearances (theme.md).
6. THE Home SHALL mark every decorative item `aria-hidden="true"` and `pointer-events: none`, except the interactive items named in Requirements 3, 4, 5 and 7.

### Requirement 3: Bones reacts

**User Story:** As a child, I want Bones to notice me and play, so that the home feels alive.

#### Acceptance Criteria

1. The brief: "BONES REACTS: his eyes and head follow the pointer; he waves when the pointer comes near; on click or Enter he does one of four short tricks at random (head spins round, he falls into a pile and rebuilds, he juggles his skull, he tips a hat) and says a short line in a speech bubble."
2. WHILE Motion_Allowed, THE Bones SHALL turn his eyes and head toward the pointer, with the head turn limited to 15 degrees.
3. WHEN the pointer comes within 160 px of Bones, THE Bones SHALL wave, and WHEN it leaves, THE Bones SHALL stop waving.
4. WHEN Bones is clicked, or has focus and receives Enter or Space, THE Bones SHALL run one Trick chosen at random from `spin`, `collapse`, `juggle` and `hat`, and SHALL show one short line (at most 8 words) in the speech bubble.
5. THE Trick choice SHALL use an injectable random source, so that a test can force each of the four Tricks.
6. THE Trick SHALL last 2.5 seconds or less. WHILE a Trick runs, THE Bones SHALL ignore further activation.
7. THE speech bubble SHALL have `aria-live="polite"` and SHALL carry the line as text. The line SHALL also appear in the bubble when Motion_Allowed is false.
8. THE Bones SHALL be a focusable control with the accessible name "Bones, activate for a trick".
9. THE Bones SHALL NOT make a correctness judgement. Tricks and lines are decoration only.

### Requirement 4: Ghosts react

**User Story:** As a child, I want to poke the ghosts, so that they play back.

#### Acceptance Criteria

1. The brief: "GHOSTS REACT: they drift away from the pointer; click one and it pops with a soft 'boo' and a puff, then a new one fades in elsewhere."
2. WHILE Motion_Allowed, THE Ghost SHALL drift away from the pointer when the pointer is within 120 px of it.
3. WHEN a Ghost is clicked, THE Home SHALL remove it with a puff and show the text "boo" in a live region, and WHEN the Pop finishes, THE Home SHALL fade in a new Ghost at a different position.
4. THE Home SHALL keep between 2 and 4 Ghosts at rest (theme.md, ambient motion).
5. A new Ghost position SHALL stay outside the keep-out rectangles of the doors, Bones and the title.
6. WHILE Motion_Allowed is false, THE Ghost SHALL stay in place, and a click SHALL still pop it and replace it at once, with no fade.

### Requirement 5: Doors are real doors

**User Story:** As a child, I want to try an app through its door, so that I know what I will play before I go in.

#### Acceptance Criteria

1. The brief: "DOORS ARE REAL DOORS: wooden planks, iron hinges, an arched top and a lantern above each. On hover or focus the door creaks open about 30 degrees and warm light spills out; the preview inside is LIVE and playable right there: in Phantom Abacus you can flick the three rods' beads and the number updates; in Photo Run the sticker runs and the Left and Right keys or a tap change its lane. Click or Enter walks in with a short zoom into the doorway before the app opens."
2. THE Door SHALL be drawn with wooden planks, iron hinges, an arched top and a lantern above it, and SHALL be one link to its app route with the app name as its accessible name.
3. WHEN the pointer hovers a Door, or the Door receives focus, THE Door SHALL swing open to 30 degrees (a tolerance of 5 degrees) and warm light (`--accent-warm`) SHALL spill from the opening.
4. WHILE a Door is open, THE Door SHALL show its Door_Preview in the opening. The preview comes from the app, through a generic `/skeleton` slot that names no app.
5. WHILE open, THE Door_Preview of the first app SHALL let the learner flick the beads of three rods, by pointer or by keys, and SHALL update the shown number from the abacus state, never from the picture.
6. WHILE open, THE Door_Preview of the second app SHALL run the sticker in a loop, and the Left and Right keys, or a tap on the left or right half, SHALL change its lane.
7. THE Door_Preview SHALL use no camera, microphone or MediaPipe, and no app code SHALL touch them (skeleton-boundary.md).
8. WHEN a Door is clicked, or has focus and receives Enter, THE Home SHALL zoom into the doorway for at most 600 ms and then open the app route. WHILE Motion_Allowed is false, THE Home SHALL open the route at once.
9. THE Door_Preview keys and taps SHALL NOT activate the link. Only a click on the Door frame, or Enter on the focused Door link, SHALL walk in.
10. A Door_Preview SHALL stop running when its Door closes, and SHALL cost no animation frames while closed.

### Requirement 6: Arrival

**User Story:** As a first-time visitor, I want a short entrance, so that the home greets me.

#### Acceptance Criteria

1. The brief: "ARRIVAL: on first load the title letters drop in one by one, Bones climbs up out of the ground, the lanterns light. About 1.5 seconds, once per visit."
2. WHEN Home loads for the first time in a Visit, THE Home SHALL drop the title letters in one by one, raise Bones out of the ground, and light the two lanterns, in about 1.5 seconds in total (1.2 to 1.8 seconds).
3. THE Home SHALL record the Arrival in `sessionStorage`, and SHALL NOT run it again in the same Visit, including when the learner returns by the browser back button.
4. WHILE Motion_Allowed is false, THE Home SHALL show the final state at once with no Arrival.
5. THE title text SHALL be present in the accessibility tree as one string "Ghost Tuition" from the first frame, and the letter animation SHALL NOT hide it from screen readers.
6. THE Arrival SHALL NOT delay focus or activation of any control.

### Requirement 7: Sound

**User Story:** As a visitor, I want soft sounds, so that the place feels real, without surprise noise.

#### Acceptance Criteria

1. The brief: "SOUND, only after the first click or key and with the sound toggle: soft night ambience, a creak for doors, a pop for ghosts, a rattle for Bones."
2. THE Home SHALL create no audio context and play nothing until the first click or key press in the Visit (Sound_Gate).
3. THE Home SHALL show a sound toggle (`aria-pressed`, icon change and a visible label). Sound SHALL be off by default and SHALL play only while the toggle is on and the Sound_Gate has opened.
4. WHILE sound is on, THE Home SHALL play a soft night ambience loop, a creak when a Door opens, a pop when a Ghost pops, and a rattle when Bones does a Trick.
5. THE sounds SHALL be synthesised with Web Audio (oscillators and filtered noise), with no audio file, at a low master gain of 0.25 or less.
6. IF Web Audio is unavailable or fails, THEN THE Home SHALL stay fully usable with no sound and no error shown.
7. WHEN the document is hidden, THE Home SHALL suspend the audio.
8. EVERY sound SHALL have a visible equivalent (door light, puff, trick) so that no information is only audible (accessibility.md).

### Requirement 8: Pumpkins and bell

**User Story:** As a child, I want to poke the pumpkins and ring the bell.

#### Acceptance Criteria

1. The brief: "Pumpkins light up brighter on hover; clicking the bell rings it."
2. WHEN the pointer hovers a pumpkin, THE pumpkin SHALL glow brighter, using a larger glow and a brighter fill, and not colour alone.
3. WHEN the bell is clicked, or has focus and receives Enter or Space, THE bell SHALL swing and ring, and a sound SHALL play if the Sound_Gate allows.
4. THE bell SHALL be a focusable control with the accessible name "Ring the bell".
5. WHILE Motion_Allowed is false, THE pumpkin hover SHALL change at once, and THE bell SHALL show a static tilted pose and an on-screen text "Ding" for 1 second instead of swinging.

### Requirement 9: Reduced motion and Motion off

**User Story:** As a learner who needs calm or has a slow device, I want everything still, and still usable.

#### Acceptance Criteria

1. The brief: "Reduced motion or Motion off: no parallax, drift, tricks, zoom or arrival; hover states change at once; everything stays usable."
2. WHILE the OS asks for reduced motion, or the Motion toggle is off, THE Home SHALL use Parallax_Offset 0 for every Layer, no drift of ghosts, fireflies, fog or stars, no Trick animation, no door zoom and no Arrival.
3. WHILE Motion_Allowed is false, THE hover and focus states of Doors, pumpkins and Bones SHALL change at once, with no transition.
4. WHILE Motion_Allowed is false, THE Bones click SHALL still show a Trick's speech line, and the Door SHALL still open to its 30 degree pose, and the preview SHALL stay playable.
5. THE Motion toggle SHALL turn motion off and SHALL NOT turn it on against the OS setting (theme.md).
6. WHEN the Motion toggle or the OS setting changes, THE Home SHALL apply it without a reload.

### Requirement 10: Keyboard

**User Story:** As a keyboard user, I want to reach everything on Home.

#### Acceptance Criteria

1. The brief: "Keyboard: Tab reaches Bones, both doors, the bell, the motion and sound toggles and About, with a visible focus ring."
2. THE Tab order SHALL be: Bones, the first Door, the second Door, the bell, the Motion toggle, the sound toggle, About. The first-door and second-door order SHALL match their left-to-right order.
3. THE Home SHALL make no other item focusable. Ghosts, pumpkins and the scene SHALL NOT take Tab focus. (Ghosts and pumpkins are poked by pointer only; their effects are decoration.)
4. EVERY focused item SHALL show the 3px `--focus-ring` outline with 3px offset (theme.md).
5. EVERY control SHALL have an accessible name and a 44 px minimum hit area. Toggles SHALL use `aria-pressed`.
6. A Door_Preview SHALL take keys only while its Door is open and focus is inside it, and Esc SHALL return focus to the Door link.

### Requirement 11: Performance

**User Story:** As a learner on a laptop, I want the home to run smoothly.

#### Acceptance Criteria

1. The brief: "Performance: 60 fps on a laptop; pause all animation when the tab is hidden."
2. THE Home SHALL run one shared animation loop (one `requestAnimationFrame`) for parallax, Ghosts, fireflies and Bones' head, and SHALL NOT run a second loop per item.
3. WHEN `document.visibilityState` becomes `hidden`, THE Home SHALL stop the loop, pause every CSS animation (`animation-play-state: paused` on the Home root) and suspend the audio, and WHEN it becomes `visible`, THE Home SHALL resume them.
4. THE Home SHALL keep its element budget small: at most 60 stars, 6 fireflies, 4 Ghosts, 1 bat at a time, and glow by layered strokes or `box-shadow` of 12 px or less.
5. THE Home SHALL measure frame time and, WHEN the average frame rate stays under 20 fps for 2 seconds, SHALL turn ambient motion off (theme.md FPS governor).

### Requirement 12: Must not appear, and no scroll

**User Story:** As Felina, I want the home to stay clean and fit the screen.

#### Acceptance Criteria

1. The brief: "The home screen must feel like a place you can poke. Nothing scrolls; the two doors stay the main thing. ... MUST NOT APPEAR: paragraphs, cards, disclaimers, grey panels."
2. THE Home SHALL contain no `<p>` element, no card, no disclaimer text and no grey panel. The only text SHALL be the title, the tagline, the two door names, the control labels, the speech bubble and "boo" and "Ding".
3. THE Home SHALL have no scrollbar and `scrollHeight <= clientHeight` and `scrollWidth <= clientWidth` at 1280x720 and at a phone size (360x640).
4. THE two Doors SHALL together fill at least 55% of the screen height at 1280x720 and SHALL stay side by side, and on a phone SHALL stay both visible and operable with no scroll.
5. THE existing Look bar rules of `theme.md` (25 words outside the speech bubble, About holds the disclaimer) SHALL still hold.
6. THE Home SHALL NOT add any text outside the list in criterion 2.

## Decisions made without the user

- **Spec files.** `requirements.md` and `.config.kiro` as asked, plus a short `tasks.md` (7 top-level tasks) because the brief limits the task count. No `design.md` yet.
- **Brief as criterion 1.** Each requirement opens with the brief item verbatim. The EARS criteria after it are my reading, so tests can check them.
- **Parallax direction and depth.** Layers shift opposite the pointer; deeper layers move less. Cap 24 px on both axes, clamped after summing.
- **Wave distance 160 px, ghost flee distance 120 px, head turn limit 15 degrees, trick length 2.5 s, door swing tolerance 5 degrees, zoom 600 ms.** Chosen as simple round values. Constants go in `skeleton/constants.ts` with a rationale comment.
- **Ghost count.** 2 to 4, from theme.md. Ghost "boo" is shown as text in a live region for deaf users.
- **Tab order.** Bones, door 1, door 2, bell, Motion, sound, About, exactly as the brief lists them. Ghosts and pumpkins are pointer-only.
- **Door preview keys.** Keys apply only when focus is inside an open preview, so Left and Right do not fight page navigation. Enter on the door link walks in; the preview does not.
- **Reduced motion, door.** The door still opens to 30 degrees at once, since the preview must stay usable.
- **Sound default.** Off, because the sound toggle gates it and theme.md says sound is off by default.
- **Visit.** Means `sessionStorage` for the tab. A new tab or session replays the Arrival.
- **Where the preview lives.** Each app supplies a preview mount through a generic door-preview slot in the `/skeleton` public API. If that slot does not yet exist it is added generically, with no app names.
- **Hidden apps.** Bones Sign, Ghost Writer and Air Braille stay off the Hub and are not touched.
- **No new fonts, colours or files.** Tokens only; no audio or image assets.
