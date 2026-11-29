# Requirements Document

## Introduction

Air Braille (`/apps/braille`) teaches the Braille code and Braille writing to people who lost their sight late in life, to their families and volunteers, and to anyone curious. It teaches the six-dot cell and the 26 letters of uncontracted English Braille, using the Perkins mapping on six fingers. It does not teach tactile reading. The learner "types" a letter by tapping fingers down together in the air (a chord): left index, middle and ring fingers are dots 1, 2 and 3, and right index, middle and ring fingers are dots 4, 5 and 6. A chord completes when all fingers are back up. Bones asks "Write the letter C", the learner chords, Bones names the mistake ("dot 4 is missing") and the learner retries. A reverse quiz runs the other way: Bones says "dots 1 and 4" and the learner says the letter.

Air Braille must be fully usable by voice and keys without looking at the screen. Bones guides hand position by voice, and every spoken prompt has a caption. The keyboard fallback is F, D, S for dots 1, 2, 3 and J, K, L for dots 4, 5, 6. On phones, six large on-screen dot buttons in the Perkins layout give a touch path, and a chord completes when the learner releases.

The App is only a `lesson.json`, an Interpreter (the chord detector), a Checker (letter and dots judging, and the spoken-letter check), a recap generator, a theme and an `index.ts` registration. It uses only the Public_API in `skeleton/index.ts`, including the skeleton-extensions inputs (touch, voice transcript), the `bones` Coach_Skin, the Session_Recap, the occlusion-aware tracking of hand-overlap-tracking and the shared tokens and components of visual-design, so that it inherits the shared look. It follows all steering files: correctness (judgements are deterministic, tracking loss is never a mistake, `uncertain` when in doubt), accessibility, theme (the theme overrides any other style guidance), sign-accuracy where it applies to claims about teachers, skeleton-boundary and structure.

Depth is "working": one good lesson with three Levels (a to j, k to t, u to z). A hidden Practice_Test_Mode, a generic Skeleton feature that already exists and is switched on by the manifest, lets Felina record real attempt outcomes on a camera, a keyboard and a phone, so that the README holds measured numbers (Requirement 17).

Bones Sign and the other Apps are out of scope. Anything that needs a real camera, a real microphone, a blind or low-vision learner or a Braille teacher is marked **(needs human)**. Air Braille is a practice companion, not a replacement for a teacher.

## Glossary

- **App**: Air Braille in `/apps/braille`.
- **Skeleton**, **Public_API**, **Lesson_Manifest**, **Manifest_Parser**, **Manifest_Printer**, **Lesson_Engine**, **Lesson_State**, **Item**, **Support_Level**, **Interpreter**, **Interpreter_Input**, **App_Event**, **Checker**, **Check_Result**, **Mistake_Event**, **Tracking_Loss**, **Paused_State**, **Raw_Frame**, **Normalised_Frame**, **Coach_Skin**, **Session_Recap**, **Recap_Generator**, **Plain_Recap**, **Transcript**, **Speech_Language**, **Push_To_Talk**, **Hand_Flags** (held, overlap, duplicate-label), **Practice_Test_Mode**, **Attempt_Record**, **Practice_Tally**: as defined in skeleton-core, skeleton-extensions, hand-overlap-tracking and the practice-test requirements of the Skeleton.
- **Cell**: One Braille cell of six dot positions numbered 1 to 3 down the left column and 4 to 6 down the right column.
- **Dot_Set**: A subset of the dots {1, 2, 3, 4, 5, 6}. The empty set is allowed as a value but is never a letter.
- **Letter_Pattern**: The Dot_Set of one letter in uncontracted English Braille (for example `c` is {1, 4}).
- **Finger_Map**: The Perkins mapping from fingers to dots: left index 1, left middle 2, left ring 3, right index 4, right middle 5, right ring 6.
- **Key_Map**: The keyboard fallback: `F` 1, `D` 2, `S` 3, `J` 4, `K` 5, `L` 6.
- **Finger_State**: For one of the six fingers, `up` or `down`, as decided by the Tap_Detector from frames, or by a key or an on-screen dot button.
- **Tap_Detector**: The pure function inside the Interpreter that turns Normalised_Frames into Finger_States with hysteresis (Requirement 3).
- **Chord**: The Dot_Set of all fingers that went down between the first finger going down and the moment all six fingers are up again.
- **Chord_Complete**: The App_Event `{type: "chord-complete", payload: {dots}}` the Interpreter emits when a Chord ends.
- **Dot_Pad**: The on-screen group of six large dot buttons in the Perkins layout (Requirement 5).
- **Prompt_Mode**: One of `write` (Bones names a letter, the learner chords) and `read` (Bones names dots, the learner says the letter).
- **Spoken_Letter**: The letter a Transcript is matched to by the transcript Checker (Requirement 7).
- **Hand_Guide**: The spoken and captioned guidance that tells the learner where to put each finger (Requirement 9).
- **Skeleton_Additions**: The generic components Requirement 15 lists as needed from `/skeleton` before this App can be built.

## Requirements

### Requirement 1: Manifest and registration

**User Story:** As a maintainer, I want the App to be only a manifest, an Interpreter, a Checker, a recap generator and a theme, so that it proves the Skeleton is a lean template.

#### Acceptance Criteria

