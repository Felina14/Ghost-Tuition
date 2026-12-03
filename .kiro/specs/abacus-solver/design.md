# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This spec adds three things to Phantom Abacus, the hero app of Ghost Tuition ("a skeleton that teaches from a trusted source"):

- **A method solver** (`apps/abacus/solver.ts`): a pure function from `(start, operator, operand)` to the authentic soroban bead-move sequence, one operand digit at a time from the hundreds rod to the ones rod, with a method label (`direct`, `five-complement`, `ten-complement`, `combined`) on every move. Scope: start, operand and result 0 to 999 on 3 rods.
- **"Ask Bones any sum"**: a text parser (`sumParser.ts`), a judge (`sumJudge.ts`), a generated demonstration (`askDemo.ts`) and a free-practice entry that lets the learner type or say "47 + 38", watch Bones do it, and repeat it. The learner is judged by the final value.
- **Sources**: a generic `sources` manifest field, `apps/abacus/SOURCES.md`, a "How Bones knows this" line in the info sheet, and a README line "Reviewed by a soroban teacher: pending".

Design goals, in priority order:

1. **Deterministic judging.** The solver, parser and judge are pure functions. The same input always gives the same output. The language model only phrases text from a structured result (correctness.md).
2. **Authentic, legal moves.** Every demonstrated move is physically possible, and the sequence reaches the arithmetic answer. This is proved exhaustively over the whole scope, not sampled.
3. **Judge by value, teach by method.** A right value is always `correct`. A different path only adds a note naming the solver's method, never a "wrong".
4. **Tracking loss is never a mistake.** The existing interpreter and gate behaviour is unchanged. The judge returns `uncertain` for anything it cannot be sure of.
5. **Lean boundary.** All soroban logic is in `apps/abacus`. The skeleton gets only generic additions, listed in "Skeleton additions". One of them goes beyond the wording of Req 9.3 and needs the user's approval (see Decision 1).

Steering inputs followed: correctness.md (three statuses, `uncertain` when in doubt, named constants, independent reference tests), accessibility.md (keyboard path, captions, colour never alone, reduced motion), theme.md (Tools tray, speech bubble, info sheet, tracking-loss banner, friendly tone), skeleton-boundary.md (apps use `skeleton/index.ts` only; no app names in `/skeleton`), structure.md, tech.md (strict TypeScript, no `any` in public types, Vitest, fast-check), product.md (Ghost Writer and Air Braille stay hidden and untouched).

Existing code reused: `soroban.ts` (`stateOf`, `valueOf`, `applyMove`), `hints.ts` (`rodLabel`, `ROD_NAMES`, `MistakeCode` `wrong-value`), `demonstration.ts` (the board builder), `target.ts` (`readTarget`), `interpreter.ts` (bead events), `rules.ts` (`onAppEvent`), and `constants.ts` (`MAX_ANSWER`).

## Architecture

### Module layout

```
/apps/abacus
  solver.ts          # solve(sum) -> SolverResult; method rules; pure (Req 1, 2, 3)
  sumParser.ts       # parseSum(text) -> ParsedSum | ParseError; formatSum; pure (Req 4)
  sumJudge.ts        # judgeSum(input) -> SumVerdict; trail signature; pure (Req 6)
  askDemo.ts         # solver moves -> DemoStep[] and caption text; pure (Req 5.6, 5.7)
  ask.ts             # resolveAsk(text, source) -> FreeInputResult; builds the transient Item (Req 5)
  messages.ts        # every learner-facing sentence of this spec, one table (Req 1.6, 4.5, 6.13)
  constants.ts       # (changed) adds the constants below
  demonstration.ts   # (changed) exports boardOf; demonstrate() dispatches on the `ask` tag
  interpreter.ts     # (changed) keeps the Attempt_Trail and includes it in attempt-end-input
  rules.ts           # (changed) judges `ask` items with judgeSum, everything else as before
  index.ts           # (changed) registers freeInput
  lesson.json        # (changed) adds sources
  README.md          # (changed) scope, methods table, "Reviewed by a soroban teacher: pending"
  SOURCES.md         # new (Req 8)
  tests/             # solver.exhaustive.test.ts, solver.reference.ts, sumParser.test.ts, sumJudge.test.ts, ask.test.ts, sources.test.ts
/skeleton
  types/lesson.ts        # (changed) SourceEntry, Manifest.sources
  manifest/parse.ts      # (changed) validates sources
  manifest/print.ts      # (changed) prints sources in fixed key order
  shell/ (info sheet)    # (changed) "How Bones knows this" line, generic
  shell/appRegistry.ts   # (changed) optional freeInput (see Skeleton additions)
  shell/ (tools tray)    # (changed) renders the free-input control when registered
```

Dependency direction is unchanged: `apps/abacus` imports only `skeleton/index.ts` and its own files. `skeleton` imports nothing from `apps/*`. `solver.ts`, `sumParser.ts`, `sumJudge.ts` and `askDemo.ts` import nothing from the skeleton at runtime except types, so they run in Node with no DOM.

### Runtime data flow

```
typed Sum_Text (Tools tray field) ──┐
speech Transcript (existing slot) ──┤   skeleton: freeInput.resolve({text, source, explicit})
                                    ▼
                    apps/abacus/ask.ts: parseSum -> solve
                     ├─ parse error / rejection ─► {kind:'message'}  (bubble + live region; nothing else changes)
                     └─ ok ─► {kind:'item', item}   transient Item, tags ['ask'], target {kind add|subtract, start, operands:[n], answer, rods:3}
                                    ▼
          skeleton free-practice flow (no progress, no stars, no pass criteria)
            1. demonstrate(item)  -> askDemo: one board step per Digit_Step, captions name rod + method
            2. board reset to start; learner repeats by camera, touch or keyboard (existing interpreter)
            3. interpreter emits attempt-end-input {value, state, trail, how}
            4. onAppEvent(event, item) -> judgeSum -> CheckResult
                 correct (same path)       "Correct"
                 correct (different path)  "Correct - we are practising the <method> method"
                 mistake                   names the first rod from the left that differs; outline + label
                 uncertain                 nothing counted
```

