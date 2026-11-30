# Air Braille

> **Experimental: hidden from the Ghost Tuition hub; not part of the current release.**

Air Braille teaches the Braille code and Braille writing to people who lost their sight late in life, to their families and volunteers, and to anyone who is curious. Bones asks for a letter ("Write the letter c"), the learner taps fingers down together in the air, on the keys or on six on-screen dots, and Bones says which dots it read and names any dot that is missing or extra ("Dot 4 is missing. That is your right index finger."). A second kind of question runs the other way: Bones says "dots 1 and 4" and the learner says the letter.

**Air Braille is a practice companion, not a replacement for a teacher.** It teaches the code and writing, not reading by touch. A Braille teacher, or a Braille user, should look at what the learner is doing and decide what comes next.

This README is built up task by task (`.kiro/specs/app-braille/tasks.md`). Sections that need real measurements or reviews are marked **(needs human)** and stay empty until a person has done them.

## What it teaches, and what it does not

**It teaches:** the six-dot Braille cell, and the 26 letters of **uncontracted English Braille** (a to z), in three Levels: a to j, k to t, and u to z. Each letter is learned two ways, by writing it and by reading it.

**It does not teach, and does not claim to teach:**

- reading Braille by touch (there is nothing to feel on a screen),
- numbers, capital signs, punctuation, contractions or grade 2 Braille,
- Braille in any other language, or any other Braille code.

It does not certify Braille skill, and it does not recognise Braille written on paper.

## How a letter is written: the six fingers

The six dots of a Braille cell are numbered down the left column (1, 2, 3) and then down the right column (4, 5, 6). Air Braille uses the Perkins mapping on six fingers: the index, middle and ring fingers of each hand.

| Dot | Finger | Key |
|---|---|---|
| 1 | left index finger | `F` |
| 2 | left middle finger | `D` |
| 3 | left ring finger | `S` |
| 4 | right index finger | `J` |
| 5 | right middle finger | `K` |
| 6 | right ring finger | `L` |

Left and right are the learner's own hands. They do not change when the camera preview is mirrored.

**A chord** is the set of dots tapped down together. The first finger that goes down starts the chord, every finger that goes down after it joins it, and the chord is complete when **all the fingers are back up**. Holding a chord down does not repeat it, and a hand that rests down for about six seconds is thrown away (Bones says it did not read a letter) instead of being read as an answer.

Three ways to make the same chord, which can be mixed:

1. **In the air.** Hold both hands up in front of the camera, palms to the camera and fingers up, and curl a finger down to tap. Both hands must be in view. (The hand guide, below, says this aloud.)
2. **On the keys.** Press `F D S J K L` together and let go. Holding a key does not repeat it.
3. **On the dots.** Six large on-screen buttons in the same layout (dots 1, 2, 3 down the left, 4, 5, 6 down the right). Touch and hold several at once, or, with a keyboard or a screen reader, activate a button with Space or Enter to hold it down and activate it again to let it go. The dots are shown by default on narrow screens (under 900 px), and on wider screens after "Show dots".

The chord is judged the same whichever way it was made. Making it on keys or on the dots never depends on the camera.

## The read quiz

After a correct write, Bones says the dots ("Dots 1 and 4") and the learner answers with the letter: by speaking (push-to-talk), by typing it, or by chording the dots again. Spoken letter names are hard for speech recognition, so a spoken answer that does not match is `uncertain`, **never** a mistake. Typing and chording are fully judged, and neither needs a microphone.

## Keys

