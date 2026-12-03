# Implementation Plan

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Conventions for every task

- Follow `.kiro/steering` (skeleton-boundary, correctness, tech, accessibility, theme, structure, sign-accuracy, product). No App names or App ids in `/skeleton`. No `any` in the public API types. Ghost Writer and Air Braille stay hidden and are not touched.
- Requirement numbers (`Req n.m`) refer to `.kiro/specs/abacus-solver/requirements.md`. `S<n>` refers to the numbered Correctness Properties in `design.md` (S1 to S19). Existing properties (skeleton-core P1 to P57, app-abacus A1 onward) must keep passing.
- Each fast-check property is one test, in a file next to the module it tests, run with at least 100 cases. `numRuns` is already set once by `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file. Do not set it per test. S1 to S4 are **exhaustive** loops, not random, as the spec says.
- Pure logic is written and tested first. The solver, parser, judge and demonstration builder import only types from the skeleton, run in Node, and read no clock, random source, DOM, camera, microphone or network. Tests need no camera, microphone, network or AWS credentials (Req 10.11).
- Every named constant is added with a comment giving its rationale from the design's constants table (app constants in `apps/abacus/constants.ts`, skeleton constants in `skeleton/constants.ts`) (Req 9.10).
- Existing code is changed only where `design.md` says so. Keep all existing tests passing after every task, including the existing `demonstrate` output for every current lesson item.
- Do not invent any citation, page number, ISBN, quote or URL. Use only the four sources in Req 7.8. Mark anything unverified "to confirm with teacher".
- Tasks marked **(needs human)** cannot be completed or verified by an automated agent. They need a real camera, microphone, a person looking at the screen, or a soroban teacher. Do the code part where one is listed, then leave the human check open.
- Do not commit or run git, deploy, or create AWS resources as part of any task unless the user asks. Put no credentials or secrets in any file.
- Task 7 depends on the user approving the generic `freeInput` skeleton addition (design Decision 1). If it is refused, stop at task 7 and ask before continuing.

## Tasks

- [x] 1. Constants, types and messages (pure)
  - [x] 1.1 Add the constants
    - In `apps/abacus/constants.ts`: `SOLVER_RODS`, `MAX_SUM_TEXT_CHARS`, `MAX_SOLVER_MOVES`, `MAX_TRAIL_LENGTH`, `ASK_ITEM_ID_PREFIX`, `ASK_TAG`, `METHOD_NAMES`, each with its rationale comment. Reuse the existing `MAX_ANSWER` (999) as the scope bound.
    - In `skeleton/constants.ts`: `MAX_SOURCES`, `MAX_SOURCE_FIELD_CHARS`, each with a rationale comment.
    - Extend the existing constants tests so every new constant has a rationale comment and a value in its documented range.
    - _Requirements: 1.1, 9.10, 9.11, 7.2_
  - [x] 1.2 Define the app types in `apps/abacus/types.ts` (or a new `solverTypes.ts`)
    - `Method`, `Operator`, `Sum`, `Move` (with `place`), `SolverReason`, `SolverResult`, `ParseErrorCode`, `ParseResult`, `SumVerdict`, `JudgeInput`. All readonly, serialisable, no `any`.
    - _Requirements: 2.3, 2.9, 4.5, 6.2, 6.6, 6.8_
  - [x] 1.3 Write `apps/abacus/messages.ts`
    - One table of every learner-facing sentence of the design (`overflow`, `negative`, `out-of-range`, `not-a-sum`, `too-many-digits`, `unsupported-operator`, `correct-same`, `correct-different`, `wrong-value`, `tracking-loss`), as template functions of structured data. Rod names come from `hints.ts` (`rodLabel`, `ROD_NAMES`). `correct-different` names the methods in order of first use, joined by " and ", and ends with "Correct - we are practising the <method> method".
    - A unit test scans every template output for "wrong", "error" and "incorrect" and fails on a match.
    - _Requirements: 1.2, 1.3, 1.6, 4.5, 6.3, 6.4, 6.5, 6.7, 6.13_

- [x] 2. Soroban method solver (pure) with exhaustive tests
  - [x] 2.1 Implement `apps/abacus/solver.ts`
    - `solve(sum): SolverResult`, total and pure. Validation order: out-of-range (non-finite, non-integer, negative, above 999, `-0`, unknown operator at runtime), then `overflow` for `+`, then `negative` for `-`. No throw for any number input.
    - Digit steps from the hundreds place to the ones place; skip zero digits. Separate small recursive functions for `+` and `-`; carry or borrow first, then the rod itself; cascades (carry onto 9, borrow from 0) apply the same rules and keep the original step's label. A guard returns `out-of-range` if a cascade ever passes rod 2.
    - `setDigit(rod, from, to)`: upper-bead move first, then one lower-bead move with `count = |l1 - l0|`. `classify` by the design's table, with `isDirect` meaning no bead moves opposite to another.
    - Return `answer`, `moves` (each with `rod`, `bead`, `count`, `direction`, `method`, `place`) and `methods` (distinct labels in order of first use). An operand of 0 returns ok with empty `moves` and `methods`.
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.8, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11_
  - [x] 2.2 Write the independent reference classifier in `apps/abacus/tests/solver.reference.ts`
    - Written from the rules of Req 2.4 and 2.5 in digit arithmetic only, on `(startDigit[place], operandDigit[place])`, as in S2. It must not import from `solver.ts` and must not use bead state.
    - Add a small self-check of the reference on hand-picked digit pairs: `3 + 2` five-complement, `1 + 3` direct, `7 + 4` ten-complement, `7 + 6` combined, and the mirror cases for `-`.
    - _Requirements: 3.5, 10.2, 10.7_
  - [x] 2.3 Write S1, the exhaustive legality and answer test (`apps/abacus/tests/solver.exhaustive.test.ts`)
    - Every `start` 0..999, `operand` 0..999 and operator, result in scope. An integer-only checker, with no allocation per Move and no `applyMove` call: counts within 0..1 upper and 0..4 lower after each Move, beads available before each Move, valid intermediate boards, the final board equals `stateOf(answer)`, the answer equals the test's own arithmetic, no rod above 2, Move count at most `MAX_SOLVER_MOVES`. Record the maximum Move count found.
    - Set a named per-test timeout `EXHAUSTIVE_TIMEOUT_MS` (30000). Measure the run time and write it in the file header. If it is too slow for `npm test`, apply the Req 10.5 fallback described in design.md "Testing Strategy" and note the choice in the header. Never skip the test silently.
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.7, 10.1, 10.2, 10.5_
  - [x] 2.4 Write S2, the exhaustive method-label test
    - Same grid and pass as S1 where possible. Labels equal the reference classifier's; every Move of a Step carries the Step's label; zero operand digits give no Move; Steps run from the highest place to the lowest; `methods` lists distinct labels in order of first use.
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.10, 3.5, 10.2, 10.7_
  - [x] 2.5 Write S3 (exhaustive rejection) and S4 (method coverage)
    - S3: every out-of-scope pair gives `overflow` for `+` and `negative` for `-`, with a message free of "wrong" and "error"; edge inputs (`-1`, `1000`, `1.5`, `NaN`, `Infinity`, `-Infinity`, `-0`, `Number.MAX_SAFE_INTEGER`, a runtime operator other than `+` and `-`) give `out-of-range` and never throw.
    - S4: for each operator, at least one in-scope sum produces each of the four labels. Record one example per label and operator for the README (task 10).
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.6, 10.3, 10.4, 10.6_
  - [x] 2.6 Write S5, the determinism and purity property
    - Random sums give deeply equal results on two calls and the input is not mutated. A source scan of `solver.ts`, `sumParser.ts` and `sumJudge.ts` finds no `Date`, `Math.random`, `performance`, `document`, `window` or `fetch`.
    - _Requirements: 1.8, 4.7_

- [x] 3. Sum parser (pure)
  - [x] 3.1 Implement `apps/abacus/sumParser.ts`
    - `parseSum(text)` and `formatSum(sum)`. Pipeline per the design: length cap, NFC, trim, optional trailing `=`, `= ?`, `?` and `.`, the symbol form with ASCII `[0-9]`, `+`, `-`, U+2212 and U+2013, and the word form (`plus`, `minus`, case-insensitive, white space required). Error codes `not-a-sum`, `too-many-digits`, `unsupported-operator`, with messages from `messages.ts`. Never throws, for any input including non-strings. Does not check scope.
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 9.11_
  - [x] 3.2 Write S6, the round trip and whitespace property
    - `parseSum(formatSum(sum))` returns the same sum for all operands and operators; extra white space, trailing tails, word operators in any case, and U+2212 or U+2013 leave the result unchanged.
    - _Requirements: 4.1, 4.2, 4.3, 4.9, 10.8_
  - [x] 3.3 Write S7, the totality and strictness property
    - For `fc.string` and `fc.fullUnicodeString` and structured strings, `parseSum` never throws, is deterministic, gives an error for strings with no digit, gives `too-many-digits` for a digit run longer than 3, never accepts non-ASCII digits (Arabic-Indic, Tamil, fullwidth), and rejects text longer than `MAX_SUM_TEXT_CHARS`.
    - _Requirements: 4.4, 4.5, 4.6, 4.10, 9.11, 10.8_

- [x] 4. Sum judge (pure)
  - [x] 4.1 Implement `apps/abacus/sumJudge.ts`
    - `judgeSum(input): SumVerdict` with the decision order of the design: tracking flags (`uncertain`), solver not ok (`uncertain / invalid-target`), board validation (`uncertain / invalid-board`), value compare (`correct`, with `same-path` or `different-legal-method` from the path signature), otherwise `mistake / wrong-value` naming the highest rod whose digit differs, with `expected`, `actual` and a hint from `messages.ts`.
    - `signature(boards)`: a list of `(rod, resultingDigit)` entries, merging consecutive changes on the same rod. A missing or malformed trail never changes the status and counts as a different path only when the value is right.
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.10, 6.11, 6.13_
  - [x] 4.2 Write S8, S9, S10 and S11 next to the judge
    - S8: right value is always `correct` for any trail; `different-legal-method` only with `correct`; the solver's own board sequence gives `same-path`.
    - S9 (reference): a wrong value gives `mistake / wrong-value` with the rod found by an independent decimal-digit loop, matching `expected` and `actual`, hint containing the rod name, no "wrong" word.
    - S10: `lost`, `paused` or `midGesture` always gives `uncertain`; malformed boards (wrong length, `upper` 2, `lower` 5, non-integers, `null`) give `uncertain / invalid-board`.
    - S11: deterministic; two trails that end on the same board give the same status.
    - _Requirements: 6.1, 6.2, 6.3, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 10.9_
  - [x] 4.3 Write S12, the signature property
    - The signature of the solver's own board sequence equals that of the same sum done one bead at a time on the same rods in the same order, and differs from a run that visits the rods in a different order (sums with at least two non-zero digit steps).
    - _Requirements: 6.3_

- [x] 5. Generated demonstration and the ask resolver (pure)
  - [x] 5.1 Export `boardOf` from `apps/abacus/demonstration.ts` and write `apps/abacus/askDemo.ts`
    - `askSteps(sum, solved)`: a start step, one board step per Digit_Step (board after all of the Step's Moves, highlight on the Step's place, caption from `describeMove` of each Move then "(<method> method)"), and an answer step. `describeMove` names the rod in words and the bead action in plain words, and says "carry" or "borrow" for a Move whose `rod` differs from `place`. A sum with operand 0 gives the start and answer steps with a caption saying nothing changes.
    - Make `demonstrate(item)` call `askSteps` only when the item's target has the `ask` tag and describes a solvable sum. Every other item takes the existing path unchanged.
    - _Requirements: 5.6, 5.7, 5.8, 5.9_
  - [x] 5.2 Write `apps/abacus/ask.ts`
    - `resolveAsk({text, source, explicit}): FreeInputResult`. `parseSum` then `solve`. With `explicit: true` every parse error or rejection gives `{kind: 'message'}`. With `explicit: false` an unparsable text gives `{kind: 'ignore'}`. A success gives `{kind: 'item'}` with the id `ask-<start>-<plus|minus>-<operand>`, the label, a `target` of `{kind: 'add'|'subtract', start, operands: [operand], answer, rods: 3, tags: ['ask']}` accepted by `readTarget`, `demo` lines from `askSteps`, and `pass: {consecutiveCorrect: 1}`. Text is never put into markup.
    - _Requirements: 5.2, 5.3, 5.5, 9.12_
  - [x] 5.3 Write S13 and S14
    - S13: for all 1000 starts with three random operands each, plus the edge sums, `askSteps` has one step per Digit_Step plus start and answer; first board `stateOf(start)`, last `stateOf(answer)`; every caption is non-empty, names a rod in words and a method. A stored snapshot proves `demonstrate` output for every existing lesson item is unchanged.
    - S14: `resolveAsk` results for random strings and formatted sums as in the design, and a hostile string such as `<b>1</b> + 2` appears only as plain text in the output.
    - _Requirements: 5.2, 5.3, 5.5, 5.6, 5.7, 5.8, 9.12_

- [x] 6. Interpreter trail and rule wiring (app)
  - [x] 6.1 Add the Attempt_Trail to `apps/abacus/interpreter.ts`
    - `AbacusState.trail`: append the board after each `bead-moved`, empty it on `rods-reset` and on a new item, cap at `MAX_TRAIL_LENGTH` by dropping the oldest. Add `trail` to the `attempt-end-input` payload as a JSON array of the existing `stateJson`. Lost or low-confidence frames still emit nothing, so the trail never grows from them. Existing events and existing consumers do not change.
    - Extend the existing interpreter tests for the trail, and rerun A4 (tracking loss never changes beads) and A5 (determinism) unchanged.
    - _Requirements: 6.3, 6.8, 6.9_
  - [x] 6.2 Wire `apps/abacus/rules.ts`
    - For an `attempt-end-input` on an item whose target has the `ask` tag: build the `Sum` from the target, call `judgeSum` with the event's `state`, `trail` and the tracking flags, and map the verdict to a Check_Result (status, structured event, hint). For every other item the existing path runs unchanged; rerun A7 as is.
    - Add the `noticeFor` text for `different-legal-method` from `messages.ts`, and the caption for `mistake` with the existing outline and label data.
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 6.7, 6.8, 6.12, 6.13_

- [x] 7. Skeleton: generic `freeInput` and free practice
  - [x] 7.1 Confirm the design decision with the user before writing code
    - `freeInput` goes beyond the wording of Req 9.3 (design Decision 1). Ask the user to approve it. If it is refused, stop and ask which fallback to use.
    - _Requirements: 5.1, 9.3_
  - [x] 7.2 Add `FreeInputResult` and the optional `freeInput` field to `AppRegistration`, and export the types from `skeleton/index.ts`
    - Types only first, readonly, no `any`, no App names. Add a type test.
    - _Requirements: 5.1, 9.3_
  - [x] 7.3 Build the free-practice flow (pure core behind a thin host interface)
    - Core reducer: offer each final Transcript to `freeInput.resolve` with `explicit: false` first (on `ignore` it continues to the normal transcript checker); the Tools tray field calls it with `explicit: true`. On `item`: run the demonstration through `registration.demonstrate(item)`, reset the board to the item's start, use the normal interpreter and `onAppEvent(event, item)`, show the result, then return to the lesson at the item the learner left. On `message`: show it in the bubble and live region and change nothing else. A free-practice pass writes nothing to Lesson_State, the progress row, stars, the recap or the practice log.
    - Any throw in `resolve`, `demonstrate` or `onAppEvent` goes to `diagnostic(scope, name, message)` and falls back to a plain message.
    - _Requirements: 5.2, 5.3, 5.5, 5.6, 5.9, 5.10, 5.11, 5.12, 9.2_
  - [x] 7.4 Write S15, the free-practice isolation property, with a fake host and fake clock
    - For any sequence of asked sums and judged attempts, Lesson_State, stars and the progress row equal those of a run with no asked sums. Use a generic fixture app, never Phantom Abacus.
    - _Requirements: 5.11, 10.11_
  - [x] 7.5 Run the existing skeleton-core and skeleton-extensions tests unchanged
    - _Requirements: 9.3_

- [ ] 8. UI: Tools tray control, demonstration and captions
  - [x] 8.1 Render the free-input control in the Tools tray
    - A visible label (`freeInput.label`), hint text, a text field and a submit button, in the existing Tools tray (collapsed by default, `aria-expanded` and `aria-controls`, Esc closes and returns focus). Operable by keyboard and touch, visible `:focus-visible`, accessible names, 44px hit areas, errors in a polite live region. Built with `createElement` and text nodes only, never `innerHTML`. Shown only when the app registers `freeInput`. Disabled with a text reason while a demonstration is playing.
    - Registration in `apps/abacus/index.ts` supplies the label "Ask Bones a sum" and a hint such as "Try 47 + 38 or 120 - 45".
    - _Requirements: 5.1, 5.4, 5.5, 9.4, 9.5, 9.12_
  - [x] 8.2 Check the demonstration player for the asked sum
    - The demo is labelled "Bones shows you", captions show whether voice is on or off, pause and repeat work by keyboard, Reduced_Motion or Motion off steps through Digit_Steps with static highlights and a "Next" control. Fix only the generic player where a gap appears, with no App names.
    - Add jsdom tests for the control (keyboard submit, error text in the live region, disabled reason) and for reduced-motion stepping.
    - _Requirements: 5.7, 5.8, 5.9, 9.6, 9.7, 9.8, 9.9_
  - [x] 8.3 Show the verdicts
    - Correct with the same path: "Correct!" with a check icon. Correct with a different path: the Method_Note, no `--danger` outline. Mistake: the first differing rod outlined with `--danger` and a text label, retry and reset available with no limit. Uncertain: the existing tracking-loss banner, nothing counted. Every state pairs colour with text, icon or shape.
    - _Requirements: 6.3, 6.5, 6.7, 6.9, 6.12, 9.7_
  - [ ] 8.4 Check an asked sum by camera, touch and a spoken sum **(needs human)**
    - Needs a real camera and microphone. Ask a sum by typing and by speaking; repeat it with air gestures, touch and keys; try a different legal path; trigger tracking loss; check the bubble, captions and banner on screen. Record any gaps found.
    - _Requirements: 5.3, 5.4, 5.10, 6.3, 6.8, 6.9_

- [x] 9. Skeleton: generic `sources` manifest field and info sheet line
  - [x] 9.1 Add `SourceEntry` and `sources` to the manifest types, and `sources` to the parser's root keys
    - Validate as in the design: a list of at most `MAX_SOURCES` objects, unknown keys rejected, `title` required and non-empty after trim, every field a string of at most `MAX_SOURCE_FIELD_CHARS`, `url` parsed with `new URL` and `https:` only. Every error names the path, for example `sources[2].url`.
    - _Requirements: 7.1, 7.2, 7.3, 7.5_
  - [x] 9.2 Print `sources` in the Manifest_Printer
    - After `lessonNotes`, with entry keys in the fixed order `title, author, publisher, year, url, note`, absent fields omitted, list order preserved.
    - _Requirements: 7.4_
  - [x] 9.3 Render the "How Bones knows this" line in the info sheet
    - Find the existing info sheet renderer in `skeleton/shell/`. One line per sheet: "How Bones knows this: " then each source as "Author, Title (Publisher, Year)" using only the fields given, separated by semicolons, with the title as a link (`rel="noopener noreferrer"`, `target="_blank"`) only when `url` exists. Text nodes only. No line when `sources` is absent or empty. The line says nothing about review.
    - _Requirements: 7.5, 7.6, 7.7, 8.7, 9.12_
  - [x] 9.4 Write S16 and S17
    - S16: valid manifests with 0 to 20 sources round trip with order kept; a table of invalid manifests (not a list, entry not an object, missing or empty title, non-string field, `http:`, `javascript:` and malformed URLs, more than `MAX_SOURCES`, an unknown key) is rejected with the expected path.
    - S17: the line appears for any manifest with `sources` and not otherwise, has a link only where `url` exists, and shows a title such as `<img onerror=x>` as text. A source scan finds no app name or id in the changed skeleton files.
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7, 7.10, 9.3, 9.12_

- [ ] 10. Content and docs
  - [x] 10.1 Add `sources` to `apps/abacus/lesson.json`
    - Exactly the four entries of the design's "Source data" and no other: Kojima (title, author, publisher Charles E. Tuttle, year "1954", the archive.org URL given), Heffelfinger and Flom ("Abacus: Mystery of the Bead", no other field), Wikipedia "Soroban" (no other field), Donlan and Wu (year "2017", the title field as in design Decision 9). No other citation, page number, ISBN, quote or URL.
    - Run the existing manifest validation on `lesson.json`.
    - _Requirements: 7.8, 7.9_
  - [x] 10.2 Write `apps/abacus/SOURCES.md`
    - The four sources with the fields known from the brief. A "To confirm with teacher" list: which source supports which method rule, editions and pages, the Donlan and Wu article title and details, and URLs for Heffelfinger and Flom and for the Wikipedia entry. The practice-companion statement and the Solver_Scope. Nothing filled in from memory.
    - _Requirements: 8.1, 8.2, 8.3_
  - [x] 10.3 Update `apps/abacus/README.md`
    - The scope line (0 to 999, 3 active rods); a table of the four methods with one worked example each, taken from the examples recorded by S4 so they are verified by the tests; the rule that the learner is judged by final value; how to ask a sum (typed, spoken, keyboard); a link to `SOURCES.md`; the honest limits (order of moves within a rod differs between teachers, rules written from digit arithmetic, not reviewed by a teacher, no negative numbers or sums above 999); and the line "Reviewed by a soroban teacher: pending". Keep the practice-companion statement.
    - _Requirements: 1.7, 8.4, 8.5, 8.6_
  - [x] 10.4 Write S18, the content test
    - `lesson.json` contains exactly the four sources; every URL in `lesson.json`, `SOURCES.md` and the README that concerns these sources is the one URL given; `README.md` contains "Reviewed by a soroban teacher: pending", the scope line and a link to `SOURCES.md`; `SOURCES.md` contains "to confirm with teacher".
    - _Requirements: 7.8, 7.9, 8.1, 8.2, 8.4, 8.5, 10.12_
  - [ ] 10.5 Soroban teacher review of the rules, the captions and the sources **(needs human)**
    - Needs a person who teaches the soroban. Ask them to check the four method definitions, the carry and borrow order, the order of moves within a rod, the wording of the captions, and which source supports which rule. Record the outcome in `SOURCES.md`; change "pending" to "reviewed" only after a teacher has actually reviewed it. Do not fill any gap from memory.
    - _Requirements: 8.2, 8.4, 8.6_

- [ ] 11. Final checks
  - [x] 11.1 Run `npm test` and `npm run build`
    - S1 to S19 are present and map to the requirements in design.md; the exhaustive tests finish within their timeout and fast enough for `npm test`; all fast-check properties run at least 100 cases; existing properties (P1 to P57, A1 onward) still pass; the snapshot of existing `demonstrate` output is unchanged. Nothing in the suite needs a camera, microphone, network or AWS call.
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11, 10.12_
  - [x] 11.2 Run the boundary check (S19)
    - `/skeleton` has no App names, ids or App-specific branches in the changed files; the app files import only `skeleton/index.ts` and their own files, and use no camera, MediaPipe, audio, `WebSocket` or `/server`. A synthetic file with a deep skeleton import is flagged.
    - _Requirements: 9.1, 9.2, 9.3_
  - [x] 11.3 Run `npm run stats` and check Ghost Writer and Air Braille are unchanged and still hidden
    - _Requirements: 9.3_
  - [ ] 11.4 Full accessibility and Reduced_Motion pass **(needs human)**
    - Keyboard-only use of the Ask control, the demonstration controls (pause, repeat, Next) and the board; screen reader read-out of the captions, the verdicts and the info sheet line; `prefers-reduced-motion` and the Motion toggle for the demonstration; text contrast; every spoken prompt captioned; a visual check that the mistake outline and label are clear and that no "wrong" wording appears.
    - _Requirements: 5.7, 6.5, 6.7, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9_
