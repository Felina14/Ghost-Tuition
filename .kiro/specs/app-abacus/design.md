# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

Phantom Abacus is a small App on top of the Skeleton. It adds no tracking, drawing, voice or lesson logic of its own. It supplies:

- `lesson.json`: the Problems (Items), three Levels, four support levels, and the inputs it uses (`touch`, `air`, `voice`).
- `interpreter.ts`: a pure reducer that turns hand frames (mid-air), touch strokes, key presses, attempt ends and a lesson context into soroban events, and holds the Bead_State.
- `checker.ts`: a transcript Checker that judges a spoken or typed Answer (invisible mode).
- `rules.ts`: `onAppEvent`, the pure rule that turns an event into a Check_Result, plus the table of technique hints.
- `soroban.ts`: the pure Bead_State model (`stateOf`, `valueOf`, `applyMove`).
- `recap.ts`: the recap generator.
- Two manifest flags, `featured: true` and `practiceTest: true`, that switch on two generic Skeleton features (Practice_Test_Mode and the featured home card). The App has no code for either.
- `theme.css`, `index.ts`, `constants.ts`, `tests/`.

Design goals, in priority order:

1. **Judging is deterministic, pure code.** The same events give the same verdicts. The language model only phrases a Mistake_Event. Everything that can change a verdict (finger, rod, value, answer) is decided in `interpreter.ts`, `rules.ts` and `checker.ts` (correctness.md).
2. **The beads never change by accident.** Tracking loss, low confidence, flagged hands (held, overlap, duplicate-label), paused state and an ambiguous finger never change the Bead_State and never count as a mistake.
3. **Imagined abacus is never judged.** In invisible mode the Interpreter ignores hands and touch, and only the Answer is judged.
4. **One state, one bijection.** The soroban state is exactly the ten states per rod (`5u + l`), so a number from 0 to 999 and a Bead_State are the same thing.
5. **Lean boundary.** The App draws nothing and reads no device. The rod board, ghost prompt tokens and zone guide come from generic Skeleton_Additions (requirement 19). Where this design finds that those three are not enough, it lists the extra generic need in "Skeleton additions" instead of working around it.

Steering inputs followed: correctness.md (three statuses, `uncertain` when in doubt, tracking loss never a mistake, named constants), accessibility.md (keyboard path, captions, colour never alone, reduced motion), theme.md (shared tokens, bone-white, one mint learner accent, friendly-spooky; theme.md wins over any style skill), skeleton-boundary.md, structure.md, tech.md (strict TypeScript, no `any`, pure judging, fast-check, Context7 for APIs), product.md.

## Architecture

### Module layout

```
/apps/abacus
  lesson.json        # manifest (Req 1, 10, 11, 12)
  constants.ts       # every threshold, with rationale comment (Req 9.4, 20.15)
  soroban.ts         # BeadState, stateOf, valueOf, applyMove (pure, Req 2)
  layout.ts          # board geometry used for touch hit tests and air zones (pure)
  technique.ts       # authentic technique table, techniqueOf(move) (pure, Req 8)
  airGesture.ts      # finger/rod/direction/count detection from frames (pure, Req 3)
  interpreter.ts     # Interpreter<AbacusState> (Req 3 to 6, 13.1, 14.1)
  rules.ts           # onAppEvent: AppEvent + Item -> CheckResult | null (Req 7.5, 8, 9)
  hints.ts           # one table of hint texts (Req 8.9)
  checker.ts         # transcript Checker, parseAnswer (Req 14)
  recap.ts           # RecapGenerator (Req 16)
  theme.css          # accent and decoration only (Req 17)
  index.ts           # registerApp("abacus", ...)
  tests/             # Vitest + fast-check (Req 20)
```

Dependency direction: `index.ts` imports `interpreter`, `checker`, `rules`, `recap` and `lesson.json`. `interpreter` imports `soroban`, `layout`, `technique`, `airGesture`, `constants`. `rules` imports `soroban`, `technique`, `hints`. Nothing imports a Skeleton internal path. Every Skeleton import is from `skeleton/index.ts`.

### Runtime data flow

```
camera -> Skeleton tracker/gate (hand mode, flags, loss) -> frame input ----\
Touch_Canvas strokes -> stroke input --------------------------------------+-> Interpreter.step(state, input)
keys / Check button -> key, attempt-end inputs ----------------------------+        |
Lesson_Engine start/retry/support change -> context input ----------------/        v
                                                                      App_Events (bead-moved, move-rejected,
                                                                      attempt-end-input, rods-reset)
                                                                                  |
                                                         onAppEvent(event, item) -> CheckResult | null
                                                                                  |
                                                               Lesson_Engine (attempts, mistakes, support) -> Voice_Coach
push-to-talk / typed answer -> Transcript -> transcript Checker -> CheckResult ---/   (phrases a Mistake_Event only)

Interpreter.committed(state).board  -> Skeleton rod board (display only)
Interpreter.committed(state).prompt -> Skeleton prompt token (display only)
```

The Skeleton's gate sits in front of every arrow: in Paused_State or Calibrating nothing is delivered (hand-overlap-tracking 2.3 also withholds flagged frames as committing input).

### Skeleton additions (design findings)

Requirement 19.2 lists three generic additions. Writing this design shows the App needs two more small generic things, and one detail of the first. Requirements.md is approved and is not changed here. These are recorded as findings for approval. Until they exist, the App's UI tasks block (requirement 19.3).

| # | Addition | Why | Shape (generic, no app names) |
|---|---|---|---|
| S1 | Rod board (req 19.2.1) | Draw the soroban, 4 modes, highlight, captioned move demo | Renders `committed(state).board = {rods: [{upper, lower}], selected?: number, highlight?: number}` and a `mode` from the support level. It also **exports its layout as a pure function** so the App's touch hit test matches the drawing exactly. |
| S2 | Prompt tokens (req 19.2.2) | Ghost numbers and Banish | Renders `committed(state).prompt = {text}`; Banish on a `correct` result; static under reduced motion. |
| S3 | Zone guide (req 19.2.3) | Show the Air_Zones | Vertical labelled bands declared in the manifest, **plus one optional horizontal line with a label** (the beam). The App needs the beam line to tell the upper bead from the lower beads in mid-air. |
| S4 | Lesson context input | The Interpreter must know the current Item's start value, rods in use and the support level | A new `Interpreter_Input` `{kind: 'context', t, itemId, target, supportLevel, reason}` where `reason` is `start`, `retry` or `support`. Delivered on every attempt start (including retry) and on every support change. Generic: carries the Item `target` object unchanged. |
| S5 | Items without a recording | The App demonstrates on the rod board from a described list of steps, not from a hand recording | The Manifest_Parser accepts an Item with no `recording` when it has a `demo` list of step strings, and the shell plays the steps as captions with the rod board moves (S1). Replay and slow-motion controls apply to it. |

| S6 | Practice-test mode (req 21, 19.2.6) | Record real attempt outcomes and export them, so accuracy can be measured | Built in this spec, inside `/skeleton`, as a generic feature. See "Practice-test mode". |
| S7 | Featured App on the home screen (req 22) | First card and hero action | Built in this spec, inside `/skeleton`, as a generic feature. See "Featured App and hero action". |

S6 and S7 are not blockers: they are part of the work of this spec (tasks 13 and 14), and they need nothing the Skeleton lacks.

S1 to S3 are specified and built generically by tasks 15 to 17 of `tasks.md`, under neutral names (the counter board, the prompt tokens and the zone guide, with columns and upper and lower counters in `/skeleton` and no App words), so task 9.3 and the look check 10.5 depend on those tasks, and the final checks became task 18 and were opened again so they run after the additions.

