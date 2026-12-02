# Phantom Abacus

Phantom Abacus teaches the soroban, the Japanese abacus, with Bones. Bones shows a move on an on-screen soroban, asks the learner to repeat it, checks it, names the mistake, lets the learner try again and moves on. The soroban has three rods. Each rod has one upper bead worth 5 and four lower beads worth 1 each. Over the lessons the abacus fades until the learner calculates on an imagined one.

**Phantom Abacus is a practice companion, not a replacement for a teacher.** It checks whether the beads and the answer are right. It cannot see everything a teacher sees, such as posture, speed and habit. A teacher who knows the soroban should still guide the learner.

On the screen this note, the sources and the key list are in the info sheet (the info icon in the top bar), not on the board screen (screens-look, the Look bar).

Reviewed by a soroban teacher: pending

Where the method comes from is in [SOURCES.md](SOURCES.md), with every detail that is not yet checked marked "to confirm with teacher". The lesson screen shows the same sources as one "How Bones knows this" line.

The spec is in `.kiro/specs/app-abacus/` (`requirements.md`, `design.md`, `tasks.md`). The App uses only the Skeleton's public API (`skeleton/index.ts`): it holds the lesson, the judging code, a recap and a theme, and draws nothing itself.

## What the learner does

### Moving the beads

| Way | How |
|---|---|
| **In the air** (camera, **Air mode (beta)**, off by default) | Turn on the "Air mode (beta)" switch under the board, which asks for the camera, then hold the right hand in front of it. The camera image is split into three vertical thirds, one per rod. The ones rod is on the learner's right, which is the **left** third of the unmirrored camera image. The zones cover only the lower part of the image (`zones.from` 0.35 to `zones.to` 0.95 in `lesson.json`, constants `AIR_ZONE_FROM` and `AIR_ZONE_TO`), so they stay off the face, and a fingertip outside them or on the edge between two zones moves nothing and is never a mistake. The middle of the image (y 0.5) is the beam: a fingertip above it works the upper bead, below it works the lower beads. The preview is mirrored like a mirror, so in it the ones rod is on the right of the screen. |
| **Touch** (phone or tablet) | Tap a bead to move it and every bead between it and the beam, or drag a bead toward or away from the beam. |
| **Keyboard** | `Left` and `Right` choose the rod (`Left` goes to a higher rod, as drawn). `Up` pushes one lower bead to the beam, `Down` pulls one away. `B` moves the upper bead. `Enter` checks the answer. `Backspace` puts the rods back to where the Problem starts. |

Every part of a lesson works with the keyboard alone and with no camera or microphone.

The page opens with touch and the keyboard first: the board is the biggest thing on it (two thirds of the width on a wide screen, the full width on a phone), the key hints are visible text under it (`keyHints` in `lesson.json`), and the "Air mode (beta)" switch (`airOptIn`) sits below them. The camera, its zones and the tracking messages appear only while the switch is on. Messages (a wrong rod, a pause) appear in a strip below the board and the camera, never over them.

### How the technique is judged (mid-air only)

The App follows real soroban technique:

| Move | Finger |
|---|---|
| Push lower beads up to the beam (**set**) | thumb |
| Pull lower beads down from the beam (**remove**) | index finger |
| Move the upper bead, either way | index finger |

The finger is decided from the wrist-relative hand, so moving the whole hand does not count as moving a finger. The rod, the bead and the direction are decided from where the fingertip is in the camera image. A wrong finger gets a short, kind hint such as "You used your thumb to remove. Use your index finger." A move on a rod the Problem does not use gets "Move your hand over the Ones column, on your right." (it names the side the learner sees in the mirrored preview, and is never given when the hand is already over that rod) When the finger cannot be told apart, or a bead is already at its limit, the result is **uncertain**: it is never counted as a mistake. Touch and keyboard moves are never judged for technique.

### The levels

