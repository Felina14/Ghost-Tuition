# Requirements Document

## Introduction

Ghost Writer (`/apps/ghostwriter`) is for children aged 4 to 8 who live on phones and tablets. A friendly ghost shows a letter or a short word, in English and in Tamil first (A, B, C, அ, ஆ, amma, அம்மா, appa, அப்பா). The child writes it with a finger on the screen (touch strokes) or with a fingertip in the air (air pen). The ghost checks the shape and the stroke order with deterministic code (stroke direction and template matching), then says the word and asks the child to say it back. The spoken or typed answer is matched to the word by deterministic code. At the end, the ghost reads a short rhyme or chant built from the words the child wrote today, over a simple beat made in the browser.

The tone is playful and never scary or mocking. A mistake is phrased like "Boo! Your A looks sleepy, let's wake it up!". The ghost never says a child is wrong, bad or slow.

The App is only a `lesson.json`, an Interpreter, a transcript Checker, a recap generator, a theme and an `index.ts` registration. It uses only the Public_API in `skeleton/index.ts`, including the skeleton-extensions inputs (touch strokes, air pen, voice transcript), the `ghost` Coach_Skin, the Session_Recap, the occlusion-aware tracking of hand-overlap-tracking and the shared tokens and components of visual-design. It follows all steering files: correctness (judgements are deterministic, tracking loss is never a mistake), accessibility, theme (the theme overrides any other style guidance), skeleton-boundary and structure.

Depth is "working": one good lesson with three short Levels. A hidden Practice_Test_Mode (a generic Skeleton feature that already exists, turned on by the manifest) lets Felina record real attempt outcomes on a camera and on touch, so that the README holds measured numbers (requirement 15).

Bones Sign and the other Apps are out of scope. Anything that needs a real child, a real camera, a real microphone or a teacher is marked **(needs human)**. Ghost Writer is a practice companion, not a replacement for a teacher.

## Glossary

- **App**: Ghost Writer in `/apps/ghostwriter`.
- **Skeleton**, **Public_API**, **Lesson_Manifest**, **Lesson_Engine**, **Lesson_State**, **Item**, **Support_Level**, **Interpreter**, **Interpreter_Input**, **App_Event**, **Checker**, **Check_Result**, **Mistake_Event**, **Tracking_Loss**, **Paused_State**, **Coach_Skin**, **Session_Recap**, **Recap_Generator**, **Recap_Request**, **Plain_Recap**, **Creative_Recap**, **Transcript**, **Speech_Language**, **Push_To_Talk**, **Stroke**, **Stroke_Point**, **Stroke_Attempt**, **Normalised_Strokes**, **Touch_Canvas**, **Air_Pen**, **Pen_Control**, **Hand_Flags** (held, overlap, duplicate-label), **Practice_Test_Mode**, **Attempt_Record**, **Practice_Tally**: as defined in skeleton-core, skeleton-extensions, hand-overlap-tracking and the practice-test requirements of the Skeleton.
- **Ghost**: The Coach of this App, drawn with the Skeleton's `ghost` Coach_Skin. Its display name comes from the Skeleton.
- **Glyph**: One written unit that has its own template: a letter, or one part of a word (for example `அ`, `ம்`, `மா`).
- **Template**: The authored reference for one Glyph in `lesson.json`: an ordered list of strokes, each an ordered list of points, with a start point and a direction.
- **Cell**: One Glyph slot the child writes before pressing Done. A letter Item has one Cell. A word Item has one Cell per Glyph, in reading order.
- **Template_Match**: The pure function that compares the Normalised_Strokes of one Cell with its Template and returns a `Check_Result`-shaped verdict (Requirement 4).
- **Shape_Distance**: The mean distance between corresponding resampled points of a drawn stroke and a Template stroke, after Stroke_Normalisation.
- **Writing_Step**: The part of an Item attempt in which the child writes every Cell.
- **Say_Step**: The part of an Item attempt after a correct Writing_Step in which the Ghost says the word and the child says it back.
- **Say_Target**: The list of accepted spoken or typed forms of the Item's word, held in the manifest with their Speech_Language.
- **Chant**: The text built by the recap generator from the words the child wrote in this session.
- **Beat**: A simple repeating rhythm made in the browser and played under the Chant.
- **Skeleton_Additions**: The generic components Requirement 16 lists as needed from `/skeleton` before this App can be built.

## Requirements

### Requirement 1: Manifest and registration

**User Story:** As a maintainer, I want the App to be only a manifest, an Interpreter, a Checker, a recap generator and a theme, so that it proves the skeleton is a lean template.

#### Acceptance Criteria

1. THE App SHALL consist of `lesson.json`, `interpreter.ts`, `checker.ts`, `templates.ts` (pure matching helpers), `recap.ts`, `constants.ts`, `theme.css`, `index.ts` and `tests/`, and nothing else is required to run it.
2. THE `lesson.json` SHALL set `id` to `ghostwriter`, `icon` to `pencil`, a non-empty `audience` of at most 80 characters that names children aged 4 to 8, `coach` to `ghost`, and a `description` that says Ghost Writer is a practice companion and not a replacement for a teacher.
3. THE `lesson.json` SHALL declare `landmarkers` as `["hands"]`, `normalisation` as `hand`, `requiredHands` as `["right"]`, `inputs` as `["touch", "air", "voice"]`, `penHand` as `right` and `speechLanguages` as `["en-IN", "ta-IN"]`.
4. THE `lesson.json` SHALL declare `supportLevels` as `["traced", "dotted", "free"]`, in that order, from most support to least support (Requirement 7).
5. THE `lesson.json` SHALL declare nine Items (Requirement 3) and three Levels in order: English letters, Tamil letters, words.
6. EACH Item SHALL have a `label` (the letter or word as the child sees it), a `pass` criterion and a `target` that holds its language, its Cells with their Templates and its Say_Target.
7. THE `lesson.json` SHALL set `practiceTest` to `true`. This SHALL be the only thing the App does to take part in Requirement 15 (no App code).
8. THE `index.ts` SHALL call `registerApp("ghostwriter", ...)` with the Interpreter, the transcript Checker with `targetFor`, the recap generator, `onAppEvent` and `nonCameraPath: true`.
9. THE App SHALL parse and print through the Skeleton's Manifest_Parser and Manifest_Printer without error, and parse then print then parse SHALL give an equal manifest.
10. THE App SHALL import only from `skeleton/index.ts` and SHALL satisfy the forbidden-import rules of skeleton-boundary.md (no `@mediapipe/*`, `getUserMedia`, `AudioContext`, WebSocket, `/server`, or deep `skeleton/<internal>` imports).
11. THE `/skeleton` SHALL contain no reference to `ghostwriter`, `Ghost Writer`, Tamil or any letter of the Items by name. Every Skeleton_Addition is generic (Requirement 16).