S4 and S5 are new input and manifest shapes. Both are small, generic and testable. If either is refused, the fallback is: S4: the Interpreter starts every attempt at value 0 and Level 2 asks the learner to set the first number themselves (this breaks requirement 11.2 and 2.7). S5: record a hand demonstration per Item in Author Mode (needs a person).

## Components and Interfaces

### Manifest (`lesson.json`)

```jsonc
{
  "id": "abacus",
  "title": "Phantom Abacus",
  "description": "Learn the soroban with Bones: move the beads, then calculate in your head. A practice companion, not a replacement for a teacher.",
  "icon": "beads",
  "audience": "Children and adults learning soroban mental maths",   // 52 chars, limit 80
  "order": 1,
  "featured": true,
  "practiceTest": true,
  "coach": "bones",
  "landmarkers": ["hands"],
  "normalisation": "hand",
  "requiredHands": ["right"],
  "inputs": ["touch", "air", "voice"],
  "penHand": "right",
  "speechLanguages": ["en"],
  "supportLevels": ["visible", "faded", "outline", "invisible"],
  "levels": [
    { "id": "digits",     "items": ["digit-1", "...", "digit-9", "digit-0"] },
    { "id": "add-sub",    "items": ["p-12-plus-13", "..."] },
    { "id": "five-complement", "items": ["c-3-plus-4", "..."] }
  ],
  "items": [
    {
      "id": "p-12-plus-13", "label": "12 + 13", "pass": { "consecutiveCorrect": 2 },
      "demo": ["Set 12 on the abacus", "Push 1 ten up with your thumb", "Push 3 ones up with your thumb"],
      "target": { "kind": "add", "operands": [12, 13], "start": 12, "answer": 25, "rods": 2, "tags": ["direct"] }
    }
  ]
}
```

- `target` fields: `kind` (`show`, `add`, `subtract`, `complement`), `operands`, `start` (0 to 999, default 0), `answer` (0 to 999), `rods` (1 to 3, the Rods in use), `tags` (`direct` for Level 2), and for `complement` a `method` list of described steps (`["set the top bead (+5)", "remove 1 bottom bead (-1)"]`) used only for demo captions.
- The `description` and `audience` are shown exactly as written (req 17.6). There are no `recording` fields (S5), no `citation`, and `requiresCitation` is not set.
- Level 1 Items are `digit-n` with `start` 0, `rods` 1, `kind` `show`, in the order 1..9 then 0. `digit-0` is the one exception: its `start` is 7 (shown on the rod) so "clear the rod" is a real move.
- Level 2 has 12 Problems, 6 additions and 6 subtractions, chosen so that no ones digit crosses 4 to 5 or 9 to 10 (direct only) and every value stays within 0 to 99. Level 3 has 6 Items: for example 1+4, 2+4, 3+4, 4+3, 3+3 on rod 0, none needing a ten complement.
- The manifest is data: a test checks every `answer` against the operation and every Level 2 move for the `direct` property (req 20.12).

### Soroban model (`soroban.ts`, Req 2)

```ts
export type RodState = { readonly upper: 0 | 1; readonly lower: 0 | 1 | 2 | 3 | 4 };
export type BeadState = readonly [RodState, RodState, RodState]; // index 0 is the ones rod
export type Bead = 'upper' | 'lower';
export type Direction = 'set' | 'remove';
export type Finger = 'thumb' | 'index' | 'other';
export interface BeadMove {
  readonly rod: 0 | 1 | 2;
  readonly bead: Bead;
  readonly direction: Direction;
  readonly count: number;            // 1 for upper, 1..4 for lower
  readonly finger?: Finger;          // mid-air only
}
export type MoveResult =
  | { readonly ok: true; readonly state: BeadState }
  | { readonly ok: false; readonly code: 'out-of-range'; readonly state: BeadState };

export function valueOf(s: BeadState): number;       // 100*v2 + 10*v1 + v0, v = 5*upper + lower
export function stateOf(n: number): BeadState;       // n an integer 0..999, otherwise throws RangeError (callers validate first)
export function applyMove(s: BeadState, m: BeadMove): MoveResult; // never throws
export function clampCount(s: BeadState, m: BeadMove): number;    // 0 when no bead can move
```

`stateOf(n)`: ones digit `d`, `upper = d >= 5 ? 1 : 0`, `lower = d % 5`, per decimal digit. `valueOf` is the inverse. `applyMove` Set of the upper bead needs `upper = 0`; Remove needs `upper = 1`. Set of `count` lower beads needs `lower + count <= 4`; Remove needs `lower - count >= 0`. A move whose `count` is below 1 or above its limit is rejected as `out-of-range`. The interpreter calls `clampCount` first (req 2.6), so a clamped count of 0 emits no move.

Note on equivalent but different states: on a real soroban a rod showing 5 can also be "upper set, 0 lower". Here `5u + l` is canonical (u is 1 exactly when 5 or more), so no digit has two states. That is what makes the bijection hold (req 2.3).

### Geometry (`layout.ts`)

Board coordinates are canvas-relative width units, with a square board (height = width), so touch strokes (width units) and the drawing agree. Rod 0 is the rightmost.

- `rodAtBoardX(x)`: `2 - min(2, floor(x * 3))` for `x` in [0, 1).
- `BEAM_Y = 0.3`. The upper bead sits at `y = 0.10` when away from the beam and `0.25` when set. Lower bead `k` (1 to 4, counted from the beam) sits at `y = 0.30 + BEAD_H * (k - 0.5)` when raised and at `y = 1 - BEAD_H * (4.5 - k)` when away.
- `beadAt(state, x, y)`: the nearest bead whose centre is within half a rod width horizontally and `BEAD_H / 2` vertically, or `null`.
- Air zones: `rodAtRawX(x)` for a Raw_Frame x of an unmirrored camera image: `x < 1/3` gives rod 0, `x < 2/3` rod 1, otherwise rod 2. The learner's anatomical right is the left of the unmirrored image, so rod 0 is the learner's right. The preview mirror is a drawing choice and is never an input (req 3.4).
- Air beam: a Raw_Frame y below `BEAM_Y_AIR` (smaller y, higher up) is the upper region.

If S1 exports a layout function, `layout.ts` re-exports or delegates to it (one source of truth) and keeps only the air constants.

### Named constants (`constants.ts`)

All values are starting values and tuning points, to be checked on a real camera (needs human). Each has a comment with the rationale below (req 9.4).

