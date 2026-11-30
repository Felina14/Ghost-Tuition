# Ghost Writer

> **Experimental: hidden from the Ghost Tuition hub; not part of the current release.**

A friendly ghost shows a letter or a short word (English and Tamil first). The child writes it with a finger or in the air, and the ghost checks the shape and stroke order with deterministic code. Then the ghost says the word and asks the child to say it back. For children aged 4 to 8. Ghost Writer is a practice companion, not a replacement for a teacher.

This README is built up task by task (`.kiro/specs/app-ghostwriter/tasks.md`). Sections that need real measurements or reviews are marked **(needs human)** and stay empty until a person has done them.

## What it teaches and for whom

Ghost Writer is for children aged 4 to 8 who are learning to write their first letters and words in English and in Tamil. A friendly ghost shows a letter or a short word, the child writes it one letter at a time with a finger on a touch screen or with a finger in the air in front of the camera, and then says the word out loud. The ghost checks the shape and the stroke order of each letter with deterministic code against a small authored set of letter Templates, and tells the child kindly what to fix. The lesson has nine Items: the English letters `A`, `B`, `C`; the Tamil letters `அ` and `ஆ`; and the words `amma`, `appa`, `அம்மா` and `அப்பா`. At the end of a session the ghost makes a short rhyme and a beat from the words the child practised.

**Ghost Writer is a practice companion, not a replacement for a teacher.** An adult who knows the script should write with the child, look at the letters, and decide what is good enough.

## Honest limits

- It checks **isolated letters and short words** only, one letter at a time, against a **small authored Template set** (twelve letters). It does not recognise whole words as handwriting.
- It does **not read or grade free handwriting, spelling or sentences**.
- Stroke order follows **one common school convention per script**. Other conventions exist and are not wrong.
- It does **not judge pencil grip, posture or pressure**.
- **Speech matching of children's voices and of Tamil is unreliable.** A spoken word that does not match is `uncertain`, never a mistake, and the child can type the answer instead.
- Losing the camera or the hand pauses the lesson. It is never counted as a mistake.
- The **creative rhyme is made by a language model that this App cannot check.** The "uses only words from this session" guarantee is tested for the plain Chant (the deterministic recap that is always shown) and is **not** claimed for the creative rhyme. Reading the recap aloud is best effort (see Findings).
- The Templates and thresholds are drafts that no teacher has reviewed. Nothing here is claimed as classroom ready, and no accuracy number has been measured.

## Open for a human (needs human)

None of these is claimed as verified. Each is a task in `.kiro/specs/app-ghostwriter/tasks.md`.

- **(needs human)** Review of the English Templates by a teacher of English, and of the Tamil Templates, stroke order and word splits by a teacher of Tamil (tasks 9.5, 9.6).
- **(needs human)** Tuning the matching thresholds on real writing by children aged 4 to 8 (task 9.5).
- **(needs human)** The stroke guide, the look at 320, 900 and 1280 px in Latin and Tamil, and Tamil rendering on a low-end Android phone (tasks 7.5, 12.5).
- **(needs human)** Listening checks for the sound level of the Ghost's voice and the beat, and for how the model reads the recap (task 8.7).
- **(needs human)** The air pen on real cameras, speech recognition of children's voices in English and Tamil, and the real accuracy numbers from practice-test mode (tasks 9.6, 11.4).
- **(needs human)** The full keyboard, screen reader, reduced-motion and denied-permission pass (task 12.5).
- **(needs human)** Deploying the frontend and the relay changes. Nothing has been deployed and no AWS resource was created (task 12.6).

## The Skeleton additions (G1 to G4)

Ghost Writer needed four generic additions to `/skeleton`, built in this spec and described in the table below: **G1** ordered steps, **G2** the stroke guide, **G3** the beat and read-aloud recap, and **G4** step progress text. They name no App and no lesson word, and a test scans the Skeleton to keep it that way.