1. **Digits.** Show 1 to 9 on the ones rod, then 0 (clear the rod, starting from 7).
2. **Add and subtract.** Twelve two-rod Problems, six additions and six subtractions, all with direct moves (no complement), staying between 0 and 99.
3. **Five complement.** Six Problems on the ones rod where there are not enough bottom beads, such as 3 + 4: add 5 with the top bead, then take away 1.

Each Problem needs two correct answers in a row. The answer is judged by the value of the beads, not by how they got there.

### The four support modes

The Skeleton's lesson engine lowers the support as the learner gets it right, and raises it after mistakes:

1. **visible**: the full abacus.
2. **faded**: the abacus at half strength, with the rod values written as numbers.
3. **outline**: only an outline of the rods and beads, with the numbers.
4. **invisible** (*anzan*, mental calculation): no abacus at all.

### Invisible mode

In invisible mode the App **never judges an imagined abacus**. The hand, touch and keys move nothing, and the abacus is not described aloud or in text. The learner gives the **answer** by voice (push to talk) or by typing it, and only that number is judged. A spoken or typed answer is read as digits ("42") or English number words up to "nine hundred ninety-nine" ("forty two", "one hundred and five"). Anything else is "uncertain" ("I did not catch a number. Try again") and does not count.

## Ask Bones any sum

The learner can ask Bones about any sum, not only the ones in the lesson.

**Scope: start value, number and answer each 0 to 999, on 3 active rods (ones, tens, hundreds).** A sum whose answer is above 999 or below 0 gets a kind message ("This abacus has three rods, so it shows 0 to 999.") and no demonstration.

How to ask:

- **Typed:** open "Ask Bones a sum" under the board, type a sum such as `47 + 38` or `120 - 45`, and press Enter or Ask. `plus` and `minus` work too, and a trailing `=`, `?` or `.` is ignored. Only the digits 0 to 9 are read; number words such as "forty-seven" are not.
- **Spoken:** say the sum with the answer microphone. The same rules apply to the words that come back.
- **Keyboard only:** the field, Ask, the demonstration controls and the board all work from the keyboard. Esc closes the field.

Bones then shows the moves on the board, one rod at a time from the hundreds rod to the ones rod, as the soroban is taught. Each step names the rod, the beads and the method. With reduced motion (or Motion off) the steps do not play by themselves; "Step forward" moves through them. Then the board goes back to the start and the learner does the sum by camera, touch or keyboard.

The four methods, with one example each. Every example is checked against the solver by a test, so the method shown here is the one Bones uses.

| Method | What happens on the rod | Example (add) | Example (take away) |
|---|---|---|---|
| direct | The beads go straight on or off; no bead moves the other way. | 0 + 1 | 1 - 1 |
| five-complement | The upper bead and the lower beads move opposite ways (+5 and take away, or -5 and add back), with no carry. | 1 + 4 | 5 - 1 |
| ten-complement | 1 is carried to (or borrowed from) the next rod, and the change on this rod is direct. | 1 + 9 | 10 - 1 |
| combined | 1 is carried or borrowed, and the change on this rod needs the five-complement too. | 5 + 6 | 11 - 6 |

**The learner is judged by the final value of the beads**, never by the path. If the value is right but the learner took a different legal path, Bones says "Correct - we are practising the <method> method", naming the method it showed. If the value is wrong, Bones names the first rod from the left that differs ("Your tens rod shows 7, I expected 8"), outlines it and labels it. Tracking loss is never a mistake: nothing counts until the hand is back. An asked sum is free practice: it never changes the lesson's progress, stars or recap.

### Ghost numbers and the recap

Each Problem arrives as a little ghost carrying its number, and solving it banishes it. At the end of a session the Skeleton shows a short recap, written by this App as plain text from the Problems practised and the totals. No text leaves the browser for it.

## Limits

