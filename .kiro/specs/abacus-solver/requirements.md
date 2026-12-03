# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

Phantom Abacus is the hero app of Ghost Tuition, whose pitch is "a skeleton that teaches from a trusted source". This spec adds three things so that the pitch is true in the app:

1. **Method solver.** A pure function that, given a start value and a `+` or `-` operand, produces the authentic soroban bead-move sequence, one operand digit at a time from the highest place to the lowest, using the direct, five-complement, ten-complement and combined (five-and-ten complement) rules. Scope: operands and results from 0 to 999 on 3 active rods.
2. **Ask Bones any sum.** The learner types a sum such as "47 + 38" or "120 - 45" (or says it through the existing transcript input of `.kiro/specs/skeleton-extensions`). Bones parses it, demonstrates the solver's moves on the bead board, and the learner repeats it. The learner is judged by the final value, not by the path.
3. **Sources.** A `sources` field in `lesson.json` (a generic manifest field), `apps/abacus/SOURCES.md`, and a "How Bones knows this" line in the info sheet.

All judging stays deterministic code (`correctness.md`). The solver, the parser and the judge are pure functions. The language model and Nova Sonic only phrase text from the structured result and never decide whether an answer is correct. Terms defined in `.kiro/specs/skeleton-core`, `.kiro/specs/skeleton-extensions` and `.kiro/specs/app-abacus` keep their meaning here.

The solver, parser and judge live in `apps/abacus`. Only the `sources` manifest field (parser, printer, info sheet line) is generic and lives in `/skeleton`, with no App names (`skeleton-boundary.md`). The App uses only `skeleton/index.ts`.

## Glossary

- **Rod**: One column of the soroban. Rods are numbered by place: rod 0 is ones, rod 1 is tens, rod 2 is hundreds.
- **Rod_Digit**: The value 0 to 9 shown on a Rod: 5 if the upper bead is toward the beam, plus the number of lower beads toward the beam.
- **Beam**: The bar that separates the upper bead from the lower beads. A bead is "toward the beam" when it counts toward the value and "away from the beam" when it does not.
- **Board_State**: The beads of the 3 active Rods, as in `apps/abacus/types.ts`.
- **Operand**: The second number of a sum, 0 to 999.
- **Operator**: `+` or `-`.
- **Sum**: A start value, an Operator and an Operand.
- **Solver_Scope**: Start value, Operand and result each 0 to 999 inclusive, on 3 active Rods.
- **Operand_Digit**: One digit of the Operand at a place, taken from the highest place to the lowest.
- **Digit_Step**: The moves that apply one Operand_Digit at its Rod. A Digit_Step with Operand_Digit 0 has no moves and is omitted.
- **Method**: One of `direct`, `five-complement`, `ten-complement`, `combined`.
- **Direct_Rule**: A Digit_Step is `direct` when the Operand_Digit can be added to (or taken from) the Rod_Digit by moving beads toward (or away from) the beam without any other bead moving the opposite way, and no carry or borrow is needed.
- **Five_Complement_Rule**: A Digit_Step with no carry or borrow that is not direct. Adding `o`: the upper bead moves toward the beam and `5 - o` lower beads move away (+5 - (5 - o)). Subtracting `o`: the upper bead moves away and `5 - o` lower beads move toward the beam (-5 + (5 - o)).
- **Ten_Complement_Rule**: A Digit_Step that carries or borrows 1 on the next higher Rod, where the matching change on the Rod itself (subtract `10 - o` when adding, add `10 - o` when subtracting) is direct.
- **Combined_Rule**: A Digit_Step that carries or borrows 1 on the next higher Rod, where the matching change on the Rod itself is not direct and so needs the five-complement as well.
- **Move**: One bead movement `{rod, bead, count, direction, method}`. `bead` is `upper` or `lower`. `count` is 1 for `upper` and 1 to 4 for `lower`. `direction` is `toward` or `away` (from the Beam). `method` is the Method of the Digit_Step the Move belongs to.
- **Move_Sequence**: The ordered list of Moves for a Sum.
- **Solver_Result**: Either `{ok: true, answer, moves, methods}` or `{ok: false, reason}`.
- **Solver_Reason**: A code and a learner-facing message for a rejected Sum: `overflow`, `negative`, `out-of-range`.
- **Sum_Text**: The text the learner types or says, for example "47 + 38".
- **Parsed_Sum**: `{start, operator, operand}` or a parse error.
- **Parse_Error**: A code and a learner-facing message for a Sum_Text that is not a Sum.
- **Sum_Attempt**: The learner's Board_State when the learner activates the check control, plus the list of Board_States committed since the demonstration (the Attempt_Trail).
- **Attempt_Trail**: The ordered Board_States the learner committed while repeating the Sum.
- **Sum_Verdict**: The result of judging a Sum_Attempt: status `correct`, `mistake` or `uncertain`, with a structured event.
- **Method_Note**: The text "Correct - we are practising the <method> method" shown when the learner's value is right but the Attempt_Trail differs from the solver's.
- **Source_Entry**: One element of the `sources` manifest field.
- **Info_Sheet**: The per-app sheet with the fuller disclaimer (`theme.md`).

