# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Phantom Abacus (`/apps/abacus`) teaches soroban mental maths the way an abacus teacher does. Bones demonstrates a move on an on-screen soroban, asks the learner to repeat it, checks, names the mistake, lets the learner retry, and moves on. The soroban has 3 rods. Each rod has 1 upper bead worth 5 and 4 lower beads worth 1 each. The learner moves the beads in mid-air with authentic technique (the thumb pushes lower beads up, the index finger pulls lower beads down, the index finger moves the upper bead), or by touch on a phone, or with the keyboard. Over the levels the abacus fades (visible, 50% faded, ghost outline, invisible) until the learner calculates on an imagined "phantom abacus" (anzan) and gives the answer by voice or keypad. Problems arrive as little ghost numbers, and solving one banishes it.

The App is only a `lesson.json`, an Interpreter, a Checker for typed or spoken answers, a recap generator, a theme and an `index.ts` registration. It uses only the Public_API in `skeleton/index.ts`, including the skeleton-extensions inputs (touch strokes, air pen, voice transcript), the Coach_Skin, the Session_Recap, the occlusion-aware tracking of hand-overlap-tracking and the shared tokens and components of visual-design. It follows all steering files: correctness (judgements are deterministic, tracking loss is never a mistake), accessibility, theme (the theme overrides any other style guidance), skeleton-boundary and structure.

Two further needs are covered by generic Skeleton features that this App turns on: a hidden Practice_Test_Mode that records real attempt outcomes so accuracy can be measured on a camera (requirement 21), and a `featured` flag that makes Phantom Abacus the first card and the hero's primary action on the home screen (requirement 22).

Bones Sign and the other Apps are out of scope. Anything that needs a real camera to verify is marked **(needs human)**.

## Glossary

- **App**: Phantom Abacus in `/apps/abacus`.
- **Skeleton**, **Public_API**, **Lesson_Manifest**, **Lesson_Engine**, **Item**, **Support_Level**, **Interpreter**, **Interpreter_Input**, **App_Event**, **Checker**, **Check_Result**, **Mistake_Event**, **Tracking_Loss**, **Paused_State**, **Raw_Frame**, **Normalised_Frame**, **Coach_Skin**, **Session_Recap**, **Transcript**, **Stroke**, **Hand_Flags** (held, overlap, duplicate-label): as defined in skeleton-core, skeleton-extensions and hand-overlap-tracking.
- **Rod**: One column of the soroban. Rods are numbered 0, 1, 2 from the learner's right: rod 0 is the ones rod, rod 1 the tens rod, rod 2 the hundreds rod.
- **Upper_Bead**: The single bead above the beam on a Rod. It is Set when it touches the beam (worth 5) and Clear otherwise (worth 0).
- **Lower_Beads**: The four beads below the beam on a Rod. The count touching the beam (0 to 4) is the Rod's lower count.
- **Rod_State**: The pair `(upper, lower)` with `upper` in {0, 1} and `lower` in {0, 1, 2, 3, 4}. Its value is `5 * upper + lower`.
- **Bead_State**: The three Rod_States of the soroban. Its value is `100 * v2 + 10 * v1 + v0`. It is the only state the App keeps about the beads.
- **Set**: A bead move toward the beam. **Remove**: a bead move away from the beam.
- **Bead_Move**: One move on one Rod: `{rod, bead: upper | lower, direction: set | remove, count, finger?}`. `count` is 1 for the Upper_Bead and 1 to 4 for Lower_Beads. `finger` is present only for mid-air moves.
- **Technique**: The authentic soroban rule: thumb Sets Lower_Beads, index Removes Lower_Beads, index moves the Upper_Bead in both directions.
- **Air_Zone**: One of three vertical thirds of the Raw_Frame image width. Each Air_Zone maps to one Rod. The Rod order follows the learner's anatomical right to left, never the mirrored preview.
- **Problem**: A number, or a short sum, the learner must show or solve, held in the manifest. Its **Answer** is a whole number from 0 to 999.
- **Ghost_Number**: The small ghost that carries a Problem on screen. **Banish** is the effect shown when the Problem is solved.
- **Visibility_Mode**: One of the four Support_Levels: `visible`, `faded`, `outline`, `invisible`.
- **Anzan**: Mental calculation on an imagined soroban. The App never judges the imagined abacus, only the Answer the learner gives.
- **Skeleton_Additions**: The generic components requirement 19 lists as needed from `/skeleton` before this App can be built.
- **Practice_Test_Mode**: A hidden Skeleton mode, on only when the App's manifest sets `practiceTest` and the page URL has the query `?test=1`. It records Attempt_Records and shows the Practice_Tally. It never changes judging.
- **Attempt_Record**: One row of the practice log: `itemId`, `verdict` (`correct`, `mistake` or `uncertain`), `mistakeCode` (empty unless the verdict is `mistake`), `trackingLossCount`, `durationMs`, `timestamp` (milliseconds since the epoch).
- **Practice_Tally**: The small on-screen count of attempts, `correct`, `mistake` and `uncertain` results.
- **Featured_App**: The App whose manifest sets `featured` to true. If several do, the one that sorts first by `(order, id)`.
- **Hero_Action**: The single primary action in the hero of the home screen.

## Requirements

### Requirement 1: Manifest and registration

**User Story:** As a maintainer, I want the App to be only a manifest, an Interpreter, a Checker, a recap generator and a theme, so that it proves the skeleton is a lean template.

#### Acceptance Criteria