| Constant | Start value | Rationale |
|---|---|---|
| `GESTURE_START_MOVE` | 0.08 | Hand-normalised units (wrist-relative, scale-invariant, about one palm length). A resting fingertip jitters by about 0.01 to 0.03 in this space. 0.08 is about 3 times that, so a gesture opens only when a finger really moves. |
| `FINGER_MOVE_MIN` | 0.25 | The peak displacement a finger needs to count as "the moving finger". A deliberate bead push or pull flexes the finger by about 0.3 to 0.6 palm lengths. 0.25 is about the lowest of that range and well above jitter. |
| `FINGER_DOMINANCE_MARGIN` | 0.12 | The winner must beat the next finger by at least this. A thumb push moves the other fingers a little through the hand, usually under half of the thumb's travel, so 0.12 (about half of `FINGER_MOVE_MIN`) separates them. Closer than this is ambiguous (`uncertain`). |
| `REST_STEP_EPS` | 0.02 | Per-frame fingertip movement in the normalised frame below which a finger counts as still. Same size as resting jitter. |
| `GESTURE_SETTLE_MS` | 150 | Time with every finger at rest before a gesture ends. About 3 frames at 20 fps, so a single slow frame does not end it, but a bead move does not feel laggy. |
| `GESTURE_TIMEOUT_MS` | 1500 | A bead move takes under a second even for a child. After 1.5 s of input time without a clear finger, the gesture is dropped as ambiguous. |
| `DIRECTION_MIN_TRAVEL` | 0.04 | Fingertip travel (Raw_Frame y in image height units for air, board width units for touch) below which no direction is claimed. About 4% of the image or board, which is above hand tremor (0.005 to 0.01) and half a bead pitch. |
| `BEAD_PITCH_AIR` | 0.06 | Raw y travel that stands for one lower bead. A 4-bead push then spans 0.24 of the image height, which fits an arm's comfortable reach at about 50 cm from a laptop camera. |
| `BEAM_Y_AIR` | 0.5 | The beam sits at the vertical middle of the camera image; the zone guide (S3) draws it. A middle line is the simplest option that needs no calibration. |
| `BEAM_Y`, `BEAD_H` | moved to the Skeleton | The beam height (0.3) and the counter height (0.1) are now `BOARD_BEAM_Y` and `BOARD_COUNTER_H` in `skeleton/constants.ts`, with the same values and rationale, so the drawing and the touch hit test have one source (tasks.md 15.1, 15.9). The App imports them and defines no copy. |
| `TAP_MAX_EXTENT` | `MIN_STROKE_EXTENT` (0.03) | A stroke shorter than the Skeleton's "not a shape" extent is a tap. Reusing the Skeleton constant keeps tap and stroke consistent. |
| `ATTEMPT_HOLD_MS` | 1500 | A deliberate "I am done" hold. Longer than the pauses between moves while thinking (about 0.5 to 1 s), shorter than losing interest. It only counts after at least one move in the attempt. |
| `HOLD_STILL_EPS` | 0.01 | Raw y or x movement per frame below which the hand counts as held still. Equal to the top of hand tremor. |
| `MAX_ANSWER` | 999 | Three rods. |
| `MAX_PRACTICE_RECORDS` (Skeleton, `skeleton/constants.ts`) | 1000 | A long test session at about 10 attempts a minute for 1.5 hours is about 900 rows. 1000 rows is under 100 KB as CSV, so memory and download size stay small. When full, the log stops adding and says so; it never drops earlier rows. |
| `PRACTICE_QUERY` (Skeleton) | `test=1` | The hidden toggle. A fixed, unlisted value, so a visitor never meets it by accident. Not a secret and not security: it only hides a testing aid. |
| `PRACTICE_CSV_COLUMNS` (Skeleton) | `itemId, verdict, mistakeCode, trackingLossCount, durationMs, timestamp` | The six fields of requirement 21.3, in one place so export and parser agree. |
| `MAX_ANSWER_WORDS` | 6 | "nine hundred and ninety nine" is 5 to 6 tokens; the cap stops a long phrase from being parsed as an answer. |

Existing constants reused from the Skeleton: `MIN_STROKE_EXTENT`, `CONFIDENCE_THRESHOLD`, `HAND_WRIST`, `MAX_TRANSCRIPT_CHARS`, `MAX_RECAP_CHARS`. Landmark indices of fingertips are fixed by the MediaPipe hand model (thumb tip 4, index tip 8, middle 12, ring 16, pinky 20) and are named constants `TIP_THUMB`, `TIP_INDEX`, `TIP_OTHERS`, with a comment that they are part of the model, like `HAND_WRIST`.

### Interpreter (`interpreter.ts`, Req 3 to 6)

```ts
export interface AbacusState {
  readonly beads: BeadState;
  readonly start: BeadState;          // value of the Item's start, for retry and Backspace
  readonly rods: 1 | 2 | 3;           // Rods in use for this Item
  readonly support: 'visible' | 'faded' | 'outline' | 'invisible';
  readonly selected: 0 | 1 | 2;       // keyboard rod
  readonly moves: number;             // moves in this attempt, for the hold rule
  readonly gesture: AirGesture | null; // the In_Progress_Gesture
  readonly hold: { readonly sinceT: number | null; readonly ref: readonly [number, number] | null };
  readonly lastT: number;
}
```

`Interpreter<AbacusState>` with `eventTypes = ['bead-moved', 'move-rejected', 'attempt-end-input', 'rods-reset']`.

- `initial()`: all Rods 0, `rods: 1`, `support: 'visible'`, no gesture.
- `inProgress(s)`: `s.gesture !== null`.
- `resetGesture(s)`: `{...s, gesture: null, hold: {sinceT: null, ref: null}}`. Beads, start, rods and support are kept (req 4.2).
- `committed(s)`: `{beads: [...], value, board: {rods: [...], selected, highlight}, prompt: {text}}`. `highlight` is the selected Rod in keyboard use and the last move's Rod otherwise. The Skeleton shows `board` and `prompt` and nothing else.

Events (all payloads plain JSON):

| Type | Payload | Emitted when |
|---|---|---|
| `bead-moved` | `{move, state, value}` (`state` is the new Bead_State as arrays, `value` its number) | A move is valid, accepted by `applyMove`, and the Rod is in use |
| `move-rejected` | `{move?, reason: 'out-of-range' \| 'wrong-rod' \| 'ambiguous', rod?}` | The move cannot be applied, or the gesture is ambiguous |
| `attempt-end-input` | `{value, state, how: 'enter' \| 'button' \| 'hold'}` | `Enter` key, `attempt-end` input, or hold-still after at least one move |
| `rods-reset` | `{state, value}` | `Backspace`, or a `context` input with reason `retry` |

`step` handles each input kind:

- **`context`** (S4): sets `start`, `rods`, `support`, `beads = start`, `selected = 0`, `moves = 0`, `gesture = null`. Emits `rods-reset` for `retry` and `start`, nothing for `support` when the beads are unchanged. A `support` change keeps the beads.
- **`frame`**: ignored (state unchanged, no event) when `support = 'invisible'` (req 14.1), when the frame carries a hand flag on the right hand (req 4.3), when `lowConfidence`, or when the right hand is absent. Otherwise `airGesture.advance` updates the gesture (below).
- **`stroke`** (touch): ignored in `invisible`. A stroke with `source` other than `touch` is ignored (the air pen is not used by this App). A tap (extent below `TAP_MAX_EXTENT`) on a bead toggles it with the "and every bead between it and the beam" rule: for lower bead `j` (counted from the beam) while `lower = c`: if `j <= c` Remove `c - j + 1` beads, else Set `j - c` beads; the upper bead toggles. A drag of at least `DIRECTION_MIN_TRAVEL` starting on a bead moves in the drag direction, with `count = clamp(max(1, round(travel / BEAD_H)))`. A stroke that hits no bead emits nothing. No `finger` is attached.
- **`key`** (ignored in `invisible`): `ArrowLeft` and `ArrowRight` change `selected` within `0..rods-1` (left goes to a higher Rod, matching the drawing: rod 2 is leftmost), `ArrowUp` Set 1 lower, `ArrowDown` Remove 1 lower, `b` or `B` toggles the upper bead, `Enter` emits `attempt-end-input` with `how: 'enter'`, `Backspace` resets. A selected Rod beyond `rods` is not reachable. A key move on a Rod not in use cannot happen because `selected` is limited to the Rods in use.
- **`attempt-end`**: emits `attempt-end-input` with `how: 'button'`. In `invisible` it is ignored (the Answer is judged by the transcript Checker).
- **`transcript`**: ignored. Transcripts are judged by the Checker, never by the Interpreter.

