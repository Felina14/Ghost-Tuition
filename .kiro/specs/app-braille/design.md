# Design Document

## Overview

Air Braille is a small App on top of the Skeleton. It adds no tracking, drawing, voice, pad or lesson logic of its own. It supplies:

- `lesson.json`: 26 Items (a to z), three Levels, two support levels, the key list, the dot pad, the finger readout, one Cell illustration per Item, and the flag `practiceTest`.
- `patterns.ts`: the Letter_Pattern table, the spoken-form table, and pure helpers (dot sets as 6-bit masks, finger and key maps, which letter a Dot_Set spells).
- `interpreter.ts`: the chord detector. It turns frames and key inputs into the App_Events `chord-complete`, `chord-discarded`, `repeat` and `hand-guide`. It holds the Tap_Detector.
- `checker.ts`: `onAppEvent` (a Chord_Complete becomes a Check_Result) and the transcript Checker for the read quiz, with `targetFor`.
- `wording.ts`: the one table of spoken and captioned lines (prompts, mistake hints, hand guide, notices), and the banned-word list.
- `recap.ts`: the recap generator (deterministic plain text).
- `constants.ts`, `theme.css`, `index.ts`, `tests/`.

The judging is two pure functions: the Tap_Detector decides which fingers are down, and `judgeChord` compares a Dot_Set with a Letter_Pattern. Everything else (the camera, the keys, the Dot_Pad, the voice, the captions, the pause card, the recap screen, the practice tally) is the Skeleton's.

Design goals, in priority order:

1. **Judging is deterministic, pure code.** The same frames, keys and timestamps give the same Chord_Completes, and the same Dot_Set gives the same verdict. The language model only phrases a Mistake_Event (correctness.md).
2. **When in doubt, `uncertain`.** A chord made while a hand was flagged or data was missing is `uncertain`. A spoken letter that does not match is `uncertain`, never `mistake`.
3. **Tracking loss never counts.** A pause drops the open chord with no event. A flagged chord is `uncertain`. Neither changes streak, mistakes or Weak_Items.
4. **One chord path for air, keys and pad.** All three produce the same `chord-complete` payload, so one Checker and one test set cover them.
5. **Usable without the screen.** Every step, result and guide is spoken and captioned. Every control has a key.
6. **Lean boundary.** Where the Skeleton lacks something generic, this design lists a finding (G1 to G7) and does not work around it in the App.

Steering followed: correctness.md (three statuses, named constants with rationale, independent reference table), accessibility.md (keys F D S J K L, spoken prompts with captions, colour never alone, reduced motion), theme.md (shared tokens and components; Bones, mint learner skeleton; friendly, never scary), skeleton-boundary.md (only `skeleton/index.ts`), structure.md and tech.md (strict TypeScript, pure judging, Vitest and fast-check). The camera stays in the browser and the App holds no secret. No AWS resource is created.

## Architecture

### Module layout

```
/apps/braille
  lesson.json      # manifest: Items, Levels, steps, keys, pad, readout, illustrations (Req 1, 5, 11)
  constants.ts     # every threshold, with rationale comment (Req 3.11, 19.20)
  patterns.ts      # LETTER_PATTERNS, SPOKEN_FORMS, mask helpers, spelledBy(dots) (Req 2, 7.3)
  interpreter.ts   # Tap_Detector + chord state machine, key merge (Req 3, 4, 8)
  checker.ts       # judgeChord, onAppEvent, transcript Checker, targetFor (Req 6, 7)
  wording.ts       # prompts, hints, guide, notices, banned words (Req 9, 10)
  recap.ts         # RecapGenerator (Req 12)
  theme.css        # accent and decoration only (Req 13.2)
  index.ts         # registerApp("braille", ...)
  tests/           # Vitest + fast-check (Req 19)
```

Dependency direction: `index.ts` imports `interpreter`, `checker`, `wording`, `recap`, `lesson.json`. `interpreter` imports `patterns` and `constants`. `checker` imports `patterns`, `wording`, `constants`. `wording` imports `patterns`. Nothing imports a Skeleton internal path.

### Runtime data flow

```
camera frames --gate (pause, loss, hand flags)--> host --> Interpreter.step(frame)  --\
keys F D S J K L (down, up, repeat flag) -------> host --> Interpreter.step(key)    ---+--> App_Events
Dot_Pad buttons (press, release = same key inputs) ------------------------------------/
                                                                                     |
   chord-complete {dots, flagged} --> onAppEvent --> Check_Result (judgeChord)
        --> step reducer (G5): write step: correct is committed and the Item goes on to its read step
        --> Lesson_Engine, Practice recorder, avatar glow, Voice_Coach (mistake hint)
   chord-complete --> noticeFor (G6) --> "I read dots 1 and 4." (spoken, captioned, output only)
   repeat / hand-guide --> noticeFor (G6) --> prompt or guide text, output only
   Transcript (speech or typed) --> transcript Checker (read step) --> correct | uncertain
   Interpreter.indicators() (G4) --> six finger indicators in the "You" panel
```

Only a `Check_Result` can change Lesson_State. `noticeFor`, `promptFor`, the readout and the illustration are output only.

### Skeleton additions (design findings)

The Skeleton was read before this design (`skeleton/types/judging.ts`, `session/controller.ts`, `shell/lessonScreen.ts`, `shell/appRegistry.ts`, `session/steps.ts`, `ui/icons.ts`). These are the findings. Each addition is generic (no app, letter or Braille term), exposed only through `skeleton/index.ts`, and built and tested in `/skeleton` before the App's UI tasks (Req 15.2, 15.5). Requirement 15.2 listed four; the reading found three more (G5 to G7) that the brief needs.