1. THE App SHALL consist of `lesson.json`, `interpreter.ts`, `checker.ts`, `recap.ts`, `theme.css`, `index.ts` and `tests/`, and nothing else is required to run it.
2. THE `lesson.json` SHALL set `id` to `abacus`, `icon` to `beads`, a non-empty `audience` of at most 80 characters, `coach` to `bones`, and a `description` that says Bones is a practice companion and not a replacement for a teacher.
3. THE `lesson.json` SHALL declare `landmarkers` as `["hands"]`, `normalisation` as `hand`, `requiredHands` as `["right"]`, `inputs` as `["touch", "air", "voice"]`, `penHand` as `right` and `speechLanguages` as `["en"]`.
4. THE `lesson.json` SHALL declare `supportLevels` as `["visible", "faded", "outline", "invisible"]`, in that order, from most support to least support.
5. THE `lesson.json` SHALL declare one Item per Problem, with a `label`, a `pass` criterion and a `target` object holding the Problem's `answer` (0 to 999), its `kind` (`show`, `add`, `subtract`, `complement`), its `operands`, and the Rod count in use. It SHALL declare three Levels in order (Requirement 10, 11 and 12).
6. THE `lesson.json` SHALL need no citation and SHALL NOT set `requiresCitation`.
7. THE `index.ts` SHALL call `registerApp("abacus", ...)` with the Interpreter, the transcript Checker with `targetFor`, the recap generator, `onAppEvent` and `nonCameraPath: true`.
8. THE App SHALL parse and print through the Skeleton's Manifest_Parser and Manifest_Printer without error, and parse then print then parse SHALL give an equal manifest.
9. THE App SHALL import only from `skeleton/index.ts` and SHALL satisfy the forbidden-import rules of skeleton-boundary.md (no `@mediapipe/*`, `getUserMedia`, `AudioContext`, WebSocket, `/server`, or deep `skeleton/<internal>` imports).
10. THE `/skeleton` SHALL contain no reference to `abacus`, `soroban`, rods or beads by name. Every Skeleton_Addition is generic (Requirement 19).
11. THE `lesson.json` SHALL set `featured` to `true`, `order` to `1` and `practiceTest` to `true`, and these SHALL be the only things the App does to take part in Requirement 21 and Requirement 22 (no App code).

### Requirement 2: Soroban model

**User Story:** As a learner, I want the abacus to show exactly the number I made, so that what I see is what is counted.

#### Acceptance Criteria

1. THE App SHALL hold the soroban as a Bead_State of three Rod_States, with `upper` in {0, 1} and `lower` in {0, 1, 2, 3, 4} on each Rod, and no other beads state.
2. THE App SHALL provide a pure function `valueOf(Bead_State)` giving `100 * v2 + 10 * v1 + v0` and a pure function `stateOf(n)` for any whole `n` from 0 to 999.
3. FOR ALL whole `n` from 0 to 999, `valueOf(stateOf(n))` SHALL equal `n`, and FOR ALL Bead_States, `stateOf(valueOf(s))` SHALL equal `s` (bijection).
4. THE App SHALL provide a pure `applyMove(Bead_State, Bead_Move)` that returns either the new Bead_State or a rejection with a code, and never throws.
5. WHEN a Set would exceed the Rod's limit (a Set of the Upper_Bead when it is already Set, or a Set of `count` Lower_Beads that would pass 4) or a Remove would pass 0, THE `applyMove` SHALL reject the move with the code `out-of-range` and return the state unchanged.
6. WHEN a Lower_Bead Set or Remove has `count` greater than the available beads, THE interpreter SHALL clamp `count` to the available beads before calling `applyMove`, and SHALL emit no move when the clamped count is 0.
7. THE Bead_State SHALL start at value 0 for each Problem unless the Item's `target` names a start value (for example the first operand of an addition), in which case it SHALL start at that value.

### Requirement 3: Mid-air detection of rod, bead, direction and finger

**User Story:** As a learner, I want the abacus to follow my real fingers, so that I practise real soroban technique.

#### Acceptance Criteria

1. THE App SHALL read the fingertip positions of the right hand from the Normalised_Frame (hand mode, relative to the wrist and invariant to translation and scale) to decide which finger moved, and SHALL read the Raw_Frame image-space coordinates to decide the Rod and the direction.
2. THE Interpreter SHALL choose the moving finger as the one (thumb, index or other) with the largest fingertip displacement along the hand's finger axis within one gesture, provided the displacement is at least `FINGER_MOVE_MIN` and exceeds the next largest by at least `FINGER_DOMINANCE_MARGIN`. Both are named constants with a comment on how they were chosen.
3. IF no finger meets Acceptance Criterion 2, THEN THE Interpreter SHALL emit no Bead_Move, SHALL hold the gesture as In_Progress_Gesture until `GESTURE_TIMEOUT_MS` of input time has passed, and SHALL then drop it with no state change (ambiguous motion is `uncertain`, never a mistake).
4. THE Interpreter SHALL choose the Rod from the Raw_Frame x of the moving fingertip at gesture start, using the three Air_Zones, with rod 0 on the learner's anatomical right (the image-left third of an unmirrored camera image). Mirroring the preview SHALL NOT change the Rod order.
5. THE Interpreter SHALL choose the direction from the Raw_Frame y change of the moving fingertip: up (smaller y) is toward the beam for Lower_Beads and away from the beam for the Upper_Bead. A change smaller than `DIRECTION_MIN_TRAVEL` SHALL emit no move.
6. THE Interpreter SHALL derive `count` for Lower_Beads from the travel divided by `BEAD_PITCH`, rounded to the nearest whole number and clamped by Requirement 2.6. `BEAD_PITCH` is a named constant with a comment on how it was chosen.
7. WHEN a gesture completes with a valid Rod, bead, direction, finger and count, THE Interpreter SHALL emit one `bead-moved` App_Event whose payload holds the Bead_Move and the resulting Bead_State, and SHALL NOT emit it twice for the same gesture.
8. THE Interpreter SHALL derive all timing from the `t` of the Interpreter_Inputs and SHALL read no clock, camera or network.
9. THE Interpreter SHALL declare the event types `bead-moved`, `move-rejected`, `attempt-end-input` and `rods-reset`, with no duplicates.