### Requirement 2: Touch and air-pen input

**User Story:** As a child, I want to write with my finger on the screen or in the air, so that I can practise on whatever I have.

#### Acceptance Criteria

1. THE App SHALL receive writing only as `stroke` Interpreter_Inputs with `source` `touch` from the Skeleton's Touch_Canvas or `air` from the Skeleton's Air_Pen, and SHALL NOT use a pointer event, a canvas context or a DOM listener of its own.
2. THE App SHALL treat `touch` and `air` Strokes identically: both are the same Stroke type, and the judgement SHALL NOT depend on `source`.
3. THE App SHALL read the Stroke_Attempt only when the learner activates the Skeleton's Done control, and the Skeleton's Clear control SHALL discard it with no Check_Result.
4. THE App SHALL judge only Normalised_Strokes, so that the position and the size of the writing on the canvas never change the verdict.
5. THE whole Writing_Step SHALL be possible with touch alone, with no camera and no microphone (Requirement 14).
6. WHILE the Air_Pen is used, the Skeleton's Tracking_Loss rules apply (Requirement 6). THE App SHALL NOT add a tracking rule of its own.

### Requirement 3: Items and Levels

**User Story:** As a child, I want to start with a few easy letters and then write my first words, so that I feel I am getting better.

#### Acceptance Criteria

1. THE `lesson.json` SHALL declare these nine Items, each with a stable lowercase ASCII `id`: `a`, `b`, `c` (label `A`, `B`, `C`; language `en`), `ta-a`, `ta-aa` (label `அ`, `ஆ`; language `ta`), `amma`, `appa` (labels `amma`, `appa`; language `en`), and `ta-amma`, `ta-appa` (labels `அம்மா`, `அப்பா`; language `ta`).
2. THE Levels SHALL be, in order: Level 1 `a`, `b`, `c`; Level 2 `ta-a`, `ta-aa`; Level 3 `amma`, `ta-amma`, `appa`, `ta-appa`. EVERY Item id SHALL be in exactly one Level.
3. A letter Item SHALL have one Cell. A word Item SHALL have one Cell per Glyph: `amma` has `a`, `m`, `m`, `a`; `appa` has `a`, `p`, `p`, `a`; `ta-amma` has `அ`, `ம்`, `மா`; `ta-appa` has `அ`, `ப்`, `பா`.
4. EVERY Cell SHALL have a Template of one or more strokes. EVERY Template stroke SHALL have at least `TEMPLATE_MIN_POINTS` points and an extent of at least `MIN_STROKE_EXTENT` after normalisation.
5. EVERY Item SHALL have a Say_Target of at least one accepted form with its Speech_Language. A letter Item's Say_Target is the example word the Ghost says with the letter (`A` as in "apple", `B` as in "ball", `C` as in "cat", `அ` as in "அணில்", `ஆ` as in "ஆடு"). A word Item's Say_Target is the word itself.
6. EVERY Item that has Tamil text SHALL carry the language `ta`, and the App SHALL show it with `lang="ta"`. English text SHALL carry `lang="en"`.
7. THE pass criterion SHALL be two correct attempts in a row for every Item (skeleton-core format).
8. THE Templates SHALL be authored data. THE `lesson.json` SHALL record for each Template the stroke order and direction convention used and who authored or reviewed it, and the README SHALL say that the order follows one common school convention and that other conventions exist (Requirement 17).
9. THE App SHALL NOT claim that its Templates are the only correct way to write a letter. Where a letter has more than one accepted stroke order or form, the manifest MAY list more than one Template for the Cell and the match SHALL succeed against any one of them.

### Requirement 4: Template matching and stroke order

**User Story:** As a child, I want the ghost to tell me kindly what to fix, so that I can try again and get it right.

#### Acceptance Criteria

1. THE Template_Match SHALL be a pure, deterministic function of the Normalised_Strokes of one Cell and the Cell's Template. It SHALL read no clock, random source, network or Lesson_State.
2. THE Template_Match SHALL resample every stroke to `RESAMPLE_POINTS` points evenly along its length before comparing.
3. THE Template_Match SHALL return one of three statuses, `correct`, `mistake` or `uncertain`:
   1. `uncertain` WHEN the Stroke_Attempt has no stroke, WHEN every stroke is shorter than `MIN_STROKE_EXTENT` (a dot or a tap that is not part of the Template), or WHEN the best Shape_Distance lies between `MATCH_MAX_DISTANCE` and `MISMATCH_MIN_DISTANCE` (the band in which it is not clear).
   2. `correct` WHEN the number of strokes equals the Template's, every stroke has a Shape_Distance of at most `MATCH_MAX_DISTANCE` to the Template stroke in the same position, and every stroke runs in the Template's direction.
   3. `mistake` with the code `stroke-order` WHEN the strokes together match the Template's shapes (each at most `MATCH_MAX_DISTANCE` to some Template stroke) but a stroke runs against the Template's direction, or the strokes were drawn in a different order than the Template's.
   4. `mistake` with the code `stroke-count` WHEN every drawn stroke matches some Template stroke within `MATCH_MAX_DISTANCE` and the number of strokes differs from the Template's (more or fewer).
   5. `mistake` with the code `shape` WHEN the best Shape_Distance of the strokes is at least `MISMATCH_MIN_DISTANCE`.
