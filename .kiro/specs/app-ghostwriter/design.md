# Design Document

## Overview

Ghost Writer is a small App on top of the Skeleton. It adds no tracking, drawing, voice, beat or lesson logic of its own. It supplies:

- `lesson.json`: nine Items (English letters, Tamil letters, words), three Levels, three support levels, the Templates, and the flag `practiceTest`.
- `templates.ts`: the pure matching helpers (resample, shape distance, direction test, Template_Match).
- `checker.ts`: the stroke Checker. It judges one Cell (one written Glyph) against its Template and names the mistake.
- `say.ts`: the transcript Checker for the Say_Step (word match).
- `target.ts`: reads and validates an Item's data (`readCells`, `readSay`) for both Checkers.
- `hints.ts`: the one table of hint lines.
- `recap.ts`: the recap generator (the deterministic Chant, plus the request for a Bedrock rhyme and a beat).
- `constants.ts`, `theme.css`, `index.ts`, `tests/`.

There is no Interpreter. The writing is judged by a stroke Checker and the say-back by a transcript Checker, both stateless. The state that a word needs (which Glyph the child is on) belongs to a new generic Skeleton feature, "ordered steps" (G1 below). That keeps the App pure and lets every future App with a multi-part Item reuse it.

Design goals, in priority order:

1. **Judging is deterministic, pure code.** The same strokes give the same verdict. The language model only phrases a Mistake_Event. Shape, stroke order, stroke count and word match are decided in `templates.ts`, `checker.ts` and `say.ts` (correctness.md).
2. **When in doubt, `uncertain`.** A shaky line, a dot, a half-clear shape and any spoken mismatch are `uncertain`. A `mistake` needs a clear, measured difference.
3. **Tracking loss and unclear input never count.** The Skeleton drops a stroke that tracking loss interrupts. An attempt with nothing to judge calls no Checker.
4. **One Check_Result per Item attempt.** A correct Glyph that is not the last step advances without a Check_Result. The attempt commits at its end (Requirement 8.7).
5. **Lean boundary.** The App draws nothing and reads no device. The guide, the step progress, the beat and the read-aloud come from generic Skeleton additions. Where this design finds the Skeleton lacks something, it lists it as a finding instead of working around it.
6. **Child-safe tone.** Hints are fixed, playful and never blaming. A banned-word test enforces it.

Steering followed: correctness.md (three statuses, `uncertain` when in doubt, named constants with rationale, an independent reference table), accessibility.md (touch and keyboard paths, captions, colour never alone, reduced motion), theme.md (shared tokens, bone-white, one mint learner accent, friendly-spooky, theme.md wins over any style skill), skeleton-boundary.md, structure.md, tech.md (strict TypeScript, no `any`, Vitest and fast-check, no secrets in the client). sign-accuracy.md does not apply (no ASL), but the same honesty rule is used for Templates (Requirements 3.8 and 17).

## Architecture

### Module layout

```
/apps/ghostwriter
  lesson.json     # manifest: Items, Levels, steps, Templates, Say_Targets (Req 1, 3)
  constants.ts    # every threshold, with rationale comment (Req 4.9, 18.17)
  templates.ts    # resample, shapeDistance, directionClass, matchCell (pure, Req 4)
  target.ts       # readCells(item), readSay(item): validated data, or null (Req 3)
  checker.ts      # stroke Checker + targetFor (Req 4, 5, 9)
  say.ts          # transcript Checker + targetFor (Req 8)
  hints.ts        # hint table, banned-word list, greeting (Req 9)
  recap.ts        # RecapGenerator, Chant templates, CHANT_VOCABULARY (Req 10)
  theme.css       # accent and decoration only (Req 12)
  index.ts        # registerApp("ghostwriter", ...)
  tests/          # Vitest + fast-check (Req 18)
```

Dependency direction: `index.ts` imports `checker`, `say`, `recap`, `lesson.json`. `checker` imports `templates`, `target`, `hints`. `say` imports `target`. `recap` imports `constants`. `templates` imports only `constants` and types from `skeleton/index.ts`. Nothing imports a Skeleton internal path.

### Runtime data flow

```
Touch_Canvas / Air_Pen strokes -> Skeleton attempt buffer (Clear, Undo, Done) -----\
                                                                                   v
Lesson_Engine start / retry -> Ordered-step state (G1): step i of n, slot of step i
                                                                                   |
 stroke step:  Done -> normaliseStrokes -> strokeChecker.check(attempt, targetFor(item, ctx))
 say step:     Push_To_Talk / typed Transcript -> transcriptChecker.check(transcript, targetFor(item, ctx))
                                                                                   |
   correct and not last step -> advance step, no Check_Result, "Letter 2 of 4" + live-region text
   uncertain                 -> stay on the step, no Check_Result, caption asks to try again
   mistake                   -> Check_Result to Lesson_Engine, step resets to 0, "Try again"
   correct and last step     -> Check_Result `correct` to Lesson_Engine
                                                                                   |
                       Lesson_Engine -> Voice_Coach (phrases a Mistake_Event only), Practice observer
End of lesson -> Session_Recap -> recap generator -> {plainText, creativeStyle: 'rhyme', beatBpm}
   -> Skeleton shows plain Chant, asks the Relay for a rhyme, reads it aloud over the beat (G3)
```

The Skeleton's gate sits in front of every arrow: in Paused_State or Calibrating, nothing is delivered. The air pen discards an open stroke when the gate leaves Active (`airPenController`, `initialActive`), so a loss never turns into a half stroke.

### Skeleton additions (design findings)

Requirement 16.2 lists four generic additions. Reading the Skeleton's current code (`session/controller.ts`, `slots/router.ts`, `strokes/*`, `types/judging.ts`) shows what each needs. requirements.md is approved and is not changed here. These are findings for approval. Until they exist the App's UI tasks block (Requirement 16.2).

