# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Felina: the engines are right, but each screen reads like a form: grey panels, plain beads, long columns of controls and text. This spec changes how two screens look and nothing about how they judge: the Phantom Abacus screen and the Home screen. Photo Run's game canvas is not restyled here; it keeps its own brief in a later spec (`photo-run-polish`). The Home screen only shows a small Photo Run preview on its door.

Product scope for this spec: Phantom Abacus (learn) and Photo Run (play) on one skeleton. Bones Sign, Ghost Writer and Air Braille stay hidden or experimental and are not touched, except that the Home screen no longer lists them.

All judging stays deterministic code (correctness.md). Nothing here changes a checker, the abacus engine, tracking, or the voice relay. Generic pieces go in `/skeleton` with no app names (skeleton-boundary.md). Apps use only the `/skeleton` public API.

**Every UI task here is written screen first.** A UI task is done only when the screen matches its brief at 1280x720: what fills the screen, sizes, colours, motion, and what must NOT appear. Tests passing is not enough. At the end of each look task, the implementer writes down what the screen shows at 1280x720 against the brief, item by item, including the must-not-appear list.

The briefs in Requirements 2 and 3 are Felina's words, kept word for word as acceptance criteria.

## Glossary

- **Look_Bar**: The new section in `.kiro/steering/theme.md` (Requirement 1). It wins over older lines that conflict.
- **Work_Object**: The thing the learner plays with on a screen (the soroban on the abacus screen).
- **Stage_Screen**: The full-screen route of an app (`#/abacus`).
- **Home_Screen**: The hub at `#/`.
- **Speech_Bubble**: Bones's speech bubble. Its words do not count towards the Look_Bar word limit.
- **Info_Sheet**: The modal sheet that holds disclaimers, key lists and sources.
- **Tools_Tray**: The single collapsible tray opened by one tools button.
- **Viewport_1280**: A 1280x720 viewport.
- **Phone_Viewport**: A 360x640 viewport (assumed, see Decisions).
- **Beam_Gap**: The clear space between a bead and the beam.
- **Touch_Response**: The visible and audible reaction to a touch.
- **Reduced_Motion**: `prefers-reduced-motion: reduce` or the Motion off toggle.

## Requirements

### Requirement 1: Look bar in the steering (task 1)

**User Story:** As the maintainer, I want one short rule set that every screen is judged against, so that screens stop drifting back into forms.

#### Acceptance Criteria

1. THE theme.md steering file SHALL contain a section titled "Look bar".
2. THE Look bar section SHALL state that the thing you play with fills at least 55% of the screen.
3. THE Look bar section SHALL state that at rest a screen shows at most 25 words outside Bones's speech bubble.
4. THE Look bar section SHALL state that there is no bordered grey panel around the work object.
5. THE Look bar section SHALL state that every touch gets a visible and audible response within 100 ms.
6. THE Look bar section SHALL state that an inactive part is a dimmer shade of its colour, never grey.
7. THE Look bar section SHALL state that disclaimers, key lists and sources live in the info sheet, not on the screen.
8. THE Look bar section SHALL state that nothing scrolls at 1280x720 or on a phone.
9. THE Look bar section SHALL state that it overrides older lines in theme.md that conflict, and SHALL name those lines, including the four-door Hub, the "Make your own lesson" door, the Hub hero paragraph, the two-button progressive disclosure stage, and the one-footer-disclaimer line.
10. THE edit SHALL change theme.md only where a line conflicts, and SHALL NOT change any other steering file except where theme.md's change makes a cross reference wrong.

### Requirement 2: Phantom Abacus screen

**User Story:** As a learner, I want one calm screen with a real-looking soroban and Bones beside it, so that I can start moving beads straight away.

#### Acceptance Criteria

Brief, word for word:

1. One screen, no scroll.
2. Top bar 56 px: logo left; right side icon buttons only (sound, captions, info, back).
3. Centre, about 60% of the width and 70% of the height: ONE soroban that looks like a real one. Wooden frame, warm brown gradient, 14 px thick, corners 18 px, soft inner shadow; darker board inside; rods as thin brass lines; the beam a thick bone-white bar with a small dot on the ones rod.
4. Beads are the classic soroban lozenge shape (a flattened hexagon, about 64 by 40 px at this size), amber-to-pumpkin gradient with a highlight; a bead touching the beam is bright with a soft glow, a resting bead is the same colour at about 55% brightness.
5. Always a clear 6 px gap between beads and the beam.
6. A bead slides in 150 ms with a soft wooden click.
7. Under the frame, small rod labels: 100s, 10s, 1s.
8. Above the frame on the right, the value the board shows, as one large number that updates as beads move.
9. Right of the board: Bones, about 220 px tall, with ONE speech bubble, at most two lines at 22 px.
10. Bones nods on a correct answer and tilts his head on a mistake.
11. Bottom centre: one amber primary button, Check, 64 px tall; beside it a pill input 'Ask Bones a sum'.
12. A single tools button opens the tray with everything else: voice, air mode, typed answer, speed, keyboard help.
13. The demonstration plays ON THE SAME BOARD: a translucent bone hand moves each bead, the caption with the method name appears in the speech bubble, then the board resets and the bubble says 'Your turn'.
14. A small replay button sits on the bubble.
15. Correct: the beads glow mint, a 'Correct!' banner pops over the board for 1.2 s with a few sparks.
16. Wrong: the wrong rod shakes once and gets an outline and a label.
17. MUST NOT APPEAR on this screen: the two cards 'You' and 'Bones shows you'; a second small abacus; Pen up; Done; Type your answer; Say your answer; the Start, Retry, Undo, Redo row; the step back, play, speed row; the keyboard key list; the disclaimer and sources lines (they move to the info sheet).
18. Reduced motion: no slide, sparks or shake; states change at once.