4. THE direction test SHALL compare the drawn stroke with the Template stroke and with its reverse, and SHALL report `stroke-order` only WHEN the reverse matches within `MATCH_MAX_DISTANCE` and the forward direction does not.
5. WHERE a Template stroke runs the same forward and reversed (the distance between the stroke and its reverse is at most `MATCH_MAX_DISTANCE`), THE Template_Match SHALL NOT judge its direction.
6. THE Template_Match SHALL pick the best of the listed Templates for a Cell (Requirement 3.9) and SHALL return a `mistake` only when none of them gives `correct`.
7. WHEN more than one mistake applies, THE Template_Match SHALL return exactly one, chosen in the fixed priority `stroke-order`, `stroke-count`, `shape`, so that the result does not depend on the order in which the code checks them.
8. EVERY `mistake` SHALL carry a Mistake_Event `{code, bodyPart, expected, actual, hint}` with `bodyPart` set to the Cell's Glyph label (the "part" of the writing, shown with an outline and a text label, Requirement 11), `expected` and `actual` as short fixed text, and `hint` chosen from the fixed hint table of Requirement 9.
9. THE thresholds `RESAMPLE_POINTS`, `MATCH_MAX_DISTANCE`, `MISMATCH_MIN_DISTANCE`, `TEMPLATE_MIN_POINTS` SHALL be named constants in `apps/ghostwriter/constants.ts`, each with a comment on how its value was chosen. Their values are first guesses and SHALL be tuned on real children's writing (needs human, Requirement 17). They SHALL be set so that a clear match stays `correct` for a young child's shaky line and an unclear one is `uncertain`, never `mistake`.
10. FOR ALL identical Normalised_Strokes and Templates, THE Template_Match SHALL return identical results.

### Requirement 5: The Writing_Step and the word Cells

**User Story:** As a child, I want to write a word one letter at a time, so that it is not too much at once.

#### Acceptance Criteria

1. WHEN an Item attempt starts, THE Interpreter SHALL hold one In_Progress state: the index of the current Cell and the Cells already judged `correct` in this attempt. This is the only state the App keeps about the writing.
2. WHEN the learner presses Done, THE Interpreter SHALL judge the Stroke_Attempt against the current Cell's Template only, and SHALL emit one App_Event with the Cell index and the status.
3. WHEN a Cell is `correct` and it is not the last Cell, THE Interpreter SHALL move to the next Cell, clear the canvas through the Skeleton and ask for the next Glyph, and SHALL NOT produce a Check_Result for the Item yet.
4. WHEN the last Cell is `correct`, THE Writing_Step SHALL end and the Say_Step SHALL start (Requirement 8).
5. WHEN a Cell is a `mistake`, THE Item attempt SHALL end with that mistake as its Check_Result, the In_Progress state SHALL reset to the first Cell, and the learner SHALL be offered "Try again".
6. WHEN a Cell is `uncertain`, THE Interpreter SHALL keep the same Cell, SHALL produce no Check_Result, SHALL NOT count a mistake, and the Ghost SHALL ask the child to write that Glyph again.
7. THE Ghost's caption SHALL name the Cell being written ("Now write the second letter") so that a word is never a surprise.
8. FOR ALL sequences of Done results, a word Item SHALL end the Writing_Step as `correct` only if every Cell was judged `correct` in order in the same attempt (cell-order property).

### Requirement 6: Tracking loss, hand overlap and determinism

**User Story:** As a child writing in the air, I want the ghost to wait for me when it cannot see my hand, so that I am never blamed for the camera.

#### Acceptance Criteria

1. WHILE the Skeleton is in Paused_State, THE App SHALL receive no frame, stroke or transcript and SHALL change no state, in line with correctness.md. Tracking loss SHALL NEVER count as a `mistake`, as `correct`, or commit a stroke, a Cell or an answer.
2. WHEN a Tracking_Loss or a frame with a Hand_Flag (held, overlap, duplicate-label) falls inside an air-pen Stroke, THE Skeleton SHALL end that Stroke without committing it, and THE Interpreter SHALL treat the Stroke as dropped: it SHALL NOT be judged and SHALL NOT be counted.
3. WHEN the Stroke_Attempt that the learner submits holds no complete Stroke because of dropped Strokes, THE Template_Match SHALL return `uncertain` and the Ghost SHALL say the hand was hard to see and ask the child to try again, with no blame.
4. THE App SHALL NOT use the position of a fingertip in a frame that carries a Hand_Flag. A direct test of the Interpreter without the Skeleton SHALL show this rule.
5. THE `uncertain` status SHALL NOT lower a streak, raise a mistake count or change a Support_Level.
6. FOR ALL Check_Result sequences, THE Lesson_State SHALL be a pure function of the sequence (Skeleton rule), and the App SHALL add no hidden state beyond Requirement 5.1.

### Requirement 7: Support levels, from traced to free

**User Story:** As a small child, I want help to trace at first and less help later, so that I learn the shape myself.

#### Acceptance Criteria