### Requirement 4: Tracking loss, occlusion and determinism

**User Story:** As a learner, I want the abacus never to change because the camera lost me, so that I am not blamed for what I did not do.

#### Acceptance Criteria

1. WHEN Tracking_Loss is declared or the Skeleton is in Paused_State, THE Interpreter SHALL emit no App_Event, and the Bead_State SHALL stay as it was.
2. WHEN the Skeleton resets the In_Progress_Gesture, THE Interpreter SHALL drop the partial gesture and keep the committed Bead_State.
3. WHEN a frame input carries a Hand_Flag (held, overlap or duplicate-label) on the right hand, THE Interpreter SHALL ignore the frame for gesture purposes and SHALL NOT start, continue or complete a gesture with it.
4. THE Interpreter SHALL return the same App_Events for the same Interpreter_Input sequence, including from a freshly created instance.
5. THE App SHALL contain no Date, random or timer call in any module that judges (Interpreter, Checker, `applyMove`, recap).
6. WHEN the App shows the Paused_State, THE App SHALL NOT show a mistake outline or a `--danger` colour (skeleton-core and theme.md). **(needs human)**

### Requirement 5: Touch input

**User Story:** As a child on a phone, I want to tap or drag the beads on the screen, so that I can learn without the camera.

#### Acceptance Criteria

1. THE App SHALL receive touch only as `stroke` Interpreter_Inputs with `source` `touch` from the Skeleton's Touch_Canvas, and SHALL NOT use a pointer event, a canvas context or a DOM listener of its own.
2. THE Interpreter SHALL map stroke coordinates to the board in canvas-relative units (0 to 1): three equal-width Rods, the beam at a fixed height named `BEAM_Y`.
3. WHEN a stroke is a tap (extent below `TAP_MAX_EXTENT`) on a bead, THE Interpreter SHALL emit the Bead_Move that toggles that bead: a Set if the bead is away from the beam and a Remove if it is at the beam. Tapping a Lower_Bead moves it and every bead between it and the beam, as on a real soroban.
4. WHEN a stroke is a drag of at least `DIRECTION_MIN_TRAVEL` that starts on a bead, THE Interpreter SHALL emit the Bead_Move in the drag direction with `count` from Requirement 3.6.
5. A touch Bead_Move SHALL carry no `finger`, and the App SHALL NOT judge technique for it (Requirement 8).
6. FOR ALL touch inputs, THE Interpreter SHALL produce a Bead_State that obeys Requirement 2, and a stroke that hits no bead SHALL emit no event.

### Requirement 6: Keyboard input

**User Story:** As a learner who cannot use a camera or a pointer, I want to work the abacus with the keyboard, so that every part of the lesson is open to me.

#### Acceptance Criteria

1. THE Interpreter SHALL accept `key` Interpreter_Inputs: `ArrowLeft` and `ArrowRight` select the Rod, `ArrowUp` Sets one Lower_Bead on the selected Rod, `ArrowDown` Removes one Lower_Bead, `b` or `B` toggles the Upper_Bead, `Enter` ends the attempt, and `Backspace` resets the Rods to the Problem's start value.
2. THE selected Rod SHALL be shown with an outline and a text label ("Rod 1: tens"), not by colour alone, and SHALL start at rod 0.
3. A key Bead_Move SHALL carry no `finger`, and the App SHALL NOT judge technique for it.
4. WHILE the Visibility_Mode is `invisible`, THE keys SHALL NOT move beads. The same keys SHALL NOT change the answer field.
5. THE whole lesson (start, demonstration, moves, check, retry, next, recap, close) SHALL be operable by keyboard with visible focus, and no feature SHALL need the camera or the microphone. This SHALL be recorded as `nonCameraPath: true`.

### Requirement 7: Teaching loop

**User Story:** As a learner, I want Bones to show me a move, ask me to repeat it, check it, correct me and move on, so that I learn like in a real abacus class.

#### Acceptance Criteria

1. WHEN an Item starts, THE App SHALL ask the Skeleton to show Bones demonstrating the Problem on the on-screen soroban, move by move, with each move captioned in plain words ("Push the ones beads up with your thumb").
2. THE demonstration SHALL be available for every Item at every support level except `invisible`, with a replay control and a slow-motion control, and SHALL never depend on how well the Item can be graded.
3. WHEN the demonstration ends, THE App SHALL ask the learner to repeat it, and the Lesson_Engine's attempt SHALL start.
4. THE learner SHALL end an attempt by the `Enter` key, an on-screen "Check" button, or holding the hand still for `ATTEMPT_HOLD_MS` (named constant, mid-air only). The Skeleton delivers this as an `attempt-end` input.
5. WHEN an attempt ends, THE `onAppEvent` rule SHALL compare the Bead_State value with the Item's `answer` by exact integer equality and return `correct` or `mistake`. It SHALL return `mistake` with the code `wrong-value` when the value differs.
6. WHEN the result is `mistake`, THE App SHALL show the Mistake_Event as text, let the learner retry the same Item (Rods reset to the start value), and let the Lesson_Engine adapt as in skeleton-core Requirement 17.
7. WHEN the result is `correct`, THE App SHALL banish the Ghost_Number (Requirement 14) and the Skeleton SHALL show the success glow and a check icon with text.
8. THE Coach's feedback text SHALL be phrased by the Voice_Coach from the structured Mistake_Event only. The language model SHALL NOT decide whether a move or an answer is right, and its output SHALL NOT feed back into judging.
9. WHEN an Item is solved, THE App SHALL move to the next Item chosen by the Lesson_Engine.

### Requirement 8: Technique feedback

**User Story:** As a learner, I want to be told exactly what I did wrong with my fingers, so that I build the right habit.