| # | Addition | Why | Shape (generic, no app names) |
|---|---|---|---|
| G1 | **Ordered steps** (Req 16.2.4, and Req 5 and 8) | A word is several Glyph steps then a say-back. The stroke Checker is stateless and `targetFor(item)` knows no step, the Interpreter does not hear Clear or item changes, and a Checker `correct` always commits. | An Item may list `steps: [{slot: 'stroke' \| 'transcript', label, prompt?, language?, guide?}]`. The session controller keeps `step` (0-based) for the current attempt. It resets to 0 at item start, retry and after a committed `mistake`. Only the step's slot input is judged; the other is ignored with a short notice ("Let's write first!"). The Checker is called as `targetFor(item, {step, steps, slot, sessionMistakes})`, an optional second argument, so existing Apps are unchanged. A `correct` on a non-last step advances and is not sent to the Lesson_Engine; `uncertain` stays on the step and goes through the existing result path (the engine ignores it, the observer records it); `mistake` and a last-step `correct` commit. The shell shows "Step n of m: <label>" as text and in the live region, speaks and captions `prompt` on entering a step, and pre-selects `language` in the talk control (the learner may still change it). |
| G2 | **Stroke guide** (Req 16.2.1) | Show the Template as a guide with numbered start points and arrows, a dotted outline, or nothing, and play it as a captioned demonstration. | Reads `steps[i].guide = {strokes: [{points: [[x, y], ...], says?: string}]}` (coordinates 0 to 1, longer side 1). A manifest field `guideModes: {<supportLevel>: 'full' \| 'dotted' \| 'none'}` maps support levels to display modes. A "Show me again" control plays the strokes in order with their `says` captions. Under reduced motion it shows the strokes as a static numbered sequence. It draws on the Touch_Canvas and over the air-pen view. |
| G3 | **Beat player and read recap aloud** (Req 16.2.2, 16.2.3) | Chant over a beat with no App audio code. | `RecapRequest` gains an optional `beatBpm`. When the recap is shown with a `beatBpm`, a "Chant with the ghost" control starts a fixed low-volume pulse and off-beat tick with Web Audio at that tempo, a visual row of beat markers, a stop control, and a fade-in. The Voice_Coach speaks the Recap_Text through a generic recap-speech event (the relay speaks the given text, cut to `MAX_RECAP_CHARS`). Both start only on the learner's action. Text and the visual beat remain when audio or the relay is unavailable. |
| G4 | **Step progress display** (Req 16.2.4) | "Letter 2 of 4" as text, not colour alone. | Part of G1: the step label, the count, and the live-region text. |

G1 is the one that changes the Skeleton's core flow. Its effects on existing parts, to be covered by Skeleton tests:

- Items without `steps` behave exactly as today (back-compat property P22).
- The Lesson_Engine and the Recap see only committed results. The Practice observer sees every result except a `correct` on a non-last step, so an attempt ends in one `correct` or `mistake` row, with an `uncertain` row for each unclear try (Requirement 15.3 and 8.7). `attemptStarted` fires at item start and retry as now.
- `sessionMistakes` is the sum of `mistakes` over `LessonState.items` before the attempt, read-only. It lets a Checker choose the greeting line for the first mistake of a session without holding state (Requirement 9.5). It never changes a verdict.
- Clear and Undo-last-stroke stay available, because the App registers a stroke Checker and no Interpreter (`strokeControls`).

If G1 is refused, the fallback is one Item per Cell and one for the say-back (`amma-1`, `amma-2`, ..., `amma-say`). This breaks Requirement 8.7 (several Check_Results per word), breaks the recap's "words" (it would list Glyphs) and lets the engine reorder the pieces. It is not recommended.

## Components and Interfaces

### Manifest (`lesson.json`)

```jsonc
{
  "id": "ghostwriter",
  "title": "Ghost Writer",
  "description": "Write letters and words with your finger or in the air, and say them back to a friendly ghost. A practice companion, not a replacement for a teacher.",
  "icon": "pencil",
  "audience": "Children aged 4 to 8, English and Tamil",     // 41 chars, limit 80
  "order": 3,
  "practiceTest": true,
  "coach": "ghost",
  "landmarkers": ["hands"], "normalisation": "hand", "requiredHands": ["right"],
  "inputs": ["touch", "air", "voice"], "penHand": "right",
  "speechLanguages": ["en-IN", "ta-IN"],
  "supportLevels": ["traced", "dotted", "free"],
  "guideModes": { "traced": "full", "dotted": "dotted", "free": "none" },
  "levels": [
    { "id": "english-letters", "items": ["a", "b", "c"] },
    { "id": "tamil-letters",   "items": ["ta-a", "ta-aa"] },
    { "id": "words",           "items": ["amma", "ta-amma", "appa", "ta-appa"] }
  ],
  "items": [
    {
      "id": "amma", "label": "amma", "pass": { "consecutiveCorrect": 2 },
      "prompt": "Let's write amma, one letter at a time!",
      "target": { "language": "en", "word": "amma", "glyphs": ["a", "m", "m", "a"],
                  "say": { "language": "en-IN", "forms": ["amma"] },
                  "templateSource": "Authored for this App; order follows a common school convention; review: pending" },
      "steps": [
        { "slot": "stroke", "label": "a", "prompt": "First letter: a",
          "guide": { "strokes": [ { "points": [[0.7,0.3],[0.4,0.2],[0.2,0.5],[0.4,0.8],[0.7,0.7]], "says": "Start at the top right and curve round to the left" } ] } },
        { "slot": "stroke", "label": "m", "guide": { "strokes": [ ... ] } },
        { "slot": "stroke", "label": "m", "guide": { "strokes": [ ... ] } },
        { "slot": "stroke", "label": "a", "guide": { "strokes": [ ... ] } },
        { "slot": "transcript", "label": "Say amma", "language": "en-IN", "prompt": "That says amma! Can you say amma?" }
      ]
    }
  ]
}
```

- A letter Item has one `stroke` step and one `transcript` step. A word Item has one `stroke` step per Glyph, then one `transcript` step. `label` of a step is the Glyph (shown as "Letter 2 of 4: m").
- Templates live in `steps[i].guide.strokes`. This is the single copy that the guide draws and the Checker judges, so the picture and the judgement cannot differ. Requirement 1.6 says the Item's `target` holds the Cells and Templates. The Template data is part of the Item (its `steps`), and `target` holds the language, the Glyph list and the Say_Target. A consistency test checks that `target.glyphs` equals the `label`s of the stroke steps, and that the same Glyph has the same Template in every Item (Decision 3).
- `target.say.forms` are the accepted spoken or typed forms. Letters use the example word: `a` says "apple", `b` "ball", `c` "cat", `ta-a` "அணில்", `ta-aa` "ஆடு". Words say themselves: `amma`, `appa`, `அம்மா`, `அப்பா`.
- Another accepted Template for the same Glyph goes in `steps[i].alternatives` (an array of `guide.strokes` lists). The guide shows the first; the match accepts any.
- `description` and `audience` are shown exactly as written. `requiresCitation` is not set.
- Level 3 order interleaves English and Tamil on purpose (`amma`, `ta-amma`, `appa`, `ta-appa`).
- Tamil Glyph units: `அம்மா` is `அ`, `ம்`, `மா`; `அப்பா` is `அ`, `ப்`, `பா`. A Tamil teacher confirms these splits and the stroke orders (needs human).