1. THE `traced` Support_Level SHALL show the Template as a visible guide with a start point and a direction arrow for each stroke and the Ghost drawing the strokes in order as a captioned demonstration.
2. THE `dotted` Support_Level SHALL show the Template as a dotted outline with the start point only.
3. THE `free` Support_Level SHALL show no guide. The Ghost's demonstration SHALL still be available by a "Show me again" control at every level.
4. THE guide, the start point, the arrows and the demonstration SHALL come from the Skeleton's generic stroke guide component (Requirement 16), driven by the Template data in the manifest. THE App SHALL draw nothing itself.
5. THE guide SHALL carry its meaning in shape and text as well as colour: a numbered start point ("1"), a direction arrow, and a caption such as "Start at the dot and go down".
6. THE Lesson_Engine SHALL choose the Support_Level by the skeleton-core rule (more support after mistakes, less after a streak). THE App SHALL set no rule of its own.
7. Under `prefers-reduced-motion`, THE demonstration SHALL be a static sequence of numbered strokes with the same captions instead of an animation.

### Requirement 8: Say-back by voice or typing

**User Story:** As a child, I want to hear the word and say it back, so that I connect the letters with the sound.

#### Acceptance Criteria

1. WHEN the Writing_Step ends `correct`, THE Ghost SHALL say the Item's word (voice, with its caption in the coach bubble), and ask the child to say it back by Push_To_Talk, using the Item's language as the selected Speech_Language.
2. THE Say_Step SHALL accept a Transcript from `speech` or `typed` identically. The typed-answer control is the non-voice path (Requirement 14).
3. THE transcript Checker SHALL compare the Transcript text with the Item's Say_Target after the Skeleton's Transcript normalisation (case-folded, Unicode-normalised, punctuation removed). A Tamil Say_Target SHALL be compared in Unicode normal form so that equal text typed with different code point order still matches.
4. THE transcript Checker SHALL return `correct` WHEN the normalised text equals one accepted form, `uncertain` in every other case, and SHALL never return `mistake`. Children's speech and Tamil speech are hard for speech recognition, so a different word is not evidence of a child error. This follows correctness.md ("when in doubt, return `uncertain`").
5. WHEN the result is `uncertain`, THE Ghost SHALL say what it heard in the caption ("I heard: …" as text only, never stored) and invite one more try, with no blame, and the Item's Say_Step SHALL stay open.
6. A Transcript that reaches the App before the Writing_Step has ended `correct` SHALL be ignored with a caption prompt asking the child to write first, and SHALL produce no Check_Result.
7. THE Item attempt SHALL produce exactly one Check_Result at its end: the writing `mistake` (Requirement 5.5), or the Say_Step result `correct` or `uncertain`. A Say_Step `correct` SHALL be the Item's `correct`.
8. THE Item attempt's Lesson_State effect SHALL come only from that Check_Result, and the spoken text SHALL NOT reach any other state.
9. THE Transcript SHALL never decide anything by itself: only the registered Checker's Check_Result can change Lesson_State (skeleton-extensions Requirement 9).
10. A child who cannot or does not want to say the word SHALL be able to skip the Item with the Skeleton's skip control. The skipped Item is not counted as passed (see Decisions 5 and 6).

### Requirement 9: Ghost voice and mistake wording

**User Story:** As a parent, I want the ghost to be warm and playful, so that my child is never made to feel bad.

#### Acceptance Criteria

1. THE App SHALL supply a fixed hint table of three mistake codes (`stroke-order`, `stroke-count`, `shape`), each with one or more short, playful, child-safe hint lines in English, written with a Glyph placeholder, for example "Boo! Your {glyph} looks sleepy. Let's wake it up by starting at the dot."
2. THE Ghost SHALL speak and caption feedback built from the Mistake_Event fields only (skeleton-core Requirement 20). The language model SHALL only phrase it, and its output SHALL never feed into a judgement (correctness.md).
3. NO hint line, caption or prompt of the App SHALL contain the words "wrong", "bad", "stupid", "slow", "fail", "dumb" or "ugly", or a sentence that blames or mocks the child. A test over the manifest and the hint table SHALL enforce this.
4. THE Ghost's expression SHALL be friendly or encouraging for `mistake` and `uncertain`, and happy or cheering for `correct`, chosen from the coach event type by the Skeleton.
5. THE "Boo!" opener SHALL only appear in a hint line, SHALL NOT be a sudden loud sound and SHALL be preceded by a friendly sentence for children who are sensitive to it: the first hint shown in a session SHALL begin with a greeting line instead ("Hello, it's me, your friendly ghost!") and SHALL NOT begin with "Boo!".
6. Every spoken prompt SHALL have its caption in the coach bubble, and the captions control SHALL NOT hide the active prompt.
7. WHEN the relay or Nova Sonic is unavailable, THE App SHALL degrade to the same captions with no voice and every Item SHALL still be completable (tech.md).

### Requirement 10: Session recap, the ghost's chant

**User Story:** As a child, I want the ghost to chant a little rhyme made from the words I wrote today, so that the end of the lesson is fun.

#### Acceptance Criteria