#### Acceptance Criteria

1. WHEN a mid-air Bead_Move has `finger` and breaks Technique, THE `onAppEvent` rule SHALL return `mistake` with a Mistake_Event as listed below, and the attempt SHALL end with the Rods reset to the Problem's start value.
2. Removing Lower_Beads with the thumb SHALL give `{code: "wrong-finger-remove", bodyPart: "right thumb", expected: "index finger", actual: "thumb", hint: "You used your thumb to remove. Use your index finger."}`.
3. Setting Lower_Beads with the index finger SHALL give `{code: "wrong-finger-set", bodyPart: "right index finger", expected: "thumb", actual: "index finger", hint: "Use your thumb to push the beads up."}`.
4. Moving the Upper_Bead with the thumb or another finger SHALL give `{code: "wrong-finger-upper", bodyPart: "<that finger>", expected: "index finger", actual: "<that finger>", hint: "Move the top bead with your index finger."}`.
5. WHEN a move uses a Rod that the current Item does not use, THE rule SHALL return `mistake` with `{code: "wrong-rod", bodyPart: "right hand", expected: "Rod <n>: <name>", actual: "Rod <m>: <name>", hint: "Move your hand over the Rod for the <name>."}` and the Bead_State SHALL NOT change.
6. WHEN a move is rejected by `applyMove` as `out-of-range`, THE rule SHALL return `uncertain`, not `mistake`, with the caption "That bead is already there", and the Bead_State SHALL NOT change.
7. WHEN the finger cannot be told apart (Requirement 3.3), THE rule SHALL return `uncertain`.
8. THE Mistake_Event body part SHALL be shown on the learner's skeleton with an outline and a text label, and `--danger` SHALL never be the only signal.
9. THE hint texts SHALL be kind and short, SHALL name the finger and the correct finger, and SHALL be held in one table in the App so that the same input always gives the same text.
10. WHEN the learner uses touch or keys, THE App SHALL give no technique feedback.

### Requirement 9: Mistake codes and Check_Result invariants

**User Story:** As a maintainer, I want one small, closed set of results, so that the judgement is simple to test.

#### Acceptance Criteria

1. THE App SHALL return only `correct`, `mistake` or `uncertain` from every judging function.
2. THE set of mistake codes SHALL be exactly `wrong-finger-remove`, `wrong-finger-set`, `wrong-finger-upper`, `wrong-rod`, `wrong-value` and `wrong-answer`, each with `bodyPart`, `expected`, `actual` and `hint` filled.
3. WHEN in doubt (ambiguous finger, low confidence, a frame with a Hand_Flag, an unparsable answer), THE App SHALL return `uncertain`.
4. Every threshold and tolerance SHALL be a named constant with a comment on how it was chosen, held in `apps/abacus/constants.ts`.

### Requirement 10: Level 1, show the digits 0 to 9 on one rod

**User Story:** As a beginner, I want to learn one rod first, so that I know what each bead is worth.

#### Acceptance Criteria

1. THE first Level SHALL hold ten Items, `digit-0` to `digit-9`, each asking the learner to show that digit on rod 0.
2. IN Level 1 the other Rods SHALL be locked at 0, and a move on them SHALL give `wrong-rod`.
3. THE Items SHALL be ordered 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, so that the Upper_Bead appears after the four Lower_Beads and 0 comes last as "clear the rod".
4. THE `pass` criterion for each Item SHALL be 2 correct in a row, using the skeleton-core pass criteria format.
5. WHEN Level 1 is complete, THE Lesson_Engine SHALL unlock Level 2.

### Requirement 11: Level 2, two-rod addition and subtraction

**User Story:** As a learner who knows digits, I want to add and subtract on two rods, so that I can calculate.

#### Acceptance Criteria

1. THE second Level SHALL hold addition and subtraction Problems on rods 0 and 1 whose operands and answers are 0 to 99.
2. EACH Problem SHALL be a single operation of a start value and one operand, such as "12 + 13" or "25 - 7", and the start value SHALL be shown on the soroban before the learner moves anything.
3. NO Problem SHALL need a five complement or a ten complement, so that Level 2 only needs direct Sets and Removes. THE manifest SHALL contain a test-checked tag `direct` on each of them.
4. NO Problem SHALL have an intermediate or final value below 0 or above 99.
5. THE Problems SHALL be fixed in `lesson.json` and not generated at run time.
6. THE `pass` criterion for each Item SHALL be 2 correct in a row.

### Requirement 12: Level 3, one five-complement lesson

**User Story:** As a learner, I want to learn the five complement, so that I can add when I run out of lower beads.

#### Acceptance Criteria

1. THE third Level SHALL hold one lesson on the five complement for rod 0: adding 4, 3, 2 or 1 to a digit where there are not enough lower beads, shown as "add 5, remove the complement". Example: 3 + 4: set the Upper_Bead (+5), remove one Lower_Bead (-1), giving 7.
2. EACH Item SHALL hold a `method` list (the move sequence the demonstration plays) and a `kind` of `complement`. THE `method` SHALL be used for the demonstration and caption only. THE judging SHALL stay value-based (Requirement 7.5), so a learner who reaches the right value another way is correct.
3. THE Level SHALL hold at most eight Items.
4. THE `pass` criterion for each Item SHALL be 2 correct in a row.
5. THE five complement lesson SHALL NOT include a ten-complement Problem. Ten complements are out of scope.

### Requirement 13: Support modes, from visible to invisible

**User Story:** As a learner, I want the abacus to fade as I improve, so that I end up calculating in my head.

#### Acceptance Criteria