Supporting criteria (derived, to make the brief testable and keep the steering rules):

19. WHEN the Tools_Tray is closed, THE Stage_Screen SHALL show, outside the Speech_Bubble, at most 25 words, counting visible text of the top bar, rod labels, value, buttons and input placeholder.
20. THE soroban SHALL have no bordered grey panel around it; the wooden frame is its only border.
21. THE soroban SHALL stay at about 60% of the width and 70% of the height (that is, at least 55% of the screen area covered by the soroban's bounding box and stage zone, see Decisions) at Viewport_1280.
22. THE Stage_Screen SHALL NOT scroll at Viewport_1280 or at Phone_Viewport: document scroll height SHALL be at most the viewport height and scroll width at most the viewport width, with the Tools_Tray closed and open.
23. THE removed controls in criterion 17 SHALL stay reachable inside the Tools_Tray or the Info_Sheet where they still have a function (typed answer, voice, air mode, speed, keyboard help, disclaimer, sources), and SHALL NOT be deleted from the product.
24. THE four top-bar icon buttons SHALL each have an accessible name, a 44 px minimum hit area, a tooltip or visible label on focus, and `aria-pressed` where they toggle.
25. WHEN a bead is touched or moved, THE Stage_Screen SHALL show a visible response and play the wooden click within 100 ms. WHERE sound is off, THE visible response SHALL still show.
26. WHEN a bead is inactive (resting), THE bead SHALL be the same hue at about 55% brightness, and SHALL NOT be grey.
27. WHEN the demonstration is playing, THE Check button SHALL be disabled with a text reason, and the demonstration SHALL never alter what the checker sees.
28. WHEN a wrong rod is flagged, THE rod SHALL carry an outline and a text label as well as the shake, so colour and motion are never the only signal.
29. THE whole screen SHALL be operable by keyboard, with visible focus, and every spoken line SHALL appear as text in the Speech_Bubble (accessibility.md).
30. THE Speech_Bubble text SHALL be built from the structured event when voice is off or the model is unavailable, and SHALL never decide a judgement (correctness.md).
31. THE generic board look (frame, beads, beam, labels, value readout), the demo hand overlay, the sparks, the banner and the Look_Bar tokens SHALL live in `/skeleton` with no app names; the abacus app SHALL supply only its lesson data and colours allowed by theme.md.

### Requirement 3: Home screen

**User Story:** As a visitor, I want a night scene with two big doors, so that I can open a lesson or a game in one click.

#### Acceptance Criteria

Brief, word for word:

1. One screen, no scroll, no paragraphs.
2. A night scene fills the screen: a moon, a crooked schoolhouse silhouette, two or three slowly drifting ghosts.
3. Title 'Ghost Tuition' large in the display font; one line under it: 'Bones shows you. You try. The help fades.'
4. Bones about 260 px tall, waving.
5. Two big doors side by side, each about 360 by 300 px: 'Phantom Abacus' with a small live soroban whose beads tick, and 'Photo Run' with a small road and a sticker running on it.
6. On hover or focus a door lifts and glows; one click or Enter opens it.
7. MUST NOT APPEAR: 'Make your own lesson', the Bones Sign card, any paragraph of text, disclaimers (one small 'About' link in a corner is enough).

Supporting criteria:

8. THE Home_Screen SHALL NOT scroll at Viewport_1280 or at Phone_Viewport. On the phone the two doors MAY stack, and each door MAY shrink, but the screen SHALL still fit.
9. THE Home_Screen SHALL show at most 25 words outside the Speech_Bubble (title, tagline, two door names, About). Hidden apps SHALL NOT appear.
10. EACH door SHALL be one focusable link with an accessible name, the focus ring from theme.md, and a route of `#/abacus` or `#/photorun` (the existing Photo Run route; see Decisions).
11. THE small soroban on the abacus door SHALL be decorative (`aria-hidden`), SHALL tick its beads while motion is allowed, and SHALL show a static pose under Reduced_Motion.
12. THE sticker on the Photo Run door SHALL run along the road while motion is allowed and SHALL be static under Reduced_Motion. It SHALL NOT use the Photo Run game canvas.
13. THE ghosts, moon and fog SHALL be decorative, `aria-hidden`, `pointer-events: none`, and SHALL never overlap a door or the title (keep-out rule in theme.md).
14. THE About link SHALL open the Info_Sheet, which holds the practice-companion disclaimer. No other disclaimer SHALL show on the Home_Screen.
15. THE Hub SHALL still show no app UI, camera control or load error (theme.md).
16. Under Reduced_Motion, THE lift and glow of a door SHALL become an immediate static outline and shadow, with no transition.
17. THE Home_Screen scene, door shell and ambient parts SHALL live in `/skeleton/shell` and read the door list from the app registry, so no app name is hard-coded in `/skeleton`.

### Requirement 4: Tests and screen check

**User Story:** As the maintainer, I want the must-not-appear lists and the no-scroll rule under test, so that the screens cannot slide back.

#### Acceptance Criteria

1. THE Abacus screen test SHALL render the Stage_Screen in a DOM environment and assert that none of the texts in Requirement 2, criterion 17 are present with the Tools_Tray closed (the disclaimer and source lines are absent from the whole screen, present in the Info_Sheet).
2. THE Home screen test SHALL assert that "Make your own lesson", the Bones Sign door and any hidden app door are absent, that there are exactly two doors, and that no element is a paragraph (`<p>`) outside the Info_Sheet.
3. THE tests SHALL assert the no-scroll rule: `overflow` on the document and the stage is hidden or the layout uses `100dvh` with no overflowing child, checked in a browser-based check at Viewport_1280 and Phone_Viewport where the DOM environment cannot compute layout.
4. THE tests SHALL assert the word limit in the Look_Bar with a pure function that counts visible words outside the Speech_Bubble.
5. THE tests SHALL assert that the Look_Bar numbers in Requirement 2 (top bar 56 px, Beam_Gap 6 px, Check button 64 px, frame 14 px, corner 18 px, bead about 64 by 40 px) are named constants, each with a comment on how it was chosen (correctness.md).
6. THE tests SHALL assert that Reduced_Motion removes the slide, sparks and shake, and the door lift transition.
7. THE tests SHALL assert that the Phantom Abacus and Photo Run doors are the only entries on the Home_Screen, and that the existing abacus engine, checker and lesson tests pass unchanged.
8. AT the end of each look task THE implementer SHALL screenshot or otherwise inspect the screen at Viewport_1280 and write, item by item against the brief, what the screen shows, including the must-not-appear list. A task whose written check differs from the brief SHALL NOT be marked done.

## Planned tasks (at most 8, look tasks first)

1. Steering: add the Look bar section to theme.md (Requirement 1).
2. Skeleton look pieces: Look_Bar tokens and constants, soroban board look, bead shape, wood frame, brass rods, beam (Requirement 2, criteria 3 to 8, 20, 26, 31). Screen check at Viewport_1280.
3. Abacus screen layout: 56 px top bar with four icon buttons, board at centre, value readout, Bones with one bubble, Check and Ask input, single Tools_Tray, Info_Sheet moves (Requirement 2, criteria 1, 2, 9 to 12, 17, 19, 21 to 24, 29, 30). Screen check at Viewport_1280.
4. Abacus motion and feedback: 150 ms slide, click, on-board demonstration with replay, Correct banner and sparks, wrong rod shake with outline and label, Reduced_Motion (Requirement 2, criteria 6, 13 to 16, 18, 25, 27, 28). Screen check at Viewport_1280.
5. Home screen scene and two doors with live previews and About link (Requirement 3). Screen check at Viewport_1280.
6. DOM-level tests: must-not-appear lists, no-scroll rule, word counter, constants (Requirement 4, criteria 1 to 7).
7. Final screen check of both screens at Viewport_1280 and Phone_Viewport, written item by item against the briefs (Requirement 4, criterion 8).

## Decisions made without the user

- **Spec scope:** only `requirements.md` and `.config.kiro` are written now, as asked. `design.md` and `tasks.md` follow in the requirements-first flow; the "Planned tasks" list above is the outline (7 top-level tasks, look tasks first).
- **Photo Run route:** the Home door links to Photo Run's existing route. The route name `#/photorun` is assumed and must be checked against the app registry before use.
- **Phone size:** "a phone" is taken as 360x640.
- **55% rule:** measured as the Work_Object's stage zone (the soroban plus its labels and value readout), not the bare frame. The brief's 60% by 70% soroban gives about 42% of the screen by frame alone, so the two numbers disagree. The simplest consistent reading is that the stage zone is at least 55% and the frame about 60% by 70% of it.
- **Audible response:** the wooden click plays only when sound is on. Sound default is on for the click and off for voice, and the sound toggle controls both. The visible response always shows.
- **Brief vs theme.md:** the Look bar wins. This removes the four-door Hub, the "Make your own lesson" door and hero paragraph from the Hub, and replaces the "two buttons on the stage" and per-stage "You"/"Bones shows you" labels on the abacus screen. Other apps keep their layout until they get their own look spec.
- **Top-bar controls:** the old Motion, Pause and Settings controls move into the Tools_Tray on the abacus screen, since the brief allows only four icons on the right.
- **Info sheet:** the existing sheet is reused for disclaimers, sources and key lists. No new dialog is built.
- **Word limit at rest:** counted with the Tools_Tray closed and no dialog open. Rod labels, the value and button labels count as words.
- **Photo Run:** its game canvas is untouched. Only a decorative door preview is drawn on the Home screen.