| # | Finding in the current Skeleton | Generic addition |
|---|---|---|
| G1 | `InterpreterInput` has only `{kind:'key', t, key}` for key-down. The key listener ignores keys when a `BUTTON` has focus (so F is lost while the primary action is focused), sends no key-up, no repeat flag and no blur, and every key goes to the Interpreter. (Req 15.2.1) | Manifest `keys: string[]` (single characters, at most `MAX_DECLARED_KEYS`). The Skeleton delivers only declared keys. Key-down carries `repeat?: true`. A new input `{kind:'key-up', t, key}` is sent on key-up, and for every held key on window blur or lost focus. Declared keys are delivered even when a `BUTTON` has focus (not for Space and Enter, which activate the button), and never when an `INPUT`, `TEXTAREA` or `SELECT` has focus. An App with no `keys` list behaves as before. |
| G2 | There is no on-screen pad. Touch exists only as strokes on a canvas. (Req 15.2.2) | Manifest `pad: {title, columns, buttons: [{key, label, name}]}`. The Skeleton draws large buttons (hit area at least `PAD_MIN_HIT_PX`, 64), multi-touch through one pointer id per button, delivers press as key-down and release as key-up for the button's `key`, shows pressed state by a filled shape plus a check and text, and works by keyboard (Tab, then Space or Enter toggles the button down or up). Shown by default below 900px, and by a keyboard-operable "Show dots" control above. |
| G3 | The Demo_Panel shows the coach and the recording only. (Req 15.2.3) | Item field `illustration: {caption, shapes: [{id, kind:'dot', x, y, label, part, on}]}`, a declarative SVG drawn with Tokens. Filled shape when `on`, outlined when off, label always shown. When a Mistake_Event's `bodyPart` equals a shape's `part`, that shape gets an outline and a text label. Output only. |
| G4 | The "You" panel has no readout of Interpreter state. (Req 15.2.4) | Manifest `readout: {title, rows: [{id, label, part}]}` and an optional Interpreter method `indicators(state): Readonly<Record<string, boolean>>`. The Skeleton draws each row with its label, the text "down" or "up", and a filled or hollow shape, and a live-region line when a row changes. A row whose `part` equals the Mistake_Event's `bodyPart` gets an outline and a label. |
| G5 | `ItemStep.slot` is `stroke` or `transcript`. App_Event results go straight to `dispatchResult` and skip the step reducer, and a `correct` on a non-last step is held back and never reaches the Lesson_Engine or the practice recorder. The brief needs the write result and the read result as two Check_Results of one Item. `onAppEvent` gets no step. | (a) `StepSlot` gains `event` (the step waits for an App_Event result). (b) `ItemStep.accepts?: StepSlot[]` lists further slots the step also accepts (the read step accepts `event`, Req 7.8). (c) `ItemStep.commit?: true`: a `correct` on that step is forwarded to the engine and observers and the Item then moves to the next step (on the last step it resets to step 0, as now). (d) `onAppEvent(event, item, ctx?: StepContext)` and App_Event results go through the step reducer when the Item has steps. Items without steps behave as before. |
| G6 | The coach says a prompt per Item or step from fixed manifest text only, and says nothing for an App_Event. (Req 3.10, 9.4, 9.2) | Optional `AppRegistration.promptFor(item, ctx): string \| null` (text at step start, on retry, and when the learner asks to repeat) and `noticeFor(event, item, ctx): string \| null` (text for an App_Event). `StepContext` gains `support: string` (the current Support_Level, read only). Both are pure and output only: said and captioned by the coach, never fed to a judgement, and `null` falls back to the manifest `prompt`. |
| G7 | The paused card says "I can't see you" and a fixed reason; it does not name which required hand was lost, and nothing speaks the overlap flag. (Req 8.6, 9.3) | The Skeleton's paused reason names the lost required parts ("I lost your left hand. Hold it up in front of the camera.") and the coach speaks a captioned hint when `overlap` or `duplicate-label` has been flagged for longer than `HAND_NOTICE_MS` ("Your hands are too close together. Move them apart a little."). Output only. |

If any of G1 to G7 is already present when the task starts, it is reused and not built again (Req 15.5). If G5 is rejected, the fallback is a write-only lesson with the read quiz as a separate generic feature. That would change Requirement 11.4 and needs the user's approval, so it is not assumed.

## Components and Interfaces

### Manifest (`lesson.json`)

```jsonc
{
  "id": "braille",
  "title": "Air Braille",
  "description": "Learn the Braille code and Braille writing by tapping six fingers in the air, on the keys or on the dots. Teaches the code, not reading by touch. A practice companion, not a replacement for a teacher.",
  "icon": "dots",                                            // in the Skeleton's icon set (ICON_IDS)
  "audience": "People who lost their sight, and those who help them",   // 54 chars, limit 80
  "order": 4,
  "practiceTest": true,
  "coach": "bones",
  "landmarkers": ["hands"], "normalisation": "hand", "requiredHands": ["left", "right"],
  "inputs": ["voice"], "speechLanguages": ["en-US"],
  "keys": ["f", "d", "s", "j", "k", "l", "r", "h"],
  "pad": { "title": "Dots", "columns": 2, "buttons": [
    { "key": "f", "label": "1", "name": "Dot 1" }, { "key": "j", "label": "4", "name": "Dot 4" },
    { "key": "d", "label": "2", "name": "Dot 2" }, { "key": "k", "label": "5", "name": "Dot 5" },
    { "key": "s", "label": "3", "name": "Dot 3" }, { "key": "l", "label": "6", "name": "Dot 6" } ] },
  "readout": { "title": "Fingers", "rows": [
    { "id": "dot1", "label": "Dot 1, left index",   "part": "left index finger" },
    { "id": "dot2", "label": "Dot 2, left middle",  "part": "left middle finger" },
    { "id": "dot3", "label": "Dot 3, left ring",    "part": "left ring finger" },
    { "id": "dot4", "label": "Dot 4, right index",  "part": "right index finger" },
    { "id": "dot5", "label": "Dot 5, right middle", "part": "right middle finger" },
    { "id": "dot6", "label": "Dot 6, right ring",   "part": "right ring finger" } ] },
  "supportLevels": ["guided", "unguided"],
  "lessonNotes": ["Air Braille teaches the Braille code and writing, not reading by touch. It is a practice companion, not a replacement for a teacher."],
  "levels": [
    { "id": "a-j", "items": ["a","b","c","d","e","f","g","h","i","j"] },
    { "id": "k-t", "items": ["k","l","m","n","o","p","q","r","s","t"] },
    { "id": "u-z", "items": ["u","v","w","x","y","z"] }
  ],
  "items": [
    { "id": "c", "label": "c", "pass": { "consecutiveCorrect": 2 },
      "prompt": "Write the letter c. Chord it on the keys, in the air or on the dots.",
      "target": { "dots": [1, 4] },
      "illustration": { "caption": "The letter c is dots 1 and 4", "shapes": [
        { "id": "dot1", "kind": "dot", "x": 0.3, "y": 0.2, "label": "1", "part": "left index finger",   "on": true },
        { "id": "dot2", "kind": "dot", "x": 0.3, "y": 0.5, "label": "2", "part": "left middle finger",  "on": false },
        { "id": "dot3", "kind": "dot", "x": 0.3, "y": 0.8, "label": "3", "part": "left ring finger",    "on": false },
        { "id": "dot4", "kind": "dot", "x": 0.7, "y": 0.2, "label": "4", "part": "right index finger",  "on": true },
        { "id": "dot5", "kind": "dot", "x": 0.7, "y": 0.5, "label": "5", "part": "right middle finger", "on": false },
        { "id": "dot6", "kind": "dot", "x": 0.7, "y": 0.8, "label": "6", "part": "right ring finger",   "on": false } ] },
      "steps": [
        { "slot": "event", "label": "Write the letter", "commit": true,
          "prompt": "Write the letter c. Chord it on the keys, in the air or on the dots." },
        { "slot": "transcript", "label": "Say the letter", "language": "en-US", "accepts": ["event"], "commit": true,
          "prompt": "Listen to the dots, then say the letter, or chord it again." } ]
    }
  ]
}
```

