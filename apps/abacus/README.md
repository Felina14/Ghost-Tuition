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