A valid move first goes through the Rod check: a move on a Rod `>= rods` emits `move-rejected {reason: 'wrong-rod'}` and the state does not change (req 8.5, 10.2). Then `clampCount` (req 2.6), then `applyMove`. `out-of-range` emits `move-rejected {reason: 'out-of-range'}`. All timing uses the `t` of the inputs; there is no clock, `Date` or random call.

### Air gesture detection (`airGesture.ts`, Req 3)

Inputs per frame: the right hand's 21 landmarks from the **Normalised_Frame** (hand mode: wrist-relative, scale-invariant) and from the **Raw_Frame** (image space, y down).

State (`AirGesture`, plain JSON):

```
{ startT, lastT, zone, rest: Tip3[], tips: {thumb, index, other}: { startNorm, startRawY, peakDisp, peakRawY, lastNorm } }
```

1. **Baseline.** While there is no gesture, the baseline is the normalised fingertip positions of the last frame in which every fingertip moved less than `REST_STEP_EPS` since the previous frame. The fingertips are thumb (4), index (8) and "other" (the one of middle 12, ring 16, pinky 20 that moves the most, so a curled other finger counts as one candidate).
2. **Open.** A gesture opens when any fingertip is at least `GESTURE_START_MOVE` away from the baseline. It records `startT`, the zone from the **raw x of that fingertip** (`rodAtRawX`), and the raw y of each tip at the start.
3. **Track.** For each finger, `peakDisp` is the largest distance of its normalised tip from its start position, and `peakRawY` is its raw y at that frame. Because the frame is wrist-relative, moving the whole hand adds no displacement, so a hand swing is not read as a finger move.
4. **Close.** The gesture closes when every fingertip has moved less than `REST_STEP_EPS` per frame for `GESTURE_SETTLE_MS`, or is dropped when `t - startT >= GESTURE_TIMEOUT_MS`.
5. **Decide.** The finger is the one with the largest `peakDisp`, provided `peakDisp >= FINGER_MOVE_MIN` and it exceeds the second largest by `FINGER_DOMINANCE_MARGIN`. Otherwise emit `move-rejected {reason: 'ambiguous'}` (a single `uncertain`, not a mistake). The Rod is the zone at gesture start. The bead is `upper` when the winning finger's start raw y is `< BEAM_Y_AIR`, otherwise `lower`. `travel = peakRawY - startRawY` of that finger (image y grows downward). If `|travel| < DIRECTION_MIN_TRAVEL`: no move, no event, gesture dropped. For lower beads, `travel < 0` (up) is Set and `travel > 0` is Remove. For the upper bead, `travel > 0` (down, toward the beam) is Set and `travel < 0` is Remove. `count` is `max(1, round(|travel| / BEAD_PITCH_AIR))` for lower beads (clamped by `clampCount`) and 1 for the upper bead.
6. **Emit once.** One closed gesture gives at most one event. A closed gesture clears the gesture state, so the same frames are never read twice.
7. **Hold.** After at least one accepted move in the attempt, if the raw wrist position changes less than `HOLD_STILL_EPS` per frame and no gesture is open for `ATTEMPT_HOLD_MS`, emit `attempt-end-input {how: 'hold'}` once and clear the hold. Any movement or a new gesture clears the hold.

Detection of the *finger* uses only the wrist-relative frame, and detection of the *Rod, bead and direction* uses only raw image coordinates, as the brief requires. Anything detected from a flagged frame is skipped (req 4.3), and frames the Skeleton withholds never arrive (req 4.1).

### Technique and rules (`technique.ts`, `rules.ts`, `hints.ts`, Req 7, 8, 9)

`techniqueOf(move)` returns `{ok: true}` or `{ok: false, code, expected, actual}`:

| Bead | Direction | Authentic finger | Wrong finger code |
|---|---|---|---|
| lower | set | thumb | `wrong-finger-set` |
| lower | remove | index | `wrong-finger-remove` |
| upper | set or remove | index | `wrong-finger-upper` |

`onAppEvent(event, item)` is pure and returns `CheckResult | null`:

| Event | Result |
|---|---|
| `bead-moved` with `move.finger` and a wrong finger | `mistake` with `hints[code]` filled (req 8.2 to 8.4) |
| `bead-moved` otherwise | `null` (the attempt continues) |
| `move-rejected` `wrong-rod` | `mistake` `wrong-rod` with `expected` the Item's Rod name (`Rod 0: ones`), `actual` the Rod used (req 8.5) |
| `move-rejected` `out-of-range` or `ambiguous` | `uncertain` (caption "That bead is already there", or "I could not tell which finger moved") |
| `attempt-end-input` | `correct` when `value === item.target.answer`, else `mistake` `wrong-value` with `expected` and `actual` as numbers in text (req 7.5) |
| `rods-reset` | `null` |

Any event with an `item` that is `null` or a `target` that does not validate gives `uncertain`, so an unknown shape never becomes a verdict. Rod names are `ones`, `tens`, `hundreds`. Body parts are `right thumb`, `right index finger`, `right hand` and (for other fingers) `right hand finger`.

A technique mistake ends the attempt (Lesson_Engine) and the next `context` with reason `retry` resets the Rods, so the Interpreter does not need to know the verdict (decision 6).

`hints.ts` holds one table keyed by code: the exact texts of requirement 8, plus `wrong-value` ("Not quite. Look at the rods and try again.") and `wrong-answer` (requirement 14.5). Texts are kind, short and name the finger. The table is static, so the same input always gives the same text.

### Answer Checker (`checker.ts`, Req 14)

```ts
export const checker: Checker<AnswerTarget, 'transcript'> // check(transcript, {answer}) -> CheckResult
export function parseAnswer(text: string): number | null
```

`targetFor(item)` is `{answer: item.target.answer}`.

`parseAnswer`: apply `normaliseTranscript` is already done by the Skeleton; the Checker then folds case, strips trailing `.` `,` `!` `?` and surrounding spaces, and:

1. If the whole text matches `^\d{1,3}$`, return the number.
2. Otherwise split on spaces and hyphens, drop the token `and`, and parse English words with this grammar: `zero` alone; or `[unit "hundred"] [tens [unit] | teen | unit]`, where units are one to nine, teens ten to nineteen, tens twenty to ninety. More than `MAX_ANSWER_WORDS` tokens, an unknown token, a repeated hundred, or a result above 999 returns `null`.
3. Anything else returns `null` (no guessing, no fuzzy match).

`check`: `null` gives `uncertain` (caption "I did not catch a number. Try again"), equal to `answer` gives `correct`, else `mistake` `wrong-answer`. The result depends only on the text and the answer, never on `source` or `timestamp` (req 14.7). The Checker declares no `occlusionAware` because it reads no frames.

### Registration (`index.ts`, Req 1.7)

```ts
registerApp('abacus', {
  interpreter,                                  // frame, stroke, key, attempt-end, context inputs
  onAppEvent: rules.onAppEvent,
  transcriptChecker: { checker, targetFor },
  recap: recapGenerator,
  nonCameraPath: true,
});
```

No `checker` (frame) is registered: all frame judging happens through the Interpreter's events. No `features` are registered, because there is no recording to grade.

### Recap (`recap.ts`, Req 16)

`recapGenerator(recap: SessionRecap): RecapRequest` returns `{plainText}` and never `creativeStyle`. Text, using only the labels and totals:

- With learned Items: `You practised 12 + 13 and 3 + 4 today. Bones says well done! Next time, try: 8 + 9. You made 5 attempts and 2 slips, and slips are how we learn.`
- With none learned: `You gave the abacus a good try today. Next time, try: ... You made N attempts.`
- Labels are joined with commas in manifest order and cut to `RECAP_MAX_LABELS` by the Skeleton; the generator keeps the output under `MAX_RECAP_CHARS` by listing at most the first 6 labels per list followed by "and more". Plurals are chosen from the numbers (`1 attempt`, `2 attempts`). The coach name comes from `recap.coach`.

The Skeleton owns the panel, controls, live region and the plain-text rendering.

### Practice-test mode (Skeleton, Req 21)

A generic Skeleton feature. It lives in `skeleton/practice/`, is reachable only through `skeleton/index.ts` (types and pure functions), and names no App.

```
skeleton/practice/
  types.ts      # AttemptRecord, Verdict, PracticeTally, PracticeFile (types only, readonly)
  log.ts        # createPracticeLog(clock, cap): pure-ish recorder (state in a closure, time from the Clock)
  tally.ts      # tallyOf(records): PracticeTally (pure)
  csv.ts        # attemptsToCsv, parseAttemptsCsv (pure, RFC 4180)
  json.ts       # attemptsToJson, parseAttemptsJson (pure, versioned)
  gate.ts       # practiceEnabled(manifest, search): boolean (pure)
  panel.ts      # DOM: tally region, Download CSV / JSON, Clear log (doc and a Downloader are injected)
```

```ts
export type Verdict = 'correct' | 'mistake' | 'uncertain';
export interface AttemptRecord {
  readonly itemId: string;
  readonly verdict: Verdict;
  readonly mistakeCode: string;        // '' unless verdict is 'mistake'
  readonly trackingLossCount: number;  // Tracking_Loss declarations during the attempt
  readonly durationMs: number;         // result time minus attempt start, from the Clock
  readonly timestamp: number;          // Clock epoch ms at the result
}
export interface PracticeTally { readonly attempts: number; readonly correct: number; readonly mistake: number; readonly uncertain: number }
export interface PracticeFile { readonly version: 1; readonly appId: string; readonly records: readonly AttemptRecord[] }
```

- **Gate.** `practiceEnabled(manifest, search)` is true only when `manifest.practiceTest === true` and the query string has `test=1` exactly (parsed with `URLSearchParams`). When false, `panel.ts` is never created and no observer is attached, so there is no DOM, text or storage (Req 21.1, 21.2).
- **Observer.** The session controller calls a small `AttemptObserver` interface: `attemptStarted(itemId, t)`, `trackingLoss(t)`, `result(itemId, result, t)`. It is called **after** the Lesson_Engine has taken the Check_Result, in a `try/catch` that only logs a diagnostic. The observer receives values and returns nothing, so it cannot influence judging (Req 21.5). Attempt start is at an Item attempt start or a retry, or at the previous recorded result, whichever is later; the loss counter is zeroed at the start.
- **Recording.** `result` appends `{itemId, verdict: result.status, mistakeCode: result.status === 'mistake' ? result.mistake.code : '', trackingLossCount, durationMs: t - start, timestamp: clock.epoch()}`. At `MAX_PRACTICE_RECORDS` it stops adding and sets `full = true` (Req 21.10). All counts and times are integers.
- **Tally and panel.** `panel.ts` renders a small region with the heading "Practice test", the four labelled counts (`Attempts 12, Correct 7, Mistake 3, Uncertain 2`), and, when full, "Log full: download and clear". The region uses `role="status"` with `aria-live="polite"`, token colours, no flashing, and sits at the bottom of the stage under the coach bubble so it does not cover either panel. "Download CSV", "Download JSON" and "Clear log" are secondary buttons from the shared components.
- **Export.** CSV: header `itemId,verdict,mistakeCode,trackingLossCount,durationMs,timestamp`, fields quoted when they contain a comma, quote, CR or LF (quotes doubled), CRLF line endings, UTF-8 with no BOM. JSON: `{"version":1,"appId":"…","records":[…]}`. `parseAttemptsCsv` and `parseAttemptsJson` are strict: wrong header, wrong version, wrong field type, a non-integer count or an unknown verdict returns an error value, never a partial result.
- **Download.** `panel.ts` takes a `Downloader` `(filename, mime, text) => void`. The browser implementation builds a `Blob` and a temporary anchor (`bones-<appId>-practice-<epoch>.csv`). Tests use a recording fake. No network call, no `localStorage`, no `sessionStorage`, no IndexedDB (Req 21.7, 21.9).
- **Privacy.** The six fields are the whole record. Nothing about landmarks, audio, Transcript text, strokes or typed answers reaches the log, because the observer is given only the item id, the verdict and the mistake code.
- **Public API.** `skeleton/index.ts` exports the types, `tallyOf`, `attemptsToCsv`, `parseAttemptsCsv`, `attemptsToJson` and `parseAttemptsJson`, so the App's tests and Felina's analysis scripts can read the files. No DOM, Blob or storage handle is exported (Req 21.12).
- **Use for the README.** After a camera session with `?test=1`, Felina downloads the files. Accuracy numbers (for example correct / (correct + mistake) per Item, `uncertain` rate, mean `trackingLossCount`) are computed from them by hand or with a small script, and written into the README (needs human, task 18).

### Featured App and hero action (Skeleton, Req 22)

A generic Skeleton feature in `skeleton/shell/`, with no App name.

- **Manifest.** `featured?: boolean` on `LessonManifest`. The parser rejects a non-boolean with the field path; the printer prints it when present, in a fixed key position after `order`.
- **Registry.** `listApps` sorts with a first key `featured === true ? 0 : 1`, then `(order, id)`, then path (a total, input-order-independent sort). When more than one valid App is featured, only the first by `(order, id)` is the Featured_App; the registry result has `featuredId: string | null` and a `diagnostics` entry naming the other featured ids. A featured App that failed to parse is never `featuredId`.
- **Home model.** `HomeModel` gains `featured: { id, title, cameraless } | null`, taken from `featuredId`. It is `null` when there is none, so the home is unchanged then (Req 22.4).
- **Home view.** `renderHome` adds one primary button (`button(..., variant: 'primary')`) to the hero words block, after the notice: label `Start ${title}` (`Start` for a cameraless App is the same verb; the camera note goes in the accessible name: `Start ${title} with the camera`), `onClick: () => handlers.onSelectApp(id, !cameraless)`. The card grid stays, with the Featured_App card first. The card buttons are card actions, not primary buttons, so the home still has one primary button (Req 22.5). Tab order follows the DOM: top bar, hero button, cards.
- **No autostart.** Nothing is started until the click. The existing camera permission explanation still runs on the first start (Req 22.6).
- **Phantom Abacus** sets `featured: true` and `order: 1` in its manifest. Nothing else changes.

### Theme (`theme.css`, Req 17)

Overrides only `--accent-warm` (the primary button colour stays amber; the abacus keeps the Skeleton default, so no override is needed) and decoration: a faint bead-string pattern in the panel corner using only token colours and `currentColor`. It defines no colour, radius, font or shadow outside the tokens. The learner hand is the Skeleton's mint. The rod board (S1) uses `--bone` and `--glow-bone`. Moved beads are marked by position and a caption, not colour alone. Under `prefers-reduced-motion` all bobs, glows and fades are static (the Skeleton's `--motion-ok` token).

## Data Models