1. THE App SHALL supply a recap generator that returns `{plainText, creativeStyle: "rhyme"}` built only from the Session_Recap fields (lesson id, Coach_Skin, learned labels, practise labels, totals).
2. THE `plainText` SHALL be a deterministic Chant built from fixed templates and the learned labels. WHEN no Item was learned, THE `plainText` SHALL be a kind, short chant built from the practise labels. WHEN there are no labels at all, THE `plainText` SHALL be a fixed greeting.
3. THE Chant SHALL use only words from this session: every word in it is either a label from the Session_Recap's `learned` or `practise` lists, or a word from the fixed `CHANT_VOCABULARY` list in `apps/ghostwriter/constants.ts` (words of the fixed templates, such as "ghost", "write", "say", "hooray"). A word that was not passed in this session and is not in the fixed list SHALL NEVER appear (recap-uses-session-words property).
4. THE Chant SHALL NOT contain any text from a Transcript, a Stroke or the learner's identity, and SHALL be at most `MAX_RECAP_CHARS` characters. WHEN the labels would make it longer, THE generator SHALL keep the first labels that fit and drop the rest, and SHALL still list the practise labels when there is room.
5. WHERE the Relay is connected, THE Skeleton SHALL ask Amazon Bedrock through the Relay for a Creative_Recap in the `rhyme` style, using only the learned and practise labels as data, and SHALL show it in place of the Plain_Recap labelled "Made by AI", as in skeleton-extensions Requirement 13. The App SHALL add no network code.
6. IF the Relay is unreachable, slow or returns an error, THEN THE Skeleton SHALL keep the deterministic Plain_Recap on screen and read that aloud. This is the offline path.
7. THE Creative_Recap is produced by a model that the App cannot check. THE README SHALL say so, and the Relay's fixed system prompt (skeleton-extensions) asks it to use only the given words. The "uses only words passed in this session" guarantee SHALL be tested for the deterministic Chant and SHALL NOT be claimed for the Creative_Recap.
8. THE recap generator SHALL read no Transcript text, Stroke, landmark, clock or network, and SHALL be pure.
9. THE recap panel, its keyboard-operable close and "practise again" controls and its live-region announcement SHALL come from the Skeleton unchanged. The recap SHALL NOT change Lesson_State (skeleton-extensions Requirement 14).

### Requirement 11: Chant read aloud over a browser beat

**User Story:** As a child, I want to hear the ghost chant my rhyme over a beat, so that it feels like a little song.

#### Acceptance Criteria

1. WHEN the recap is shown, THE Skeleton SHALL offer a "Chant with the ghost" control. The Skeleton SHALL NOT start sound until the learner activates it.
2. WHEN the learner activates the control, THE Ghost SHALL read the Recap_Text aloud (Voice_Coach, with the text still on screen) while a simple Beat plays.
3. THE Beat SHALL be generated in the browser from a fixed pattern (a steady low pulse and a lighter off-beat tick) at a fixed tempo `BEAT_BPM` (named constant, with a comment on how it was chosen), with no audio file and no network request.
4. THE Beat SHALL have a mute or stop control, operable by keyboard with a text label and `aria-pressed`, and SHALL stop when the recap is closed or the lesson is paused.
5. THE Beat SHALL be shown visually as well as heard: a row of beat markers that light in turn, with the current marker also shown by shape and position (not by colour alone). UNDER `prefers-reduced-motion`, THE markers SHALL be a static row with the current beat marked by an outline and no animation.
6. THE Beat volume SHALL be low enough that the Ghost's voice is clear, and no beat or voice SHALL start suddenly at full volume.
7. IF audio cannot start (blocked by the browser, no output) or the relay voice is unavailable, THEN THE Skeleton SHALL show the Chant text and the visual Beat with no error that blocks the learner.
8. THE Beat and the read-aloud SHALL change no Lesson_State and SHALL NOT be used as an input to any judgement.
9. THE App SHALL name only data (`creativeStyle: "rhyme"` and the Chant text). The beat player and the read-aloud path are generic Skeleton_Additions (Requirement 16).

### Requirement 12: Look and feel

**User Story:** As a child, I want Ghost Writer to look like a friendly night-time world, so that it feels like a game and not a test.

#### Acceptance Criteria

1. THE App SHALL use only the Skeleton's shared tokens (`--bones-*`), components, fonts and the lesson stage layout (two panels, the coach bubble and one primary action). Because the Coach is the Ghost, the panel title that names the Coach SHALL come from the Skeleton's skin text, and it SHALL NOT read "Bones shows you" for this App.
2. THE writing area SHALL be a large, rounded panel (`--radius-lg`, `--bg-panel`, `--shadow-soft`) that fills the width on a phone and is at least 280 px tall at 320 px width. THE drawn strokes SHALL use the learner accent (mint). THE Ghost and the guide SHALL be in bone-white with the soft glow.
3. THE `theme.css` SHALL override only `--accent-warm` and decoration, and SHALL NOT define a colour, radius, font or shadow outside the tokens.
4. THE Tamil text SHALL use the Skeleton's font stack with `lang="ta"`, a line-height of at least 1.7 and no `letter-spacing`. THE App SHALL set no font family of its own.
5. THE controls the child uses most (Done, Clear, Show me again, Try again, Next, Say it) SHALL be large pill buttons of at least 56 px for the primary one and 48 px for the others, and at least 44 px hit areas everywhere, as theme.md requires. One primary button per screen.
6. THE icon on the home card SHALL be the Skeleton's `pencil` icon, and the App SHALL supply no SVG, image or URL.
7. THE `audience` line and the `description` SHALL be shown on the home card exactly as in `lesson.json`, including the practice companion note.
8. THE look SHALL be friendly-spooky and child-safe: no gore, no jump scares, no flashing, rounded shapes.
9. THE style SHALL follow theme.md over any other style guidance.
10. A **(needs human)** visual check SHALL confirm the App matches the shared look at 320 px, 900 px and 1280 px widths, in Latin and Tamil, including on a low-end Android phone.

### Requirement 13: Accessibility

**User Story:** As a child or a parent with any ability, I want to use Ghost Writer my own way, so that nothing is closed to me.

#### Acceptance Criteria