1. THE App SHALL show the abacus according to the current Support_Level: `visible` (full), `faded` (the board and beads at 50% opacity), `outline` (a ghost outline of the Rods and beads, with the bead positions still shown by the outline), `invisible` (no board).
2. THE faded and outline modes SHALL keep bead positions readable: contrast of the beads stays at WCAG AA or better against the background, and the positions are also shown as numbers on the Rods (the Rod value) so that opacity alone is not the signal.
3. THE Lesson_Engine SHALL choose the Support_Level as in skeleton-core Requirement 17 (lower support on a streak of correct attempts, higher after mistakes). THE App SHALL NOT implement its own adaptation.
4. WHEN the Support_Level changes, THE App SHALL tell the learner in a caption ("Now the abacus is fainter") and SHALL NOT change the Problem.
5. WHILE the Support_Level is `visible`, `faded` or `outline`, THE App SHALL treat the beads as the answer (Requirement 7.5).
6. THE fading SHALL be a static style change. Under `prefers-reduced-motion`, THE App SHALL NOT animate the change.

### Requirement 14: Invisible mode and answers by voice or keypad

**User Story:** As a learner doing anzan, I want to say or type the answer, so that I show my mental result without a real abacus.

#### Acceptance Criteria

1. WHILE the Support_Level is `invisible`, THE App SHALL NOT read the hand or the touch strokes as a Bead_Move, SHALL NOT judge any imagined bead position, and SHALL NOT infer the answer from the hand.
2. IN invisible mode, THE learner SHALL give the Answer as a Transcript: spoken through push-to-talk (`source: "speech"`) or typed on the on-screen keypad or the keyboard (`source: "typed"`). THE typed path SHALL be available at all times.
3. THE transcript Checker SHALL parse the Transcript into a whole number: digits ("42"), or English number words from "zero" to "nine hundred ninety-nine" (for example "forty two", "one hundred and five"), after NFC normalisation, trim and case folding.
4. IF the Transcript cannot be parsed, or parses to a number above 999, THEN THE Checker SHALL return `uncertain` with the caption "I did not catch a number. Try again", and the attempt SHALL NOT count.
5. WHEN the parsed number equals the Item's `answer`, THE Checker SHALL return `correct`. Otherwise it SHALL return `mistake` with `{code: "wrong-answer", bodyPart: "answer", expected: "<n>", actual: "<m>", hint: "Not quite. Try the sum again in your head."}`.
6. THE Checker SHALL use final results only. Partial speech results SHALL be shown as a live caption and SHALL NOT be judged.
7. THE Checker SHALL return the same result for the same Transcript text and Item, whatever the `source` (speech or typed), so that voice and keypad are equivalent.
8. WHEN the learner is stuck, THE App SHALL offer a "Show me the abacus" control that raises the Support_Level for this Item to `outline`. THE Lesson_Engine SHALL record the Item as helped.
9. THE voice path SHALL show the push-to-talk microphone reason before the first use (the Skeleton does this) and the typed path SHALL always be offered.

### Requirement 15: Ghost-number problems

**User Story:** As a child, I want problems to float in as little ghosts that vanish when I solve them, so that practice feels playful.

#### Acceptance Criteria

1. THE App SHALL present each Problem as a Ghost_Number drawn by the Skeleton's prompt-token component (Requirement 19), carrying the Problem text in the display font, for example "12 + 13".
2. THE Ghost_Number SHALL float in with a gentle bob (period 3 seconds or more) and SHALL be friendly, never scary.
3. WHEN a Problem is solved, THE Skeleton SHALL show the Banish effect (the ghost fades up and away) together with the success glow, a check icon and the text "Banished!".
4. UNDER `prefers-reduced-motion`, THE Ghost_Number SHALL be static and the Banish effect SHALL be a static fade-out with the check icon and the text, with no loop.
5. THE Problem text SHALL always be present as text (Ghost_Number accessible name and caption), never only as an image.
6. WHEN a Problem is not yet solved, THE Ghost_Number SHALL stay. WHEN the learner skips an Item, THE Ghost_Number SHALL fade without the success effect and the Item SHALL not count as passed.
7. THE Ghost_Number SHALL use the shared tokens and SHALL NOT hard-code a colour, radius, font or shadow.

### Requirement 16: Session recap

**User Story:** As a learner, I want a short recap at the end, so that I remember what I practised.

#### Acceptance Criteria

1. THE App SHALL supply a recap generator that returns `{plainText}` built only from the Session_Recap fields (lesson id, Coach_Skin, learned labels, practise labels, totals).
2. THE `plainText` SHALL name the learned Problems, name the Problems to practise, and give the totals of attempts and mistakes in plain words, and SHALL be deterministic for the same Session_Recap.
3. THE recap generator SHALL NOT request a creative style, so that no text leaves the browser for the recap. This is simplest and keeps the recap child-safe.
4. WHEN no Problem was learned, THE `plainText` SHALL still be kind and shall list the Problems to practise.
5. THE recap generator SHALL read no Transcript text, Stroke, landmark, clock or network, and SHALL be pure.
6. THE recap panel, its keyboard-operable close and "practise again" controls and its live-region announcement SHALL come from the Skeleton unchanged.

### Requirement 17: Look and feel

**User Story:** As a learner, I want the abacus to look like the rest of Bones, so that it feels like one friendly night-time world.

#### Acceptance Criteria

1. THE App SHALL use only the Skeleton's shared tokens (`--bones-*`), components, fonts and the lesson stage layout (two panels, "Bones shows you" and "You", the coach bubble and one primary action).
2. THE `theme.css` SHALL override only `--accent-warm` and decoration, and SHALL NOT define a colour, radius, font or shadow outside the tokens.
3. THE learner's hand SHALL be drawn in the single learner accent (mint). THE coach SHALL be Bones in bone-white.
4. THE soroban SHALL be drawn in bone-white with the soft glow, with beads as rounded shapes. A moved bead SHALL be marked by its position and by a short text caption, not by colour alone.
5. THE icon on the home card SHALL be the Skeleton's `beads` icon, and the App SHALL supply no SVG, image or URL.
6. THE `audience` line and the `description` SHALL be shown on the home card exactly as in `lesson.json`, including the practice companion note.
7. THE style SHALL follow theme.md over any other style guidance.
8. A **(needs human)** visual check SHALL confirm the App matches the shared look at 320 px, 900 px and 1280 px widths.