- **The air-gesture numbers are untuned.** Every threshold in `constants.ts` is a starting value from the design. They have not been checked on a real camera yet, so the mid-air finger, rod and direction detection may be too strict or too loose. A very slow, deliberate finger movement (under 0.02 of a palm length between two frames) is treated as drift and does nothing. Real accuracy numbers will be added here once they are measured (see task 15.6).
- **Right hand only.** Left-handed learners use touch or the keyboard.
- **English speech only.** Answers are understood in English (`en-US`) only, spoken or typed.
- **Tracking loss in invisible mode.** The lesson still pauses when the camera loses the hand, even though invisible mode does not need the hand. Typing the answer works after the learner returns, and the non-camera path avoids the camera altogether.
- **A typed answer also counts in the visible modes.** The Skeleton shows the typed-answer box at every support level, and the answer Checker does not know the support level.
- **Not a sign of mastery.** Passing the levels shows the learner can work the beads and give answers. It does not replace a teacher's assessment.
- **Not yet reviewed by a soroban teacher.** The hints, the demo wording and the level order should be checked by a person who teaches the soroban (task 11.6).
- **The method solver is written from digit arithmetic, not checked by a teacher.** It follows the four rules above. Which source supports which rule, and whether the sources name the methods the same way, is still to confirm (see [SOURCES.md](SOURCES.md)).
- **Teachers differ in the order of moves within a rod.** Bones always moves the upper bead before the lower beads on one rod, and the carry or borrow before the rod itself. A learner who does it in another order still gets "Correct" when the value is right.
- **No negative numbers and no sums above 999.** Asked sums are limited to 3 rods.

## Files

| File | What it holds |
|---|---|
| `lesson.json` | The manifest: 28 Problems in three levels, the four support levels and the inputs. |
| `soroban.ts` | The bead model: `stateOf`, `valueOf`, `applyMove`, `clampCount`. Each number from 0 to 999 has exactly one bead state. |
| `layout.ts` | Board and camera geometry: rods, bead positions, the three camera zones (`rodAtRawX`, `rodAtRaw`, through the Skeleton's one coordinate convention: zone 0 is the learner's right, undecided near an edge), the beam. |
| `airGesture.ts` | Mid-air detection: finger, rod, bead, direction, count, and the hold-still end of an attempt. |
| `interpreter.ts` | Turns frames, touch, keys and the lesson context into bead events. Holds the bead state. |
| `technique.ts`, `hints.ts` | The thumb and index rules and the one table of hint texts. |
| `rules.ts` | Turns an event into `correct`, `mistake` or `uncertain`. |
| `checker.ts` | Judges a spoken or typed answer. |
| `recap.ts`, `captions.ts` | The recap text, the live-region text for the beads, and the captions. |
| `target.ts`, `types.ts`, `constants.ts` | The Item target reader, shared types, and every named threshold with its rationale. |
| `solver.ts` | The method solver: the bead moves of a sum, rod by rod from the hundreds rod, each with its method. |
| `sumParser.ts`, `sumJudge.ts`, `ask.ts`, `askDemo.ts`, `messages.ts` | "Ask Bones any sum": reading the sum from text, judging the board by value, the free-practice item, its demonstration, and every sentence the learner reads. |
| `SOURCES.md` | Where the method comes from, and what is still to confirm with a teacher. |
| `theme.css`, `index.ts` | Decoration only, and the registration with the Skeleton. |
| `tests/` | Vitest and fast-check tests for the above. The tests that need Skeleton internals are in the repository's `tests/` folder. |

## Tests

`npm test` runs everything. The judging code is pure and tested without a camera, a microphone, a network or any AWS credential. Properties include: the bead/number bijection for 0 to 999, every move keeping the state in range, set then remove restoring the state, tracking loss and flagged hand frames never changing the beads, and the same input always giving the same events. The method solver is tested exhaustively, not by random samples: every start and every number from 0 to 999, for both + and -, is solved, and each move is checked to be legal, the moves to give exactly the answer, and each step's method to match an independent reference written in the test.

`npm run stats` prints the lines of code in `/skeleton` and in `apps/abacus` as separate rows. `lesson.json` is counted as code, so the App's row includes its 28 Problems.

## Skeleton needs