1. EVERY control SHALL be reachable and operable by keyboard with the visible focus ring (3 px `--focus-ring`, 3 px offset), including the Pen_Control, Done, Clear, the typed-answer control, Push_To_Talk, the skip control, the Beat control and the recap controls.
2. EVERY spoken prompt SHALL have its caption in the coach bubble (live region, `aria-live="polite"`), and the active prompt SHALL never be hidden by the captions control.
3. THE microphone and camera flows SHALL explain why they are needed before asking for permission, and say that touch writing and typing need neither.
4. THE App SHALL NOT use colour as the only signal: a mistake shows the Glyph with an outline and a text label ("This letter: start at the dot"), a success shows a check icon and text, and the current Cell is shown by position, a number and text ("Letter 2 of 4").
5. THE text contrast SHALL be WCAG AA or better against the dark background in every Support_Level, including the `dotted` guide.
6. UNDER `prefers-reduced-motion`, THE ghost bob, glows and demonstration animation SHALL be replaced by static indicators.
7. NO flash faster than 3 per second SHALL be used.
8. THE state of the writing (for example "Letter 2 of 4. Wrote: a. Next: m") SHALL be exposed to assistive technology as text in the live region after every Done.
9. FOR a child who cannot draw with a finger or in the air, THE typed-answer path of the Skeleton SHALL be available for the Say_Step. A learner who cannot write at all can still watch the Ghost's demonstration, but the Say_Step is not offered on its own (Decision 7).
10. THE App SHALL NOT use a timer that makes a child hurry: no countdown, no time limit on the Writing_Step or the Say_Step.

### Requirement 14: Non-camera and non-voice paths

**User Story:** As a child on a tablet with no camera permission, I want to use the whole lesson with touch, so that I am never stuck.

#### Acceptance Criteria

1. THE whole lesson (start, demonstration, writing by touch, Done, retry, say-back by typing, next, recap, close) SHALL be operable with touch alone and by keyboard, with no camera and no microphone. This SHALL be recorded as `nonCameraPath: true`.
2. IF the learner denies camera or microphone permission, THEN THE Skeleton SHALL show a friendly message and the App SHALL keep working through touch and typing.
3. THE Say_Step SHALL be completable by typing, and Push_To_Talk SHALL be optional.
4. WHEN the camera is off, THE "You" panel SHALL show the Skeleton's friendly placeholder and the Touch_Canvas SHALL be the writing area.
5. THE App SHALL NOT start the camera, the microphone or the voice relay until the learner acts and the permission explanation is shown.

### Requirement 15: Practice-test mode (accuracy measurement)

**User Story:** As Felina, I want to record what really happens when children write and speak, and export it, so that I can put real accuracy numbers in the README.

#### Acceptance Criteria

1. THE App SHALL turn on Practice_Test_Mode only by setting `practiceTest` to `true` in its manifest (Requirement 1.7). THE mode itself SHALL be the Skeleton's generic one, built behind `skeleton/index.ts`, with no App name, App id or App-specific branch. If the Skeleton's generic version were missing, it SHALL be added there and not in the App.
2. THE mode SHALL be on only WHEN the manifest sets `practiceTest` to `true` AND the page URL has the query `test=1`. In every other case it SHALL be off and the App SHALL show no control, text, tally or storage for it, and no link or text on any screen SHALL name it.
3. WHILE the mode is on, THE Skeleton SHALL record one Attempt_Record for every Check_Result of this App that reaches the Lesson_Engine, with `itemId` (the Item `id`), `verdict` (`correct`, `mistake` or `uncertain`), `mistakeCode` (`stroke-order`, `stroke-count` or `shape` for a writing `mistake`, otherwise empty), `trackingLossCount` (Tracking_Loss declarations during the attempt), `durationMs` and `timestamp` (milliseconds since the epoch).
4. THE Skeleton SHALL show a small Practice_Tally (attempts, `correct`, `mistake`, `uncertain`) as labelled text with numbers, not by colour alone, in a region that does not cover the learner's panels, and SHALL offer "Download CSV", "Download JSON" and "Clear log" controls, all keyboard-operable with visible focus.
5. THE CSV SHALL have the header `itemId,verdict,mistakeCode,trackingLossCount,durationMs,timestamp` with RFC 4180 quoting and UTF-8 (so that Tamil item ids and labels survive), and THE JSON SHALL be `{"version": 1, "appId": "ghostwriter", "records": [...]}`. Both are made in the browser and nothing is uploaded.
6. THE recorder SHALL be a read-only observer. It SHALL NOT change any Check_Result, Lesson_State, Support_Level, caption, Voice_Event or Interpreter state, and an error inside it SHALL be swallowed with a diagnostic and SHALL NOT reach the lesson.
7. THE records SHALL hold only the six fields. They SHALL contain no stroke, landmark, video, audio, Transcript text or typed answer, and SHALL be kept in memory only.
8. THE log SHALL hold at most `MAX_PRACTICE_RECORDS` records. WHEN it is full, THE Skeleton SHALL stop adding records and show "Log full: download and clear". It SHALL NOT drop earlier records.
9. THE tracking loss during an attempt SHALL be counted and recorded, and SHALL NOT change a verdict.
10. THE README SHALL describe how to run a test session (open the app with `?test=1`, write each Item with touch and with the air pen, download the CSV and the JSON) and SHALL record which input (`touch` or `air`) a test run used in the file name or notes, because the six fields hold no input source (Decision 8). Real accuracy numbers SHALL be put in the README only after they have been measured this way and SHALL be marked as measured by Felina on named devices and a stated number of attempts. Until then they SHALL be marked **(needs human)**.
11. THE writing mistakes and the Say_Step results SHALL both appear as records of the same Item. A reader who wants writing accuracy alone SHALL use the rows whose `mistakeCode` is not empty against the rows whose verdict is `correct` (Decision 6).

### Requirement 16: Skeleton boundary and Skeleton_Additions