## Components and Interfaces

### Public types (apps/abacus, not exported from the skeleton)

```ts
export type Method = 'direct' | 'five-complement' | 'ten-complement' | 'combined';
export type Operator = '+' | '-';
export type Sum = { readonly start: number; readonly operator: Operator; readonly operand: number };

/** One bead movement. `place` is the rod of the Digit_Step it belongs to; `rod !== place` marks a carry or borrow. */
export interface Move {
  readonly rod: RodIndex;
  readonly bead: 'upper' | 'lower';
  readonly count: number;                 // 1 for upper, 1..4 for lower
  readonly direction: 'toward' | 'away';  // toward / away from the beam
  readonly method: Method;
  readonly place: RodIndex;
}

export type SolverReason = 'overflow' | 'negative' | 'out-of-range';
export type SolverResult =
  | { readonly ok: true; readonly answer: number; readonly moves: readonly Move[]; readonly methods: readonly Method[] }
  | { readonly ok: false; readonly reason: SolverReason; readonly message: string };

export type ParseErrorCode = 'not-a-sum' | 'too-many-digits' | 'unsupported-operator';
export type ParseResult =
  | { readonly ok: true; readonly sum: Sum }
  | { readonly ok: false; readonly code: ParseErrorCode; readonly message: string };

export type SumVerdict =
  | { readonly status: 'correct'; readonly event: { readonly code: 'same-path' | 'different-legal-method'; readonly methods: readonly Method[] } }
  | { readonly status: 'mistake'; readonly event: { readonly code: 'wrong-value'; readonly rod: RodIndex; readonly expected: number; readonly actual: number; readonly hint: string } }
  | { readonly status: 'uncertain'; readonly event: { readonly code: 'tracking-loss' | 'paused' | 'mid-gesture' | 'invalid-board' | 'invalid-target' } };
```

The Move shape follows Req glossary (`rod`, `bead`, `count`, `direction`, `method`) plus the extra `place` field (Decision 5). Conversion to the existing `BeadMove` (`direction: 'set' | 'remove'`) is one line: `toward` is `set`, `away` is `remove`. The existing `applyMove` is therefore used to apply solver Moves in the app and in tests of the demonstration, and the exhaustive test uses its own allocation-free integer checker (see Testing Strategy).

### Solver (Req 1, 2, 3)

`solve(sum: Sum): SolverResult` is total and pure.

**Step 1: validation.** In this order:

1. `start` or `operand` is not a finite integer in 0 to 999 (including `NaN`, `Infinity`, `-0` treated as 0 only if `Object.is(x, 0)`, fractions, negatives, above 999): `out-of-range`.
2. `+` with `start + operand > 999`: `overflow`.
3. `-` with `start - operand < 0`: `negative`.

`-0` is rejected as `out-of-range` so that no input has two spellings (Req 1.5 needs a defined result, and rejecting is the simplest). Operators other than `+` and `-` are not representable in the type; a runtime value of another operator returns `out-of-range` rather than throwing.

**Step 2: sequence.** Work on three digits `d[0..2]` (ones, tens, hundreds) of the start value, and the digits `o[0..2]` of the operand. For `place` from 2 down to 0, if `o[place] > 0`:

```
label = classify(operator, d[place], o[place])        // from the digits at the moment the step starts
applyDigit(place, o[place], label)

applyDigit(r, n, label):                 // operator '+'
  if d[r] + n <= 9: setDigit(r, d[r] + n)
  else:             applyDigit(r + 1, 1, label); setDigit(r, d[r] + n - 10)   // carry first, then the rod itself
                                                                              // for '-': if d[r] >= n setDigit(r, d[r]-n)
                                                                              //          else applyDigit(r+1, 1, label); setDigit(r, d[r]+10-n)
setDigit(r, v): emit the moves that turn the rod's digit d[r] into v, then d[r] = v
```

The `-` branch is the mirror image and is written as a separate small function, not a flag threaded through, so each branch is readable against the rules in Req 2.4 and 2.5. A carry or borrow onto a rod that cannot take it (a 9 for `+`, a 0 for `-`) recurses with the same rules (Req 2.7) and keeps the original `label`. The recursion cannot run past rod 2 for an in-scope sum, because that would mean a result above 999 or below 0. A guard returns `out-of-range` if it ever did (defensive, covered by the exhaustive test, which must never hit it).

**`setDigit` (one rod, one digit change).** Write the digit as `(u, l)` with `u = 1` if the digit is at least 5 and `l = digit mod 5`. From `(u0, l0)` to `(u1, l1)`:

1. If `u0 != u1`, emit one `upper` Move, `toward` if `u1 = 1`, else `away`.
2. If `l0 != l1`, emit one `lower` Move with `count = |l1 - l0|`, `toward` if `l1 > l0`, else `away`.

The upper bead is first, as the existing generated demonstration does (Req 2.8). Each emitted Move is legal by construction: the upper bead changes between 0 and 1, and the lower count stays in 0 to 4 because both `l0` and `l1` are. A five-complement therefore appears as "upper toward, lower away" (for `+`) or "upper away, lower toward" (for `-`), as taught.

**`classify` (the method of a Digit_Step).** Let `d` be the rod digit and `o` the operand digit. `isDirect(from, to)` is true when `setDigit(from, to)` moves no bead in the opposite direction to the other, that is, `(u1 - u0)` and `(l1 - l0)` do not have opposite signs. Then:

| Operator | Condition | Label |
|---|---|---|
| `+` | `d + o <= 9` and `isDirect(d, d + o)` | `direct` |
| `+` | `d + o <= 9` and not direct | `five-complement` |
| `+` | `d + o >= 10` and `isDirect(d, d - (10 - o))` | `ten-complement` |
| `+` | `d + o >= 10` and not direct | `combined` |
| `-` | `d >= o` and `isDirect(d, d - o)` | `direct` |
| `-` | `d >= o` and not direct | `five-complement` |
| `-` | `d < o` and `isDirect(d, d + 10 - o)` | `ten-complement` |
| `-` | `d < o` and not direct | `combined` |

Worked examples (single rod): `3 + 2`: 3 is `(0, 3)` and 5 is `(1, 0)`, so the upper bead moves toward the beam while the lower beads move away, which is not direct. So `3 + 2` is `five-complement` (+5 - 3). `2 + 3` also gives 5 but from `(0, 2)`: the lower beads move away too, so it is also `five-complement`. `1 + 3` is `direct` (lower beads only). `7 + 4`: `d + o = 11`, removing 6 from 7 gives 1, 7 is `(1, 2)`, 1 is `(0, 1)`, both away, direct: `ten-complement`. `7 + 6`: removing 4 gives 3, `(0, 3)`, upper away and lower toward: not direct: `combined`. `99 + 1`: ones rod `9 + 1` is `ten-complement`; the carry cascades to the tens rod (`9 + 1`, carry to hundreds `0 + 1` direct) and every cascade move carries `ten-complement`.

**Digits at step start.** Steps run from the highest place, and a carry or borrow only reaches higher rods, which have already had their own step. So when the step for `place` starts, `d[place]` still equals the original start digit at that place. The label of a Digit_Step is therefore a pure function of `(operator, startDigit[place], operandDigit[place])`. This is what the independent reference classifier in the test uses (Req 3.5): it never simulates the beads.

**Output.** `moves` is the concatenation of all Digit_Step moves in order; `answer` is `start ± operand`; `methods` is the distinct labels in order of first use. The number of Moves is at most `MAX_SOLVER_MOVES` (see constants). `+0` and `-0` produce no Digit_Step and no padding Move (Req 2.2, 2.11). A sum with operand 0 returns `ok: true` with an empty `moves` list and an empty `methods` list (Decision 6).

### Sum parser (Req 4)

`parseSum(text: string): ParseResult` and `formatSum(sum: Sum): string` (used by tests and captions).

Pipeline:

1. `text.length > MAX_SUM_TEXT_CHARS` (code units) is a `not-a-sum` error (Req 9.11).
2. `text.normalize('NFC')`, then trim.
3. Strip one optional trailing tail: `/\s*(?:=\s*\??|\?)?\s*\.?$/`. This accepts "47 + 38", "47 + 38 =", "47 + 38 = ?", "47 + 38?" and "47 + 38." (Req 4.3).
4. Match `/^([0-9]+)\s*(\+|-|\u2212|\u2013)\s*([0-9]+)$/u` for symbol operators, or `/^([0-9]+)\s+(plus|minus)\s+([0-9]+)$/iu` for words. The character class is the ASCII `[0-9]`, not `\d`, so digits of other scripts never match (Req 4.4). The word form needs white space so "47plus38" is not accepted (Decision 4).
5. A digit run longer than 3 gives `too-many-digits`. A single number followed by another operator character such as `*`, `x`, `/` or `×` gives `unsupported-operator`. Anything else gives `not-a-sum`.

The parser holds no state, never throws (the only operations are `length`, `normalize`, `replace`, `match`, and the input is guarded by `typeof text === 'string'`, returning `not-a-sum` otherwise), calls nothing outside itself, and does not decide scope (Req 4.8): "999 + 999" parses and the solver rejects it with `overflow`.

### Sum judge (Req 6)

```ts
export interface JudgeInput {
  readonly sum: Sum;
  readonly beads: unknown;           // the board as the event carries it; validated here
  readonly trail: unknown;           // the Attempt_Trail as the event carries it; validated here
  readonly tracking: { readonly lost: boolean; readonly paused: boolean; readonly midGesture: boolean };
}
export function judgeSum(input: JudgeInput): SumVerdict;
```

Order of decisions (first match wins):

1. `tracking.lost` gives `uncertain / tracking-loss`; `paused` gives `uncertain / paused`; `midGesture` gives `uncertain / mid-gesture` (Req 6.8).
2. `solve(sum)` not ok gives `uncertain / invalid-target` (the Item was built by `ask.ts` from a solved sum, so this is defensive).
3. `beads` is not a valid three-rod Board_State (each `upper` 0 or 1, each `lower` an integer 0 to 4) gives `uncertain / invalid-board`.
4. Compute `actual = valueOf(beads)`. If `actual === answer`: `correct`. The event code is `same-path` if `signature(trail) equals signature(solver moves)`, else `different-legal-method`, with `methods` from the solver (Req 6.1 to 6.4, 6.11).
5. Otherwise `mistake / wrong-value`. `rod` is the highest rod whose digit of `actual` differs from the digit of `answer` (scanning 2, 1, 0). `expected` and `actual` are those two digits. `hint` comes from `messages.ts` (Req 6.6, 6.7).

Only step 4's comparison of values decides `correct` versus `mistake`. The trail is read only to choose between two `correct` event codes (Req 6.11).

**Path signature.** The learner moves one bead at a time, and the solver moves several lower beads at once, so comparing board states would call almost every honest attempt "different". The signature is therefore coarser: a list of `(rod, resultingDigit)` entries, built by walking the board states in order and starting a new entry whenever the changed rod differs from the previous entry's rod; consecutive changes on one rod collapse into the last digit that rod reached. For the solver the same function runs over the board states after each Move. A learner who sets the upper bead and then the lower beads of one rod gives one entry, the same as the solver. A learner who goes back and forth gives a different signature and sees the note (Decision 7). A trail that is missing or malformed gives `different-legal-method` only if the value is right (it cannot cause `mistake` or `uncertain`).