1. THE App SHALL consist of `lesson.json`, `interpreter.ts`, `checker.ts`, `patterns.ts` (the Letter_Pattern table and pure helpers), `wording.ts` (mistake and guide phrasing), `recap.ts`, `constants.ts`, `theme.css`, `index.ts` and `tests/`, and nothing else is required to run it.
2. THE `lesson.json` SHALL set `id` to `braille`, `icon` to an Icon_Id from the Skeleton's icon set that shows dots or a hand (chosen in design from that fixed set), a non-empty `audience` of at most 80 characters that names people who lost their sight and the people who support them, `coach` to `bones`, and a `description` that says Air Braille teaches the Braille code and writing, not tactile reading, and is a practice companion and not a replacement for a teacher.
3. THE `lesson.json` SHALL declare `landmarkers` as `["hands"]`, `normalisation` as `hand`, `requiredHands` as `["left", "right"]`, `inputs` as `["touch", "voice"]` and `speechLanguages` as `["en-US"]`. THE `inputs` SHALL NOT include `air` because the air-pen stroke input is not used (Decision 3).
4. THE `lesson.json` SHALL declare `supportLevels` as `["guided", "unguided"]`, in that order, from most support to least support (Requirement 11).
5. THE `lesson.json` SHALL declare 26 Items, one per letter `a` to `z`, in three Levels in order: `a` to `j`, `k` to `t`, `u` to `z`.
6. EACH Item SHALL have a `label` (the lower-case letter), a `pass` criterion and a `target` holding its Letter_Pattern as a sorted list of dot numbers.
7. THE `lesson.json` SHALL set `practiceTest` to `true`. This SHALL be the only thing the App does to take part in Requirement 17.
8. THE `index.ts` SHALL call `registerApp("braille", ...)` with the Interpreter, the Checker with `targetFor`, the recap generator, `onAppEvent` and `nonCameraPath: true`.
9. THE App SHALL parse and print through the Skeleton's Manifest_Parser and Manifest_Printer without error, and parse then print then parse SHALL give an equal manifest.
10. THE App SHALL import only from `skeleton/index.ts` and SHALL satisfy the forbidden-import rules of skeleton-boundary.md (no `@mediapipe/*`, `getUserMedia`, `navigator.mediaDevices`, `AudioContext`, WebSocket, `/server`, or deep `skeleton/<internal>` imports).
11. THE `/skeleton` SHALL contain no reference to `braille`, `Braille`, `Perkins`, `chord`-specific letter tables or any letter Item by name. Every Skeleton_Addition is generic (Requirement 15).

### Requirement 2: Letter patterns (the reference table)

**User Story:** As a learner, I want the dots of every letter to be correct, so that what I learn is real Braille.

#### Acceptance Criteria

1. THE App SHALL hold the Letter_Pattern of the 26 letters of uncontracted English Braille in `patterns.ts` as the single source of truth for dots, and `lesson.json` targets SHALL equal it.
2. THE Letter_Patterns SHALL be: a {1}, b {1,2}, c {1,4}, d {1,4,5}, e {1,5}, f {1,2,4}, g {1,2,4,5}, h {1,2,5}, i {2,4}, j {2,4,5}, k {1,3}, l {1,2,3}, m {1,3,4}, n {1,3,4,5}, o {1,3,5}, p {1,2,3,4}, q {1,2,3,4,5}, r {1,2,3,5}, s {2,3,4}, t {2,3,4,5}, u {1,3,6}, v {1,2,3,6}, w {2,4,5,6}, x {1,3,4,6}, y {1,3,4,5,6}, z {1,3,5,6}.
3. THE 26 Letter_Patterns SHALL be pairwise different and none SHALL be empty.
4. THE App SHALL NOT teach numbers, capital signs, punctuation, contractions or any letter outside `a` to `z`, and SHALL say so in the README (Requirement 18).
5. THE reference table SHALL be checked in a test against an independent table (Requirement 19.2) that is written separately from `patterns.ts` and not derived from it.

### Requirement 3: Air chord detection

**User Story:** As a learner, I want to tap my fingers in the air as if on a Braille keyboard, so that I can practise writing Braille with no equipment.

#### Acceptance Criteria

1. THE Interpreter SHALL read frames in `hand` normalisation for both hands, and SHALL map the index, middle and ring fingers of the anatomical left hand to dots 1, 2 and 3 and of the anatomical right hand to dots 4, 5 and 6 (Finger_Map). Mirroring of the preview SHALL NOT change this mapping.
2. THE Tap_Detector SHALL decide a Finger_State from the vertical position of the fingertip relative to its own knuckle (MCP) joint, scaled by the hand size in the Normalised_Frame, so that the decision is invariant to translation and uniform scale.
3. THE Tap_Detector SHALL use two named thresholds with hysteresis: a finger goes `down` only when its tap depth is at least `TAP_DOWN_DEPTH` and goes `up` only when its tap depth is at most `TAP_UP_DEPTH`, with `TAP_UP_DEPTH` smaller than `TAP_DOWN_DEPTH`. Depths between the two SHALL keep the previous Finger_State.
4. THE Interpreter SHALL require a finger to hold the new Finger_State for at least `TAP_DEBOUNCE_MS` before it changes, so that one noisy frame does not move a finger.
5. WHEN a first finger goes `down` while all six fingers were `up`, THE Interpreter SHALL start a Chord with that finger's dot.
6. WHILE a Chord is open, THE Interpreter SHALL add each finger that goes `down` to the Chord, and SHALL NOT remove a dot when its finger goes back `up` before the others.
7. WHEN all six fingers are `up` and have stayed `up` for at least `CHORD_RELEASE_MS`, THE Interpreter SHALL emit one Chord_Complete with the Chord's Dot_Set, and SHALL close the Chord.
8. WHILE a Chord is held (at least one finger `down`), THE Interpreter SHALL emit no Chord_Complete and SHALL NOT repeat any event, however long the hold lasts.
9. THE Interpreter SHALL emit at most one Chord_Complete for each time all fingers return up. A Chord with no dot SHALL never be emitted.
10. WHEN a Chord stays open longer than `CHORD_MAX_MS`, THE Interpreter SHALL discard it, emit no App_Event for it and say nothing was written, so that a hand resting down is not read as an answer. This SHALL NOT count as a Check_Result.
11. THE named constants `TAP_DOWN_DEPTH`, `TAP_UP_DEPTH`, `TAP_DEBOUNCE_MS`, `CHORD_RELEASE_MS` and `CHORD_MAX_MS` SHALL live in `apps/braille/constants.ts`, each with a comment on how the value was chosen (first guesses until tuned on real hands, **(needs human)**).
12. THE Tap_Detector and the Interpreter SHALL be pure and deterministic: the same input sequence SHALL always give the same App_Events, and they SHALL read no clock other than the timestamps of their inputs.