### Requirement 18: Accessibility

**User Story:** As a learner with any ability, I want to use the abacus my own way, so that nothing is closed to me.

#### Acceptance Criteria

1. EVERY control SHALL be reachable and operable by keyboard with the visible focus ring (3 px `--focus-ring`, 3 px offset).
2. EVERY spoken prompt SHALL have its caption in the coach bubble, and the active prompt SHALL never be hidden by the captions control.
3. THE camera and microphone flows SHALL explain why they are needed, and every feature SHALL have a non-camera path (touch, keyboard) and a non-voice path (typed answer).
4. THE App SHALL NOT use colour as the only signal: a mismatched finger or Rod uses an outline and a label, success uses a check icon and text, and a faded bead also shows its value as a number.
5. THE text contrast SHALL be WCAG AA or better against the dark background in every Visibility_Mode, including `faded` and `outline`.
6. UNDER `prefers-reduced-motion`, THE glows, bobs and fades SHALL be replaced by static indicators.
7. NO flash faster than 3 per second SHALL be used.
8. THE rod and bead state SHALL be exposed to assistive technology as text ("Rod 0, ones: 3. Rod 1, tens: 1. Total 13") in the live region after every Bead_Move, in `visible`, `faded` and `outline` modes.

### Requirement 19: Skeleton boundary and Skeleton_Additions

**User Story:** As a maintainer, I want the App to stay inside the skeleton boundary, so that the template stays reusable.

#### Acceptance Criteria

1. THE App SHALL use no camera, MediaPipe, audio, Web Audio, voice relay, pointer event handler or canvas context of its own.
2. THE App SHALL need these generic Skeleton_Additions, which SHALL be specified and built in `/skeleton` before the App's UI tasks, with no app name in them:
   1. **Rod board**: a component that draws rods with an upper and a lower count of beads from a JSON state, in the four Visibility_Modes, highlights one rod with an outline and label, and plays a described move as a captioned animation (static under reduced motion).
   2. **Prompt tokens**: a component that shows one or more small ghosts carrying a text, with a Banish effect and a static variant.
   3. **Zone guide**: a way for a manifest to declare vertical zones over the "You" panel, drawn as labelled bands, so that the learner sees where each Air_Zone is.
3. IF the Skeleton does not yet provide a Skeleton_Addition, THEN THE App SHALL NOT work around it with its own drawing code. The App's task list SHALL block on the addition.
4. THE Skeleton SHALL deliver touch strokes, air-pen strokes, key presses, attempt-end and Transcripts to the App only as Interpreter_Inputs or as Transcripts passed to the Checker.
5. THE App's tests SHALL run without a camera, a microphone, a network or an AWS credential, and the App SHALL contain no secret.
6. THE Skeleton features of Requirement 21 (Practice_Test_Mode) and Requirement 22 (featured App on the home screen) SHALL be built in `/skeleton` behind `skeleton/index.ts` as generic features that every App can use, with no App name, App id or App-specific branch.

### Requirement 20: Property-based and unit tests

**User Story:** As a maintainer, I want the correctness-critical rules proved by tests, so that the judgement is trusted.

#### Acceptance Criteria

1. THE App's tests SHALL use Vitest and fast-check, with at least 100 runs for each property.
2. **Bijection.** FOR ALL whole `n` in 0..999, `valueOf(stateOf(n)) = n`, and the 1000 states are all different. This SHALL also be checked against an independent reference (a table built by counting `5*u + l` per Rod), not only by round trip.
3. **Range.** FOR ALL Bead_States and ALL Bead_Moves (valid or not), `applyMove` SHALL return a Bead_State in range (`upper` in {0,1}, `lower` in 0..4 per Rod) or a rejection, and a rejection SHALL leave the state equal.
4. **Set then remove.** FOR ALL Bead_States and Bead_Moves where the Set is accepted, applying the matching Remove (same Rod, bead and count) SHALL restore the original Bead_State, and likewise Remove then Set when the Remove is accepted.
5. **Tracking loss.** FOR ALL frame sequences made only of Tracking_Loss, low-confidence or Hand_Flag frames, the Interpreter SHALL emit no event and the committed Bead_State SHALL be equal to the start state. FOR ALL sequences with a Tracking_Loss interval in the middle, the first event after the interval SHALL depend only on inputs after it.
6. **Determinism.** FOR ALL Interpreter_Input sequences, two runs (including one from a fresh instance) SHALL give identical `bead-moved` event sequences.
7. **Mirroring.** FOR ALL frame sequences, drawing the preview mirrored or not SHALL NOT change the Rod chosen, and rod 0 SHALL be on the learner's anatomical right.
8. **Value judging.** FOR ALL Bead_States and Items, the result SHALL be `correct` exactly when `valueOf(state) = answer`, and a Bead_State with the same value SHALL give the same result however it was reached.
9. **Technique table.** FOR ALL finger, bead and direction combinations, the technique judgement SHALL be `correct` for exactly the three authentic combinations and a `mistake` with the code of Requirement 8 for the rest. Touch and key moves SHALL never give a technique mistake.
10. **Answers.** FOR ALL whole `n` in 0..999, the Checker SHALL parse both the digit string and the English words for `n` to `n`, and FOR ALL Transcripts with `source` `speech` or `typed` and the same text, the result SHALL be equal.
11. **Invisible mode.** FOR ALL inputs in `invisible` mode, no hand or touch input SHALL change the Bead_State or return `correct`.
12. **Manifest.** THE tests SHALL check that every Level 2 Problem is `direct` and stays in 0..99, that every Item's `answer` equals the value of its operation, that every Item id is in exactly one Level, and that the manifest passes the Skeleton's Manifest_Parser.
13. **Recap.** FOR ALL Session_Recaps, the recap generator SHALL return identical text for identical input, and SHALL return no `creativeStyle`.
14. **Boundary.** A test SHALL scan `apps/abacus/**` for the forbidden imports of skeleton-boundary.md and for deep `skeleton/<internal>` paths, and a test SHALL scan `/skeleton` for the strings `abacus` and `soroban`.
15. **Thresholds.** A test SHALL check that every named constant in `apps/abacus/constants.ts` has a comment.
16. THE following SHALL be marked **(needs human)** and SHALL NOT be claimed as automatically verified: the real finger-to-event accuracy on a webcam, the Air_Zone placement on different cameras, the look at 320, 900 and 1280 px, spoken-number recognition in noisy rooms, and the real accuracy numbers recorded with Practice_Test_Mode (Requirement 21).
17. **Practice-test mode never changes judging.** FOR ALL Check_Result sequences, Lesson_State, support changes, captions and Voice_Events SHALL be identical with Practice_Test_Mode on, off, or on with a failing recorder.
18. **Practice-test export.** FOR ALL recorded attempts (including item ids with commas, quotes, line breaks and non-Latin text), parsing the exported CSV and parsing the exported JSON SHALL each give back the recorded attempts, in order, with equal fields. The Practice_Tally SHALL equal the counts of the records.
19. **Featured order.** FOR ALL sets of manifests, the home model SHALL list the Featured_App first, the others by `(order, id)`, whatever the input order, and the Hero_Action SHALL start the Featured_App.