## Requirements

### Requirement 1: Solver scope and rejection

**User Story:** As a learner, I want Bones to tell me clearly when a sum is outside what the abacus can show, so that I understand why it will not demonstrate it.

#### Acceptance Criteria

1. THE Solver SHALL accept a Sum only when the start value, the Operand and the result are all integers from 0 to 999 inclusive.
2. IF the Operator is `+` and the result is greater than 999, THEN THE Solver SHALL return `{ok: false}` with Solver_Reason `overflow` and a message stating that the 3-rod abacus shows 0 to 999.
3. IF the Operator is `-` and the result is less than 0, THEN THE Solver SHALL return `{ok: false}` with Solver_Reason `negative` and a message stating that this abacus does not show negative numbers.
4. IF the start value or the Operand is not an integer, or is less than 0, or is greater than 999, THEN THE Solver SHALL return `{ok: false}` with Solver_Reason `out-of-range`.
5. THE Solver SHALL NOT throw for any input of type number, including `NaN`, `Infinity` and negative zero, and SHALL return a rejection for each of them.
6. THE rejection messages SHALL be plain text, kind in tone, and SHALL NOT use the words "wrong" or "error".
7. THE README of the App SHALL state the Solver_Scope (0 to 999, 3 active rods).
8. THE Solver SHALL be a pure function: the same Sum always gives the same Solver_Result, and it reads no clock, random source, camera or network.

### Requirement 2: Soroban method sequence

**User Story:** As a learner of the real soroban technique, I want Bones to calculate rod by rod from the left, the way a teacher does, so that I learn the authentic method.

#### Acceptance Criteria

1. THE Solver SHALL process Operand_Digits from the highest place (hundreds) to the lowest (ones), and SHALL emit the Moves of a Digit_Step before the Moves of any lower-place Digit_Step.
2. WHEN an Operand_Digit is 0, THE Solver SHALL emit no Move for that place.
3. THE Solver SHALL label every Move with the Method of its Digit_Step.
4. THE Solver SHALL choose the Method of a Digit_Step for an addition by these rules, with `d` the Rod_Digit and `o` the Operand_Digit at the moment the Digit_Step starts:
   1. `direct` WHEN `d + o` is at most 9 and the beads can be moved without moving any bead the opposite way.
   2. `five-complement` WHEN `d + o` is at most 9 and `direct` does not apply.
   3. `ten-complement` WHEN `d + o` is at least 10 and removing `10 - o` from the Rod is `direct`.
   4. `combined` WHEN `d + o` is at least 10 and removing `10 - o` from the Rod is not `direct`.
5. THE Solver SHALL choose the Method of a Digit_Step for a subtraction by these rules:
   1. `direct` WHEN `d` is at least `o` and the beads can be moved without moving any bead the opposite way.
   2. `five-complement` WHEN `d` is at least `o` and `direct` does not apply.
   3. `ten-complement` WHEN `d` is less than `o` and adding `10 - o` to the Rod is `direct`.
   4. `combined` WHEN `d` is less than `o` and adding `10 - o` to the Rod is not `direct`.