### Messages (Req 1.6, 4.5, 5.5, 6.3 to 6.7, 6.13)

`messages.ts` holds every sentence as a template function of structured data. The language model may rephrase them for voice; the captions are always these templates.

| Key | Text |
|---|---|
| `overflow` | "This abacus has three rods, so it shows 0 to 999. Try a sum whose answer is 999 or less." |
| `negative` | "This abacus does not show negative numbers. Try a sum whose answer is 0 or more." |
| `out-of-range` | "I can use whole numbers from 0 to 999. Try a sum like 47 + 38." |
| `not-a-sum` | "Try a sum like 47 + 38 or 120 - 45." |
| `too-many-digits` | "Use numbers up to 999. Try a sum like 47 + 38." |
| `unsupported-operator` | "I know + and - on the soroban. Try a sum like 47 + 38." |
| `correct-same` | "Correct!" |
| `correct-different` | "Correct - we are practising the {methods} method" ({methods}: names in order of first use, joined by " and ", for example "five-complement and ten-complement"; the whole sentence ends with the text as written in Req 6.3) |
| `wrong-value` | "Your {rodName} rod shows {actual}, I expected {expected}. Try again, or reset to the start." |
| `tracking-loss` | the existing tracking-loss text (`UNCERTAIN_CAPTIONS`) |

A test scans every template output for the words "wrong", "error" and "incorrect", with the exception that the key name `wrong-value` is not output text.

### Generated demonstration (Req 5.6 to 5.9)

`askDemo.ts` exports `askSteps(sum, solved): readonly DemoStep[]` and `describeMove(move): string`. `demonstration.ts` exports its existing `boardOf` and its `demonstrate(item)` calls `askSteps` when `readTarget(item)` has the `ask` tag and the target describes a solvable sum. Otherwise `demonstrate` behaves exactly as today.

- Step 0: the start board, caption "Start: {value}. Bones shows you {a} {op} {b}."
- One step per Digit_Step: the board after all Moves of that Digit_Step, with the highlighted rod set to the step's place, and a caption built from `describeMove` of each Move in order, then "({method} method)". Example for `7 + 4` on one rod pair: "Carry to the tens rod: push 1 lower bead up to the beam. Ones rod: lift the upper bead away from the beam and pull 1 lower bead away (ten-complement method)". Wording uses rod names (ones, tens, hundreds) and plain bead actions: "push 2 lower beads up to the beam", "pull 4 lower beads away from the beam", "bring the upper bead down to the beam", "lift the upper bead away from the beam". A Move whose `rod !== place` is introduced with "carry" (for `+`) or "borrow" (for `-`).
- Last step: the answer board, caption "Answer: {answer}. Now you try."
- The demonstration is labelled "Bones shows you" by the skeleton (theme.md); it is output only and never read by judging code (Req 5.8).

The board is built with the same `boardOf` as every other demonstration, so Reduced_Motion, the "Next" control, pause and repeat come from the skeleton's existing demonstration player (Req 9.8, 9.9).

### Ask flow and free practice (Req 5)

`ask.ts`:

```ts
export function resolveAsk(req: { text: string; source: 'typed' | 'speech'; explicit: boolean }): FreeInputResult;
```

- `parseSum` then `solve`. A parse error from a text that did not come from the explicit Ask field (a speech or typed answer transcript that has no operator and is therefore probably an answer) returns `{ kind: 'ignore' }`, so the normal transcript checker handles it. From the explicit field every error returns `{ kind: 'message', message }` (Req 5.5).
- Success returns `{ kind: 'item', item }`, where `item` is:

```
id: 'ask-<start>-<plus|minus>-<operand>'
label: '<start> <op> <operand>'
target: { kind: 'add' | 'subtract', start, operands: [operand], answer, rods: 3, tags: ['ask'] }
demo: [ the captions of askSteps, so a skeleton that shows demo text still has it ]
pass: { consecutiveCorrect: 1 }
```

The target is validated by the existing `readTarget` (kind `add` or `subtract`, `rods` 3, values 0 to 999), so the interpreter, the board and the rest of the app need no new target shape.

`rules.ts` `onAppEvent(event, item)`: for an `attempt-end-input` event on an item whose target has the `ask` tag, it builds the `Sum` from the target, calls `judgeSum` with the event's `state`, `trail` and the tracking flags, and maps the verdict to a Check_Result. For every other item the existing code path runs unchanged (the existing value judging, property A7, still holds).

**Interpreter.** `AbacusState` gains `trail: readonly BeadState[]`, the board states committed since the last reset or context change, appended on each `bead-moved`, emptied on `rods-reset` and on a new item. The `attempt-end-input` payload gains `trail` (JSON array of the existing `stateJson`). Tracking loss still produces no event, so the trail never grows from lost frames. The payload field is additive, so existing consumers are not affected. The cap `MAX_TRAIL_LENGTH` bounds memory.

### Skeleton additions

All generic, with no app names.

1. **`sources` manifest field** (Req 7). Types, parser, printer and info sheet line.

```ts
export interface SourceEntry { readonly title: string; readonly author?: string; readonly publisher?: string; readonly year?: string; readonly url?: string; readonly note?: string }
// Manifest.sources?: readonly SourceEntry[]
```

   - Parser: `sources` must be a list of at most `MAX_SOURCES` objects; unknown keys in an entry are rejected; `title` is required and non-empty after trim; every field is a string of at most `MAX_SOURCE_FIELD_CHARS`; `url` must parse with `new URL` and have protocol `https:`. Every error names the path, for example `sources[2].url`. `ROOT_KEYS` gains `sources`.
   - Printer: writes `sources` after `lessonNotes` with each entry's keys in the fixed order `title, author, publisher, year, url, note`, omitting absent fields, so print then parse gives an equal manifest (Req 7.4).
   - Info sheet: when `sources` is present and non-empty, one line "How Bones knows this: " followed by each source as "Author, Title (Publisher, Year)" using only the fields given, separated by semicolons, with the title as an `<a href rel="noopener noreferrer" target="_blank">` when `url` is given. Built only with text nodes and `createElement` (no `innerHTML`). When `sources` is absent, no line. The line reports what the manifest says and nothing about review (Req 8.7).