### Requirement 21: Practice-test mode

**User Story:** As Felina, I want to record what really happens on a camera and export it, so that I can measure real accuracy and put real numbers in the README.

#### Acceptance Criteria

1. THE Skeleton SHALL enable Practice_Test_Mode only WHEN the active App's manifest sets `practiceTest` to `true` AND the page URL has the query `test=1`. IN every other case it SHALL be off and SHALL show no control, text, tally or storage for it.
2. THE toggle SHALL be hidden: no link, button or text on the home screen or in a lesson SHALL offer it or name it while it is off.
3. WHILE Practice_Test_Mode is on, THE Skeleton SHALL record one Attempt_Record for every Check_Result that reaches the Lesson_Engine, with `itemId`, `verdict`, `mistakeCode` (the Mistake_Event `code` for a `mistake`, otherwise an empty string), `trackingLossCount`, `durationMs` and `timestamp`.
4. THE `trackingLossCount` SHALL be the number of Tracking_Loss declarations between the start of the attempt and its result. THE `durationMs` SHALL be the time from the start of the attempt to the result, measured with the Skeleton's injected Clock, and SHALL include paused time. THE `timestamp` SHALL be the Clock's epoch milliseconds at the result. The attempt SHALL start when an Item attempt starts (including a retry) or when the previous result was recorded, whichever is later.
5. THE recorder SHALL be a read-only observer. It SHALL NOT change any Check_Result, Lesson_State, Support_Level, caption, Voice_Event, gate state or Interpreter state, and an error inside the recorder SHALL be swallowed with a diagnostic and SHALL NOT reach the lesson.
6. THE Skeleton SHALL show a small Practice_Tally (attempts, `correct`, `mistake`, `uncertain`) as labelled text with numbers, not by colour alone, in a region that does not cover the learner's panels, updated politely for assistive technology and without flashing.
7. THE Skeleton SHALL offer "Download CSV" and "Download JSON" controls and a "Clear log" control, all keyboard-operable with visible focus. THE CSV SHALL have the header row `itemId,verdict,mistakeCode,trackingLossCount,durationMs,timestamp`, RFC 4180 quoting, UTF-8 and one row per Attempt_Record in recorded order. THE JSON SHALL be `{"version": 1, "appId": <string>, "records": [<Attempt_Record>...]}`. The download SHALL be made in the browser from a Blob, with no network call.
8. FOR ALL recorded attempts, parsing the exported CSV and parsing the exported JSON SHALL each give records equal to the recorded ones, in the same order (round trip).
9. THE records and exports SHALL hold only the six fields. They SHALL contain no landmark, video, audio, Transcript text, stroke or typed answer, and SHALL be kept in memory only: nothing is sent to any server and nothing is written to browser storage. The log is lost on reload unless the learner downloads it.
10. THE Skeleton SHALL keep at most `MAX_PRACTICE_RECORDS` records. WHEN the log is full, THE Skeleton SHALL stop adding records and show the text "Log full: download and clear" in the tally region. It SHALL NOT drop earlier records.
11. THE tracking loss during an attempt SHALL be counted and recorded, and SHALL NOT change the verdict (correctness.md).
12. THE Skeleton SHALL expose the Attempt_Record type, the Practice_Tally type and the pure serialising and parsing functions through `skeleton/index.ts` for tests, and no DOM, Blob or storage handle.

### Requirement 22: Featured App and opening experience

**User Story:** As a first-time visitor, I want the home screen to open on Phantom Abacus, so that I can start learning straight away.

#### Acceptance Criteria