### Requirement 4: Keyboard chord input

**User Story:** As a learner without a camera, or one who prefers keys, I want to chord on the keyboard with F D S and J K L, so that I can use Air Braille without tracking.

#### Acceptance Criteria

1. THE Interpreter SHALL accept key inputs with the Key_Map: `F` dot 1, `D` dot 2, `S` dot 3, `J` dot 4, `K` dot 5, `L` dot 6, in lower or upper case, and SHALL ignore every other key.
2. THE key path SHALL follow the same Chord rules as Requirement 3.5 to 3.9: the first key down starts a Chord, further keys down add dots, a held key SHALL NOT repeat (operating-system key repeat SHALL be ignored), and the Chord completes when all six keys are up.
3. THE Chord_Complete from keys SHALL have the same type and payload as from air, so that the Checker and the Lesson_Engine cannot tell the source apart.
4. WHILE the camera is off, denied or in Paused_State, THE key path SHALL still work, and THE App SHALL declare `nonCameraPath: true`.
5. IF a key input and a frame input both arrive, THEN THE Interpreter SHALL merge them into one set of Finger_States (a dot is `down` when its key or its finger is `down`) so that a learner may mix them, and SHALL NOT emit two Chord_Completes for one Chord.
6. IF the Skeleton has no key-up input for an Interpreter, THEN the generic addition of Requirement 15.2.1 SHALL provide it before this App is built.
7. WHEN the window loses focus while a key is down, THE Interpreter SHALL treat that key as `up` (through the Skeleton's blur input where one exists, otherwise by the `CHORD_MAX_MS` rule), so that a key cannot stay stuck down.

### Requirement 5: Touch Dot_Pad on phones

**User Story:** As a learner on a phone or tablet, I want six large dot buttons in the Perkins layout, so that I can chord with my thumbs and fingers without a camera or a keyboard.

#### Acceptance Criteria

1. THE App SHALL use the Skeleton's generic pad component (Requirement 15.2.2) to show the Dot_Pad as six large buttons in two columns of three: dots 1, 2, 3 down the left and 4, 5, 6 down the right, matching the Cell and the Finger_Map.
2. EACH dot button SHALL have a hit area of at least 64px by 64px, a visible number label and an accessible name ("Dot 1" to "Dot 6"), and its pressed state SHALL be shown by a filled shape and a check mark, not by colour alone.
3. THE Dot_Pad SHALL accept several simultaneous touches, so that the learner may hold up to six dots down at once.
4. THE Dot_Pad SHALL deliver press and release of each dot as key inputs with the same Key_Map letters as Requirement 4, so that the Chord completes on release of the last dot, with no App code for pointers.
5. THE Dot_Pad SHALL show at 320px width without horizontal overflow, and on a viewport narrower than 900px SHALL be shown by default, and on a wider viewport SHALL be shown only when the learner turns it on with a keyboard-operable control.
6. THE Dot_Pad SHALL work with a mouse and with the keyboard (Tab to a dot, Space or Enter to toggle it down and up for the keyboard-only learner who cannot hold keys), and the dot buttons SHALL NOT be a pointer-only control.
7. A dot button toggled by Space or Enter SHALL be treated as pressed until toggled again, and the Chord SHALL complete when all dots are toggled off, so that a learner who cannot hold several keys can still build a chord.
8. THE App SHALL contain no pointer event handler or canvas context. The Dot_Pad is a Skeleton component.

### Requirement 6: Judging a written letter

**User Story:** As a learner, I want Bones to tell me exactly which dot I got wrong, so that I can fix it and try again.

#### Acceptance Criteria

1. WHEN the Checker receives a Chord_Complete for a `write` Item, THE Checker SHALL compare the Chord's Dot_Set with the Item's Letter_Pattern and SHALL return `correct` when the sets are equal.
2. WHEN the sets differ, THE Checker SHALL return `mistake` with a Mistake_Event `{code, bodyPart, expected, actual, hint}` where `expected` and `actual` are the sorted dot lists and `bodyPart` names the finger of the first differing dot (for example "left ring finger" for dot 3).
3. THE `code` SHALL be one of: `dot-missing` (the Chord lacks at least one expected dot and has no extra dot), `dot-extra` (the Chord has at least one extra dot and lacks none) and `dot-wrong` (the Chord both lacks and adds dots). The first differing dot in ascending order SHALL select the dot named in the hint.
4. THE hint SHALL name the dots and the finger in plain words ("Dot 4 is missing. That is your right index finger.") and SHALL use no word that says the learner is bad, slow or wrong as a person (Requirement 10.3).
5. WHEN the Chord is a valid Letter_Pattern of another letter, THE hint MAY also name it ("That was the letter d.") using the independent Letter_Pattern table, as extra information only, and SHALL NOT change the verdict.
6. THE Checker SHALL return `uncertain` for a Chord of the camera path if the Chord was open while a Hand_Flag (held, overlap, duplicate-label) applied to a hand whose finger decided a dot of this Chord, or while a Tracking_Loss occurred, and SHALL NOT return `correct` or `mistake` from it (Requirement 8).
7. THE Checker SHALL return `uncertain` for an empty or discarded Chord, and SHALL NOT return `mistake` for it.
8. THE Checker SHALL be a pure function of the Item and the App_Event, with the same input always giving the same verdict, and SHALL NOT read the clock, the network, a Transcript or any model output.
9. A Chord from keys or the Dot_Pad SHALL never be `uncertain` for tracking reasons, because it does not depend on tracking.

### Requirement 7: Reverse quiz (read mode)

**User Story:** As a learner, I want Bones to say a set of dots and have me say the letter, so that I learn to read the code in my head as well as write it.

#### Acceptance Criteria

1. WHILE the Prompt_Mode is `read`, THE Coach SHALL say and caption the dots of the Item's Letter_Pattern in words, in ascending order ("dots 1 and 4", "dot 1", "dots 1, 2 and 5"), and SHALL NOT say or show the letter.
2. THE learner SHALL answer by voice (Push_To_Talk, Speech_Language `en-US`) or by typing the letter in the Skeleton's typed-text path, and both SHALL arrive as the same Transcript type.
3. THE transcript Checker SHALL normalise the Transcript text with the Skeleton's `normaliseTranscript`, and SHALL accept as the letter `c` the forms "c", "see", "sea" and "letter c", and likewise the spoken forms of every letter held in an authored table in `patterns.ts` (letter names and common recognition variants such as "bee" and "be" for `b`).
4. THE transcript Checker SHALL return `correct` when the normalised text equals an accepted form of the Item's letter, and `uncertain` otherwise, and SHALL NEVER return `mistake` for a Transcript, because speech recognition of single letters is unreliable.
5. WHEN the Transcript equals an accepted form of a different letter, THE Checker SHALL still return `uncertain`, and THE hint MAY say which letter was heard ("I heard b. Let's listen to the dots again.") as extra information only.
6. THE Checker SHALL return the same result for a Transcript with `source` `speech` and the same text with `source` `typed`.
7. THE Coach SHALL be able to repeat the dots on request: THE Skeleton's replay control or the key `R` SHALL say them again without a Check_Result or a change of Lesson_State.
8. WHEN an `uncertain` result occurs in read mode, THE Coach SHALL offer typing the letter or chording it on the keys or the Dot_Pad as a non-voice path. IF the learner chords instead, THEN the Checker SHALL compare the Chord with the Item's Letter_Pattern (Requirement 6) and treat the result as the answer to this read prompt.
9. THE read prompt SHALL be reachable with no microphone: typing, chording on keys, or chording on the Dot_Pad SHALL each be enough to complete a read prompt.

### Requirement 8: Tracking loss, hand overlap and determinism

**User Story:** As a learner, I want the lesson to pause if the camera loses my hands, and never count that against me.

#### Acceptance Criteria

1. THE camera path SHALL require both hands (`requiredHands` left and right). WHEN either hand is lost for longer than the Skeleton's debounce, THE Skeleton SHALL pause the lesson with the "I can't see you" Paused_State, and THE Interpreter SHALL drop its open Chord without emitting a Chord_Complete.
2. WHEN a Tracking_Loss, a held-hand flag, an overlap flag or a duplicate-label flag occurs while a Chord is open, THE Interpreter SHALL mark the Chord `flagged`, and SHALL still emit its Chord_Complete (so that the loss is visible to Requirement 6.6), and the Checker SHALL return `uncertain` for it.
3. THE Interpreter SHALL use the occlusion-aware helpers of the Skeleton (visible-frame filtering and feature visibility) so that a finger that was not visible in a frame is neither `down` nor `up` for that frame, and keeps its previous Finger_State.
4. WHEN the lesson is in Paused_State, THE App SHALL produce no Check_Result, no Lesson_State change and no Mistake_Event, and SHALL resume with the same Item and a fresh attempt.
5. A pause, a Tracking_Loss or an `uncertain` result SHALL NOT count as a mistake, as a correct answer, as a Weak_Item mistake, or as a streak change.
6. THE Hand_Guide on resume SHALL say which hand was lost in plain words ("I lost your left hand. Hold it up in front of the camera.") with a caption.
7. THE Interpreter SHALL be deterministic: the same frame, key and timestamp sequence SHALL give the same App_Events.

### Requirement 9: Voice and hand-position guidance, usable without looking

**User Story:** As a learner who cannot see the screen, I want Bones to guide my hands and tell me what happened in words, so that I never need the screen.

#### Acceptance Criteria

1. THE App SHALL give every step by voice and caption: the prompt, the hand-position guidance, each result, each retry and each Level change. THE caption SHALL be the same text as the spoken words.
2. THE Hand_Guide SHALL explain, at the start of a session and on request (key `H`), where the fingers go: "Hold both hands in front of you, palms down, like on a keyboard. Left index is dot 1, left middle is dot 2, left ring is dot 3. Right index is dot 4, right middle is dot 5, right ring is dot 6. Tap fingers down together, then lift them all." The same guide SHALL give the Key_Map for keys.
3. WHILE the camera path is in use, THE Hand_Guide SHALL tell the learner by voice when a hand is not in view, when the hands are too close together, and when a hand is too far from the camera, using the Skeleton's calibration and flag outputs, and SHALL say what to do about it.
4. AFTER each Chord_Complete, THE Coach SHALL say which dots it read ("I read dots 1 and 4"), then the result (Requirement 6), so that a learner who cannot see the screen knows what was recorded.
5. THE App SHALL define a small set of keys, listed in the README and in the on-screen help: `Space` or `Enter` for the primary action, `R` to repeat the prompt, `H` to hear the hand guide, `F D S J K L` for dots, and `Esc` to pause. THESE keys SHALL NOT conflict with the Key_Map except as Requirement 4 allows, and SHALL NOT act while a text field has focus.
6. THE read-aloud and caption text SHALL come from deterministic templates in `wording.ts`, built from a structured event. THE language model, if connected, MAY only rephrase the event wording, SHALL NOT decide a verdict, and its output SHALL never feed back into a judgement.
7. IF the voice relay or Amazon Nova Sonic is unavailable, THEN THE App SHALL still show every prompt and result as a caption, with no loss of function.
8. THE screen SHALL NOT be needed to complete any lesson: every prompt SHALL end with the action expected next ("Write the letter C. Chord it on the keys, or in the air.").
9. EVERY control SHALL be reachable by keyboard in a logical order and SHALL expose an accessible name, and the active prompt, the result and the tally SHALL be exposed in an `aria-live="polite"` region.

### Requirement 10: Mistake wording and tone

**User Story:** As a learner who may be anxious or recently blind, I want Bones to be warm and specific, so that I keep trying.

#### Acceptance Criteria

1. THE wording for each mistake code (`dot-missing`, `dot-extra`, `dot-wrong`) SHALL be a fixed template in `wording.ts` that names the dot numbers and the finger, in one or two short sentences.
2. THE wording for a `correct` result SHALL be a short warm confirmation that names the letter and its dots ("Yes, that is c: dots 1 and 4.").
3. THE wording SHALL contain none of the banned words `wrong`, `bad`, `stupid`, `slow`, `fail`, `failed`, `can't`, `cannot` about the learner, and SHALL NOT say "you are wrong". The code `dot-wrong` is an internal name only and SHALL NOT be spoken.
4. THE App SHALL be friendly-spooky and never scary: no gore, no jump scare, no sudden loud sound.
5. THE first hint of a session SHALL be a greeting, not a correction.
6. A repeated `mistake` on the same Item SHALL offer extra help (the dots said slowly, one by one) and SHALL NOT change the wording to a harsher one.

### Requirement 11: Levels, support and the lesson flow

**User Story:** As a learner, I want to start with ten letters, then move on, so that I can build up the code.

#### Acceptance Criteria

1. THE lesson SHALL have three Levels: `a` to `j` (dots 1, 2, 4, 5 only), `k` to `t` (adds dot 3), `u` to `z` (adds dot 6; `w` stays in alphabetical order, Decision 14).
2. THE Lesson_Engine SHALL use the two Support_Levels `guided` and `unguided`. IN `guided`, the Coach SHALL say the dots of the target before the learner chords ("C is dots 1 and 4. Write it."). IN `unguided`, the Coach SHALL name the letter only.
3. THE Lesson_Engine SHALL start each Item in `guided`, and move to `unguided` after the pass rule of the Lesson_Manifest for that Item, using the Lesson_Engine's own rules and no App code.
4. THE Prompt_Mode SHALL alternate between `write` and `read`: each Item first in `write`, then a `read` check of the same Item after a correct write. THE read result SHALL be recorded as its own Check_Result.
5. THE pass rule SHALL be two correct in a row in the Item's `write` mode, the same as the other Apps (Decision 8).
6. WHEN an Item has a `mistake`, THE Lesson_Engine SHALL let the learner retry the same Item, and THE Weak_Item rule of the Lesson_Engine SHALL choose it again later, with no App code.
7. THE Level order SHALL be fixed, and the learner SHALL be able to choose any Level from the Skeleton's level selector, keyboard-operable and announced.
8. THE App SHALL NOT claim the learner can read Braille by touch after finishing a Level.

### Requirement 12: Session recap

**User Story:** As a learner, I want to hear which letters I learned and which to practise, so that I know where I am.

#### Acceptance Criteria

1. AT lesson end, THE Skeleton SHALL emit the Session_Recap, and THE App SHALL supply a Recap_Generator that returns a Recap_Request with `plainText` and no `creativeStyle` (Decision 9).
2. THE `plainText` SHALL list the letters learned with their dots ("You learned a: dot 1; c: dots 1 and 4.") and the letters to practise, built only from the Session_Recap, in alphabetical order, in at most `MAX_RECAP_CHARS` characters.
3. THE Recap_Generator SHALL be pure: the same Session_Recap SHALL give the same text, and it SHALL read no clock, network, Transcript or model output.
4. THE recap SHALL be shown by the Skeleton's recap screen with a caption and spoken by the Voice_Coach, and SHALL NOT change Lesson_State.
5. IF nothing was learned, THEN THE recap SHALL say so gently and name the first letter to try.

### Requirement 13: Look and feel

**User Story:** As a learner and a helper, I want Air Braille to look like the rest of Bones, so that it feels familiar and safe.

#### Acceptance Criteria

1. THE App SHALL inherit the Skeleton's tokens, components, stage layout, top bar, speech bubble, primary action, paused overlay, calibration checklist and recap screen, and SHALL NOT redefine them.
2. THE `theme.css` SHALL override only `--bones-accent-warm` and decoration Tokens, SHALL define no other colour, and SHALL contain no `letter-spacing`.
3. THE App SHALL show one Cell of six dots in the "Bones shows you" panel as a large, simple SVG drawn with Tokens and `currentColor`: the target dots filled, the others as outlined circles, each dot also labelled with its number so that colour is not the only signal.
4. THE "You" panel SHALL show the learner's two hands as the glowing mint learner skeleton behind the dimmed mirrored camera, and SHALL show the six fingers' Finger_States as six labelled indicators (number, "down" or "up", and a filled or hollow shape).
5. WHEN a mistake occurs, THE App SHALL show the specific dot and finger with an outline and a text label (for example "Dot 4: right index"), using `--bones-danger` together with the outline and the label, never colour alone.
6. WHEN a letter is correct, THE Cell SHALL glow with the success glow, plus a check icon and the text "Correct", and under Reduced_Motion SHALL show a steady glow with no pulse.
7. THE App SHALL show the "practice companion, not a replacement for teachers" note in its home card and in the lesson help.
8. THE layout SHALL follow theme.md: panels stack below 900px with "Bones shows you" first, nothing overflows at 320px, buttons are at least 48px tall (56px for the primary action) and the focus ring is the Token focus ring.

### Requirement 14: Accessibility

**User Story:** As a blind or low-vision learner, a learner with limited hand use, and a learner who is sighted, I want every path to work without any one sense or device.

#### Acceptance Criteria

1. EVERY control SHALL be reachable and operable by keyboard with the visible `:focus-visible` ring, and no function SHALL need a pointer or a camera gesture.
2. EVERY spoken prompt SHALL have its caption in the speech bubble, and the captions control SHALL hide only the extra running transcript, never the active prompt.
3. THE App SHALL be fully usable by voice and keys without looking at the screen (Requirement 9) and the lesson SHALL start from a keyboard-only action (`Space` or `Enter`).
4. COLOUR SHALL never be the only signal: the Finger_States, dot states, correct and mistake results and the Practice_Tally SHALL each have text, shape or position as well.
5. UNDER `prefers-reduced-motion: reduce`, THE App SHALL replace glows, pulses and flashes with static indicators.
6. THE text contrast SHALL be at WCAG AA or better, using only the Token table.
7. THE camera and microphone permission flows SHALL explain why the camera and microphone are asked, and SHALL offer the non-camera path (keys, Dot_Pad, typing) and the non-voice path (typing) at once.
8. THE App SHALL NOT use a time limit for answering, and SHALL NOT use a sound as the only signal.
9. THE Dot_Pad, the Hand_Guide, the keys and the typed answer SHALL be listed in an on-screen, screen-reader-readable help that is reachable from the top bar.

### Requirement 15: Skeleton boundary and Skeleton_Additions

**User Story:** As a maintainer, I want the App to stay inside the Skeleton boundary, so that the template stays reusable.

#### Acceptance Criteria

1. THE App SHALL use no camera, MediaPipe, audio, voice relay, pointer event handler or canvas context of its own, and SHALL reach everything through `skeleton/index.ts`.
2. THE App SHALL need these generic Skeleton_Additions, which SHALL be specified and built in `/skeleton` before the App's UI tasks, with no app name, letter or Braille term in them. A design-phase check SHALL first look for an existing equivalent in `skeleton/index.ts` and reuse it:
   1. **Key release input**: delivery of key-up (and window blur) as an Interpreter_Input beside key-down, with `repeat` marked, so that an Interpreter can follow held keys. Only the keys an App declares SHALL be delivered, and no other keystroke SHALL reach an App.
   2. **Button pad**: a generic, manifest-declared pad of N labelled, large, multi-touch toggle-or-hold buttons in a given grid layout, which delivers each press and release as the key input of Requirement 15.2.1 for a key declared per button. It SHALL be keyboard-operable, have accessible names, show state by shape and text, and need no pointer code in the App.
   3. **Item illustration slot**: a way for an App to give the Demo_Panel a small, declarative SVG illustration (for example one Cell of dots) built from data in `lesson.json`, drawn with Tokens, that highlights listed parts with a text label. It SHALL be generic (a list of labelled shapes with a state), not Braille-specific.
   4. **Live finger-state readout**: a generic list of named binary indicators (label, `on` or `off`) fed by Interpreter output, shown in the "You" panel with text and shape.
3. THE Skeleton_Additions SHALL be exposed only through `skeleton/index.ts`, SHALL NOT import from `/apps/*`, and SHALL be reusable by every App.
4. THE `apps/braille/**` files SHALL contain no `skeleton/<internal>` deep import.
5. IF an existing Skeleton feature already covers an addition, THEN THE spec SHALL reuse it and the addition SHALL NOT be built again.

### Requirement 16: Privacy and no secrets

**User Story:** As a learner, I want to know my camera is not sent anywhere and that the App holds no secrets.

#### Acceptance Criteria

1. THE camera video and the landmarks SHALL stay in the browser and SHALL NOT be sent to any server by the App or by the Skeleton.
2. THE App SHALL hold no credential, secret or API key in code, `lesson.json`, tests or docs.
3. THE App SHALL create no AWS resource and SHALL NOT be deployed as part of this spec. Voice and transcription use the Skeleton's existing relay.
4. THE App SHALL store nothing about the learner in the browser except the preferences the Skeleton already keeps (for example captions and voice on or off).

### Requirement 17: Practice-test mode (accuracy measurement)

**User Story:** As Felina, I want to record what really happens when people chord in the air, on keys and on the phone, and export it, so that I can put real accuracy numbers in the README.

#### Acceptance Criteria

1. THE App SHALL turn on Practice_Test_Mode only by setting `practiceTest` to `true` in its manifest (Requirement 1.7). THE mode itself SHALL be the Skeleton's generic one, built behind `skeleton/index.ts`, with no App name, App id or App-specific branch. IF the generic version were missing, THEN it SHALL be added to the Skeleton and not to the App. A design-phase check SHALL confirm the existing version covers items 3 to 8 below.
2. THE mode SHALL be on only WHEN the manifest sets `practiceTest` to `true` AND the page URL has the query `test=1`. IN every other case it SHALL be off and the App SHALL show no control, text, tally or storage for it, and no link or text on any screen SHALL name it.
3. WHILE the mode is on, THE Skeleton SHALL record one Attempt_Record for every Check_Result of this App that reaches the Lesson_Engine, with `itemId` (the Item `id`), `verdict` (`correct`, `mistake` or `uncertain`), `mistakeCode` (`dot-missing`, `dot-extra` or `dot-wrong` for a write `mistake`, otherwise empty), `trackingLossCount` (Tracking_Loss declarations during the attempt), `durationMs` and `timestamp` (milliseconds since the epoch).
4. THE Skeleton SHALL show a small Practice_Tally (attempts, `correct`, `mistake`, `uncertain`) as labelled text with numbers, not by colour alone, in a region that does not cover the learner's panels, and SHALL offer "Download CSV", "Download JSON" and "Clear log" controls, all keyboard-operable with visible focus.
5. THE CSV SHALL have the header `itemId,verdict,mistakeCode,trackingLossCount,durationMs,timestamp` with RFC 4180 quoting and UTF-8, and THE JSON SHALL be `{"version": 1, "appId": "braille", "records": [...]}`. Both SHALL be made in the browser and nothing SHALL be uploaded.
6. THE recorder SHALL be a read-only observer. IT SHALL NOT change any Check_Result, Lesson_State, Support_Level, caption, Voice_Event or Interpreter state, and an error inside it SHALL be swallowed with a diagnostic and SHALL NOT reach the lesson.
7. THE records SHALL hold only the six fields. They SHALL contain no landmark, video, audio, Transcript text or typed answer, and SHALL be kept in memory only.
8. THE log SHALL hold at most `MAX_PRACTICE_RECORDS` records. WHEN it is full, THE Skeleton SHALL stop adding records and show "Log full: download and clear". It SHALL NOT drop earlier records.
9. THE tracking loss during an attempt SHALL be counted and recorded and SHALL NOT change a verdict.
10. THE README SHALL describe how to run a test session (open the app with `?test=1`, chord each letter in the air, then on keys, then on the Dot_Pad, then say each letter in read mode, download the CSV and the JSON) and SHALL record which input a test run used in the file name or notes, because the six fields hold no input source (Decision 6). Real accuracy numbers SHALL be put in the README only after they have been measured this way and SHALL be marked as measured by Felina on named devices and a stated number of attempts. Until then they SHALL be marked **(needs human)**.
11. THE write results and read results SHALL both appear as records of the same Item. THE mistake code SHALL tell them apart: a write `mistake` has a `dot-*` code, and a read result has an empty code (read gives only `correct` or `uncertain` through the Transcript, or a `dot-*` code through a Chord answer, Requirement 7.8).

### Requirement 18: Honest limits and review

**User Story:** As a learner, a family member or a teacher, I want to know what Air Braille can and cannot do, so that I do not rely on it for more than it offers.

#### Acceptance Criteria

1. THE README and the home card SHALL say Air Braille is a practice companion and not a replacement for a teacher.
2. THE README SHALL list these limits: it teaches the six-dot code and the 26 uncontracted English letters only; it does not teach reading by touch, numbers, capitals, punctuation or contractions; typing in the air is a practice of the Perkins finger pattern, not of a real Braille keyboard's key feel; air-tap detection depends on lighting, camera angle and hand size; speech recognition of single letter names is unreliable, so a mismatch is `uncertain`, never a mistake.
3. THE Letter_Pattern table, the spoken-form table and the wording SHALL be reviewed by a Braille teacher or a Braille user before they are claimed as classroom ready. UNTIL then, THE README SHALL mark them **(needs human)**.
4. THE following SHALL be marked **(needs human)** and SHALL NOT be claimed as automatically verified: the tap thresholds on real hands and cameras, use by a blind or low-vision learner without the screen, speech recognition of letter names, the look at 320, 900 and 1280 px, the loudness and speed of Bones's voice, the Dot_Pad on real phones, and the real accuracy numbers from Practice_Test_Mode.
5. THE App SHALL NOT claim to teach Braille reading, to certify Braille skill, or to recognise Braille written on paper.

### Requirement 19: Tests

**User Story:** As a maintainer, I want property-based and unit tests of every judging rule, so that the correctness rules are enforced.

#### Acceptance Criteria

1. THE App SHALL have Vitest and fast-check tests in `apps/braille/tests/` for the rules below, using generators over Dot_Sets, finger and key event sequences, frames and Session_Recaps, and no camera, microphone or network.
2. **Reference table.** THE test SHALL hold an independent reference table of the 64 Braille cell patterns (all subsets of six dots), written out as data separately from `patterns.ts`, and SHALL check that the 26 Letter_Patterns equal the reference letters, that all 26 are pairwise different and non-empty, and that the other 38 non-empty patterns are not accepted as letters. A round trip alone SHALL NOT be enough.
3. **Judgement.** FOR ALL Dot_Sets and all 26 letters, THE write Checker SHALL return `correct` if and only if the Dot_Set equals the Letter_Pattern, and `mistake` with the code of Requirement 6.3 otherwise. THE `expected` and `actual` fields SHALL equal the sorted sets.
4. **Mistake codes.** FOR ALL pairs (target, chord) with different sets, THE code SHALL be `dot-missing` iff chord is a proper subset of target, `dot-extra` iff chord is a proper superset, and `dot-wrong` otherwise, and the hint SHALL name the first differing dot.
5. **Chord order independence.** FOR ALL permutations of the order in which the fingers of a Dot_Set go down, and all choices of which fingers lift early, THE emitted Chord_Complete SHALL carry the same Dot_Set.
6. **Held chords do not repeat.** FOR ALL sequences in which fingers stay down for any length and any number of frames, THE Interpreter SHALL emit no event until all are up, and exactly one Chord_Complete when they are, and key repeats SHALL add no event.
7. **One per release.** FOR ALL sequences, THE number of Chord_Completes SHALL equal the number of times all six fingers returned up after at least one went down, minus discarded Chords.
8. **Hysteresis and debounce.** FOR ALL depth sequences that stay between `TAP_UP_DEPTH` and `TAP_DOWN_DEPTH`, no Finger_State SHALL change. FOR ALL single-frame spikes shorter than `TAP_DEBOUNCE_MS`, no Finger_State SHALL change.
9. **Anatomy.** FOR ALL frames, swapping the hands' x positions (mirroring) with the anatomical labels kept SHALL give the same dots, and swapping the labels SHALL swap dots 1, 2, 3 with 4, 5, 6.
10. **Translation and scale.** FOR ALL frames, all translations and all positive uniform scales SHALL give the same Finger_States.
11. **Keys equal air.** FOR ALL Dot_Sets, a Chord made on keys, on the Dot_Pad and in the air SHALL give equal Chord_Complete payloads, and non-Key_Map keys SHALL emit nothing.
12. **Tracking loss and flags.** FOR ALL sequences with a Tracking_Loss or a Hand_Flag inside a Chord, THE Checker SHALL return `uncertain` for the camera Chord, THE lesson SHALL record no `correct`, no `mistake`, no streak change and no Weak_Item change, and a pause SHALL drop an open Chord with no event. FOR keys, no such `uncertain` SHALL occur.
13. **Read mode.** FOR ALL letters and all Transcripts with the same normalised text, THE result SHALL be equal for `speech` and `typed`, SHALL be `correct` only for an accepted form of the Item's letter, and SHALL never be `mistake`. THE dot-wording of a letter SHALL list exactly the dots of its Letter_Pattern in ascending order.
14. **Wording.** FOR ALL mistake events, THE hint SHALL name the dots, and SHALL contain no banned word of Requirement 10.3. THE caption SHALL equal the spoken text.
15. **Determinism.** FOR ALL identical inputs, THE Interpreter, THE Checker and THE Recap_Generator SHALL give identical outputs.
16. **Recap.** FOR ALL Session_Recaps, THE plain text SHALL be at most `MAX_RECAP_CHARS` long, list only letters in the Session_Recap, with the dots of their Letter_Patterns, and building the recap SHALL leave the Lesson_State equal.
17. **Manifest.** THE tests SHALL check that there are 26 Items in three Levels with each Item in exactly one Level, that every target equals the Letter_Pattern, that `inputs` has no `air`, and that the manifest passes the Skeleton's Manifest_Parser and round-trips.
18. **Practice-test mode never changes judging.** FOR ALL Check_Result sequences, Lesson_State, captions and Voice_Events SHALL be identical with Practice_Test_Mode on, off, or on with a failing recorder. THE exported CSV and JSON SHALL parse back to the recorded attempts, and the Practice_Tally SHALL equal the counts of the records.
19. **Boundary.** A test SHALL scan `apps/braille/**` for the forbidden imports of skeleton-boundary.md and for deep `skeleton/<internal>` paths, and a test SHALL scan `/skeleton` for the strings `braille`, `Braille` and `Perkins`.
20. **Thresholds.** A test SHALL check that every named constant in `apps/braille/constants.ts` has a comment.
21. **Look.** A test SHALL check that `theme.css` defines no colour outside the token override, and no `letter-spacing`.

## Decisions made without the user

1. **One spec, one lesson, 26 Items.** Three Levels (a to j, k to t, u to z) with one Item per letter is the smallest set that matches the brief and "working: one good lesson".
2. **Both hands are required for the camera path.** Chords use six fingers on two hands, so both hands must be visible. A learner who cannot show both hands uses keys, the Dot_Pad or typing, and `nonCameraPath` is true.
3. **No air-pen input.** Air Braille uses finger taps from frames and not strokes, so the manifest lists `touch` (for the Dot_Pad) and `voice`, and not `air`. The Dot_Pad delivers key inputs, not strokes, so `touch` here only turns on the Skeleton's generic touch features. The design phase may drop `touch` from `inputs` if the Dot_Pad needs no Input_Slot of that name.
4. **Tap detection from fingertip depth against the finger's own knuckle.** This is the simplest rule that is invariant to translation and scale in hand-normalised frames. Thresholds are first guesses and are marked **(needs human)** until tuned on real hands.
5. **A Chord completes when all fingers are up, with a short release delay.** This matches the brief and the real Perkins method. `CHORD_RELEASE_MS` keeps one noisy frame from ending a Chord early. A hand resting down for longer than `CHORD_MAX_MS` is discarded, not judged.
6. **The Attempt_Record carries no input source.** The six fields are fixed and privacy-minimal, as for Ghost Writer. Felina records air, key, Dot_Pad and voice runs as separate files.
7. **Spoken letters never give a `mistake`.** Single letter names are poorly recognised, so a mismatch is `uncertain`. A learner who cannot be recognised uses typing or chording, which are fully judged.
8. **Pass is two correct in a row, on write mode.** This is the simplest rule and matches the other Apps. The read check follows a correct write and is recorded, but is not part of the pass rule.
9. **The recap is plain text only.** A creative rhyme is not wanted for this audience and a deterministic text reads better with a screen reader. This also keeps the recap fully testable.
10. **Dot_Pad is a generic button pad, delivering key inputs.** One mechanism (keys) then serves keyboard, Dot_Pad and tests, so touch needs no second code path. The cost is that a generic button pad and key release input are two Skeleton_Additions, to be checked in design against what exists.
11. **The Dot_Pad is shown by default under 900px, and on request above.** This follows the theme breakpoint, and keeps phones working with no setup.
12. **Toggle mode on the Dot_Pad for keyboard-only use.** A learner who cannot hold several keys can still build a chord with Space or Enter toggles. This is the simplest non-pointer path that needs no new input type.
13. **Hand_Guide keys `R` and `H`.** Single letters were chosen because they are easy to find without looking. They do not clash with F D S J K L, and are ignored while a text field has focus.
14. **Level 3 teaches `w` as the Braille pattern it is** ({2,4,5,6}) in the u to z Level. The simple order a to z is kept, and Braille's historic `w` exception is noted in the README for teachers, not in the lesson.
15. **Uncontracted English Braille only.** Grade 2 contractions are out of scope. Numbers, capitals and punctuation are out of scope for the same reason.
16. **Icon is chosen in design.** The Skeleton's icon set is fixed. If it has no dots icon, the closest fitting existing Icon_Id is used and no new icon is added for this App.
17. **Practice-test mode is the Skeleton's generic feature.** It exists already, so this App only sets `practiceTest: true`. Nothing app-specific is added to `/skeleton`.
18. **No AWS resource, credential or deployment is part of this spec.** Voice and transcription use the existing relay from skeleton-extensions. The App holds no secret.
19. **Requirements first.** This spec contains requirements only. `design.md` and `tasks.md` follow after review, and mechanisms such as the exact wiring of `onAppEvent`, the key-up input and the pad component are design-phase questions to be checked against the Skeleton's current `AppRegistration`.
