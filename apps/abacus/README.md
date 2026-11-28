# Phantom Abacus

Phantom Abacus teaches the soroban with Bones. It is a practice companion, not a replacement for a teacher.
The spec is in `.kiro/specs/app-abacus/`. This file is filled in further as the tasks are done.

## Skeleton needs

Checked against `skeleton/index.ts`, `skeleton/types/` and the manifest parser (task 1.1). A missing item is a generic Skeleton feature
to specify and build separately. The App draws nothing itself and works around nothing (requirement 19.3).

| # | Addition | Status | Evidence |
|---|---|---|---|
| S1 | Rod board, with an exported layout function | **missing** | No rod board component or layout export in `skeleton/`. |
| S2 | Prompt tokens (ghost numbers, Banish) | **missing** | No prompt-token component in `skeleton/`. |
| S3 | Zone guide with a beam line | **missing** | No zone or band declaration in the manifest types or shell. |
| S4 | `context` Interpreter_Input | **missing** | `InterpreterInput` has `frame`, `key`, `stroke`, `attempt-end`, `transcript` only. |
| S5 | Items with `demo` and no `recording` | **missing** | The parser reports `items[n].recording` as an error for any App with a landmarker. |
| S6 | Practice-test mode (generic) | not built yet | Built in this spec, task 13. |
| S7 | Featured App and hero action (generic) | not built yet | Built in this spec, task 14. |

What this blocks (from `tasks.md`): task 9.3 (blocked on S1, S2, S3); the context cases of task 9.2 and the Interpreter's `context` input
(S4); the manifest parse check of task 11.5 (S5). The pure logic of tasks 2 to 8 does not depend on any of them and can be built now.
If S4 is not built, the design's fallback is to start every attempt at 0 and drop requirement 2.7 and 11.2; if S5 is not built, record a hand demonstration per Item in Author Mode (needs a person).

## More Skeleton needs found while building the App

Found in tasks 9 and 10. None of them is worked around with App code.

| # | Need | Status | Notes |
|---|---|---|---|
| S8 | A "Show me the abacus" help control | **missing** | Requirement 14.8. The Skeleton has no control that raises the support level for one Item and records it as helped, and the Lesson_Engine has no `helped` record. The typed-answer control does exist and is shown for this App's inputs (`touch`, `air`, `voice`), so the non-voice path is covered (14.2, 14.9, 18.3). |
| S9 | An App theme hook | **missing** | `theme.css` is scoped to `[data-app='abacus']`, but the lesson stage does not set a `data-app` attribute yet. Until it does (a generic attribute carrying the manifest id), the decoration does not show. Nothing breaks without it. |
| S10 | Support level for the answer Checker | **missing** | The transcript Checker cannot tell the support level, and the typed-answer control is shown at every level. A correct typed answer therefore also counts when the beads are visible. It is still the right answer, so this is accepted for now. |

## Notes for the manifest (task 11)

- `speechLanguages` must use a code the Skeleton knows (`en-US` or `en-IN`), not `en` as the design text shows.
- Captions and the live-region text are in `captions.ts` (`describeState`, `supportCaption`, `demoCaption`, `CAPTIONS`). The Skeleton reads the live-region text from `committed(state).live.text`, once it reads `committed` at all (S1).