1. THE Lesson_Manifest SHALL accept an optional `featured` field, a boolean that defaults to `false`. IF `featured` is not a boolean, THEN THE Manifest_Parser SHALL return an error naming the field path. THE Manifest_Printer SHALL print `featured` when present, and parse then print then parse SHALL give an equal manifest.
2. THE Registry SHALL list the Featured_App first and every other App after it in `(order, id)` order. WHEN more than one App sets `featured`, THE Registry SHALL treat the one that sorts first by `(order, id)` as the Featured_App, order the others normally, and report a diagnostic naming the ids. The order SHALL NOT depend on the order in which manifests are supplied.
3. THE home screen SHALL show the Hero_Action in the hero WHEN a Featured_App exists: a single primary button whose text is a generic verb plus the App's title from its manifest ("Start <title>"), which starts the Featured_App exactly as its card does (with the camera for an App with landmarkers, directly for a cameraless App).
4. WHEN no App is featured, THE home screen SHALL show no Hero_Action and SHALL be unchanged.
5. THE Hero_Action SHALL be the only primary button on the home screen. THE Tab order SHALL be the top bar, the Hero_Action, then the cards in the order of Acceptance Criterion 2. THE Hero_Action SHALL be at least 56 px high, show the focus ring and have an accessible name that includes the title and, where it applies, that it uses the camera.
6. THE Hero_Action SHALL NOT start the camera, the microphone or the voice relay until the learner activates it. The home screen SHALL NOT autoplay anything.
7. IF the Featured_App failed to load, THEN THE home screen SHALL show no Hero_Action and SHALL list the App in the failures panel as before.
8. THE `lesson.json` of this App SHALL set `featured: true` and `order: 1`, so that Phantom Abacus is the first card and the Hero_Action starts it.
9. THE Skeleton SHALL contain no App name, id or App-specific text for this feature. The title and the description on the card and in the Hero_Action SHALL come only from the manifest.

## Decisions made without the user

1. **One hand works the abacus, the right hand.** This is the simplest option, and it matches the Perkins and soroban habit of using one hand. Left-handed learners use touch or keys. A setting for a left hand can be added later.
2. **The abacus is not drawn by the App.** An App has no drawing code, so the rod board, the ghost prompt tokens and the zone guide are listed as three generic Skeleton_Additions (Requirement 19). The App's build blocks on them. They name no app.
3. **Air_Zones are fixed thirds of the camera image.** This needs no calibration step and works the same on every camera. The zone guide shows where the thirds are. Whether it is comfortable on every camera is **(needs human)**.
4. **Rod 0 is on the learner's anatomical right.** As on a real soroban, the ones rod is on the right. The preview mirror never changes this.
5. **Direction comes from raw image y, the finger from the hand-normalised frame.** This is the split the brief asks for: raw image coordinates place and direct the move, and the wrist-relative frame tells the fingers apart.
6. **A technique mistake ends the attempt and resets the Rods.** This is the simplest way to keep one mistake per attempt, which fits the Lesson_Engine's counting.
7. **Judging is by the final value, not by the method.** A learner who reaches the right number by another route is correct. The five-complement `method` only drives the demonstration and captions.
8. **Technique is judged only in mid-air.** Touch and keys have no fingers, so they get no technique feedback.
9. **Level 1 order is 1 to 9, then 0.** This puts the lower beads first, then the upper bead, then "clear".
10. **Level 2 has only direct Problems, Level 3 has only one five-complement lesson, and ten complements are out of scope.** This keeps the first release small, as in the brief ("one five-complement lesson").
11. **Problems are fixed in `lesson.json`.** No random generation, so every judgement and test is deterministic.
12. **The invisible-mode answer is judged by number only.** The imagined abacus is never judged, as the brief requires. Speech is English only ("en"). Number words up to 999 are parsed. Other languages can be added later with a new `speechLanguages` entry and a parser.
13. **Typed answers and spoken answers are the same Transcript type.** The keypad is the non-voice path, and it gives the same result as speech.
14. **An unparsable answer is `uncertain`, never `mistake`.** This follows correctness.md.
15. **In `invisible` mode the camera is still required if the learner started with it.** The Skeleton cannot yet relax tracking loss per Support_Level. The learner can use the keypad path with no camera. A generic "this level needs no frames" rule can be a later Skeleton change.
16. **The recap is plain text with no creative style.** This keeps all text in the browser and is the simplest child-safe option.
17. **The "Show me the abacus" help control raises support for one Item** and records it as helped. It does not give the answer.
18. **Hand overlap is handled by the Skeleton and by the Interpreter's own check.** The Skeleton already withholds held, overlap and duplicate-label frames as committing input. The Interpreter also ignores a flagged frame, so a direct test without the Skeleton still shows the rule.
19. **The pass criterion is two correct in a row for every Item.** It is the simplest rule in the skeleton-core format.
20. **No AWS resource, credential or deployment is part of this spec.** The voice path uses the existing relay from skeleton-extensions.
21. **Practice-test mode is a generic Skeleton feature, enabled by the App's manifest and a hidden URL query.** Every App can use it, and an App needs no code. It needs both `practiceTest: true` and `?test=1`, so a visitor who guesses the query on another App sees nothing.
22. **The log is in memory only, with a cap of 1000 records and an explicit download.** This is the simplest option that keeps learner data in the browser. Felina downloads after each test session. A full log stops adding (it never silently drops data).
23. **One record per Check_Result, `uncertain` included.** Felina measures accuracy, so `uncertain` results must be counted too. Tracking-loss count is recorded but never changes a verdict.
24. **Duration includes paused time.** The recorded `trackingLossCount` lets the analysis discount long attempts.
25. **CSV is written with RFC 4180 quoting only.** Item ids come from the authored manifest and error codes are fixed, so no spreadsheet-formula guard is added. JSON is the lossless export.
26. **Featured is a manifest flag, not a name.** The Registry and home read `featured` and `order`, so no App name appears in `/skeleton`. Phantom Abacus also sets `order: 1` so it is first even if the flag is later removed.
27. **The hero action starts the Featured_App like its card, with the camera path.** It never autostarts: the camera and microphone need the learner's action and the permission explanation.
28. **A broken Featured_App gives no hero action.** The home never offers a start button for an App that did not load.