### Named constants (`constants.ts`)

All values are starting values and tuning points, to be tuned on real children's writing (needs human). Each has a comment with the rationale below (Req 4.9, 18.17). Distances are in the normalised space of `normaliseStrokes` (the whole attempt's longer bounding-box side is 1).

| Constant | Start value | Rationale |
|---|---|---|
| `RESAMPLE_POINTS` | 32 | Enough points to follow a letter's curves (a loop or a bump needs 6 to 10), few enough to be cheap and to smooth finger jitter. A common choice for template matching. |
| `MATCH_MAX_DISTANCE` | 0.10 | Mean point distance up to which a stroke counts as the Template stroke. A finger line is about 10 mm wide on a letter about 100 mm tall, so 0.10 is one line width: a child who follows the guide stays inside it, a shaky 5-year-old mostly does. First guess. |
| `MISMATCH_MIN_DISTANCE` | 0.22 | Mean distance from which a stroke is clearly a different shape. About twice `MATCH_MAX_DISTANCE`, so the `uncertain` band (0.10 to 0.22) is wide, as correctness.md asks. Different letters such as `A` and `C` differ by 0.25 or more on the authored Templates. First guess. |
| `TEMPLATE_MIN_POINTS` | 2 | A straight stroke needs two points. A manifest test rejects fewer. |
| `MAX_TEMPLATE_STROKES` | 4 | The most strokes an authored Glyph has (`அ` and `ஆ` need 3 to 4). Order matching tries every permutation, so 4 (24 cases) bounds the work. A manifest test rejects more. |
| `STROKE_MIN_LENGTH` | `MIN_STROKE_EXTENT` (0.03) | A normalised stroke whose path is shorter than this is a tap, not a shape. Reuses the Skeleton constant so tap and stroke agree. |
| `ATTEMPT_MAX_STROKES` | 8 | More strokes than this in one Glyph is scribbling. The attempt is `uncertain` without matching. Twice the largest Template, which covers every honest retry within a Cell. |
| `BEAT_BPM` | 90 | A relaxed, steady count for a nursery-rhyme chant a child can follow, about a walking pace. Passed to the Skeleton as `beatBpm`. |
| `MAX_CHANT_LABELS` | 6 | Six words keep the Chant under `MAX_RECAP_CHARS` (400) with the fixed lines and keep it short for a 4 to 8 year old. |
| `CHANT_VOCABULARY` | the words of the fixed lines (list in `constants.ts`) | Only these words, plus the session's labels, can appear in the Chant (Requirement 10.3). |

Reused from the Skeleton: `MIN_STROKE_EXTENT`, `MAX_RECAP_CHARS`, `RECAP_MAX_LABELS`, `RECAP_LABEL_MAX_CHARS`, `MAX_TRANSCRIPT_CHARS`, `MAX_PRACTICE_RECORDS`, `PRACTICE_QUERY`.

### Template matching (`templates.ts`, Req 4)

```ts
export type Point = readonly [number, number];
export interface TemplateStroke { readonly points: readonly Point[]; readonly says?: string }
export type Template = readonly TemplateStroke[];

export function resample(points: readonly Point[], n: number): readonly Point[];   // even by arc length; a 1-point or zero-length stroke gives n copies
export function shapeDistance(a: readonly Point[], b: readonly Point[]): number;    // mean point distance of two resampled paths
export type DirectionClass = 'symmetric' | 'directional' | 'weak';
export function directionClass(stroke: readonly Point[]): DirectionClass;
export type MatchOutcome =
  | { readonly status: 'correct' }
  | { readonly status: 'uncertain'; readonly reason: 'empty' | 'too-small' | 'too-many' | 'unclear' | 'direction-unclear' }
  | { readonly status: 'mistake'; readonly code: 'stroke-order' | 'stroke-count' | 'shape'; readonly stroke?: number; readonly detail: 'reversed' | 'swapped' | 'extra' | 'missing' | 'other' };
export function matchCell(drawn: NormalisedStrokes, templates: readonly Template[]): MatchOutcome;
```

The Template is normalised once with the same function as the drawing: the Template points get `t = index` and go through the Skeleton's exported `normaliseStrokes`, so a Template and an attempt are in the same space (the whole Glyph's longer side is 1, the aspect ratio kept). This is why the match ignores where, and how large, the child wrote.

`directionClass(stroke)`: `d = shapeDistance(stroke, reverse(stroke))`. `symmetric` when `d <= MATCH_MAX_DISTANCE` (a loop, a flat tick, a dot: direction is not judged), `directional` when `d >= MISMATCH_MIN_DISTANCE`, `weak` between. A manifest test rejects a Template with a `weak` stroke, so in a shipped Template every stroke is either symmetric or directional and the band cannot arise from authored data.

`matchCell` for one Template `T` (m strokes) and a drawn attempt `D` (n strokes), then the best over all alternatives:

1. `n = 0`: `uncertain` (`empty`). Every drawn stroke shorter than `STROKE_MIN_LENGTH`: `uncertain` (`too-small`). `n > ATTEMPT_MAX_STROKES`: `uncertain` (`too-many`).
2. Resample every stroke to `RESAMPLE_POINTS` points. For drawn `i` and Template `j`: `fwd(i, j)` and `rev(i, j)` (against the reversed Template stroke). `shape(i, j) = min(fwd, rev)`.
3. **Same count (`n = m`).**
   1. Let `id` be the identity assignment. Its cost is `max_i shape(i, i)`.
   2. If `cost(id) >= MISMATCH_MIN_DISTANCE`, look at the best permutation `π*` (minimal cost, ties broken by the first in lexicographic order, so identity wins ties). If `cost(π*) >= MISMATCH_MIN_DISTANCE`: `mistake` `shape`. If `cost(π*) <= MATCH_MAX_DISTANCE`: `mistake` `stroke-order` (`swapped`). Otherwise `uncertain` (`unclear`).
   3. If `MATCH_MAX_DISTANCE < cost(id) < MISMATCH_MIN_DISTANCE`: `uncertain` (`unclear`), unless `π*` has cost `<= MATCH_MAX_DISTANCE`, which is `mistake` `stroke-order` (`swapped`). (The strokes fit the Template when taken in another order, so it is order, not shape.)
   4. If `cost(id) <= MATCH_MAX_DISTANCE`: check directions on `directional` Template strokes. For each such stroke `i`, `fwd(i, i)`: `<= MATCH_MAX_DISTANCE` is fine; `>= MISMATCH_MIN_DISTANCE` (and `rev <= MATCH_MAX_DISTANCE`, true by the cost) is reversed; in between is `uncertain` (`direction-unclear`). Any reversed stroke: `mistake` `stroke-order` (`reversed`, with that stroke's index, the lowest one). None reversed and none unclear: `correct`.
4. **Different count (`n != m`).** If every drawn stroke has `shape(i, j) <= MATCH_MAX_DISTANCE` for some Template stroke `j` (Requirement 4.3.4): `mistake` `stroke-count` (`extra` when `n > m`, `missing` when `n < m`). Else compute the joined distance: concatenate the drawn strokes in order and the Template strokes in order, resample both to `RESAMPLE_POINTS`, and take `shapeDistance`. `>= MISMATCH_MIN_DISTANCE`: `mistake` `shape`. Otherwise `uncertain` (`unclear`). A child who lifts the finger inside one stroke gives a joined distance in the match band, which is `uncertain`, not a mistake.
5. **Alternatives.** Evaluate every Template. Any `correct` makes the result `correct`. Otherwise the result is the first non-`correct` outcome in this fixed order: `mistake stroke-order`, `mistake stroke-count`, `mistake shape`, `uncertain`, taken over the alternatives (the priority of Requirement 4.7), and for equal priority the earliest alternative. This makes the result independent of the order the code evaluates them.

Only the forward-versus-reverse test in step 3.4 tells direction. The `uncertain` outcomes are what keeps a shaky stroke from being called a mistake (requirement 4.9).

`matchCell` reads no clock, random source, network or Lesson_State. It uses only `Math.sqrt`, `Math.abs`, array operations and the constants.

### Stroke Checker (`checker.ts`, Req 4, 5, 9)

```ts
export interface WriteTarget {
  readonly glyph: string;
  readonly templates: readonly Template[];   // normalised; the primary first, then the alternatives
  readonly says: readonly string[];          // the primary Template's stroke captions, by stroke index
  readonly firstMistake: boolean;            // no mistakes yet in this session
}
export const strokeChecker: Checker<WriteTarget, 'stroke'>;
export function targetFor(item: Item, ctx: StepContext): WriteTarget | null;
```

- `targetFor` reads `item.steps[ctx.step]`, validates it (`target.ts`, one shared reader) and sets `firstMistake = ctx.sessionMistakes === 0`. A step that is missing, not a `stroke` step, or has an invalid Template gives `null`; the Checker then returns `uncertain` and a diagnostic names the App. The Checker never throws.
- `check(strokes, target)` calls `matchCell` and maps the outcome:
  - `correct` -> `{status: 'correct'}`.
  - `uncertain` -> `{status: 'uncertain'}`. The caption comes from the Skeleton's generic `uncertain` text plus the Ghost's step prompt ("Let's try that letter again"). No `unseen` list is set, because nothing about a body part was unseen.
  - `mistake` -> a Mistake_Event:

| code | `bodyPart` | `expected` | `actual` | hint (see `hints.ts`) |
|---|---|---|---|---|
| `stroke-order` (`reversed`) | the Glyph | `stroke N: <says of stroke N>` | `stroke N went the other way` | the order hint with the stroke's `says` |
| `stroke-order` (`swapped`) | the Glyph | `the strokes in the order shown` | `the strokes in a different order` | the order hint with the first stroke's `says` |
| `stroke-count` (`extra`) | the Glyph | `M strokes` | `N strokes` | the count hint, "one stroke fewer" wording |
| `stroke-count` (`missing`) | the Glyph | `M strokes` | `N strokes` | the count hint, "one more stroke" wording |
| `shape` | the Glyph | `the shape of <glyph>` | `a different shape` | the shape hint |

`bodyPart` is the Glyph label ("A", "அ", "m"), which the Skeleton shows as the outlined, labelled part of the writing (Requirement 4.8, 13.4). All text is fixed and built from the table and the Template's own `says`. No learner text, stroke number outside 1 to 4 or free text is put in.

### Say Checker (`say.ts`, Req 8)

```ts
export interface SayTarget { readonly forms: readonly string[]; readonly language: SpeechLanguage }
export const sayChecker: Checker<SayTarget, 'transcript'>;
export function targetFor(item: Item, ctx: StepContext): SayTarget | null;
export function foldSay(text: string): string;
```

`foldSay`: NFC (the Skeleton already did it; repeated, idempotent), `toLowerCase()` (no effect on Tamil), remove everything that is not a letter, mark or number (`/[^\p{L}\p{M}\p{N}\s]/gu`), collapse whitespace, trim.

`check`: fold the Transcript text and each accepted form. Equal to a form: `correct`. Anything else: `uncertain`. It never returns `mistake` (Requirement 8.4). The result depends only on the text and the target, never on `source`, `language` or `timestamp` (property P11), so `speech` and `typed` are the same. An invalid target gives `uncertain` and a diagnostic.

Why `uncertain` for a mismatch: automatic speech recognition on young children, and Tamil, makes a "different word" weak evidence. The Ghost's caption shows "I heard: <text>" for the learner (a Skeleton caption of the Transcript, output only, never stored; Requirement 8.5), and invites another try. The Transcript of a different language is simply a mismatch.

### Hints (`hints.ts`, Req 9)

One table keyed by code, with a `{glyph}` slot and a `{says}` slot, plus one greeting variant used when `firstMistake` is true. Starting texts (English; the Ghost's wording is fixed and checked by tests):

| code | normal line | first-mistake line |
|---|---|---|
| `stroke-order` | `Boo! Your {glyph} looks sleepy. Let's wake it up: {says}.` | `Hello, it's me, your friendly ghost! Let's look at {glyph} together: {says}.` |
| `stroke-count` (extra) | `Boo! Your {glyph} has a spare stroke. Try it with one stroke fewer!` | `Hello, it's me, your friendly ghost! Let's try {glyph} again with one stroke fewer.` |
| `stroke-count` (missing) | `Boo! Your {glyph} needs one more stroke. Let's add it!` | `Hello, it's me, your friendly ghost! Let's add one more stroke to {glyph}.` |
| `shape` | `Boo! Your {glyph} is playing hide and seek. Follow the dots and let's find it!` | `Hello, it's me, your friendly ghost! Let's trace {glyph} slowly together.` |

`BANNED_WORDS = ['wrong', 'bad', 'stupid', 'slow', 'fail', 'dumb', 'ugly']` is exported for tests. "slowly" in the first-mistake `shape` line would fail a substring test, so the test matches whole words (`\bslow\b`), as written in Requirement 9.3.

### Registration (`index.ts`, Req 1.8)

```ts
registerApp('ghostwriter', {
  strokeChecker: { checker: strokeChecker, targetFor },
  transcriptChecker: { checker: sayChecker, targetFor: sayTargetFor },
  recap: recapGenerator,
  nonCameraPath: true,
});
```

No `interpreter`, no frame `checker`, no `features`, no `onAppEvent`. With G1, `targetFor` receives the second argument. Requirement 1.8 mentions `onAppEvent` and the Interpreter; this design needs neither, because the Skeleton's step state carries the cell index. This is a Decision (Decision 2).

### Recap (`recap.ts`, Req 10)

`recapGenerator(recap: SessionRecap): RecapRequest` returns `{plainText, creativeStyle: 'rhyme', beatBpm: BEAT_BPM}`.

- **Words used.** `words = learned` when it is not empty, otherwise `practise`. Both are item labels (letters and words the child wrote today). Keep at most `MAX_CHANT_LABELS`, first ones, manifest order.
- **Chant shape** (rhyme made from fixed couplets, each with one `{w}` slot):

```
Ghost, ghost, boo-boo-boo,
we wrote some words, me and you!          <- opening, fixed
I wrote {w}, it's true!                   <- one line per word, in order
Hooray, hooray, we're through!            <- closing, fixed
```

  Each per-word line cycles through a short fixed list of rhyme templates by index (`i % LINES`), so the output has no randomness. With no learned words but some to practise: `We tried {w}, let's try again, and then we'll be better, ghost friends!` style lines, the practise form. With no labels at all: a fixed greeting ("Hello from your friendly ghost! Come back and write with me soon!").
- **Length.** Lines are added while the text stays at most `MAX_RECAP_CHARS`. If one more line would exceed it, the generator stops adding words and keeps the closing line. Labels are cut to `RECAP_LABEL_MAX_CHARS` code points.
- **Vocabulary.** `CHANT_VOCABULARY` is computed from the fixed lines by one tokenizer (`/[\p{L}\p{M}\p{N}]+/gu`, lowercased). A test checks that every token of the output is in `tokens(labels used) ∪ CHANT_VOCABULARY`.
- **Purity.** The generator reads only its argument and constants. It has no clock, random, network or Transcript.
- **Creative recap.** `creativeStyle: 'rhyme'` makes the Skeleton ask the Relay for a rhyme from the same labels only (skeleton-extensions Requirement 13). The App adds no network code. The Creative_Recap is shown "Made by AI" in place of the plain Chant. The "only session words" guarantee is tested for the plain Chant and is not claimed for the Creative_Recap.
- **Beat.** `beatBpm` is the only audio-related data the App gives. The pattern, level and fade are the Skeleton's (G3).

### Practice-test mode (Skeleton, Req 15)

Already generic in the Skeleton (`skeleton/practice/*`). The App turns it on with `"practiceTest": true`. With G1 the observer sees every result except a `correct` on a non-last step, so an attempt ends in one final record, with the Item `id` as `itemId` and a writing `mistake` carrying `stroke-order`, `stroke-count` or `shape` as `mistakeCode`. `trackingLossCount` counts losses during the whole attempt (all steps). Duration runs from the attempt start to the commit, so it includes writing every Glyph and saying the word.

For the README measurement (Requirement 15.10, 15.11):

- Writing accuracy: among records of one run, `mistake` rows (all have a writing code) against `correct` rows. A `correct` row means the child wrote every Glyph correctly in one attempt and said the word.
- An `uncertain` result is sent through the session's result path as today: the Lesson_Engine ignores it and the observer records it (`dispatchResult` in `session/controller.ts`). So `uncertain` rows exist, one per unclear Done or unclear say-back, and the tally counts them. A `correct` on a non-last step is the only result G1 holds back, so it writes no row (Decision 6).

Practice-test mode never changes judging: the observer is read-only (Skeleton requirement), and the App has no code in it.

### Theme (`theme.css`, Req 12)

Overrides only `--accent-warm` (the default amber stays) and decoration: a faint floating-dots pattern in the writing panel corner, using token colours and `currentColor`. It defines no colour, radius, font or shadow outside the tokens, and no `letter-spacing`. The writing area uses the Skeleton's Touch_Canvas panel (`--radius-lg`, `--bg-panel`, `--shadow-soft`, at least 280 px tall at 320 px width, set by the Skeleton). The learner's strokes are the Skeleton's mint. The guide and the Ghost are bone-white with `--glow-bone`. Tamil text takes the Skeleton's font stack and `lang="ta"`.

## Data Models

- **Item** as in the manifest above. `readCells(item)` returns `{glyphs, steps}` where each stroke step has `{label, templates: Template[]}` (validated: 1 to `MAX_TEMPLATE_STROKES` strokes, every stroke at least `TEMPLATE_MIN_POINTS` points, every coordinate in 0..1, the Template normalisable, no `weak` stroke, ordered steps ending in exactly one `transcript` step). It returns `null` for any invalid shape. `readSay(item)` returns `{forms, language}` or `null`.
- **StepContext** (Skeleton type, G1): `{step: number, steps: number, slot: 'stroke' | 'transcript', sessionMistakes: number}`.
- **WriteTarget**, **SayTarget** as above. Both are plain data.
- **Live-region text** (Skeleton, G1) after each Done: `Letter 2 of 4. Wrote: a. Next: m`, built from the step labels.
- **Hint text** is chosen by the Checker from the table. The Voice_Coach phrases a Mistake_Event; the caption shows the `hint` field.

## Correctness Properties

Each property is one fast-check test with `numRuns >= 100`, set once with `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup (Requirement 18.1). Tests use in-memory strokes and need no camera, microphone, network or AWS credential. Properties marked ✱ also use an independent reference, not only a round trip (correctness.md). P10, P22 and P23 live in the Skeleton's tests (G1); the others in `apps/ghostwriter/tests/`.

| # | Property | Generators (summary) | Requirements |
|---|---|---|---|
| P1 | **Self-match.** For every Cell Template in `lesson.json` and for random generated Templates (1 to 4 strokes of 2 to 12 points, each stroke length at least 0.2 in the unit square), `matchCell` of the Template's own normalised strokes against itself returns `correct`. | the 12 authored Glyphs; `fc` Templates | 4.3.2, 18.2 |
| P2 | **Translation and scale.** For every Template and for random Templates, all translations in -5..5 width units and all uniform scales in 0.2..3 applied to the drawn points before `normaliseStrokes` (the Skeleton's), the status is `correct` and equals the status of the unmoved drawing. | Templates, translations, scales | 2.4, 18.3 |
| P3 ✱ | **Reversed direction.** For every Template stroke that is `directional`, reversing the point order of that one drawn stroke returns `mistake` `stroke-order`, with the index of that stroke. The generator keeps only strokes whose reverse is at least `MISMATCH_MIN_DISTANCE` away. The reference is an independent test-only arc-length resampler and distance, not `templates.ts`. For `symmetric` strokes (reverse within `MATCH_MAX_DISTANCE`), reversing returns `correct`. | Templates, stroke index | 4.4, 4.5, 4.4 (priority), 18.4 |
| P4 | **Swapped order.** For every multi-stroke Template whose strokes are pairwise at least `MISMATCH_MIN_DISTANCE` apart, swapping two drawn strokes returns `mistake` `stroke-order`. Templates with alike strokes are excluded by the generator and tested for `correct` in either order. | Templates with 2 to 4 strokes | 4.3.3, 18.5 |
| P5 | **Unclear is uncertain.** For the empty attempt, an attempt of only strokes shorter than `STROKE_MIN_LENGTH`, an attempt with more than `ATTEMPT_MAX_STROKES` strokes, and a drawn stroke made by blending a Template stroke with a different one so that its distance is strictly between the two thresholds, the result is `uncertain`, never `mistake`, never `correct`. | blends with a mixing weight chosen so the measured distance lies in the band | 4.3.1, 4.9, 18.6 |
| P6 ✱ | **Different glyph.** For the pairs in a hand-written reference table (for example `A` against `C`, `b` against `p`, `அ` against `ப்`, `m` against `a`), the Template of one drawn against the other returns `mistake` `shape`. A second hand-written table lists close pairs (`அ` and `ஆ`, `ம்` and `மா`) and requires `mistake` or `uncertain`, never `correct`. The table is typed by hand, not computed from the matcher. | the tables | 4.3.5, 18.7 |
| P7 | **Determinism and priority.** The same inputs give the same result on repeated calls and with the alternatives listed in any order (the result for equal-priority outcomes is the earliest alternative, so listing order is part of the input). A case that is both reversed and wrongly counted returns the higher-priority code. | strokes and Templates | 4.7, 4.10, 18.8 |
| P8 | **Stroke count.** Drawing a Template with one stroke duplicated returns `mistake` `stroke-count` (`extra`); with one stroke removed returns `stroke-count` (`missing`) when the remaining strokes each still match a Template stroke; with one stroke split in two halves is not `stroke-count` and is `uncertain` or `shape`, never `correct`. | Templates | 4.3.4, 4.3.5 |
| P9 | **Closed result set.** Every result of the stroke Checker is one of the three statuses. A `mistake` has a code in `{stroke-order, stroke-count, shape}` and non-empty `bodyPart`, `expected`, `actual` and `hint`. An invalid target gives `uncertain` and never throws. | all outcomes, malformed targets | 4.8, 9.2 |
| P10 | **Ordered steps (Skeleton).** For all sequences of step results for an Item with `n` stroke steps and one transcript step: the Item commits `correct` only if every step was `correct` in order in the same attempt; `uncertain` never advances, commits to the engine or resets; a `mistake` commits once and resets the step to 0; no Check_Result reaches the Lesson_Engine before the last step or a mistake. | result sequences | 5.1 to 5.8, 8.7, 18.9 |
| P11 ✱ | **Say-back.** For all texts, `speech` and `typed` give the same result. Each accepted form gives `correct`, including case changes, punctuation, extra spaces, and Tamil text in decomposed and composed Unicode forms (the reference builds the decomposed form with `String.prototype.normalize('NFD')`). Any other text gives `uncertain`. The result is never `mistake`. | forms with variants, random text | 8.2 to 8.4, 18.10 |
| P12 | **Tracking loss.** For air-pen input sequences with the gate leaving Active inside a stroke, the stroke is not part of any attempt, so an attempt of only dropped strokes calls no Checker (the router's "not normalisable" notice) and no result, and a mixed attempt is judged on the remaining complete strokes only. A Hand_Flag frame adds no point. No `mistake` and no `correct` arises from the loss itself. This is tested against the Skeleton's `airPen` and the router with the App's registration. | frame sequences with loss and flags | 6.1 to 6.5, 18.11 |
| P13 ✱ | **Chant uses only session words.** For all Session_Recaps (0 to 30 labels, Latin, Tamil and mixed, spaces, punctuation): every token of the Chant is in `tokens(labels used) ∪ CHANT_VOCABULARY`, and a token from neither never appears. Labels used come from `learned`, or `practise` when `learned` is empty, in manifest order, at most `MAX_CHANT_LABELS`. The text is at most `MAX_RECAP_CHARS`, identical for identical input, and the request has `creativeStyle: 'rhyme'` and `beatBpm`. The reference tokenizer is a second, hand-written one in the test. | random recaps | 10.1 to 10.4, 10.8, 18.12 |
| P14 | **Recap never changes state.** For all Lesson_States, building the recap leaves the Lesson_State deeply equal (the generator receives no state and has no way to change one; the test also freezes the input). | random states and recaps | 10.9, 18.13 |
| P15 | **Manifest.** `lesson.json` parses and prints through the Skeleton's parser and round-trips; the nine ids are each in exactly one Level in the order of Requirement 3.2; `target.glyphs` equals the stroke-step labels; word Items have one stroke step per Glyph and end in one transcript step; letter Items have one stroke step and one transcript step; every Template passes `readCells` (point count, stroke count, range, no `weak` stroke); the same Glyph has the same Template in every Item; every Say_Target has at least one form; Tamil labels and forms are Tamil script and the Item `target.language` is `ta`; the `description` has the practice-companion note; `audience` is 1 to 80 characters; `coach` is `ghost`; `practiceTest` is true. | file | 1.2 to 1.9, 3.1 to 3.9, 18.14 |
| P16 | **Hints.** Every hint line, step prompt, Item prompt and notice in `lesson.json` and `hints.ts` has none of the banned words as a whole word; the line for `firstMistake` starts with the greeting and never with "Boo!"; every other line may start with "Boo!"; every `{glyph}` and `{says}` slot is filled in the output. | the table, all codes, a first and a later mistake | 9.1, 9.3, 9.5, 18.14 |
| P17 | **Practice-test mode never changes judging (Skeleton).** For random result sequences including steps, retries and Tracking_Loss, the Lesson_States, captions and Voice_Events are identical with the mode off, on, and on with a recorder that throws. Exports parse back to the records, including Tamil `itemId`s, and the tally equals the record counts. One record per result except a non-last-step `correct`. | sequences | 15.1 to 15.9, 18.15 |
| P18 | **Boundary.** A scan of `apps/ghostwriter/**` finds none of `@mediapipe`, `getUserMedia`, `mediaDevices`, `AudioContext`, `WebSocket`, `/server`, `Date`, `Math.random`, and no deep `skeleton/<internal>` path. A scan of `/skeleton` finds none of `ghostwriter`, `Ghost Writer`, `Tamil`, `amma`, `appa`. Synthetic bad files prove the scan fires. | file text | 1.10, 1.11, 16.1, 16.5, 18.16 |
| P19 | **Constants are explained.** Every `export const` in `constants.ts` has a comment directly above it. | file text | 4.9, 18.17 |
| P20 | **Theme.** `theme.css` has no colour literal, radius, font-family or shadow outside `var(--bones-*)` and no `letter-spacing`; it overrides only `--accent-warm`. | file text | 12.3, 12.4, 18.18 |
| P21 | **Step context.** `targetFor(item, ctx)` gives the Template of `ctx.step`, `firstMistake` equal to `ctx.sessionMistakes === 0`, and `null` for a step that is not a stroke step, out of range, or invalid, with no throw. | contexts, malformed items | 4.8, 9.5 |
| P22 | **Back-compat (Skeleton).** For Items without `steps`, the session controller, router and engine give the same results with and without G1 (for the existing Apps' fixtures). | existing fixtures, random results | G1 |
| P23 | **Step gating (Skeleton).** A Transcript in a stroke step and a Done in a transcript step are ignored with a notice and produce no Check_Result, no Lesson_State change and no record. | random interleavings | 8.6 |

The cases marked "needs human" in Requirement 17.4 have no property: threshold fit on real children's writing, Tamil Template quality and stroke order, air-pen feel on real cameras, speech recognition of children's voices in English and Tamil, the look at 320, 900 and 1280 px, Tamil rendering on low-end Android, sound levels of the voice and the beat, and the real accuracy numbers.

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Tracking loss, low confidence, Paused_State | Nothing delivered; the Skeleton shows the paused card (no `--danger`); an open air stroke is dropped; the step and the attempt stay as they were | 6.1, 6.2 |
| Hand flagged (held, overlap, duplicate-label) | No fingertip point is added to a stroke | 6.2, 6.4 |
| Done with nothing to judge, or too small | The Skeleton shows its "write bigger" notice, calls no Checker, no mistake | 4.3.1, 6.3 |
| Unclear shape (band), unclear direction, too many strokes, split stroke | `uncertain`; the Ghost asks to try that letter again; no count, no streak change | 4.3, 5.6, 6.5 |
| Clear shape, count, direction or order difference | `mistake` with a code; attempt ends; the step resets to 0; "Try again" | 5.5 |
| Invalid Item data (template, step, say) | `uncertain` plus a diagnostic naming the App; never throws | 4.8 |
| Transcript in a stroke step, or Done in a say step | Ignored with a caption ("Let's write first!" / "Let's say it now!") | 8.6 |
| Transcript mismatch | `uncertain`; the caption shows what was heard; one more try | 8.4, 8.5 |
| Empty transcript | Dropped by the Skeleton before the Checker | skeleton-extensions 6.13 |
| Microphone denied or relay down | Typed answer remains; captions only; judging unchanged | 9.7, 14.2, 14.3 |
| Camera denied or lost | Touch writing and typing work; the Skeleton shows its non-camera path | 14 |
| Beat or voice cannot start | Chant text and the visual beat stay; no blocking error | 11.7 |
| Relay unreachable or slow for the recap | The plain Chant stays | 10.6 |
| Practice recorder throws | Swallowed with a diagnostic; the lesson is unaffected | 15.6 |
| Practice log full | Stops adding, shows "Log full: download and clear" | 15.8 |
| A Skeleton addition is missing (G1 to G4) | The App's UI tasks block; no workaround drawing code | 16.2 |

Diagnostics use the Skeleton's existing `diagnostic(scope, name, message)`. The App logs no learner text, stroke or transcript.

## Testing Strategy

- **Vitest and fast-check** for P1 to P21, and the Skeleton's tests for P10, P17, P22 and P23. Pure modules (`templates`, `target`, `checker`, `say`, `hints`, `recap`) run in Node with strokes built by a test helper (`strokesOf(template, {dx, dy, scale, jitter})`). No test needs a camera, microphone, network or AWS credential.
- **Independent references** (correctness.md): a test-only arc-length resampler and distance (P3), a hand-written table of different and close Glyph pairs (P6), a test-only tokenizer and the NFD transform (P11, P13). None of them reuses the code under test.
- **Jitter tests (not property tests with a pass/fail claim about children)**: a fixed set of deterministic wobbles (seeded) at 0.02, 0.05 and 0.08 of the Glyph height applied to each Template to show the band behaviour: small wobble stays `correct`, large wobble is `uncertain` or `shape`, and none of them is `stroke-order`. This documents the starting thresholds; the thresholds themselves are tuned on real data (needs human).
- **Skeleton contract tests**: `registerApp('ghostwriter', ...)` succeeds; the stroke and transcript Checkers register in their slots; `targetFor` accepts the second argument. If G1 is not in the Skeleton yet, the contract test is skipped with a visible `todo` naming G1.
- **Skeleton tests for G1 to G4** use fixture manifests with made-up ids (never this App): a three-step Item, a one-step Item, an Item without steps, a fake Clock, and a recording fake observer.
- **Style tests**: static scans for `theme.css` and the boundary (P18, P20); text checks of `lesson.json` for the practice-companion note.
- **Manual release checks (needs human)**: run a session with `?test=1` on a phone and on a laptop camera, write every Item with touch and with the air pen, say each word in English and Tamil, download CSV and JSON and check them against what happened; tune `MATCH_MAX_DISTANCE` and `MISMATCH_MIN_DISTANCE` with real 4 to 8 year old writing; have an English and a Tamil teacher review the Templates, stroke orders and Glyph splits; check 320, 900 and 1280 px, Tamil rendering on a low-end Android phone, reduced motion, keyboard-only, sound levels.
- Scripts follow tech.md: `npm test` runs the App's tests with the rest; `npm run stats` counts the App's lines against `/skeleton`.

## Decisions made without the user

1. **No Interpreter.** The Skeleton's Interpreter does not hear Clear or item changes and hides Clear and Undo when it owns the strokes, and a Checker is stateless. The simplest correct design is stateless Checkers plus one generic step state in the Skeleton (G1).
2. **Requirement 1.8 names `onAppEvent` and an Interpreter in the registration.** This design registers neither, because G1 replaces the event path. Requirement 1.8's intent (the App is a registration of its modules) is kept. requirements.md is unchanged, and this deviation is for approval.
3. **Templates live in `steps[i].guide`, not in `target`.** One copy is drawn by the guide and judged by the Checker. Duplicated Glyphs (the `a` in `amma` and `appa`) are repeated in the manifest, and a test checks they are identical. This reads Requirement 1.6 as "the Item's data holds the Cells". A shared Glyph table with references would remove the duplication but needs a new manifest feature.
4. **Ordered steps are a generic Skeleton feature (G1).** The alternatives (one Item per Glyph, or one wide canvas split by x) break the one-Check_Result rule or are fragile for small children's handwriting.
5. **Direction needs a clear case.** A reversed stroke is `stroke-order` only when the forward distance is at least `MISMATCH_MIN_DISTANCE` and the reverse is within `MATCH_MAX_DISTANCE`; in between it is `uncertain`. Requirement 4.3.3 says "forward direction does not [match]"; this stricter reading follows "when in doubt, `uncertain`". A manifest test keeps every shipped Template stroke either symmetric or clearly directional, so this band never occurs in shipped data.
6. **One row per Item attempt result, plus one per `uncertain`.** A `correct` on a non-last step writes no row, so a word's attempt is one row when it ends, and each unclear Done or unclear say-back adds an `uncertain` row. Felina's tally therefore counts `uncertain` results, but a word attempt with two unclear tries shows two `uncertain` rows and then one final row. The README must say how rows are counted.
7. **Writing and saying commit together.** A `correct` row means both were done. A child who writes well and will not speak does not pass that Item (the Skeleton's skip abandons it). A "finish without saying" option is a later generic change.
8. **Joined-path distance for the shape code with a different stroke count.** It is the simplest way to define the "best Shape_Distance" of Requirement 4.3.5 when the counts differ, and it makes a split stroke `uncertain` rather than a mistake.
9. **Permutation matching for order.** With at most four strokes this is 24 cases. A greedy match would be faster but gives order-dependent results; the exhaustive form is deterministic and easy to test.
10. **Pulli and small marks are short strokes, not dots.** Requirement 3.4 wants every Template stroke to have at least two points and a minimum extent, so the Tamil dot of `ம்` and `ப்` is a short tick. A child's dot matches it by position because the mean distance of a short stroke is dominated by where it is. Whether a real child's dot is accepted is tuned on real data (needs human).
11. **Distances are in the normalised space of the whole Glyph.** A small mark next to a large letter is therefore judged on the same scale as the large letter. This is simple and invariant to size, with the cost that a very small mark has a loose tolerance.
12. **First-mistake greeting is chosen from `sessionMistakes`.** This is a read-only count from the Lesson_State, so the Checker stays stateless. It is "the first mistake in this session", which is what Requirement 9.5 means.
13. **Ghost speech is English.** The hint lines and prompts are English, for English and Tamil Items alike. Whether Nova Sonic speaks Tamil well is unverified, so no Tamil spoken text is promised. Tamil appears as letters, words and accepted say-back forms. Tamil hint text can be added later with a language field.
14. **Step `language` pre-selects the speech language.** A 4 to 8 year old should not have to find a selector. The learner can still change it.
15. **The Chant uses fixed rhyme lines with one word slot.** This is the simplest deterministic rhyme. It does not rhyme with the child's word itself; the Bedrock rhyme can. The test covers only the plain Chant.
16. **The chant text uses `learned` labels, or `practise` labels when nothing was learned.** They are the words and letters the child wrote today. A letter label (for example `A`) is used as a word.
17. **Beat tempo is passed as data; the pattern is the Skeleton's.** The App stays free of audio code. 90 bpm is a first guess (needs human).
18. **`order: 3` in the manifest.** The other deep Apps have lower orders. It only places the card and sets no feature flag.
19. **No AWS resource, credential or deployment is part of this spec.** Voice, transcription and the creative recap use the existing relay from skeleton-extensions. The read-aloud event (G3) is a Skeleton and relay design item, to be specified with its own IAM and safety review when approved, and nothing is created here.