**User Story:** As a maintainer, I want the App to stay inside the skeleton boundary, so that the template stays reusable.

#### Acceptance Criteria

1. THE App SHALL use no camera, MediaPipe, audio, Web Audio, voice relay, pointer event handler or canvas context of its own.
2. THE App SHALL need these generic Skeleton_Additions, which SHALL be specified and built in `/skeleton` before the App's UI tasks, with no app name or letter in them. A check in the design phase SHALL first look for an existing equivalent in `skeleton/index.ts` and reuse it:
   1. **Stroke guide**: a component that draws guide strokes (an ordered list of polylines from JSON) on the Touch_Canvas and the air-pen view in three display modes (full with start points and arrows, dotted with start point only, none), plays them as a captioned demonstration with numbered start points, and shows a static numbered sequence under reduced motion.
   2. **Beat player**: a component that plays a fixed low-volume rhythm from a small pattern and tempo with Web Audio, a visual beat row, a stop control, and a safe no-sound fallback. It starts only on the learner's action.
   3. **Read recap aloud**: a way for the Voice_Coach to speak the final Recap_Text (plain or creative) with the caption on screen, together with the Beat player, with no new judging or state.
   4. **Cell progress** (only if the Skeleton lacks it): a generic "step n of m" display and live-region text for an Item made of ordered sub-steps.
3. THE Skeleton_Additions SHALL be reusable by every App, SHALL be exposed only through `skeleton/index.ts`, and SHALL NOT import from `/apps/*`.
4. THE App SHALL import Template data types and helpers only from `skeleton/index.ts`. Where the pure matching helpers in `apps/ghostwriter/templates.ts` could be reused by other Apps (resampling, shape distance), a later change MAY move them into the Skeleton, but this spec does not require it.
5. THE `apps/ghostwriter/**` files SHALL contain no `skeleton/<internal>` deep import.

### Requirement 17: Honest limits and review

**User Story:** As a parent or teacher, I want to know what Ghost Writer can and cannot do, so that I do not rely on it for more than it offers.

#### Acceptance Criteria

1. THE README and the home card SHALL say Ghost Writer is a practice companion and not a replacement for a teacher.
2. THE README SHALL list these limits: it checks isolated letters and short words only, against a small authored Template set; it does not read or grade free handwriting, spelling or sentences; stroke order follows one common convention per script and others exist; it does not judge pencil grip, posture or pressure; speech matching of children's voices and of Tamil is unreliable, so a mismatch is `uncertain`, never a mistake.
3. THE Templates and the thresholds SHALL be reviewed by a teacher of each script (English and Tamil) before they are claimed as classroom ready. Until then, the README SHALL mark them **(needs human)**.
4. THE following SHALL be marked **(needs human)** and SHALL NOT be claimed as automatically verified: how well the thresholds fit real children's writing aged 4 to 8, Tamil stroke order and Template quality, the air-pen feel on real cameras, speech recognition of children's voices in English and Tamil, the look at 320, 900 and 1280 px, Tamil rendering on a low-end Android phone, the sound level of the Ghost's voice and the Beat, and the real accuracy numbers from Practice_Test_Mode.
5. THE App SHALL NOT claim recognition of whole words as handwriting. It judges one Cell at a time against a Template.

### Requirement 18: Tests

**User Story:** As a maintainer, I want the correctness-critical rules covered by tests, so that the same input always gives the same verdict.

#### Acceptance Criteria

1. THE App SHALL have Vitest and fast-check tests in `apps/ghostwriter/tests/` for the rules below, using generators over strokes, Templates and Session_Recaps, and no camera, microphone or network.
2. **Self-match.** FOR ALL Template strokes of every Cell, THE Template_Match of the Template's own strokes against that Template SHALL return `correct`.
3. **Translation and scale.** FOR ALL Templates, all translations and all positive uniform scales (within the canvas range), THE Template_Match of the translated and scaled Template strokes SHALL return `correct`, and SHALL equal the result of the unmoved strokes.
4. **Reversed direction.** FOR ALL Templates whose strokes are not symmetric in direction (Requirement 4.5), reversing every point order of one stroke SHALL give a `mistake` with the code `stroke-order`. The generator SHALL exclude strokes whose reverse already matches within `MATCH_MAX_DISTANCE`.
5. **Stroke order swapped.** FOR ALL multi-stroke Templates with distinguishable strokes, swapping two strokes SHALL give a `mistake` with the code `stroke-order`.
6. **Unclear is uncertain.** FOR ALL empty attempts, dots below `MIN_STROKE_EXTENT`, and distances inside the band between `MATCH_MAX_DISTANCE` and `MISMATCH_MIN_DISTANCE`, THE result SHALL be `uncertain`, never `mistake`.
7. **Different letter.** FOR ALL pairs of different Cells whose Templates are not alike (distance of at least `MISMATCH_MIN_DISTANCE`), THE Template_Match of one against the other SHALL be a `mistake`. THE test SHALL use an independent reference table, listing the pairs, not a round trip of the matcher.
8. **Determinism.** FOR ALL identical inputs, THE results SHALL be identical, including the priority rule of Requirement 4.7.
9. **Cell order.** FOR ALL sequences of Done results, a word Item SHALL end the Writing_Step as `correct` only if every Cell was `correct` in order, and an `uncertain` SHALL never advance, count or reset the Cells (Requirement 5).
10. **Transcript.** FOR ALL Transcripts with `source` `speech` or `typed` and the same text, THE result SHALL be equal. THE Checker SHALL return `correct` for each accepted form (including Tamil text in different Unicode forms) and `uncertain` otherwise, and SHALL never return `mistake`.
11. **Tracking loss.** FOR ALL air-pen sequences with a Tracking_Loss or a Hand_Flag inside a Stroke, THE dropped Stroke SHALL give no `correct`, no `mistake` and no Cell advance.
12. **Recap uses only session words.** FOR ALL Session_Recaps, every word of the Chant SHALL be a label word of the Session_Recap or a word of `CHANT_VOCABULARY`, and a word passed in no list SHALL never appear. THE Chant SHALL be at most `MAX_RECAP_CHARS` long, SHALL be identical for identical input, and SHALL read no clock, network or Transcript.
13. **Recap never changes state.** FOR ALL Lesson_States, building the recap SHALL leave the Lesson_State equal.
14. **Manifest.** THE tests SHALL check that every Item has Cells with Templates, that the nine Item ids are in exactly one Level, that every Tamil label has `lang` `ta`, that Say_Targets are present, that no hint contains a banned word (Requirement 9.3), and that the manifest passes the Skeleton's Manifest_Parser and round-trips.
15. **Practice-test mode never changes judging.** FOR ALL Check_Result sequences, Lesson_State, captions and Voice_Events SHALL be identical with Practice_Test_Mode on, off, or on with a failing recorder. THE exported CSV and JSON SHALL parse back to the recorded attempts, including Tamil item labels, and the Practice_Tally SHALL equal the counts of the records.
16. **Boundary.** A test SHALL scan `apps/ghostwriter/**` for the forbidden imports of skeleton-boundary.md and for deep `skeleton/<internal>` paths, and a test SHALL scan `/skeleton` for the strings `ghostwriter` and `Ghost Writer`.
17. **Thresholds.** A test SHALL check that every named constant in `apps/ghostwriter/constants.ts` has a comment.
18. **Look.** A test SHALL check that `theme.css` defines no colour outside the token override, and no `letter-spacing`.