## Skeleton needs

Checked in task 1.1 against `skeleton/index.ts`, the manifest parser, `session/controller.ts`, `slots/router.ts` and `recap/*`.

| # | Addition | Exists? | Where / what is missing |
|---|---|---|---|
| G1 | Ordered steps: `Item.steps`, a step state in the session controller, `targetFor(item, ctx)` with a second argument | **Built (task 6)** | `skeleton/session/steps.ts` (reducer), `skeleton/manifest/steps.ts` (parser), `slots/router.ts` (step gating), `session/controller.ts` (wiring). An Item with `steps` needs no hand recording. `stepNoun` in the manifest sets the progress word ("Letter"). `StepContext` is exported by `skeleton/index.ts`. |
| G2 | Stroke guide and `guideModes` | **Built (task 7)** | `skeleton/strokes/guide.ts` (model), `guideDraw.ts` (drawing on a `CanvasLike`), `guideView.ts` (control and demonstration); `guideModes` is parsed and printed with the manifest. The visual check at 320, 900 and 1280 px is task 7.5 (needs human). |
| G3 | `beatBpm` on `RecapRequest`, beat player, read recap aloud | **Built (task 8)** | `skeleton/recap/beat.ts` (pattern, fade, stop rule), `beatPlayer.ts` (player), `webBeatAudio.ts` (Web Audio), `chant.ts` and `chantView.ts` (controls and the visual beat), a `recap_speak` message in `skeleton/voice/events.ts`, and the relay's read-aloud turn in `server/src/connection.ts`. Listening checks are task 8.7 (needs human). |
| G4 | Step progress text | **Built (task 6.4)** | The progress line, the live-region text after each finished step, the step prompt, and the talk control's language preselect are on the lesson screen. |

What already exists and is reused: the Touch_Canvas, the air pen with loss handling, Done, Clear and Undo (shown because the App registers a stroke Checker and no Interpreter), the typed answer, Push_To_Talk, the `ghost` Coach_Skin, the recap flow, Practice_Test_Mode (`practiceTest` plus `?test=1`), `normaliseStrokes` and `normaliseTranscript`.

## Templates and limits (draft)

**Not classroom ready.** The letter Templates in `lesson.json` and the two matching thresholds in `constants.ts` are first drafts. They have not been reviewed by a teacher of English or of Tamil, and the thresholds have not been tuned on real writing by children aged 4 to 8. Both reviews are open human tasks (tasks 9.5 and 9.6 in `.kiro/specs/app-ghostwriter/tasks.md`).

- The twelve Glyphs are `A`, `B`, `C`, `a`, `m`, `p`, `அ`, `ஆ`, `ம்`, `மா`, `ப்` and `பா`. Each is 1 to 4 strokes of 6 to 12 points, with a caption for every stroke. The Tamil forms are simplified skeleton shapes made for matching, not a typeface: a teacher of Tamil must check the shapes, the stroke order and the split of words into letters (`அம்மா` as `அ`, `ம்`, `மா`; `அப்பா` as `அ`, `ப்`, `பா`).
- The stroke order and direction follow **one common school convention** for each script. **Other conventions exist and are not wrong.** A child who writes a letter in another order will be told the stroke order differs, kindly, and nothing more. An alternative Template can be added to a step (`alternatives`) wherever a second form is common; none is authored yet.
- `templateSource` and `templateNotes` in each Item record who made the Template, the convention used and that the review is pending.
- The Tamil dot (pulli) is a short tick, so a child's dot is accepted by position.

## Measuring accuracy

Ghost Writer has a practice-test mode for measuring how often the checkers agree with a person. It is off for everyone who does not ask for it: the page shows no control and no text about it unless the address has `?test=1` (the lesson file also has `practiceTest: true`). Nothing is kept on the device or sent anywhere. Each row has six fields only: `itemId`, `verdict`, `mistakeCode`, `trackingLossCount`, `durationMs`, `timestamp`. It never holds the child's writing, voice, transcript or answers.