- **Item `target`** is a `JsonObject` as above. The Interpreter, `rules.ts` and the Checker each validate it with one shared `readTarget(item)` that returns `null` for any invalid shape (answer not an integer 0 to 999, `rods` not 1 to 3, `start` out of range), which leads to `uncertain`.
- **Board JSON** for S1 (the Skeleton's counter board, tasks.md 15): `{columns: [{upper: 0|1, lower: 0..4, value, label}, ...], inUse, selected: 0|1|2|null, highlight: 0|1|2|null}` with rod 0 first, where `value` is the rod's number and `label` its name ("Rod 0: ones"). Only the Rods in use are drawn as active; the others are shown dimmed with an "off" label when `inUse < 3`.
- **Live-region text** after each `bead-moved` (req 18.8) is built from the payload: `Rod 0, ones: 3. Rod 1, tens: 1. Total 13.` Only Rods in use are named.
- **Demo steps** are plain strings in the Item's `demo` list (S5) and the same strings are the captions.

## Correctness Properties

Each property is one fast-check test with `numRuns >= 100`, set once with `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup (req 20.1). Tests use in-memory frames and need no camera, microphone, network or AWS credential. Properties marked ✱ also use an independent reference, not only a round trip (correctness.md).

| # | Property | Generators (summary) | Requirements |
|---|---|---|---|
| A1 ✱ | **Bijection.** For all `n` in 0..999, `valueOf(stateOf(n)) = n`, and the 1000 states are pairwise different. The reference is a table built by enumerating every `(u, l)` per Rod (`u` in {0,1}, `l` in 0..4) and computing `5u + l`: the set of states reached equals the set of `stateOf` outputs and the table maps each to exactly one number. Also `stateOf(valueOf(s)) = s` for every state in the table. | `fc.integer(0, 999)`; all 1000 states for the exhaustive part | 2.2, 2.3, 20.2 |
| A2 | **Range.** For all Bead_States and all Bead_Moves (valid or not, including counts 0, negative and above 4), `applyMove` returns a state with `upper` in {0,1} and `lower` in 0..4 on every Rod, or a rejection that returns the state unchanged; it never throws. | arbitrary states, arbitrary moves (`fc.record`) | 2.1, 2.4, 2.5, 20.3 |
| A3 | **Set then remove restores.** For all states and moves where `applyMove(Set)` is accepted, the matching Remove (same Rod, bead, count) is accepted and restores the state; and Remove then Set likewise. Moves of the interpreter after `clampCount` also keep this. | states, moves | 2.4, 2.6, 20.4 |
| A4 | **Tracking loss never changes beads.** For any sequence of inputs made only of low-confidence frames, frames with a right-hand Hand_Flag (`held`, `overlap`, `duplicate-label`), frames without the right hand, and `reset` after loss, the Interpreter emits no event and `committed(state).beads` equals the start state. For sequences with a loss interval in the middle, the first event after the interval equals the first event of the same inputs fed to a fresh instance after a `resetGesture`. | frame streams from a generator of hand poses with random flags, confidence and gaps | 4.1, 4.2, 4.3, 20.5 |
| A5 | **Determinism.** Feeding the same input sequence (frames, strokes, keys, attempt ends, contexts) to two runs, one from a fresh instance, gives identical event sequences and identical `committed` values. No `Date` or random call is reachable (checked by a source scan). | mixed input sequences | 4.4, 4.5, 20.6 |
| A6 ✱ | **Rod order and mirroring.** `rodAtRawX` equals the independent reference table (`x` in [0,1/3) -> 0, [1/3,2/3) -> 1, [2/3,1] -> 2), rod 0 is at the image-left (the learner's anatomical right), and a frame stream gives the same events whatever a harness "preview mirrored" flag says (the flag is not an Interpreter input). A hand drawn at image-left yields Rod 0. | raw x in [0,1]; synthetic gestures at random zones | 3.4, 20.7 |
| A7 | **Value judging.** For all Bead_States and Items, `onAppEvent` of `attempt-end-input` is `correct` exactly when `valueOf(state) = answer`, and two different move histories that reach the same state give the same result. | states, answers | 7.5, 20.8 |
| A8 ✱ | **Technique table.** For every combination of finger, bead and direction, `techniqueOf` is `ok` for exactly the three authentic roles (thumb sets lower, index removes lower, index moves upper) and a `mistake` with the code and hint text of requirement 8 for every other combination; the reference is a hand-written table. Moves with no `finger` (touch or key) never give a technique mistake. | all 3 x 2 x 2 combinations plus `finger` absent | 8.1 to 8.4, 8.10, 20.9 |
| A9 ✱ | **Answers.** For every `n` in 0..999, `parseAnswer(String(n)) = n` and `parseAnswer(words(n)) = n` where `words(n)` is built by an independent test-only writer (and variants with "and", hyphens, capitals, trailing full stop). `parseAnswer` returns `null` for any string with a token outside the grammar, for numbers above 999 and for text of more than `MAX_ANSWER_WORDS` tokens. For the same text, `speech` and `typed` give equal Check_Results, whatever the timestamp. | integers; word variants; arbitrary unicode strings | 14.3 to 14.7, 20.10 |
| A10 | **Invisible mode.** For every input sequence delivered after a `context` with `support: invisible` (frames, strokes, keys, attempt ends), the Interpreter emits no event and the Bead_State is unchanged; no Check_Result `correct` can arise from the Interpreter in that mode. | arbitrary inputs | 6.4, 13.5, 14.1, 20.11 |
| A11 | **Manifest.** `lesson.json` parses with the Skeleton's Manifest_Parser; every Item id is in exactly one Level; every `answer` equals the result of its `kind` and `operands`; every Level 2 Problem is tagged `direct`, has every operand, start and answer in 0..99, and its operation never needs a five or ten complement (checked per digit); Level 1 has the ids in the order 1..9 then 0; Level 3 has at most 8 Items; `parse(print(m))` equals `m`. | the file itself, plus mutated copies that must fail | 1.5, 1.8, 10, 11, 12, 20.12 |
| A12 | **Recap.** For all Session_Recaps, the generator returns identical text for identical input, has no `creativeStyle`, stays within `MAX_RECAP_CHARS`, lists the learned and the practise labels (up to six each) in manifest order, and is kind when nothing was learned. | random recaps with 0 to 30 labels, unicode labels | 16.1 to 16.5, 20.13 |
| A13 | **Boundary.** A scan of `apps/abacus/**` finds no `@mediapipe`, `getUserMedia`, `mediaDevices`, `AudioContext`, `WebSocket`, `/server`, `Date`, `Math.random`, or deep `skeleton/<internal>` path; a scan of `/skeleton` finds no `abacus` or `soroban`. | file text scans, with synthetic bad files to prove the scan fires | 1.9, 1.10, 4.5, 19.1, 20.14 |
| A14 | **Constants are explained.** Every `export const` in `constants.ts` has a comment line directly above it. | file text | 9.4, 20.15 |
| A15 | **Touch.** For any sequence of strokes on any state, the resulting Bead_State obeys A2, a stroke that hits no bead emits no event, a tap on a raised lower bead `j` removes exactly `c - j + 1` beads and a tap on an away bead `j` sets exactly `j - c` beads, and no event carries a `finger`. Hit tests agree with `layout.beadAt` for the positions the layout draws. | strokes (taps, drags, random points), states | 5.2 to 5.6 |
| A16 | **Keys.** For any key sequence, `selected` stays in `0..rods-1`, the keys move only the selected Rod, no key moves a bead in invisible mode, `Enter` emits exactly one `attempt-end-input`, and `Backspace` restores the start state. | key sequences | 6.1 to 6.4 |
| A17 | **Finger decision.** For synthetic gestures with a chosen finger displacement vector: the finger chosen is the one with the largest peak when it is at least `FINGER_MOVE_MIN` and beats the second by `FINGER_DOMINANCE_MARGIN`; otherwise a single `ambiguous` rejection and no state change; one gesture never emits more than one event; direction and bead follow the table in the "Air gesture detection" section; a whole-hand translation (all landmarks shifted equally in raw space) with fixed finger shape emits nothing. | synthetic frame streams | 3.1 to 3.3, 3.5 to 3.7 |
| A18 | **When in doubt, `uncertain`.** For `move-rejected` with `out-of-range` or `ambiguous`, an invalid Item target, or an unparsable Answer, the result is `uncertain`, never `mistake` and never `correct`. | rejected events, malformed targets, text | 8.6, 8.7, 9.3 |
| A19 | **Closed result set.** Every Check_Result from `onAppEvent` and the Checker is one of the three statuses, a `mistake` has a code from the closed set of requirement 9.2 and non-empty `bodyPart`, `expected`, `actual` and `hint`. | all events and answers | 9.1, 9.2 |
| A20 | **Context.** After a `context` input, the beads equal the Item's `start`, the attempt's move count is 0, no gesture is open, and `rods-reset` is emitted for `start` and `retry`; a `support` context keeps the beads. | contexts with random targets | 2.7, 7.6 |
| A21 | **Practice-test mode never changes judging.** For random Check_Result sequences (with attempt starts, retries and Tracking_Loss events) run through the lesson glue, the Lesson_States, support changes, captions and Voice_Events are identical with the mode off, on, and on with a recorder that throws on every call. | sequences of `correct`/`mistake`/`uncertain`, starts, losses | 21.5, 21.11, 20.17 |
| A22 | **Recorded fields.** For random event sequences, each record has the item id and verdict of its Check_Result, `mistakeCode` equal to the Mistake_Event code for `mistake` and `''` otherwise, `trackingLossCount` equal to the number of losses since the attempt start, `durationMs` equal to result time minus start (start = latest of attempt start and previous result), and `timestamp` from the fake Clock. One record per result, in order. | event sequences, fake Clock | 21.3, 21.4 |
| A23 ✱ | **CSV round trip.** `parseAttemptsCsv(attemptsToCsv(r))` equals `r` for records whose item ids contain commas, quotes, CR, LF, spaces and non-Latin text, and for 0 records. The header row is the fixed column list. A hand-written RFC 4180 reader (test-only) reads the same rows from fixed examples. Malformed input (wrong header, wrong field count, non-integer count, unknown verdict) returns an error value, not a partial result. | random records, hostile strings, malformed files | 21.7, 21.8, 20.18 |
| A24 | **JSON round trip.** `parseAttemptsJson(attemptsToJson(appId, r))` equals the file with `version 1`, the app id and the records. A wrong version, missing field, wrong type or unknown verdict returns an error value. | random records, mutated files | 21.7, 21.8, 20.18 |
| A25 | **Tally.** `tallyOf(r)` has `attempts = r.length` and `correct + mistake + uncertain = attempts`, with each count equal to the number of records of that verdict; the panel text shows those four numbers. | random records | 21.6, 20.18 |
| A26 | **Gate.** `practiceEnabled` is true exactly for `practiceTest === true` and the query `test=1`, in all four flag-by-query combinations and for queries such as `test=0`, `test=`, `Test=1`, `x=test=1`. When false, no observer is attached, no panel is created, and no DOM text mentions it. | manifests × query strings | 21.1, 21.2 |
| A27 | **Capacity and privacy.** The log never holds more than `MAX_PRACTICE_RECORDS` records, never drops an earlier record, and shows "Log full: download and clear" once full. Records have exactly the six keys, and the CSV and JSON of a session in which planted learner text, transcript text, landmark numbers and stroke points passed through the lesson never contain them. No call to `localStorage`, `sessionStorage`, `indexedDB`, `fetch`, `XMLHttpRequest` or `WebSocket` exists in `skeleton/practice/` (source scan). | long sequences; planted strings; file scan | 21.9, 21.10 |
| A28 | **Featured order.** For random sets of manifests (with 0, 1 or several `featured`, and any input order), the registry lists the Featured_App first and the others by `(order, id)`; with several featured, the first by `(order, id)` is chosen and a diagnostic names the rest; with none, the order is unchanged from before; a featured App that failed to parse is never first or chosen. Shuffling the input never changes the output. | random manifest sets, shuffles | 22.2, 22.7, 20.19 |
| A29 | **Hero action.** When a Featured_App exists, the rendered home has exactly one primary button, in the hero, labelled `Start <title>` from the manifest, whose click calls `onSelectApp(id, !cameraless)` (and nothing is called before the click); the featured card is first in the grid; when none exists there is no hero action and no primary button. The hero action is before the first card in DOM order. | random titles, with and without a featured App, cameraless and not | 22.3, 22.4, 22.5, 22.6, 20.19 |
| A30 | **Manifest flags.** A manifest with `featured` or `practiceTest` non-boolean is rejected with the field path. `parse(print(m)) = m` for valid manifests with these fields. This App's `lesson.json` has `featured: true`, `order: 1` and `practiceTest: true`, and with this manifest in a set of other manifests the abacus card is first and the hero action starts it. | mutated and random manifests | 1.11, 21.1, 22.1, 22.8 |
| A31 | **Skeleton stays name-free.** The boundary scan (A13) also covers `skeleton/practice/` and the featured code: no `abacus`, `soroban`, App id or App-specific string. | file scan | 19.6, 22.9 |

The tests marked "needs human" in requirement 20.16 have no property: real finger-to-event accuracy, Air_Zone placement on cameras, the look at 320, 900 and 1280 px, and speech recognition in noise.

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Tracking loss, low confidence, Paused_State | No event, beads unchanged, gesture reset, no mistake; the Skeleton shows the paused card (no `--danger`) | 4.1, 4.2, 4.6 |
| Hand flagged (held, overlap, duplicate-label) | Frame ignored for gestures | 4.3 |
| Ambiguous finger or motion | `move-rejected {ambiguous}` -> `uncertain`; caption "I could not tell which finger moved" | 3.3, 8.7 |
| Move on an unused Rod | State unchanged, `wrong-rod` mistake with the Rod to use | 8.5 |
| Bead already at the limit | State unchanged, `uncertain` "That bead is already there" | 2.5, 8.6 |
| Technique mistake | `mistake` with finger hint; attempt ends; retry resets the Rods | 8.1 to 8.4 |
| Wrong value at attempt end | `mistake` `wrong-value`; retry | 7.5, 7.6 |
| Unparsable answer or over 999 | `uncertain` "I did not catch a number. Try again"; attempt does not count | 14.4 |
| Empty transcript | Dropped by the Skeleton before the Checker | skeleton-extensions 6.13 |
| Invalid Item `target` | `uncertain` plus a diagnostic naming the App; the Interpreter keeps its state | 9.3 |
| Interpreter throws | The Skeleton resets the gesture and logs a diagnostic, no event | skeleton-core 12.15 |
| Microphone denied, relay down | The typed keypad remains; captions only; judging unchanged | 14.2, 18.3 |
| Camera denied or lost | Touch and keyboard paths work; the Skeleton shows the non-camera path | 5, 6, 18.3 |
| Invisible mode and tracking loss | The lesson pauses as for any hands App; the learner can use the typed answer after resume or the non-camera path (limitation, decision 15 of requirements) | 14.2 |
| Practice recorder throws | Swallowed with a diagnostic; the lesson is unaffected | 21.5 |
| Practice log full | Stops adding, shows "Log full: download and clear" | 21.10 |
| Download blocked by the browser | The tally stays; the learner can retry; nothing else changes | 21.7 |
| Practice query on an App without `practiceTest` | Ignored, nothing shown | 21.1 |
| Featured App failed to load | No hero action; the App is listed in the failures panel | 22.7 |
| Several featured Apps | The first by `(order, id)` is used; a diagnostic names the others | 22.2 |
| Skeleton addition missing (S1 to S5) | The App's UI tasks block; no workaround drawing code | 19.3 |

Diagnostics use the Skeleton's existing `diagnostic(scope, name, message)`; the App does not log learner text.

## Testing Strategy

- **Vitest** for unit tests and **fast-check** for A1 to A20. Pure modules (`soroban`, `layout`, `technique`, `airGesture`, `interpreter`, `rules`, `checker`, `recap`) run in Node with synthetic `LandmarkFrame` and `NormalisedFrame` objects built by a test helper (`handFrame({tips, wristRaw, flags, confidence})`), strokes built with the Skeleton's exported stroke types, and key inputs as strings. No test needs a camera, microphone, network or AWS credential.
- **Independent references** (correctness.md): the bead/number table (A1), the zone table (A6), the technique table (A8), a test-only English number writer (A9), and an arithmetic evaluator for the manifest (A11). None of them reuses the production code under test.
- **Frame generators** make a hand pose with a controllable fingertip displacement per finger and a controllable raw wrist position, so a "thumb push up in zone 1" gesture can be built, and a "whole hand moves, fingers still" gesture can be built, which is the main false-positive test.
- **Skeleton contract tests** use the Skeleton's registry in a test: `registerApp('abacus', ...)` succeeds, the Interpreter registers with its four event types and no duplicates, and `onAppEvent` accepts only declared types. If the Skeleton S4 context input is not in the Skeleton yet, the contract test is skipped with a visible `todo` that names S4.
- **Style tests** (cheap and static): `theme.css` contains no colour literal, radius, font family or shadow outside `var(--bones-*)`; `lesson.json` text for `description` contains the practice-companion note; `audience` is 1 to 80 characters.
- **Manual release checks (needs human)**: run a camera session with `?test=1` and download both files, open the CSV in a spreadsheet, check the numbers against what happened; check the hero action and first card on a phone, tablet and laptop; air moves with a real camera and real fingers (finger decision, Rod zones, beam height, count per push) at two distances; left and right preview mirroring; touch on a real phone at 320 px and 360 px; keyboard-only walkthrough of a whole Level; invisible mode with voice and typed answers; screen-reader read-out of the live region; `prefers-reduced-motion`; visual check at 320, 900 and 1280 px; a person who teaches soroban reviews the technique hints and the five-complement demo wording. Thresholds in the constants table are expected to change after these.
- **Skeleton tests for the two generic features** live in `skeleton/practice/` and `skeleton/shell/`, use fixture manifests with made-up ids (never an App), a fake Clock, a recording fake `Downloader` and a DOM-less or jsdom-free view model where the existing home tests already do so. A21 runs the existing lesson glue with and without the observer. A23 and A24 use fixed independent examples besides the round trip.
- **Not tested here**: the Skeleton's own rod board, prompt tokens, zone guide and demo player, which have their own tests in the Skeleton when added.
- Scripts follow tech.md: `npm test` runs the App's tests with the rest; `npm run stats` counts the App's lines against `/skeleton`.

## Decisions made without the user

1. **Five Skeleton additions, not three.** Requirement 19.2 names three. Writing the design shows two more generic needs (the lesson context input S4 and Items without a recording S5), and two details (S1 exports its layout, S3 draws one beam line). Requirements.md stays as approved. These are recorded as findings and block the UI tasks until approved. The fallbacks are listed with S4 and S5.
2. **The Interpreter learns the Item through a `context` input.** The Skeleton's Interpreter never sees the Item today, so it cannot know the start value, the Rods in use or the support level. A single generic `context` input is the simplest way, and it also lets the Interpreter ignore hands in invisible mode.
3. **The Skeleton draws from `committed(state)`.** The rod board and prompt token read `board` and `prompt` from the Interpreter's committed JSON. This keeps the drawing generic and keeps the Bead_State in one place.
4. **Finger from the wrist-relative frame, Rod/bead/direction from raw image coordinates.** Matches the brief. A whole-hand move therefore never reads as a finger move.
5. **"Other" fingers are one candidate.** Middle, ring and pinky are grouped as `other`, because the technique cares only about thumb and index. The moving one of them is used for the displacement.
6. **The Interpreter does not know the verdict.** A technique mistake ends the attempt through the Lesson_Engine, and the next `context` (`retry`) resets the Rods. This avoids a feedback path from judging into the Interpreter.
7. **Upper vs lower bead comes from a horizontal beam line in the image.** In mid-air the same index finger can pull a lower bead down or push the upper bead down, so only height tells them apart. The middle of the image is the simplest line that needs no calibration (needs human to tune).
8. **A square board in width units.** Touch strokes are in width units, so a square board lets one number space serve both x and y.
9. **Level 1 `digit-0` starts at 7.** "Show 0 on an empty rod" would be nothing to do. Starting at 7 makes "clear the rod" a real move. This is a small amendment to the brief's "show digits 0 to 9".
10. **Level sizes are fixed.** Level 1 has 10 Items, Level 2 has 12 (6 add, 6 subtract) and Level 3 has 6. These fit "one five-complement lesson" and keep a session under about 15 minutes. They can change without code changes.
11. **Number parsing is strict.** Digits or a small English grammar up to 999, nothing fuzzy. Anything else is `uncertain`. This is the simplest rule that never turns a mis-heard word into a mistake.
12. **A shared `readTarget` validator.** Every judging module reads the Item `target` through one function that returns `null` when invalid, so a malformed manifest gives `uncertain` and a diagnostic, never a verdict.
13. **Recap lists at most six labels per list.** This keeps the plain text well under `MAX_RECAP_CHARS` with no need to cut mid-word.
14. **Hold-still ends an attempt only after a move.** This stops a learner who has not started from "submitting" the start value by accident.
15. **No frame Checker and no `features`.** There is no recording to grade, so the Skeleton's gradeability helpers are not used. The occlusion handling is the Interpreter's flagged-frame rule plus the Skeleton's withholding.
16. **Starting values are guesses.** Every air constant needs a real-camera check. They are named, commented and kept in one file so tuning does not touch logic.
17. **No AWS resource, credential or deployment is part of this design.** The voice path uses the existing relay of skeleton-extensions.
18. **Practice-test mode and the featured card are built in the Skeleton, not the App.** Both are useful to every App, and the brief allows a generic version. The App only sets two manifest flags. This keeps `/skeleton` free of App names.
19. **The practice observer runs after the Lesson_Engine and returns nothing.** This is the simplest way to guarantee it cannot change judging, and it makes A21 easy to state.
20. **Both flag and query are needed.** `practiceTest` in the manifest says the App allows it, `?test=1` says this visit wants it. This costs one extra manifest line and removes any chance of an ordinary visitor seeing the tool.
21. **Records are kept in memory and exported by hand.** No browser storage, no network. The risk is losing data on reload, which the tally and download controls make easy to avoid.
22. **The hero action is the only primary button on the home.** The card buttons keep their existing style, so the home still follows "one primary button per screen" of theme.md.
23. **Featured wins over `order`.** A `featured` flag overrides `order`, and the abacus also sets `order: 1`, so it stays first if the flag is ever removed.