## Decisions made without the user

1. **Three Levels, nine Items, one lesson.** English letters, Tamil letters, then words. This is the smallest set that matches the brief and "working: one good lesson".
2. **A word is written one Glyph at a time.** A child of 4 to 8 cannot write a whole Tamil word like அம்மா in one go, and a single Template for it would be fragile. One Cell per Glyph keeps each Template small and the matching simple. Tamil Glyph splits (`அ`, `ம்`, `மா`) are the units as taught in school, and a Tamil teacher should check them (needs human).
3. **Templates are authored by hand in `lesson.json`.** There is no authoritative stroke-order dictionary for these scripts that applies to every school, so the spec asks for a recorded convention and a teacher review, and does not claim the order is the only right one.
4. **Mismatch in strokes is a mistake only when clear.** A child's shaky line is common, so a band between `MATCH_MAX_DISTANCE` and `MISMATCH_MIN_DISTANCE` gives `uncertain`. The constants are first guesses until tuned on real writing.
5. **One Check_Result per Item attempt, at the end of the Say_Step.** This is the simplest rule that keeps the Lesson_Engine, the Practice_Tally and the pass rule clear. A writing `mistake` ends the attempt early.
6. **Say-back never gives a `mistake`.** Speech recognition for young children and for Tamil is not reliable, so a different text is `uncertain`. A child who cannot say the word uses typing or the Skeleton's skip, and a skipped Item is not passed. The cost is that a child who writes well but will not speak does not pass that Item. A generic "finish without the Say_Step" option in the Skeleton is a later change, not part of this spec. Mixing writing and say-back results in one record is also a cost for measurement, which Requirement 15.11 handles with the mistake code.
7. **A learner who cannot write has no separate Say_Step.** The Say_Step follows a correct Writing_Step. Such a learner can use the Ghost's demonstration, but the lesson does not skip writing. This is the simplest option, and it is listed so that it is not mistaken for accessibility completeness.
8. **The Attempt_Record does not carry the input source.** The Skeleton's six fields are fixed and privacy-minimal. Felina records touch and air runs as separate files.
9. **Both English and Tamil speech use the selector the Skeleton provides.** The Ghost asks for the Item's language, but the child may change the selector. A mismatch gives `uncertain`, never a `mistake`.
10. **Letter Items are said back as an example word.** Single letters are very unreliable for speech recognition, so each letter is paired with a familiar word (apple, ball, cat, அணில், ஆடு). These words are authored and should be checked by a teacher.
11. **The Chant is built from fixed templates and labels, and is made by Bedrock only when the relay is connected.** The deterministic Chant is the fallback and the only text for which "uses only session words" is tested. The Chant uses learned labels, or practise labels when nothing was learned, because those are the words the child wrote today.
12. **The beat is a Skeleton_Addition.** Apps may not use Web Audio, so the beat player and read-aloud path are generic Skeleton features. They start only on the learner's action because browsers block sound otherwise and a sudden sound is not child-safe.
13. **Right hand for the Air_Pen.** This follows the Skeleton's `penHand` and the other Apps' choice. Left-handed children use touch. A setting can be added later.
14. **The first hint of a session is a greeting, not "Boo!".** The brief's playful "Boo!" is kept, but the first line a sensitive child hears is a friendly one.
15. **Practice-test mode is the Skeleton's generic feature.** It exists already, so this App only sets `practiceTest: true`. Nothing app-specific is added to `/skeleton`.
16. **Pass is two correct in a row.** This is the simplest rule in the skeleton-core format and matches the other Apps.
17. **No AWS resource, credential or deployment is part of this spec.** The voice, transcription and recap paths use the existing relay from skeleton-extensions. The App holds no secret.
18. **Requirement and mechanism split.** How the Interpreter, `onAppEvent` and the transcript Checker are wired so that the Writing_Step produces no Check_Result until the Say_Step ends is a design-phase question, to be checked against the Skeleton's current `AppRegistration` (the `onAppEvent` rule may return `null` for events that do not end an attempt, and a transcript received too early must be ignored).