Checked against `skeleton/index.ts`, `skeleton/types/` and the manifest parser (task 1.1). A missing item is a generic Skeleton feature to specify and build separately. The App draws nothing itself and works around nothing (requirement 19.3).

| # | Addition | Status | Evidence |
|---|---|---|---|
| S1 | Rod board, with an exported layout function | built (task 15) | The Skeleton's counter board in `skeleton/board/`: it draws what the App commits as `board`, in the four modes, and exports its layout, which `layout.ts` uses. It is mounted on the lesson screen under the touch surface. The look check (10.5) is still to do. |
| S2 | Prompt tokens (ghost numbers, Banish) | built (task 16) | `skeleton/prompt/`: a little ghost carrying the committed `prompt.text`, banished on a correct result (static under reduced motion). It is mounted above the board in the learner's panel. The look check (10.5) is still to do. |
| S3 | Zone guide with a beam line | built (task 17) | `skeleton/zones/`: the manifest field `zones` (labelled bands and one labelled line) is drawn over the camera preview, behind the learner skeleton, with the bands in camera-image order and drawn at their mirrored places. `lesson.json` declares Ones, Tens, Hundreds and a Beam line at 0.5. The real-camera look check (17.7) is still to do. |
| S4 | `context` Interpreter_Input | **missing** | `InterpreterInput` has `frame`, `key`, `stroke`, `attempt-end`, `transcript` only. |
| S5 | Items with `demo` and no `recording` | built (first-run-fixes, task 3) | The manifest parser reads an item's `demo` (1 to `MAX_DEMO_STEPS` short steps), prints it back, and counts it as the item's demonstration, so an App that declares `hands` loads with no recordings. `tests/abacus-manifest.test.ts` and `tests/lessonsLoad.test.ts` load the real file as it is. |
| S6 | Practice-test mode (generic) | built (task 13) | In `skeleton/practice/`. On only with `practiceTest: true` in the manifest and `?test=1` in the address. The real-camera check (13.13) is still to do. |
| S7 | Featured App and hero action (generic) | built (task 14) | `featured` in the manifest, the registry puts the featured App first, and the home shows one primary "Start <title>" button. It shows up now that `lesson.json` parses (S5). The look check (14.7) is still to do. |

What this blocks (from `tasks.md`): task 9.3 (S1, S2 and S3 are built; the display test is still to be written); the context cases of task 9.2 and the Interpreter's `context` input (S4, still missing). S5, the parse of `lesson.json` as it is, is built, and so are the `featured` and `practiceTest` flags, so Phantom Abacus loads on the home page. If S4 is not built, the design's fallback is to start every attempt at 0 and drop requirements 2.7 and 11.2.

### More Skeleton needs found while building the App

None of them is worked around with App code.

| # | Need | Status | Notes |
|---|---|---|---|
| S8 | A "Show me the abacus" help control | **missing** | Requirement 14.8. The Skeleton has no control that raises the support level for one Item and records it as helped, and the Lesson_Engine has no `helped` record. The typed-answer control does exist and is shown for this App's inputs (`touch`, `air`, `voice`), so the non-voice path is covered (14.2, 14.9, 18.3). |
| S9 | An App theme hook | **missing** | `theme.css` is scoped to `[data-app='abacus']`, but the lesson stage does not set a `data-app` attribute yet. Until it does (a generic attribute carrying the manifest id), the decoration does not show. Nothing breaks without it. |
| S10 | Support level for the answer Checker | **missing** | The transcript Checker cannot tell the support level, and the typed-answer control is shown at every level. A correct typed answer therefore also counts when the beads are visible. It is still the right answer, so this is accepted for now. |

### Notes for the manifest

- `speechLanguages` uses `en-US`, a code the Skeleton knows, not `en` as the design text shows.
- Captions and the live-region text are in `captions.ts` (`describeState`, `supportCaption`, `demoCaption`, `CAPTIONS`). The Skeleton reads the live-region text from `committed(state).live.text`, once it reads `committed` at all (S1).