- `inputs` is `["voice"]`, not `["touch","voice"]`. In the current Skeleton `touch` mounts the writing canvas (`shell/lessonScreen.ts`, `usesTouch`), which this App must not show. Requirement 1.3 allows the drop through its Decision 3. The Dot_Pad is declared by `pad`, not by `inputs`. This is the one place the design departs from the text of Requirement 1.3 (Decision 2 below).
- `target.dots` is the sorted Letter_Pattern. `illustration.shapes[i].on` is true exactly for the target dots. A test checks both against `patterns.ts` and the independent table.
- `r` and `h` are declared keys. `p` and `t` (the Skeleton's pen and talk keys) are not, and do not clash with F D S J K L R H.
- `steps` give each Item one attempt of two steps: write (step 0, slot `event`, `commit`), then read (step 1, slot `transcript`, `accepts: ["event"]`, `commit`). The step `prompt` is the fallback text. `promptFor` replaces it (G6).
- A write `correct` is committed to the engine and the Item moves to the read step. A write `mistake` is forwarded, resets to step 0 and the retry follows (Req 11.6). An `uncertain` changes nothing. A read `correct` is committed, and the Item starts again from step 0 if it is not passed yet.
- `pass: {consecutiveCorrect: 2}`. A correct write followed by a correct read is two in a row and passes the Item. See Decision 7 for how this differs from Requirement 11.5.
- `description` and `audience` are shown as written. `requiresCitation` is not set (no sign claims). The Letter_Pattern table is the single source of truth and is checked against the manifest.

### Named constants (`constants.ts`)

All values are starting values to be tuned on real hands and cameras **(needs human)**. Each has a comment with this rationale (Req 3.11, 19.20). Depth and reach are in the hand-normalised unit of the Skeleton (wrist to middle-finger MCP distance is 1), so they are invariant to translation and uniform scale.

| Constant | Start value | Rationale |
|---|---|---|
| `FINGER_REST_REACH` | index 0.75, middle 0.85, ring 0.80 | Typical straight-finger distance from the MCP knuckle to the fingertip, in palm units (index about 6.5 to 7.5 cm, middle 7.5 to 8.5 cm, ring 7 to 8 cm against a palm of about 9 to 10 cm). Used to turn reach into depth. A first estimate from hand proportions, not measured on this camera. |
| `TAP_DOWN_DEPTH` | 0.25 | A finger is down when its reach has fallen to 75 percent of rest. A tap is a bend of the knuckle of roughly 45 degrees or more, which shortens the 2D reach by about that much. Above the 0.05 to 0.08 landmark jitter, so noise alone does not tap. |
| `TAP_UP_DEPTH` | 0.12 | A finger is up when its reach is back above 88 percent of rest. Less than `TAP_DOWN_DEPTH`, with a 0.13 gap (about twice the jitter) so a hovering finger does not flicker. |
| `TAP_DEBOUNCE_MS` | 40 | A state change needs at least two agreeing frames spanning this long. At 20 to 30 fps that is two to three frames, enough to ignore one noisy frame and short enough to catch a quick tap. |
| `CHORD_RELEASE_MS` | 100 | After all air fingers are up, wait this long (by frame timestamps) before the chord completes, so a finger that lifts or lands a moment late still joins. About two frames at 20 fps. Applies to air only (Decision 5). |
| `CHORD_MAX_MS` | 6000 | A chord open longer than this is a hand resting down, not an answer, and is discarded (Req 3.10). Longer than a slow chord (about 2 s) and a learner who pauses to think, short enough to recover from a stuck finger. |
| `GAP_FLAG_MS` | 150 | A gap between two delivered frames longer than this inside an open chord means frames were dropped (flagged hand, held hand, or tracker stall). The chord is marked `flagged`. About three frames at 20 fps. |
| `MIN_HAND_LANDMARKS` | 21 | A hand with fewer landmarks is treated as not visible for that frame (the MediaPipe hand model has 21). |
| `FINGER_JOINTS` | index (5, 8), middle (9, 12), ring (13, 16) | MCP and tip landmark indices of the MediaPipe hand model. Fixed by the model, like the Skeleton's `HAND_WRIST`. |
| `MAX_RECAP_CHARS` | the Skeleton's value (400) | Re-used. The recap stays short for a screen reader. |
| `REPEAT_SLOW_PAUSE_MS` | 600 | Pause between dots when Bones says them "slowly, one by one" after a repeated mistake (Req 10.6). Passed as a pause marker in the wording, not a timer in the App. |
| `REPEAT_MISTAKES_FOR_SLOW` | 2 | After two mistakes on an Item in this session the hint adds the slow dots line. Two is the first sign the first hint was not enough. |

Documented, not tuned here: `PAD_MIN_HIT_PX` (64), `MAX_DECLARED_KEYS`, `HAND_NOTICE_MS` are Skeleton constants of G1, G2 and G7, each with its own rationale in `/skeleton/constants.ts`.

### Letter table and helpers (`patterns.ts`, Req 2, 7.3)

- `type Dot = 1|2|3|4|5|6`. A Dot_Set is a 6-bit mask (bit `d-1` is dot `d`) in code, and a sorted `Dot[]` at the boundary (payloads, manifest). `toMask`, `fromMask`, `sortedDots` are pure.
- `LETTER_PATTERNS: Record<LetterId, number>` holds the 26 masks from Requirement 2.2. `spelledBy(mask): LetterId | null` returns the letter of a mask or `null` (38 of the 63 non-empty masks have no letter). `patternOf(letter)` is the inverse.
- `FINGER_OF_DOT`: dot 1 left index, 2 left middle, 3 left ring, 4 right index, 5 right middle, 6 right ring. `KEY_OF_DOT`: `f d s j k l`. `partOf(dot)`: "left index finger" and so on (the `part` strings of the manifest).
- `SPOKEN_FORMS: Record<LetterId, string[]>`: the accepted lower-case forms of each letter name, for example `a: ["a","ay"]`, `b: ["b","be","bee"]`, `c: ["c","see","sea"]`, `e: ["e","ee"]`, `i: ["i","eye"]`, `o: ["o","oh"]`, `q: ["q","queue","cue"]`, `r: ["r","are"]`, `t: ["t","tea","tee"]`, `u: ["u","you"]`, `w: ["w","double u"]`, `y: ["y","why"]`, `z: ["z","zee","zed"]`. The table is authored and should be reviewed (needs human). A test requires that no form belongs to two letters, so a form is never ambiguous.

### Tap_Detector (`interpreter.ts`, Req 3.1 to 3.4, 3.12)

```ts
type FingerId = 0|1|2|3|4|5;           // index into dots 1..6: left index, middle, ring, right index, middle, ring
function tapDepth(hand: readonly Point3[], finger: 'index'|'middle'|'ring'): number | null
// reach = 2D distance (x, y) between the finger's tip and MCP in the normalised hand;
// depth = clamp((FINGER_REST_REACH[finger] - reach) / FINGER_REST_REACH[finger], 0, 1).
// null when the hand has fewer than MIN_HAND_LANDMARKS landmarks or a non-finite coordinate.
```

- The depth uses only distances inside one hand, in the Skeleton's hand-normalised frame, so translation and uniform scale cannot change it (Req 3.2). It uses x and y only. The z of MediaPipe is less reliable and is not read.
- `FingerTrack = { state: 'up'|'down'; candidate: 'up'|'down'|null; since: number }` per finger. With depth `d` at frame time `t`: the wanted state is `down` if `d >= TAP_DOWN_DEPTH`, `up` if `d <= TAP_UP_DEPTH`, and otherwise the current state (hysteresis, Req 3.3). A wanted state different from the current one starts a candidate at `t`. The state changes when the candidate has held for at least two frames and `t - since >= TAP_DEBOUNCE_MS` (Req 3.4). A frame without that hand, or with `null` depth, changes nothing for its three fingers (Req 8.3).
- Left hand fingers are dots 1 to 3, right hand dots 4 to 6, by the Skeleton's anatomical label (`hands.left`, `hands.right`). The preview mirroring is not read here (Req 3.1).

### Interpreter (`interpreter.ts`, Req 3, 4, 8)

State (plain JSON-able data, no clock):

```ts
interface BrailleState {
  air: readonly FingerTrack[];           // 6, Tap_Detector state
  keys: number;                          // mask of keys currently down
  chord: null | { dots: number; startedAt: number; flagged: boolean; allUpSince: number | null };
  lastFrameT: number | null;
}
```

`eventTypes = ['chord-complete', 'chord-discarded', 'repeat', 'hand-guide']`. All timing comes from `input.t`.

Step rules:

- **frame**: run the Tap_Detector for both hands. If `lastFrameT` is set and `t - lastFrameT > GAP_FLAG_MS` while a chord is open, set `flagged`. If a required hand is missing from a delivered frame while a chord is open, set `flagged`. (The host drops frames that carry a held, overlap or duplicate-label hand, so those appear to the Interpreter as gaps. Req 8.2.) Then apply the chord rules below with the merged mask `airMask | keys`.
- **key** (down, `repeat` ignored): for a Key_Map key set its bit; `r` emits `repeat`; `h` emits `hand-guide`; other keys are not delivered by G1 and are ignored if they arrive (Req 4.1, in both cases).
- **key-up**: clear the bit. When this makes the merged mask 0 and the chord is open, emit `chord-complete` at once (Decision 5). Blur arrives as key-ups for every held key (G1), so no key stays stuck (Req 4.7).
- **Chord rules**: when the merged mask goes from 0 to non-zero and no chord is open, open one with those dots (Req 3.5). While open, every dot that becomes down is OR-ed into `dots`; a dot going up is never removed (Req 3.6). While the merged mask is non-zero nothing is emitted and `allUpSince` is `null` (Req 3.8). When the merged mask becomes 0 from a frame, set `allUpSince = t`. A later frame with the mask still 0 and `t - allUpSince >= CHORD_RELEASE_MS` emits `chord-complete {dots, flagged}` and closes the chord (Req 3.7). If a dot goes down before that, `allUpSince` is cleared and the chord continues. Exactly one event is emitted per close (Req 3.9).
- **Discard**: if `t - startedAt > CHORD_MAX_MS` while the chord is still open, emit `chord-discarded {reason: 'too-long'}` once, close the chord and clear the finger tracks to `up` (Req 3.10). A chord with no dot is never opened, so the empty set is never emitted.
- `resetGesture(state)` (called by the host on pause and on resume) sets `air` to all `up`, keeps `keys` as is, and drops any open chord with no event (Req 8.1, 8.4). `inProgress` is `chord !== null`. `committed` returns `{}` (the chord is a gesture, the Interpreter commits nothing else).
- `indicators(state)` (G4) returns `{dot1: bool, ..., dot6: bool}` from the merged mask, for the readout.
- Payload of `chord-complete` is `{dots: number[] (sorted), flagged: boolean}`. It has no source field, so the Checker cannot tell air, keys and pad apart (Req 4.3). A chord made only on keys or the pad is never `flagged`, because no frame data enters it (Req 6.9).

Pure and deterministic: no `Date`, `Math.random`, DOM, network or Skeleton internal (Req 3.12).

### Chord Checker (`checker.ts`, Req 6)

```ts
function judgeChord(target: number /* mask */, chord: number): CheckResult
// equal masks -> correct
// else mistake { code, bodyPart, expected, actual, hint }
```

- `missing = target & ~chord`, `extra = chord & ~target`. `code`: `dot-missing` if `extra == 0`, `dot-extra` if `missing == 0`, else `dot-wrong` (Req 6.3).
- The named dot is the lowest dot of `missing | extra` ("first differing dot in ascending order"). `bodyPart` is `partOf(dot)` ("right index finger"). `expected` and `actual` are the sorted dot lists as text ("1,4" and "1"). `hint` comes from `wording.ts` (Req 6.4).
- If the Chord is the pattern of another letter, the hint adds "That was the letter d." from `spelledBy` (Req 6.5). It never changes the verdict.
- `onAppEvent(event, item, ctx)`: for `chord-complete`, read `dots` and `flagged`; `flagged` gives `{status: 'uncertain'}` (Req 6.6); `dots` empty or invalid gives `uncertain` (Req 6.7); otherwise `judgeChord(readTarget(item), mask)`. This is the same in the write step and in the read step (Req 7.8). For `chord-discarded`, `repeat` and `hand-guide` it returns `null`, so there is no Check_Result and no record (Req 3.10). An invalid Item target gives `uncertain` plus a diagnostic, and never throws.
- `uncertain` for a flagged chord carries `unseen` for the hand whose fingers decided a dot of the chord only when the Interpreter can name it. The first version does not (Decision 11); the Skeleton's generic notice for `uncertain` is enough.
- Pure: reads no clock, network, Transcript or model output (Req 6.8).

### Read quiz Checker (`checker.ts`, Req 7)

- `targetFor(item, ctx)` returns `{letter, forms}` for the read step (the letter's `SPOKEN_FORMS` and the form "letter x"), and the dot mask for the write and chord paths. A malformed Item gives `null`, handled as `uncertain`.
- The transcript Checker takes `normaliseTranscript(transcript.text)`, lower-cases it, strips punctuation and extra spaces (ASCII English only, `en-US`), and accepts when the result equals a form of the Item's letter. It returns `correct` or `uncertain`, never `mistake`, and does not read `source` (Req 7.3 to 7.6).
- When the text equals a form of a different letter, the result is still `uncertain`, and the hint says "I heard b. Let's listen to the dots again." from the same table (Req 7.5).
- Typing and speaking both reach the Checker as a Transcript. A chord answer reaches `onAppEvent` (step 1 `accepts: ["event"]`). Either is enough to finish the read step, with no microphone (Req 7.9). After an `uncertain`, the coach offers typing or chording (Req 7.8) through `noticeFor`/`promptFor`.

### Wording (`wording.ts`, Req 9, 10)

All lines are fixed templates built from a structured input. They are English only (Nova Sonic speech language `en-US`).

- `dotsPhrase(dots)`: "dot 1", "dots 1 and 4", "dots 1, 2 and 5" (ascending, no letter).
- `promptFor(item, ctx)` (G6): at step 0, `guided`: "C is dots 1 and 4. Write it on the keys, in the air or on the dots." (names the letter, the dots, and the action). `unguided`: "Write the letter c. Chord it on the keys, in the air or on the dots." At step 1: "Listen. {dots phrase}. Say the letter, type it, or chord it again." The letter name is never spoken in step 1 (Req 7.1). The first prompt of a session starts with the greeting "Hello, I am Bones." (Req 10.5). Each prompt ends with the action expected next (Req 9.8).
- `noticeFor(event, item, ctx)` (G6): `chord-complete` gives "I read {dotsPhrase}." plus ", the letter {x}" when the set is a letter (a fact about the set, not a verdict; Req 9.4). `chord-discarded` gives "I did not read a letter. Lift all your fingers, then try again." `repeat` gives the current prompt (`promptFor`). `hand-guide` gives the guide text.
- `HAND_GUIDE`: "Hold both hands up in front of the camera. Left index finger is dot 1, left middle is dot 2, left ring is dot 3. Right index finger is dot 4, right middle is dot 5, right ring is dot 6. Tap fingers down together, then lift them all. On the keys, F D S are dots 1 2 3, and J K L are dots 4 5 6." (Req 9.2.) The guide says "up in front of the camera, palms facing the camera, fingers up" because the tracker sees the hands from the front. This is the practical form of "like on a keyboard" and is listed in Decision 9.
- `mistakeHint(code, dot, extra)`: `dot-missing`: "Dot 4 is missing. That is your right index finger." `dot-extra`: "Dot 2 is extra. That is your left middle finger." `dot-wrong` (internal name, never spoken): "Dot 4 is missing and dot 2 is extra. Check your right index finger and your left middle finger." After `REPEAT_MISTAKES_FOR_SLOW` mistakes the hint adds "Let's go one dot at a time: dot 1, dot 4." with pauses (Req 10.6). Never a harsher wording.
- Success wording is the Skeleton's success line. The App adds the letter and dots through the notice above, so a learner hears "I read dots 1 and 4, the letter c" and then the confirmation (Decision 12).
- `BANNED_WORDS = ['wrong','bad','stupid','slow','fail','failed',"can't",'cannot']`, used by tests over every line of `lesson.json` and `wording.ts`. The word "slowly" in the extra help is allowed because it describes the help, not the learner, and the banned match is whole word (Req 10.3).

### Registration (`index.ts`, Req 1.8)

```ts
registerApp('braille', {
  interpreter,                                   // chord detector
  onAppEvent: (event, item, ctx) => onAppEvent(event, item, ctx),
  transcriptChecker: { checker: readChecker, targetFor },
  promptFor, noticeFor,                          // G6
  recap: recapGenerator,
  nonCameraPath: true,                           // keys and the pad need no camera
});
```

No frame Checker and no `features`, because there is no hand recording to grade (the Interpreter judges taps). No `strokeChecker`.

### Recap (`recap.ts`, Req 12)

`recapGenerator(recap)` returns `{plainText}` only (no `creativeStyle`, no `beatBpm`). Letters come only from `recap.learned` and `recap.practise`, sorted alphabetically, each with the dots of its Letter_Pattern from `patterns.ts`: "You learned a: dot 1; c: dots 1 and 4. Practise b: dots 1 and 2." If nothing was learned: "Nothing learned yet, and that is fine. Try a: dot 1." The text is cut at `MAX_RECAP_CHARS` on a whole-item boundary. An unknown label is skipped. No clock, network, Transcript or model.

### Practice-test mode (Skeleton, Req 17)

The generic mode already exists (`skeleton/practice/*`: `AttemptRecord`, `attemptsToCsv`, `attemptsToJson`, `tallyOf`, gate, panel, `MAX_PRACTICE_RECORDS` 1000). It is on only with `practiceTest: true` and `?test=1`, and records one row per Check_Result that reaches the engine. The App sets the flag and nothing more.

- Mistake codes in the `mistakeCode` column: `dot-missing`, `dot-extra`, `dot-wrong`.
- Because G5 `commit` forwards the write `correct` and the read result separately, both appear as rows of the same `itemId`. A write row has a `dot-*` code when it is a mistake. A read row from a Transcript has an empty code. A read answered by chord can have a `dot-*` code, which is the Decision in Requirement 17.11.
- A pause or a `chord-discarded` gives no Check_Result and so no row. A flagged chord gives an `uncertain` row with the tracking-loss count of the attempt.
- The tally, the exports, the full-log text and the error swallowing are the Skeleton's existing behaviour, covered by its tests and by P17 here.
- A design-phase check (task 1) confirms the existing mode covers Requirement 17.3 to 17.9 and that rows from G5 `commit` steps use the same observer path. If it does not, the fix goes into the Skeleton.

### Theme (`theme.css`, Req 13)

Overrides only `--bones-accent-warm` and decoration. No other colour, no `letter-spacing`. The Cell illustration (G3), the readout (G4), the pad (G2), the speech bubble, the panels, the paused card and the recap screen are Skeleton components in tokens. Reduced motion replaces the success glow pulse with a steady glow and a check icon.

## Data Models

- **Item** as in the manifest above. `readTarget(item)` returns the mask from `target.dots` (validated: 1 to 6 distinct integers 1 to 6, equal to `LETTER_PATTERNS[item.id]`), or `null`.
- **BrailleState**, **FingerTrack**, **ChordEvent** `{dots: number[], flagged: boolean}`: as above. Plain data, no class instances.
- **StepContext** (Skeleton, G5/G6): `{step, steps, slot, sessionMistakes, support}`.
- **Hint and notice text** are chosen by the App from fixed tables. The Voice_Coach phrases a Mistake_Event, the caption shows the same `hint`.
- **Live-region text**: the Skeleton's step line ("Step 1 of 2, Write the letter") and, with G4, "Dot 4 down" when a readout row changes.

## Correctness Properties

Each property is one fast-check test with `numRuns >= 100`, set once with `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup. Tests use in-memory frames, key events and Transcripts, and need no camera, microphone, network or AWS credential. Properties marked ✱ use an independent reference, not only a round trip (correctness.md). P1 to P20 follow the list in Requirement 19 in order. P21 to P28 cover the Skeleton additions and design rules that Requirement 19 does not number.

| # | Property | Generators (summary) | Requirements |
|---|---|---|---|
| P1 ✱ | **Reference table.** An independent table of all 64 subsets of six dots (written out as data in the test, with the 26 letters and a `null` for the other 38 non-empty sets) equals `LETTER_PATTERNS`/`spelledBy` for every mask 0..63. The 26 patterns are pairwise different and non-empty, the 38 other sets are not letters, and `lesson.json` targets equal the table. | all 64 masks | 2.1 to 2.3, 2.5, 19.2 |
| P2 | **Judgement.** For all masks and all 26 letters, `judgeChord` is `correct` iff the masks are equal, else `mistake` with a code of the closed set. `expected` and `actual` equal the sorted sets. | masks 0..63 x letters | 6.1, 6.2, 6.3, 19.3 |
| P3 ✱ | **Mistake codes.** For all (target, chord) pairs with different sets: `dot-missing` iff chord is a proper subset, `dot-extra` iff a proper superset, `dot-wrong` otherwise (reference computed with plain arrays, not masks). The hint names the lowest differing dot and the matching finger, and `bodyPart` equals `partOf` that dot. | pairs of masks | 6.2, 6.3, 6.4, 19.4 |
| P4 | **Chord order independence.** For all Dot_Sets, all permutations of the order in which fingers go down, and all choices of which fingers lift early (while at least one other is down), the emitted `chord-complete` carries the same sorted dots. | sets, permutations, lift orders | 3.5, 3.6, 3.7, 19.5 |
| P5 | **Held chords do not repeat.** For all sequences where fingers stay down for any number of frames, the Interpreter emits no event until all are up, then exactly one `chord-complete`. Key repeats (key-down with `repeat`) add no event and no dot. | hold lengths, repeat flags | 3.8, 3.9, 4.2, 19.6 |
| P6 | **One per release.** For all frame and key sequences, the number of `chord-complete` events equals the number of times the merged mask returned to zero after being non-zero (and stayed zero through `CHORD_RELEASE_MS` for air), minus discarded chords. No event has an empty `dots`. | tap sequences | 3.9, 3.10, 19.7 |
| P7 | **Hysteresis and debounce.** For all depth sequences that stay in the band between `TAP_UP_DEPTH` and `TAP_DOWN_DEPTH` no Finger_State changes. For all single-frame spikes (and all spikes shorter than `TAP_DEBOUNCE_MS`) no state changes. A change needs two agreeing frames spanning the debounce. | depth sequences | 3.3, 3.4, 19.8 |
| P8 | **Anatomy.** For all frames, swapping the screen x positions of the hands (mirroring) with the anatomical labels kept gives the same dots. Swapping the labels swaps dots 1, 2, 3 with 4, 5, 6. | frames | 3.1, 19.9 |
| P9 | **Translation and scale.** For all raw frames, all translations and all positive uniform scales, the Skeleton's `normalise` then the Tap_Detector give the same Finger_States and the same events. | raw frames, translations, scales | 3.2, 19.10 |
| P10 | **Keys equal air equal pad.** For all Dot_Sets, a chord made with Key_Map keys, with key inputs from pad buttons, and with air frames gives equal `chord-complete` payloads. Keys outside the Key_Map and the control keys emit no chord event. Mixed key and air input gives one event per chord, with the union of dots. | sets, sources | 4.1 to 4.3, 4.5, 5.4, 19.11 |
| P11 | **Tracking loss and flags.** For all sequences with a frame gap above `GAP_FLAG_MS` or a missing hand inside a chord, the event is `flagged` and `onAppEvent` gives `uncertain`. A lesson run on those events records no `correct`, no `mistake`, no streak change and no Weak_Item change. A suspend inside a chord drops it with no event. A keys-only chord is never `uncertain` for tracking. | frame streams with gaps, pauses | 6.6, 6.9, 8.1 to 8.5, 19.12 |
| P12 | **Read mode.** For all letters and Transcripts, `speech` and `typed` with the same text give equal results. `correct` only for an accepted form of the Item's letter (including "letter c"), never `mistake`, and a form of another letter gives `uncertain`. `dotsPhrase(letter)` lists exactly the dots of the pattern in ascending order and never contains the letter. | letters, texts, case, spaces, punctuation | 7.1, 7.3 to 7.6, 19.13 |
| P13 | **Wording.** For all mistake events and all lines of `wording.ts` and `lesson.json`, the hint names the dots and the finger, no banned word appears as a whole word, `dot-wrong` is never in spoken text, and the caption equals the spoken text. The first prompt of a session is a greeting. | codes, dots, sessions | 9.1, 10.1 to 10.6, 19.14 |
| P14 | **Determinism.** For all identical inputs, the Interpreter, `judgeChord`, the transcript Checker, `promptFor`, `noticeFor` and the recap generator give identical outputs. | all pure functions | 3.12, 6.8, 8.7, 12.3, 19.15 |
| P15 | **Recap.** For all Session_Recaps, the text is at most `MAX_RECAP_CHARS`, lists only letters of the recap with the dots of their patterns, is alphabetical, and building it leaves the Lesson_State deeply equal (input frozen). With nothing learned it says so and names the first letter. | recaps | 12.1 to 12.5, 19.16 |
| P16 | **Manifest.** `lesson.json` has 26 Items in three Levels, each Item in exactly one Level in the order of Requirement 1.5, `target.dots` equal to the pattern, illustrations whose `on` shapes equal the pattern, `inputs` without `air` and `touch`, the keys, pad and readout of this design, and passes the Skeleton's parser and round-trips parse, print, parse. | the manifest | 1.2 to 1.6, 1.9, 19.17 |
| P17 | **Practice-test mode never changes judging (Skeleton).** For random result sequences including write, read, pause and flagged chords, Lesson_State, captions and Voice_Events are identical with the mode off, on, and on with a throwing recorder. CSV and JSON parse back to the records, the tally equals the counts, and the JSON `appId` is `braille`. | result sequences | 17.1 to 17.9, 19.18 |
| P18 | **Boundary.** A scan of `apps/braille/**` finds none of `@mediapipe`, `getUserMedia`, `mediaDevices`, `AudioContext`, `WebSocket`, `/server`, `addEventListener`, `Date`, `Math.random`, and no deep `skeleton/<internal>` path. A scan of `/skeleton` finds none of `braille`, `Braille`, `Perkins`, nor an Item id, nor `chord`. | file text | 1.10, 1.11, 15.1, 15.4, 19.19 |
| P19 | **Constants are explained.** Every `export const` in `constants.ts` has a comment directly above it, and the table of this design lists every constant. | file text | 3.11, 19.20 |
| P20 | **Theme.** `theme.css` has no colour literal, radius, font-family or shadow outside `var(--bones-*)`, no `letter-spacing`, and overrides only `--bones-accent-warm`. | file text | 13.2, 19.21 |
| P21 | **Key delivery (Skeleton G1).** For all key event sequences (down, repeat, up, blur, with a `BUTTON` or a text field focused), only declared keys are delivered, repeats carry the flag, blur gives a key-up for each held key, no key is delivered while a text field has focus, and an App without `keys` gets exactly the old behaviour. | key sequences, focus targets | 4.1, 4.6, 4.7, 15.2.1 |
| P22 | **Pad (Skeleton G2).** For all multi-touch and keyboard sequences on the pad, press and release give key-down and key-up for the button's key, each button is independent, toggled buttons stay down until toggled again, a released-while-toggled state is never lost, and every button has an accessible name and a size of at least `PAD_MIN_HIT_PX`. The pad file has no App name. | pointer, toggle sequences | 5.1 to 5.8, 15.2.2 |
| P23 | **Commit steps (Skeleton G5).** For all result sequences on an Item with a `commit` write step and a read step: a write `correct` is forwarded once and moves to the read step; a read `correct` is forwarded and resets to step 0; a `mistake` resets to step 0; `uncertain` changes nothing; a result for a slot the step does not accept is ignored. A write `correct` that passes the Item moves to the next Item at step 0. For Items without `commit` or `steps` the controller gives the same results as before (fixtures of the existing Apps). | result sequences, existing fixtures | 7.8, 11.4, 11.5, 11.6, 15.2 |
| P24 | **Output only (Skeleton G6, G3, G4, G7).** For random sequences, running with and without `promptFor`, `noticeFor`, the illustration and the readout (and with ones that throw) gives identical Lesson_States, Check_Results and records. A `null` or a throwing hook falls back to the manifest text and a diagnostic. | sequences, throwing hooks | 3.10, 9.4, 13.3 to 13.5, 15.2 |
| P25 | **Mistake highlight.** For all Mistake_Events whose `bodyPart` equals a `part` in the illustration or readout, that shape or row gets the outline and the label, and for a `bodyPart` that matches nothing no shape changes and nothing throws. | parts, events | 13.5 |
| P26 | **Spoken forms are unambiguous.** No form of `SPOKEN_FORMS` belongs to two letters, every letter has its own name as a form, and every form is lower case with no punctuation. | the table | 7.3 |
| P27 | **Discard.** For all chords held longer than `CHORD_MAX_MS`, the Interpreter emits one `chord-discarded` and no `chord-complete`, `onAppEvent` returns `null` for it (no Check_Result, no record), and the next chord works normally. | long holds | 3.10 |
| P28 | **Gap and flag.** For all frame gaps inside a chord above `GAP_FLAG_MS` the event is `flagged`, and for gaps at or below it, or for gaps with no chord open, it is not. | gap lengths | 8.2, 8.3 |

Cases marked "needs human" in Requirement 18.4 have no property: tap thresholds on real hands and cameras, use by a blind or low-vision learner without the screen, speech recognition of letter names, the look at 320, 900 and 1280 px, the loudness and speed of Bones's voice, the Dot_Pad on real phones, and the real accuracy numbers.

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Tracking loss, low confidence, Paused_State | Nothing delivered; the Skeleton shows the paused card naming the lost hand (G7, no `--danger`); the open chord is dropped with no event; step and attempt stay | 8.1, 8.4, 8.6 |
| Hand flagged (held, overlap, duplicate-label) | The host drops the frame; the gap marks an open chord `flagged`; the chord is `uncertain`; the coach tells the learner to move the hands apart (G7) | 6.6, 8.2, 9.3 |
| Chord held too long | `chord-discarded`; the coach says nothing was read; no Check_Result | 3.10 |
| Flagged or empty chord | `uncertain`; no mistake, no count, no streak change | 6.6, 6.7, 8.5 |
| Clear dot difference | `mistake` with a code and a named dot and finger; retry from the write step | 6.2 to 6.4, 11.6 |
| Transcript mismatch | `uncertain`; the caption shows what was heard; typing and chording are offered | 7.4, 7.5, 7.8 |
| Empty transcript | Dropped by the Skeleton before the Checker | skeleton-extensions 6.13 |
| Microphone denied or relay down | Typing and chording still finish the read step; captions only; judging unchanged | 7.9, 9.7, 14.7 |
| Camera denied or lost | Keys and the Dot_Pad work; the Skeleton shows its non-camera path | 4.4, 14.7 |
| Key held down by the window losing focus | G1 sends key-up for each held key; no stuck dot | 4.7 |
| Key repeat from the operating system | Ignored (`repeat` flag) | 4.2 |
| Text field has focus | Declared keys are not delivered, so typing a letter never makes a chord | 9.5 |
| Invalid Item data (`target.dots`, illustration) | `uncertain` plus a diagnostic naming the App; never throws | 6.8 |
| `promptFor` or `noticeFor` returns `null` or throws | The manifest text is used; a diagnostic; judging unaffected | 9.1 |
| Voice relay or Nova Sonic unavailable | Every prompt, notice and result shows as a caption | 9.7 |
| Practice recorder throws | Swallowed with a diagnostic; the lesson is unaffected | 17.6 |
| Practice log full | Stops adding, shows "Log full: download and clear" | 17.8 |
| A Skeleton addition is missing (G1 to G7) | The App's UI tasks block; no workaround code in the App | 15.2, 15.5 |

Diagnostics use the Skeleton's existing `diagnostic(scope, name, message)`. The App logs no learner text, transcript or landmark.

## Testing Strategy

- **Vitest and fast-check** for P1 to P20 in `apps/braille/tests/` and P21 to P28 in the Skeleton's own tests. Pure modules (`patterns`, `interpreter`, `checker`, `wording`, `recap`) run in Node. A test helper builds hand frames from a finger-depth table (`handFrame({left: [d1,d2,d3], right: [...]}, t)`), places the landmarks so that the reach equals the wanted depth, and wraps them through the Skeleton's `normalise`. No test needs a camera, microphone, network or AWS credential.
- **Independent references** (correctness.md): the 64-pattern table written out by hand (P1), plain-array subset logic for the mistake codes (P3), an arrival-order simulator for chord completion (P4 to P6), a test-only tokenizer for transcripts (P12). None reuses the code under test.
- **Skeleton tests for G1 to G7** use fixture manifests with made-up ids (never this App): a three-key fixture, a four-button pad, a two-step commit Item, an Item without steps, a fake Clock, a fake DOM focus target, and a recording fake observer.
- **Skeleton contract tests**: `registerApp('braille', ...)` succeeds; `onAppEvent` accepts the third argument; `promptFor` and `noticeFor` are called with the right context. If a Skeleton addition is not there yet, the contract test is skipped with a visible `todo` naming it.
- **Jitter tests** (deterministic wobbles at fixed fractions of the depth thresholds): small wobble inside the band never changes a Finger_State, large wobble does, and no wobble changes a verdict of a chord made by keys.
- **Style tests**: static scans for `theme.css` and the boundary (P18, P20); text checks of `lesson.json` for the practice-companion note and the "not reading by touch" note.
- **Manual release checks (needs human)**: run a session with `?test=1` in the air, on keys, on the Dot_Pad on a phone, and in read mode by voice and by typing; run once with the screen covered, using only voice and keys; download CSV and JSON and compare with what happened; tune `TAP_DOWN_DEPTH`, `TAP_UP_DEPTH` and `FINGER_REST_REACH` with several hand sizes and two cameras; have a Braille teacher or user review the tables and wording; check 320, 900 and 1280 px.
- Scripts follow tech.md: `npm test` runs the App's tests with the rest, and `npm run stats` counts the App's lines against `/skeleton`.

## Decisions made without the user

1. **One Interpreter, no frame Checker.** Taps need a state machine (hysteresis, debounce, chords) that a stateless Checker cannot hold. The Interpreter emits events and a pure `onAppEvent` judges them, like the abacus App. The simplest correct split.
2. **`inputs` is `["voice"]`, not `["touch","voice"]`.** The Skeleton's `touch` input mounts the writing canvas, which this App must not show. Requirement 1.3 lists `touch`, and its Decision 3 lets the design drop it. The Dot_Pad is declared by `pad` (G2). Requirement 1.3 is not edited; this is the difference for approval.
3. **Seven Skeleton additions, not four.** Requirement 15.2 listed key release, button pad, illustration and readout (G1 to G4). Reading the Skeleton showed three more are needed: commit steps and event steps (G5), App-worded prompts and notices (G6), and the lost-hand notice (G7). Each is generic and small. Without them the brief's "write then read" Item, "I read dots 1 and 4" feedback, repeat and guide keys, and "I lost your left hand" would need App code that is not allowed.
4. **Mistake highlight matches `bodyPart` to a `part` string.** The Mistake_Event shape in the steering is fixed, so no new field is added. The shapes and rows carry the same `part` text, and the match is exact. It is simple and testable. It limits the highlight to the first differing dot, as Requirement 6.2 already does.
5. **Release timing differs by source.** Air chords wait `CHORD_RELEASE_MS` after the last finger lifts (so a late finger can join). Key and pad chords complete at the key-up, because a keyboard-only learner sends no frames, and an Interpreter has no clock to expire a timer. Requirement 3.7 says "all fingers up"; for keys the physical key-up is that moment.
6. **Both hands required means a lost hand pauses.** Required by Requirement 8.1. A learner who cannot show both hands uses keys, the pad or typing, and `nonCameraPath` is true.
7. **Pass is two correct in a row, and a correct read can count.** Requirement 11.5 (and requirements Decision 8) says pass is on write mode only. The Skeleton's pass rule counts every committed `correct`, so a correct write followed by a correct read passes the Item, and a correct write followed by an unclear read waits for the next correct write. Counting write only would need a per-step "does not count for pass" flag in the engine, which G5 does not add. This keeps the engine unchanged and is listed for approval. A read can never lower a streak by being `uncertain`, and a read `mistake` only comes from a wrong chord answer.
8. **Tap depth is a 2D reach ratio from a fixed resting length.** It is the simplest rule that is invariant to translation and scale in hand-normalised frames, and it needs no per-learner calibration. Cost: a hand tilted towards the camera shortens the reach and can look like a tap. The README lists it as a limit **(needs human)**. A per-learner calibration step is a later change.
9. **The hand guide says palms facing the camera, fingers up.** Requirement 9.2 says palms down "like on a keyboard". The camera sees the hands from the front, and curling a finger is easiest to see from that pose. The wording in the manifest and `wording.ts` follows the pose that tracks well. The learner can tap the same way on a desk and the guide does not forbid it. Needs a check with real learners **(needs human)**.
10. **The write step is judged before the read step is asked, and the read repeats the dots, not the letter.** The read prompt is built from the pattern only (Requirement 7.1), so the learner who just wrote the letter has to read the dots again.
11. **A flagged chord names no hand.** The `uncertain` result does not carry `unseen`. A first version says only that the hands were not clear. Naming the hand needs per-finger flags that the host currently drops with the frame, which is a larger change.
12. **The letter confirmation is in the notice, not the success line.** Requirement 10.2 wants "Yes, that is c: dots 1 and 4." The Skeleton's success line is generic, so the App's notice says "I read dots 1 and 4, the letter c", which is a fact about the set. The verdict word comes from the Skeleton. A full custom success line would need a `successFor` hook, which is not added.
13. **Level 3 keeps `w` in alphabetical order.** The simplest order, with the Braille exception noted in the README for teachers, as in Requirement 1 Decision 14.
14. **Icon `dots`.** It is in the Skeleton's icon set already, so no new icon is added (Requirement 1 Decision 16).
15. **Spoken language is English only.** Hint and prompt lines are English. Whether Nova Sonic speaks other languages well is unverified, so none is promised.
16. **The Dot_Pad is shown below 900px by default.** It follows the theme breakpoint (Requirement 5.5). On wide screens a "Show dots" control turns it on. Keyboard-only learners use F D S J K L.
17. **`order: 4` in the manifest.** It only places the card and sets no feature flag.
18. **Practice-test mode is the Skeleton's generic feature.** It exists already, so this App only sets `practiceTest: true`. A design-phase task confirms that G5 commit rows are recorded, and fixes it in the Skeleton if not.
19. **No AWS resource, credential or deployment is part of this spec.** Voice and transcription use the existing relay from skeleton-extensions. The App holds no secret and the camera stays in the browser.
20. **Tasks follow after approval.** `tasks.md` will put G1 to G7 first (each with its Skeleton tests), then `patterns`, `interpreter`, `checker`, `wording`, `recap`, the manifest, registration, the README, and the manual checks last.