| Key | What it does |
|---|---|
| `F` `D` `S` `J` `K` `L` | dots 1 to 6 |
| `R` | hear the prompt again |
| `H` | hear the hand guide: where each finger goes |
| `Space` or `Enter` | press the focused button, for example the primary action |
| `Esc` | resume from a pause card |
| `T` | push-to-talk, hold to speak an answer (the Skeleton's key) |

Keys are ignored while a text field has focus, and with Ctrl, Meta or Alt held. Every spoken prompt has its caption on screen, and everything can be done without the camera or the microphone.

## Honest limits

- It teaches the **six-dot code and the 26 uncontracted English letters** only. It does not teach reading by touch, numbers, capitals, punctuation or contractions.
- Typing in the air is a practice of the **Perkins finger pattern**, not of the feel of a real Braille keyboard's keys.
- **Air-tap detection depends on lighting, camera angle and hand size.** A hand tilted towards the camera shortens a finger on the picture and can look like a tap. The thresholds are first guesses from hand proportions and have not been tuned on real hands.
- **Speech recognition of single letter names is unreliable**, so a mismatch is `uncertain`, never a mistake. Typing and chording are the dependable ways to answer.
- Losing a hand, or two hands too close together to tell apart, pauses or flags the chord. A chord that was made while a hand was not clearly seen is `uncertain`, never a mistake, and never counts as correct either.
- Bones's lines are English only. The wording is a fixed set of sentences. A language model may rephrase them but never decides whether anything is right.
- The Letter_Pattern table, the table of spoken letter names and the wording have **not been reviewed by a Braille teacher or a Braille user**. Nothing here is claimed as classroom ready.
- `w` is taught in alphabetical order (u to z), although the Braille alphabet sets it apart as a historical exception. A teacher may want to say so.

## Privacy and secrets

The camera picture and the hand landmarks stay in the browser. Nothing is sent to any server by this App or by the Skeleton's tracker. Voice uses the Skeleton's existing relay, which holds the AWS credentials, and the App holds none. This App creates no AWS resource, and nothing has been deployed. The browser keeps only the preferences the Skeleton already keeps (for example captions on or off). No learner data, transcript or landmark is stored.

## What the App is made of

An App is a manifest, a checker, a theme and a registration. Air Braille is these files, and uses only `skeleton/index.ts`:

| File | What it is |
|---|---|
| `lesson.json` | the 26 Items, the three Levels, the keys, the dot pad, the finger readout, a small picture of the cell for each Item, and the two steps of each Item (write, then read) |
| `patterns.ts` | the 26 letter patterns, the finger and key maps, the table of spoken letter names |
| `interpreter.ts` | the chord detector: taps from the hands, keys, and the pad become chords (pure, no clock) |
| `checker.ts` | compares a chord with a letter and names the dot and finger; judges a spoken or typed letter |
| `wording.ts` | every spoken and captioned line, and the list of words never used |
| `recap.ts` | the plain-text recap |
| `constants.ts` | every threshold, each with its reason |
| `theme.css`, `index.ts` | decoration only, and the registration |

All judging is deterministic code that is tested without a camera or a microphone. Tracking loss never counts as a mistake or as a correct answer.

### The Skeleton additions (G1 to G7)

Air Braille needed seven generic additions to `/skeleton`. None names this App, and any App can use them:

| # | Addition | Where |
|---|---|---|
| G1 | **Declared keys**: key down, key up and repeat for the keys an App lists, and a key up for every held key when the window loses focus | `skeleton/session/keys.ts`, `shell/lessonScreen.ts` |
| G2 | **The on-screen pad**: large multi-touch buttons that act as declared keys | `skeleton/pad/` |
| G3 | **The Item picture**: labelled dots, filled or outlined, with a mark on the part a mistake names | `skeleton/illustration/` |
| G4 | **The live readout**: named on or off indicators fed by the Interpreter, with a polite change line | `skeleton/readout/` |
| G5 | **Event steps and commit**: a step that waits for an App event, takes more than one slot, and commits its own result | `skeleton/session/steps.ts`, `session/controller.ts` |
| G6 | **The App's own lines**: `promptFor` and `noticeFor`, said and captioned, output only | `skeleton/session/appText.ts`, `voice/coach.ts` |
| G7 | **What the camera lost**: the pause card names the lost hand, and a hint when two hands are too close | `skeleton/gate/handNotices.ts`, `ui/components/overlay.ts` |

## Measuring accuracy

Air Braille has a practice-test mode for measuring how often the detector and the checkers agree with a person. It is the Skeleton's own, and it is off for everyone who does not ask for it: the page shows no control and no text about it unless the address ends in `?test=1`. It records only six numbers and words for each attempt and keeps them in memory, so nothing is uploaded.

### How to run a test session

1. Open the app with `?test=1` at the end of the address, for example `http://localhost:5173/?test=1`, and choose Air Braille. A "Practice test" strip with the counts and three buttons appears under the lesson.
2. **In the air:** write each letter with both hands in front of the camera. Do the whole set.
3. Press **Download CSV** and **Download JSON**, then **Clear log**.
4. **On the keys:** do the whole set again with `F D S J K L`. Download and clear.
5. **On the dots:** do the whole set again on a phone, with the on-screen dots. Download and clear.
6. **Read mode:** after each correct write the lesson asks for the letter. Answer by voice for one run (a real microphone), then by typing. Download and clear after each.

### File names record the input

The downloaded names are `bones-braille-practice-<time>.csv` and `.json`. The rows do not say how the chord was made, so rename each pair before the next run: `bones-braille-practice-<time>-air.csv`, `-keys.csv`, `-dots.csv`, `-voice.csv`, `-typed.csv`, and the same for `.json`. Note the device and the camera in the file name or beside it.

### How rows are counted

- A row is written for every result that reaches the lesson, with the item id, the verdict (`correct`, `mistake` or `uncertain`), the mistake code (`dot-missing`, `dot-extra` or `dot-wrong`, only for a mistake), the number of times tracking was lost during the attempt, how long it took and the time.
- **A write and a read of one Item are two rows with the same item id.** A read answered by voice or typing has an empty mistake code; a read answered by a chord can have a dot code. The time of a read row is measured from the write result, so it is the time to read.
- A **flagged chord** (made while a hand was not clearly seen) is an `uncertain` row, not a mistake.
- A pause, a chord that was thrown away, and a spoken answer to the wrong step make **no row**. `trackingLossCount` says how many times tracking was lost before the next row.
- Accuracy of the detector is read by comparing each row with what a person saw: a `mistake` row for a chord a person calls right is a false rejection, and a `correct` row for a chord a person calls wrong is a false acceptance. The file has no ground truth, so write down what you saw.

### Results

Numbers go in this table only from real sessions, each written as "measured by Felina on <device>, <n> attempts". **None have been measured yet.**

| Input | Device | Attempts | Correct | Mistake | Uncertain | Notes |
|---|---|---|---|---|---|---|
| air | laptop camera | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| air | phone camera | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| keys | laptop | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| dots | phone | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| read, voice | laptop microphone | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| read, typed | laptop | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |

## Open for a human (needs human)

None of these is claimed as verified. Each is a task in `.kiro/specs/app-braille/tasks.md`.

- **(needs human)** The tap thresholds (`TAP_DOWN_DEPTH`, `TAP_UP_DEPTH`, `FINGER_REST_REACH`, the debounce and release times) on real hands, two cameras and two lighting setups, and the effect of a hand tilted towards the camera (task 13.4).
- **(needs human)** The whole lesson with the screen covered, by voice and keys only, ideally with a blind or low-vision learner and their teacher (task 13.5).
- **(needs human)** The real accuracy numbers from practice-test mode, on named devices (task 13.6).
- **(needs human)** Review of the Letter_Pattern table, the spoken-letter table, the hint wording and the hand guide by a Braille teacher or a Braille user (task 13.7).
- **(needs human)** The look at 320, 900 and 1280 px, with the tokens and under reduced motion (task 13.8).
- **(needs human)** The full keyboard, screen reader, reduced-motion and denied-permission pass (task 13.9).
- **(needs human)** The on-screen dots on real phones: several fingers at once, thumb reach, and the names a screen reader gives them (task 8.5).
- **(needs human)** Listening checks for the speed, loudness and clarity of Bones's voice, the hand guide and the read quiz by ear (task 9.6).
- **(needs human)** Deploying the frontend. Nothing has been deployed and no AWS resource was created (task 13.10).

## Known gaps against the requirements

These are things the spec asks for that are not built yet, so that nothing here is taken for more than it is:

- **`Esc` resumes a pause card but does not start a pause.** Pause is the Pause button in the top bar, which can be reached with Tab. A key that pauses has not been added.
- **There is no separate help control in the top bar.** The keys, the finger map and the guide are in the lesson notes on the lesson screen, which a screen reader reads, and `H` says the hand guide aloud.
- **The lesson does not start by itself from a key.** Start is the primary button, reached with Tab and pressed with Space or Enter.
- The pass rule counts a correct read as well as a correct write, so one correct write and one correct read pass a letter. Counting writes only would need a change to the Skeleton's lesson engine.