6. WHEN a Digit_Step carries (addition) or borrows (subtraction), THE Solver SHALL emit the Move on the next higher Rod before the Moves on the Rod itself.
7. WHEN a carry or borrow reaches a Rod where applying it is itself a carry or borrow (for example carrying 1 onto a Rod showing 9, or borrowing 1 from a Rod showing 0), THE Solver SHALL apply it with the same rules on that Rod, and every Move it causes SHALL carry the Method of the original Digit_Step.
8. WITHIN one Rod, THE Solver SHALL emit the upper-bead Move before the lower-bead Moves, matching the order of the generated demonstration of `apps/abacus/demonstration.ts`.
9. THE Solver SHALL emit each Move as one bead type (`upper` or `lower`) on one Rod in one direction, with `count` 1 for `upper` and 1 to 4 for `lower`.
10. THE Solver SHALL return the ordered list of the distinct Methods used, in order of first use, with the result.
11. THE Solver SHALL NOT use `+0`, `-0` or a "no change" Move to pad a sequence.

### Requirement 3: Legality and correctness of the sequence

**User Story:** As a maintainer, I want to know that every demonstrated sequence is physically possible and reaches the right answer, so that Bones never teaches an impossible move.

#### Acceptance Criteria

1. FOR ALL Moves in a Move_Sequence, THE bead counts on every Rod SHALL stay within 0 to 4 lower beads and 0 to 1 upper bead after the Move.
2. FOR ALL Moves in a Move_Sequence, a Move toward the Beam SHALL need at least `count` beads available away from the Beam on that Rod, and a Move away from the Beam SHALL need at least `count` beads toward the Beam, at the moment of the Move.
3. FOR ALL Sums in the Solver_Scope, applying the Move_Sequence to the start Board_State SHALL give exactly the Board_State of the arithmetic answer.
4. FOR ALL Sums in the Solver_Scope, every Board_State between two Moves SHALL be a valid Board_State.
5. FOR ALL Sums in the Solver_Scope, THE Method of each Digit_Step SHALL equal the Method given by an independent reference classifier written in the test from the rules in Requirement 2, Acceptance Criteria 4 and 5, using digit arithmetic only and not the Solver's code.
6. FOR ALL Sums outside the Solver_Scope, THE Solver SHALL return a rejection.
7. THE Solver SHALL NOT touch any Rod above Rod 2.

### Requirement 4: Reading a sum from text

**User Story:** As a learner, I want to type or say a sum in a natural way, so that I can ask Bones about any sum I am curious about.

#### Acceptance Criteria