### How to run a test session

1. Open the app with `?test=1` at the end of the address, for example `http://localhost:5173/?test=1`, and choose Ghost Writer. A "Practice test" strip with the counts and three buttons appears under the coach bubble.
2. Write every Item (`a`, `b`, `c`, `amma`, `appa` and the Tamil items) with touch, then say each word. Use a child-sized hand and a real phone, not only a mouse.
3. Repeat the whole set with the air pen (finger in the air, camera on). Say each word again.
4. Press **Download CSV** and **Download JSON**.
5. Press **Clear log** before the next run, so one file is one input and one device.

### File names record the input

The downloaded names are `bones-ghostwriter-practice-<time>.csv` and `.json`. The rows do not say how the child wrote, so rename each pair before the next run: `bones-ghostwriter-practice-<time>-touch.csv` for touch and `...-air.csv` for the air pen, and the same for `.json`. Include the device in the name too, for example `-touch-pixel7`. A file without `touch` or `air` in its name must not be used for the table below.

### How rows are counted

- One final row per attempt: `correct` when the Item was finished, or `mistake` with its code (`shape`, `stroke-order` or `stroke-count`).
- One `uncertain` row for every try the checker could not judge (unclear writing, a spoken word that is not the word). An `uncertain` row is not a mistake and is not counted as one.
- A `correct` for one Letter in the middle of a word makes no row. A word has one row at the end, after it was written and said.
- Losing the camera pauses the lesson and makes no row. `trackingLossCount` says how many times it happened inside the attempt.
- Accuracy of the checkers is read by comparing each row with what a person saw: a `mistake` row for something a person calls right is a false rejection, and a `correct` row for something a person calls wrong is a false acceptance. The file has no ground truth, so keep a written note of the attempts you judged by eye.

### Results

Numbers go in this table only from real sessions, each written as "measured by Felina on <device>, <n> attempts". None have been measured yet.

| Input | Device | Attempts | Correct | Mistake | Uncertain | Notes |
|---|---|---|---|---|---|---|
| touch | phone | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| touch | laptop | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| air pen | phone camera | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |
| air pen | laptop camera | (needs human) | (needs human) | (needs human) | (needs human) | (needs human) |

## Findings

- **Reading aloud is best effort (task 8.5).** Amazon Nova 2 Sonic has no mode that speaks a given text word for word. Its input events take a text turn (`USER`, cross-modal) and answer with speech; the `SYSTEM_SPEECH` role only controls how Hindi is written in transcripts (checked in the Nova 2 Sonic user guide, "Handling input events with the bidirectional API"). The relay therefore sends the recap text in a data block with a system prompt that says to read it word for word, as it already does for other lines. The model may still change a word. The text on screen is the recap; the voice is an extra. The `caption` messages show what was actually said.
- **No new AWS permission is needed.** The read-aloud turn uses the same Sonic stream and the same IAM action as every other spoken turn, so no policy file changed and nothing was created in AWS.
- **Some Glyphs share a part (task 9.4).** Drawing `B` against the `p` Template (or `C` against `a`) is a `stroke-count` mistake, not a `shape` one, because each stroke drawn is a stroke of the other letter and only one is missing. That is what the matcher is built to say, and the hint ("needs one more stroke") is sensible. Every other pair of the twelve Glyphs is a clear `shape` mistake in both directions (`P6` tables in `tests/checker.test.ts`). With a 3% wobble of the Glyph size every Glyph is still `correct`; this says nothing about children's real writing.
- **A reading cannot be cancelled.** The relay protocol has no message to stop a turn once it started. "Stop" ends the beat and the visual row at once; the voice finishes its sentence (at most the read-aloud timeout of 60 s). Turning the voice off in the top bar discards the audio. A cancel message would be a later protocol change.