2. **`freeInput` registration** (generic free-text practice entry). Needed because the existing skeleton has no way for an app to start a one-off practice item from text.

```ts
// AppRegistration, optional
readonly freeInput?: {
  readonly label: string;          // e.g. "Ask Bones a sum"
  readonly hint: string;           // visible help text under the field
  resolve(req: { text: string; source: 'typed' | 'speech'; explicit: boolean }): FreeInputResult;
};
export type FreeInputResult =
  | { readonly kind: 'item'; readonly item: Item }
  | { readonly kind: 'message'; readonly message: string }
  | { readonly kind: 'ignore' };
```

   The skeleton renders, in the Tools tray, a labelled text field and a submit button (keyboard operable, visible focus, accessible name, errors in a polite live region) and calls `resolve` with `explicit: true`. For every final Transcript it first calls `resolve` with `explicit: false`; on `ignore` the Transcript continues to the normal transcript checker. On `item`, the skeleton runs a **free practice** pass for the item: demonstration through `registration.demonstrate(item)`, board reset to the item's start, the normal interpreter and `onAppEvent(event, item)`, the result shown in the bubble and with the existing outline and label. A free practice pass writes nothing to Lesson_State, the progress row, stars, the recap or the practice log (Req 5.11), and returns to the lesson at the item the learner left. Speech and typed Transcripts are the existing Transcript type; no new relay message or microphone code is added (Req 5.3, 9.2). The Req 9.3 wording ("limited to the sources manifest field") does not cover this item; see Decision 1.

## Data Models

### Named constants

Constants for the app go in `apps/abacus/constants.ts`; constants for the skeleton additions go in `skeleton/constants.ts`. Each carries a comment recording its rationale (Req 9.10). Starting values are tuning points.

| Constant | Start value | Rationale |
|---|---|---|
| `MAX_ANSWER` (existing) | 999 | Three rods. Reused as the upper bound of the Solver_Scope for start, operand and result. |
| `SOLVER_RODS` | 3 | Fixed by the board and by Req 1. |
| `MAX_SUM_TEXT_CHARS` | 40 | The longest valid text, "999 minus 999 = ?", is 17 characters. 40 allows generous white space and a trailing "?" or ".", and cuts off pasted paragraphs before any regex runs. |
| `MAX_SOLVER_MOVES` | 18 | At most three Digit_Steps, each touching at most three rods (itself plus a cascade of carries), and each rod needs at most two Moves (upper and lower). 3 x 3 x 2 = 18 is a safe upper bound. The exhaustive test asserts every sequence stays within it, and also records the real maximum. |
| `MAX_TRAIL_LENGTH` | 200 | A learner repeating a three-digit sum makes about 10 to 30 committed board states. 200 leaves room for fumbling and retries within one attempt and bounds memory. The oldest entries are dropped; a dropped start only affects the choice between the two `correct` notes. |
| `ASK_ITEM_ID_PREFIX` | `'ask-'` | Distinguishes a free-practice item id from a lesson item id. |
| `ASK_TAG` | `'ask'` | The `target.tags` value that tells `demonstrate` and `onAppEvent` the item is an asked sum. |
| `METHOD_NAMES` | `direct`, `five-complement`, `ten-complement`, `combined` | The four labels of the brief, as the exact strings used in captions and in the note. |
| `MAX_SOURCES` (skeleton) | 20 | A lesson cites a handful of sources. 20 bounds the info sheet and the parser. |
| `MAX_SOURCE_FIELD_CHARS` (skeleton) | 300 | A long title with an author line is about 150 characters. 300 allows a note without letting a manifest fill the sheet. |

Existing constants reused: the existing demonstration step timing and Reduced_Motion handling of the skeleton, `GESTURE_*` and the other interpreter constants (unchanged).

### Source data

`lesson.json` gets exactly this `sources` list (Req 7.8). No field beyond these is added, and `note` is used only for "to confirm with teacher" markers if wanted in the sheet (Decision 8).

```json
"sources": [
  { "title": "The Japanese Abacus: Its Use and Theory", "author": "Takashi Kojima", "publisher": "Charles E. Tuttle", "year": "1954", "url": "https://archive.org/details/japaneseabacus00taka" },
  { "title": "Abacus: Mystery of the Bead", "author": "Heffelfinger and Flom" },
  { "title": "Soroban", "author": "Wikipedia" },
  { "title": "Complementary numbers (Cognitive Development)", "author": "Donlan and Wu", "year": "2017" }
]
```

For the fourth entry the article title is not known, and the brief says not to invent one. The `title` field is required by the parser, so the title text is the description given in the brief ("complementary numbers, Cognitive Development"), not an article title; the SOURCES.md entry says "article title to confirm with teacher" (Decision 9).

### SOURCES.md and README

`SOURCES.md` lists the four sources with the fields known from the brief, then a "To confirm with teacher" list: which source supports which method rule, the edition and pages of each, the article title and details for Donlan and Wu, and a URL for Heffelfinger and Flom and for the Wikipedia entry. It states that Phantom Abacus is a practice companion, not a replacement for a soroban teacher, and the scope. The README gains: the scope line (0 to 999, 3 active rods), a table of the four methods with one worked example each (chosen and checked by a test against the solver, so the examples are true), "judged by final value", a link to `SOURCES.md`, the honest limits (order of moves within a rod differs between teachers; the rules are written from digit arithmetic and not yet reviewed), and the line "Reviewed by a soroban teacher: pending".