1. THE Sum_Parser SHALL accept Sum_Text of the form `<number> <operator> <number>` where a number is one to three decimal digits, and the Operator is `+`, `-`, the minus sign U+2212, the en dash U+2013, or the words `plus` or `minus` (case-insensitive).
2. THE Sum_Parser SHALL ignore leading, trailing and repeated white space, and SHALL accept no white space between a number and an Operator symbol.
3. THE Sum_Parser SHALL accept a trailing `=`, `= ?` or `?`, and a trailing full stop, as they come from typing or from speech to text.
4. THE Sum_Parser SHALL normalise Sum_Text with NFC before parsing, and SHALL accept the digits 0 to 9 only (no other script's digits).
5. IF the Sum_Text has more than three digits in a number, an unknown Operator, a missing number, more than one Operator, a decimal point, or a sign on a number, THEN THE Sum_Parser SHALL return a Parse_Error with a code (`not-a-sum`, `too-many-digits`, `unsupported-operator`) and a short message naming what to type, for example "Try a sum like 47 + 38".
6. THE Sum_Parser SHALL NOT throw for any string, including the empty string.
7. THE Sum_Parser SHALL be pure and deterministic and SHALL NOT call the Relay, a language model or any network.
8. THE Sum_Parser SHALL NOT decide whether the Sum is in the Solver_Scope; the Solver does (Requirement 1).
9. FOR ALL start values, Operators and Operands from 0 to 999, formatting a Sum to text and parsing it SHALL return the same Parsed_Sum (round trip), and inserting extra white space around the Operator SHALL NOT change the Parsed_Sum.
10. FOR ALL strings that contain no digit, THE Sum_Parser SHALL return a Parse_Error.

### Requirement 5: Ask Bones any sum

**User Story:** As a learner, I want to ask Bones a sum I choose and watch how it is done on the soroban, so that I can learn the method for any sum.

#### Acceptance Criteria

1. THE App SHALL offer an "Ask Bones a sum" control in the Tools tray, with a text label, operable by keyboard and by touch.
2. WHEN the learner submits Sum_Text, THE App SHALL parse it (Requirement 4) and then run the Solver (Requirement 1).
3. WHERE the App receives a Transcript with source `speech` through the transcript input slot of skeleton-extensions, THE App SHALL treat its text as Sum_Text in the same way as typed text.
4. THE typed path SHALL work with no microphone and no camera, and the voice path SHALL work only when the voice input is available; both SHALL give the same result for the same text.
5. IF the Sum_Text cannot be parsed or the Solver rejects the Sum, THEN THE App SHALL show the Parse_Error or Solver_Reason message in the speech bubble and in the live region, SHALL NOT start a demonstration, and SHALL keep the learner's board and score unchanged.
6. WHEN the Sum is accepted, THE App SHALL set the Board_State to the start value and SHALL demonstrate the Move_Sequence on the bead board using the generated board demonstration of `apps/abacus/demonstration.ts` (one board step per Digit_Step, with a caption naming the rod and the Method), and SHALL NOT use a recording.
7. THE demonstration captions SHALL name the Rod in words (ones, tens, hundreds), the bead action in words, and the Method (for example "Tens rod: carry 1 bead up (ten-complement method)"), and SHALL be shown on screen whether voice is on or off.
8. THE demonstration SHALL be labelled "Bones shows you", SHALL NOT alter what the Checker sees, and SHALL NOT be read by judging code.
9. WHEN the demonstration ends, THE App SHALL return the board to the start value and invite the learner to repeat the Sum, with the Operator, Operand and start value shown as text.
10. WHILE the learner repeats the Sum, THE App SHALL accept bead moves by camera (air), touch and keyboard, as in `.kiro/specs/app-abacus`.
11. THE App SHALL count an asked Sum as practice outside the lesson items: it SHALL NOT change the item progress row, the stars or the pass criteria of the lesson.
12. THE App SHALL send no Sum_Text to any server except as part of the existing Relay voice transcript path when the learner chose speech.

### Requirement 6: Judging the learner's answer by value

**User Story:** As a learner, I want to be told I am right whenever my final answer is right, even if I used a different legal method, so that I am not marked wrong for a valid way of calculating.

#### Acceptance Criteria

1. WHEN the learner activates the check control, THE Sum_Judge SHALL compare the value of the learner's Board_State with the arithmetic answer of the Sum, and no other quantity SHALL decide the status.
2. IF the learner's value equals the answer, THEN THE Sum_Judge SHALL return status `correct`.
3. IF the learner's value equals the answer and the Attempt_Trail is not equal to the solver's sequence of Board_States, THEN THE Sum_Judge SHALL return status `correct` with the structured event code `different-legal-method`, and THE App SHALL show the Method_Note "Correct - we are practising the <method> method", naming the Method that the Solver used for the Sum.
4. WHERE the Solver used more than one Method for the Sum, THE Method_Note SHALL name the Methods in order of first use, joined by "and".
5. THE App SHALL NOT use the word "wrong" or any equivalent, and SHALL NOT show a `--danger` outline, when the value is correct.
6. IF the learner's value differs from the answer, THEN THE Sum_Judge SHALL return status `mistake` with the structured event `{code: 'wrong-value', rod, expected, actual, hint}`, where `rod` is the first Rod, scanning from the highest place to the lowest, whose Rod_Digit differs from the answer's Rod_Digit.
7. THE mistake text SHALL name that Rod in words ("your tens rod shows 3, I expected 4"), and THE App SHALL outline the Rod and label it with text (`accessibility.md`).
8. IF the board is mid-gesture, or tracking is lost, or the Skeleton is in Paused_State, or the Board_State is not valid, THEN THE Sum_Judge SHALL return status `uncertain`, SHALL NOT return `mistake` or `correct`, and SHALL commit no bead move and no answer.
9. WHILE tracking is lost, THE App SHALL show the tracking-loss banner of `theme.md` and SHALL NOT count anything.
10. THE Sum_Judge SHALL be a pure function of the Sum, the Board_State, the Attempt_Trail and the tracking flags, and the same input SHALL always give the same Sum_Verdict.
11. THE Sum_Judge SHALL NOT compare the order of the learner's Moves to decide `correct` or `mistake`; the Attempt_Trail affects only the event code and the Method_Note.
12. WHEN the verdict is `mistake`, THE App SHALL allow the learner to retry from the current board or to reset to the start value, with no limit on retries and no penalty.
13. THE words that Bones says (voice) and shows SHALL come from the structured Sum_Verdict by deterministic text templates; the language model MAY rephrase them but SHALL NOT change the status, and its output SHALL NOT feed back into judging.

### Requirement 7: Sources in the manifest

**User Story:** As a parent or teacher, I want to see where Bones's method comes from, so that I can check it and trust it.

#### Acceptance Criteria

1. THE Lesson_Manifest SHALL accept an optional `sources` list of Source_Entries, each with `title` (required text) and the optional text fields `author`, `publisher`, `year`, `url` and `note`.
2. IF `sources` is present and is not a list, or an entry has no non-empty `title`, or a field has the wrong type, THEN THE Manifest_Parser SHALL return an error naming the field path.
3. IF a Source_Entry has a `url`, THEN THE Manifest_Parser SHALL accept only an `https:` URL and SHALL return an error naming the field path otherwise.
4. THE Manifest_Printer SHALL print `sources` so that parsing the printed manifest returns an equal manifest (round trip), preserving order.
5. THE `sources` field SHALL be generic: THE Skeleton SHALL contain no App name, App identifier or App-specific branch for it, and an App without `sources` SHALL behave as before.
6. THE Skeleton SHALL render `sources` in the Info_Sheet as one line headed "How Bones knows this" that names each source by title (and author when given), with the `url` as a link where present, reachable by keyboard with a visible focus indicator.
7. WHERE an App has no `sources`, THE Info_Sheet SHALL omit that line.
8. THE `lesson.json` of Phantom Abacus SHALL contain exactly these sources and no other:
   1. Takashi Kojima, "The Japanese Abacus: Its Use and Theory", Charles E. Tuttle, 1954, `https://archive.org/details/japaneseabacus00taka`.
   2. Heffelfinger and Flom, "Abacus: Mystery of the Bead" (no year, publisher or URL).
   3. Wikipedia, "Soroban" (no URL, year or other detail).
   4. Donlan and Wu, 2017, Cognitive Development, on complementary numbers (no title, page or URL).
9. THE Skeleton and the App SHALL NOT contain any other citation, page number, ISBN, quote or URL for these sources than those in Acceptance Criterion 8.
10. FOR ALL valid manifests with a `sources` list, printing then parsing SHALL return an equal manifest, and FOR ALL manifests with an invalid `sources` value, the Manifest_Parser SHALL reject it (fast-check).

### Requirement 8: SOURCES.md and README

**User Story:** As a reviewer, I want a plain list of what the method is based on and what is not yet verified, so that I can judge the app honestly.

#### Acceptance Criteria

1. THE repository SHALL contain `apps/abacus/SOURCES.md` listing the four sources of Requirement 7, Acceptance Criterion 8, with the fields that are known.
2. THE `SOURCES.md` SHALL mark every detail that was not verified, including which method rule each source supports, any edition, page number, title or URL not given in Requirement 7, as "to confirm with teacher", and SHALL NOT fill them in from memory.
3. THE `SOURCES.md` SHALL state that Phantom Abacus is a practice companion, not a replacement for a soroban teacher, and SHALL state the Solver_Scope.
4. THE README of the App SHALL contain the line "Reviewed by a soroban teacher: pending".
5. THE README SHALL state the Solver_Scope (0 to 999, 3 active rods), the four Methods in one table, the rule that the learner is judged by final value, and a link to `SOURCES.md`.
6. THE README SHALL list the limits honestly: the solver reproduces the rules of Requirement 2, it has not been reviewed by a teacher, and variants of technique that differ between teachers (for example the order of moves within a rod) are not covered.
7. THE Info_Sheet "How Bones knows this" line SHALL come from the `sources` field only and SHALL NOT claim a review that has not happened.

### Requirement 9: Boundary, accessibility and safety

**User Story:** As a maintainer, I want this feature to follow the repository's boundary and accessibility rules, so that every learner can use it and the template stays generic.

#### Acceptance Criteria

1. THE Solver, Sum_Parser and Sum_Judge SHALL live in `apps/abacus` and SHALL import only from `skeleton/index.ts` and from the App's own files.
2. THE App SHALL NOT access the camera, MediaPipe, audio, `WebSocket` or `/server` for this feature.
3. THE Skeleton changes SHALL be limited to the `sources` manifest field (types, parser, printer, Info_Sheet line) and SHALL contain no App names or identifiers.
4. THE "Ask Bones a sum" control, the Sum_Text input, the submit control and the check control SHALL be reachable and operable with the keyboard, with a visible focus indicator and an accessible name.
5. THE Sum_Text input SHALL have a visible label and SHALL show Parse_Error and Solver_Reason messages as text in a polite live region.
6. EVERY spoken prompt added by this spec SHALL have an on-screen caption.
7. THE App SHALL pair every colour-coded state with text, an icon, a shape or a position (`accessibility.md`).
8. WHERE Reduced_Motion is set or Motion is off, THE demonstration SHALL step through Digit_Steps with static highlights and no animated bead sliding, and SHALL advance on a "Next" control as well as by timer.
9. THE demonstration SHALL be pausable and repeatable by keyboard.
10. THE App SHALL define every threshold, count and limit it adds (for example the maximum Sum_Text length) as a named constant with a comment on how it was chosen.
11. THE App SHALL cap Sum_Text at a named maximum length before parsing and SHALL treat longer input as a Parse_Error.
12. THE App SHALL treat all Sum_Text as data, never as markup, and SHALL render it with text nodes only.

### Requirement 10: Test coverage

**User Story:** As a maintainer, I want exhaustive and property-based tests of the judging logic, so that regressions are found automatically and the answers are trustworthy.

#### Acceptance Criteria

1. THE App test suite SHALL include an exhaustive (not random) test over every in-scope pair (start, Operand) with start and Operand each 0 to 999 and the Operators `+` and `-` (one million pairs per Operator before the result filter), covering Requirement 3, Acceptance Criteria 1 to 5.
2. THE exhaustive test SHALL check, for every pair whose result is in 0 to 999, that every Move is legal (Requirement 3, Acceptance Criteria 1, 2 and 4), that applying the Moves to the start Board_State gives exactly the arithmetic answer (Criterion 3), and that each Digit_Step's Method equals the independent reference classifier's (Criterion 5).
3. THE exhaustive test SHALL check, for every other pair, that the Solver returns a rejection with the Solver_Reason `overflow` for `+`, or `negative` for `-` (Requirement 1, Acceptance Criteria 2 and 3).
4. THE exhaustive test SHALL also check out-of-range values around the edges (for example -1, 1000, 1.5, `NaN`, `Infinity`) and SHALL return a rejection for each (Requirement 1, Acceptance Criteria 4 and 5).
5. THE exhaustive test SHALL run fast enough for `npm test`: the reference classifier and the Solver SHALL work on precomputed digit tables or integers (no DOM, no rendering), and the test SHALL complete in a few seconds on a developer laptop. WHERE a single pass is still too slow, THE test MAY precompute the per-digit tables for all 100 Rod_Digit and Operand_Digit pairs per Operator and check the full three-rod sequences with a fast path that is verified against the table.
6. THE exhaustive test SHALL include a check that at least one in-scope Sum produces each of the four Methods, for both Operators, so that no Method is untested.
7. THE reference classifier in the test SHALL be written independently of the Solver's code and SHALL use only digit arithmetic.
8. THE App test suite SHALL include fast-check property tests of the Sum_Parser (Requirement 4, Acceptance Criteria 6, 9 and 10), run for at least 100 generated cases each.
9. THE App test suite SHALL include fast-check property tests of the Sum_Judge, run for at least 100 generated cases each, showing that: any Board_State whose value equals the answer gives `correct` whatever the Attempt_Trail; a value that differs gives `mistake` naming the first differing Rod from the left; `different-legal-method` appears only with `correct`; tracking loss or an invalid or mid-gesture board always gives `uncertain`; and the verdict is deterministic (Requirement 6).
10. THE Manifest_Parser tests SHALL include the `sources` property tests of Requirement 7, Acceptance Criterion 10.
11. THE test suites SHALL run without a camera, microphone, network or AWS credentials.
12. THE tests SHALL assert that `lesson.json` of Phantom Abacus lists exactly the four sources of Requirement 7, Acceptance Criterion 8, and that `README.md` contains "Reviewed by a soroban teacher: pending".

## Decisions made without the user

1. **Solver, parser and judge live in `apps/abacus`**, not in `/skeleton`. They are specific to soroban, and `/skeleton` has no use for them. Only the `sources` field is generic.
2. **Digits only in Sum_Text, plus the words `plus` and `minus`.** Spelled-out numbers ("forty-seven") are not parsed. Speech to text normally returns digits, and a number-word parser would add a language-dependent grammar. A sum that does not parse is a friendly Parse_Error with an example.
3. **Carries are part of the Digit_Step of the digit that causes them.** The operand is applied one digit at a time from the left, and a ten-complement or combined step also moves 1 bead on the next higher Rod (carry first, then the Rod itself). A cascade (carry onto 9, borrow from 0) uses the same rules and keeps the original step's Method label.
4. **The Method labels are defined by digit arithmetic** (Requirement 2) as the four rules in the brief. How each rule is named in the cited books has not been checked against them, so SOURCES.md says "to confirm with teacher" for it.
5. **Within a rod, the upper bead moves before the lower beads**, because the existing generated demonstration does this. Teachers may differ. The README lists this as a limit.
6. **The judge compares final value only.** The Attempt_Trail changes only the note shown ("Correct - we are practising the <method> method"), never the status.
7. **"Different legal method" means the learner's committed Board_States differ from the solver's sequence.** The board can only reach valid states, so every learner path is legal by construction.
8. **Asked sums do not touch lesson progress.** They are free practice in the Tools tray, so the stars and pass criteria stay a pure function of lesson attempts.
9. **Sources are listed as given.** Heffelfinger and Flom, Wikipedia and Donlan and Wu have no year, URL, title or page in the brief, so none is added. Which book supports which rule is "to confirm with teacher".
10. **`sources` is a plain list of titled entries** with optional author, publisher, year, url and note, and `https:` only for URLs. That is the smallest shape that fits the four sources.
11. **The Info_Sheet line is rendered by the Skeleton** from `sources`, under the generic heading "How Bones knows this", so any app can use it.
12. **The exhaustive test covers the full 1000 x 1000 grid for each Operator**, using integer and digit arithmetic with no rendering. If that is too slow, the fallback in Requirement 10, Acceptance Criterion 5 applies.
13. **Reduced motion uses static step-by-step highlights with a "Next" control**, the simplest replacement for sliding beads.
14. **No design.md or tasks.md yet.** This spec is requirements-first, and the user asked for the requirements document and config only.