## Correctness Properties

Each property is one test. Properties S1 to S4 and S5 are **exhaustive**, not random, per the brief. The fast-check properties run with `numRuns >= 100`, set once with `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup. All tests run under Node with no camera, microphone, network or AWS credentials (Req 10.11). Properties marked ✱ use an independent reference.

| # | Property | Generators | Requirements |
|---|---|---|---|
| S1 ✱ | **Exhaustive legality and answer.** For every `start` 0..999, `operand` 0..999 and operator, with the result in 0..999: `solve` is ok; every Move has `count` 1 for upper or 1..4 for lower; before each Move the beads exist to move (toward needs at least `count` beads away, away needs at least `count` beads toward) and after it the rod has 0..1 upper and 0..4 lower; every intermediate board is valid; applying the Moves to `stateOf(start)` gives exactly `stateOf(answer)`; the answer equals `start + operand` or `start - operand` computed by the test; no Move touches a rod above 2; the Move count is at most `MAX_SOLVER_MOVES`. | Nested loops over the full grid; integer-only checker (no allocation per Move) | 3.1, 3.2, 3.3, 3.4, 3.7, 10.1, 10.2, 10.5 |
| S2 ✱ | **Exhaustive method labels.** For the same grid, the labels of the Digit_Steps equal the labels given by the reference classifier. The reference uses only digit arithmetic on `(startDigit[place], operandDigit[place])`, never bead state and never solver code: for `+`, `d + o <= 9`: direct if (`o < 5` and `d mod 5 + o <= 4`) or (`o >= 5` and `d < 5` and `d mod 5 + o - 5 <= 4`), else five-complement; `d + o >= 10` with `c = 10 - o`: ten-complement if (`c < 5` and `d mod 5 >= c`) or (`c >= 5` and `d >= 5` and `d mod 5 >= c - 5`), else combined. For `-`, `d >= o`: direct if (`o < 5` and `d mod 5 >= o`) or (`o >= 5` and `d >= 5` and `d mod 5 >= o - 5`), else five-complement; `d < o` with `c = 10 - o`: ten-complement if (`c < 5` and `d mod 5 + c <= 4`) or (`c >= 5` and `d < 5` and `d mod 5 + c - 5 <= 4`), else combined. Every Move of a Digit_Step carries that Step's label; Digit_Steps with operand digit 0 produce no Move; Steps appear from the highest place to the lowest; `methods` is the distinct labels in order of first use. | Full grid | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.10, 3.5, 10.2, 10.7 |
| S3 | **Exhaustive rejection.** For every pair with an out-of-scope result, `solve` returns `ok: false` with `overflow` for `+` above 999 and `negative` for `-` below 0, and a non-empty message that does not contain "wrong" or "error". Edge inputs `-1`, `1000`, `1.5`, `NaN`, `Infinity`, `-Infinity`, `-0`, `Number.MAX_SAFE_INTEGER` and a non-`+`/`-` operator at runtime return `out-of-range` and never throw. | Full grid; a fixed list of edge values | 1.1 to 1.6, 3.6, 10.3, 10.4 |
| S4 | **Method coverage.** For each operator, at least one in-scope sum produces each of the four labels, and the test records which. Failing this would mean a method is untested. | Derived from the S2 pass | 10.6 |
| S5 | **Determinism and purity.** For random sums, two calls to `solve` give deeply equal results, and the input object is not mutated. A source scan of `solver.ts`, `sumParser.ts` and `sumJudge.ts` finds no `Date`, `Math.random`, `performance`, `document`, `window` or `fetch`. | `fc.record` of sums; file text scan | 1.8, 4.7 |
| S6 | **Parser round trip and whitespace.** For all `start`, operand 0..999 and operator, `parseSum(formatSum(sum))` equals `{ok: true, sum}`; adding any white space runs around the operator, before the first number, after the second, and a trailing `=`, `= ?`, `?` or `.` leaves the result unchanged; the word forms "plus" and "minus" in any letter case give the same sum as the symbols; U+2212 and U+2013 give the same sum as `-`. | `fc.integer`, `fc.constantFrom` operators and tails, `fc.stringOf(fc.constantFrom(' ', '\t'))` | 4.1, 4.2, 4.3, 4.9 |
| S7 | **Parser total and strict.** For every string (`fc.string`, `fc.fullUnicodeString`, and strings built from digits, signs and spaces), `parseSum` returns without throwing; strings with no digit give an error; strings with a digit run longer than 3 give `too-many-digits`; non-ASCII digits (Arabic-Indic, Tamil, fullwidth) never parse; strings longer than `MAX_SUM_TEXT_CHARS` give an error; the result is the same on a second call. | `fc.string`, `fc.fullUnicodeString`, structured generators | 4.4, 4.5, 4.6, 4.10, 9.11 |
| S8 | **Judge by value only.** For every sum, every board whose value equals the answer, and every trail (random lists of valid boards, empty, or malformed), `judgeSum` returns `correct`; its event code is `different-legal-method` only for `correct`; for the solver's own board sequence the code is `same-path`. | `fc.record`, board arbitraries from the 1000 states, trail arbitraries | 6.1, 6.2, 6.3, 6.11, 10.9 |
| S9 ✱ | **Mistake names the first differing rod.** For every sum and every board whose value differs from the answer, `judgeSum` returns `mistake / wrong-value` and `rod` equals the highest rod whose digit differs, computed in the test by an independent loop over the decimal digits of both values; `expected` and `actual` equal those digits; the hint contains the rod's name; the text contains no "wrong" word. | sums, boards | 6.6, 6.7, 10.9 |
| S10 | **Uncertain never decides.** For every sum, board and trail, if `lost`, `paused` or `midGesture` is set, the verdict is `uncertain` and never `correct` or `mistake`; a malformed board (wrong length, `upper` 2, `lower` 5, non-integers, `null`) is `uncertain / invalid-board`. | sums, flags, malformed-board arbitraries | 6.8, 6.9, 10.9 |
| S11 | **Judge determinism and path independence.** The same input gives the same verdict, and two different trails that end on the same board give the same `status`. | sums, boards, two trails | 6.10, 6.11, 10.9 |
| S12 ✱ | **Signature.** The path signature of the solver's own board sequence equals the signature of the same sum performed one bead at a time on the same rods in the same order, and differs from a sequence that visits the rods in a different order. | sums with at least two non-zero digit steps | 6.3 |
| S13 | **Demonstration steps.** For every sum in a sampled set (all 1000 starts with three random operands each, plus the edge sums), `askSteps` has one step per Digit_Step plus a start and an answer step; the first board is `stateOf(start)`; the last is `stateOf(answer)`; every caption names a rod in words and a method; every caption is non-empty text. The existing `demonstrate` output for every existing lesson item is unchanged (compared with a stored snapshot of the current output). | `fc.integer`, existing lesson file | 5.6, 5.7, 5.8 |
| S14 | **Resolve ask.** `resolveAsk` with `explicit: true` returns `message` for every parse error and rejection, with the message from `messages.ts`, and `item` otherwise, whose target `readTarget` accepts (kind, answer, rods 3, tag `ask`); with `explicit: false` an unparsable text gives `ignore`; text is never interpreted as markup (the output strings equal the template output exactly, even for input such as `<b>1</b> + 2`). | `fc.string`, formatted sums | 5.2, 5.3, 5.5, 9.12 |
| S15 | **Free practice leaves progress alone.** With the Lesson_Engine and the free-practice flow driven by fakes, for any sequence of asked sums and judged attempts, the Lesson_State, stars and progress row are equal to those of a run with no asked sums. | arbitrary sequences of asks and attempts, fake skeleton host | 5.11 |
| S16 ✱ | **Sources round trip and rejection.** For every valid manifest with a `sources` list (0 to 20 entries, any subset of optional fields, `https:` URLs), `parse(print(m))` equals `m` with order preserved; every manifest with an invalid `sources` value (not a list, entry not an object, no `title` or empty `title`, a non-string field, a `http:`, `javascript:` or malformed `url`, more than `MAX_SOURCES`, an unknown key) is rejected with an error naming the path. The reference is a hand-written table of invalid manifests with the expected paths. | `fc.array(fc.record(...))`, invalid-case table | 7.1 to 7.4, 7.10 |
| S17 | **Generic skeleton.** The info sheet shows the "How Bones knows this" line for any manifest with `sources`, omits it without, contains a link only where `url` exists, and uses text nodes (a title of `<img onerror=x>` appears as text). A source scan finds no app name or id in the changed skeleton files. | arbitrary titles; file scan | 7.5, 7.6, 7.7, 9.3, 9.12 |
| S18 | **Lesson file and README content.** `lesson.json` of Phantom Abacus contains exactly the four sources of the design and no other; every URL in `lesson.json`, `SOURCES.md` and the README of this app that mentions these sources is the one URL given; `README.md` contains "Reviewed by a soroban teacher: pending", the scope line and a link to `SOURCES.md`; `SOURCES.md` contains "to confirm with teacher". | file reads | 7.8, 7.9, 8.1 to 8.6, 10.12 |
| S19 | **Boundary.** The existing boundary check passes on the changed app files (no deep import, no camera, MediaPipe, audio or WebSocket, no `/server`), and flags a synthetic file that imports `skeleton/shell/...`. | file scan, existing check | 9.1, 9.2 |

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Sum text not a sum | Message from `messages.ts` in the bubble and live region; no demonstration; board and score unchanged | 4.5, 5.5 |
| Number with more than three digits, or longer than `MAX_SUM_TEXT_CHARS` | `too-many-digits` or `not-a-sum` message with an example | 4.5, 9.11 |
| Unsupported operator (`*`, `x`, `/`) | `unsupported-operator` message | 4.5 |
| Result above 999 | `overflow` message, no demonstration | 1.2 |
| Result below 0 | `negative` message, no demonstration | 1.3 |
| Operand or start out of 0..999, fractional, `NaN` | `out-of-range` message | 1.4, 1.5 |
| Speech transcript that is not a sum | Ignored by `freeInput`, handled by the normal transcript checker | 5.3 |
| Empty Ask field submitted | `not-a-sum` message | 4.5 |
| Learner's value right | `correct`; "Correct!" or the Method_Note | 6.2, 6.3 |
| Learner's value differs | `mistake` naming the first rod from the left; outline and text label; retry or reset with no limit | 6.6, 6.7, 6.12 |
| Tracking loss, low confidence, paused, gesture in progress | `uncertain`; nothing counted, no bead moved, tracking-loss banner as in theme.md | 6.8, 6.9 |
| Malformed board or trail in the event | Malformed board: `uncertain`. Malformed trail: correct value still `correct` with `different-legal-method` | 6.8 |
| `demonstrate` or `resolve` throws | Reported through the existing `diagnostic(scope, name, message)`; the skeleton falls back to the item's `demo` text and the learner sees a plain message; the lesson is unaffected | 5.5 |
| Camera or voice unavailable | Typed Ask field and keyboard board path still work | 5.4, 5.10 |
| Manifest `sources` invalid | Parser error naming the path, for example `sources[1].url must be an https URL` | 7.2, 7.3 |
| Info sheet with no `sources` | No line | 7.7 |
| Model rephrasing unavailable | Captions use the template text unchanged | 6.13 |

## Testing Strategy

- **Vitest** for unit tests and **fast-check** for the property tests S5 to S14 and S16. S1 to S4 are plain exhaustive loops, not random.
- **Exhaustive tests and speed (Req 10.5).** The full grid is 1,000,000 pairs per operator. S1 and S2 run the real `solve` on every pair and check it with an allocation-free integer checker (rods as ints, no objects per Move, no `applyMove` calls). The reference classifier of S2 is a table lookup over the 100 `(d, o)` pairs per operator, computed once from the rules of the property, so per-pair work is three table reads. The test file is set up with a named per-test timeout `EXHAUSTIVE_TIMEOUT_MS` (30000), and S3 reuses the same pass. Target: a few seconds on a developer laptop. If the first measured run is too slow for `npm test`, the fallback of Req 10.5 applies: the legality of the per-rod transitions is checked once over all 100 `(d, target)` pairs per operator, and the three-rod run uses a fast path that is itself asserted equal to `solve` on every pair with the result in scope where `start` and `operand` are multiples of 7 (about 20,000 pairs) plus all edge pairs. The choice and the measured time go in the test file header. The test must never be skipped silently.
- **Independent reference.** The S2 reference is written from the four rules of Req 2.4 and 2.5 in digit arithmetic and lives in `tests/solver.reference.ts`. It imports nothing from `solver.ts` and never uses bead state. S9 compares with a decimal-digit loop. S16 compares with a table of invalid manifests. correctness.md asks for a reference wherever one is possible.
- **Skeleton tests** use generic fixtures: a fake registration with a `freeInput` that returns each result kind, a manifest with `sources`. They never import an app.
- **Fakes.** The free-practice flow is driven by a fake host with a fake clock and fake interpreter events; no camera, DOM media or network is needed (Req 10.11).
- **Existing tests** (`apps/abacus/tests`, `skeleton/manifest`, `skeleton/shell`) must still pass unchanged. The additive `trail` field must not break them; property A7 (value judging for lesson items) is rerun as is.
- **Content checks** (S18) read `lesson.json`, `SOURCES.md` and `README.md` as text, so a source cannot be added, dropped or reworded without a test failing.
- **Manual release checks** (not automatable): the demonstration of a ten-complement and a combined sum read aloud by a person who knows the soroban; a keyboard-only walkthrough of the Ask field, demonstration and repeat; a camera run of one asked sum; screen-reader read-out of the captions and the info sheet line; Reduced_Motion check of the demonstration. Teacher review of the method rules is pending and is stated as such.

## Decisions made without the user

1. **A generic `freeInput` registration is added to the skeleton, which goes beyond Req 9.3.** Req 9.3 limits skeleton changes to the `sources` field, but Req 5.1 to 5.3 need a Tools tray entry, a transient practice item and a way to route a speech Transcript to the app, and the current skeleton has none of these (an `AppRegistration` can only judge the items in `lesson.json`). The simplest generic fit is one optional registration field with one result type. requirements.md is approved and unchanged, so this needs the user's confirmation. If the user refuses, the fallback is a reserved item in `lesson.json` plus the existing typed-answer control, and the demonstration of an asked sum would be limited to what a static item can show; that does not meet Req 5.6 for arbitrary sums.
2. **Asked sums are transient items, not manifest items.** They live only for one free-practice pass, so no lesson file changes per sum and progress is untouched (Req 5.11).
3. **The solver works on digits with recursion for carries.** One small recursive function per operator is the simplest code that handles cascades (carry onto 9, borrow from 0) with the same rules, and keeps the original step's label.
4. **Word operators need white space ("47 plus 38"), symbols do not.** "47plus38" is more likely a typo than speech output, and requiring the space avoids a looser regex.
5. **The Move type has an extra `place` field.** The glossary lists five fields. The sixth records which Digit_Step a Move belongs to, so captions can say "carry" and tests can check ordering without re-deriving it. It is additive and internal to the app.
6. **An operand of 0 is accepted and gives an empty sequence.** The answer equals the start value, there are no moves, and no method names are shown. The demonstration shows the start and answer steps with the caption "Adding 0 changes nothing" (or "Taking away 0..."). This is simpler than rejecting a valid sum.
7. **The path signature is coarse.** It compares which rods were worked on, in order, and the digit each reached. Comparing board states would label almost every honest attempt "different" because a learner moves one bead at a time. A learner who fixes their own slip sees the method note; that is accepted as harmless.
8. **The `sources` list holds only the four sources of the brief.** `note` stays unused in `lesson.json` so that nothing beyond the brief is written there. Where a detail is unknown, it is missing from the manifest and listed in `SOURCES.md` under "to confirm with teacher".
9. **The fourth source's `title` is a description, not an article title.** The parser requires a title and the brief gives none for Donlan and Wu. The text "Complementary numbers (Cognitive Development)" repeats only what the brief says; SOURCES.md marks the real title as to be confirmed. If the user prefers, the title can be relaxed to optional when `author` is present.
10. **`year` is a string**, so values such as "n.d." or "1954" need no number rules and the printer keeps the text exactly.
11. **Only `https:` URLs are accepted**, as in Req 7.3. Links open in a new tab with `rel="noopener noreferrer"`.
12. **The trail is added to the interpreter state and to the `attempt-end-input` payload**, not tracked by the skeleton. The interpreter already owns the board history, and an additive payload field keeps old consumers working.
13. **The exhaustive test runs the real solver on the whole grid with an integer checker**, and falls back to the table method only if measured time is too long (Req 10.5). Measuring first avoids weakening the test for a problem that may not exist.
14. **Message wording is fixed in one `messages.ts` table.** Rephrasing by the voice model is optional output and never changes a status. The templates avoid the words "wrong" and "error" except for the internal code name.
15. **Free practice shows the existing outline and label for a mistake and the tracking-loss banner for `uncertain`**, with no new visuals, so theme.md and accessibility.md are met by reuse.
16. **README worked examples come from the exhaustive tests**, so each example in the methods table is verified, and no example is taken from memory of a book.
17. **No tasks.md yet.** The user asked for design.md only.
