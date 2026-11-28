# Ghost Writer

A friendly ghost shows a letter or a short word (English and Tamil first). The child writes it with a finger or in the air, and the ghost checks the shape and stroke order with deterministic code. Then the ghost says the word and asks the child to say it back. For children aged 4 to 8. Ghost Writer is a practice companion, not a replacement for a teacher.

This README is built up task by task (`.kiro/specs/app-ghostwriter/tasks.md`). Sections that need real measurements or reviews are marked **(needs human)** and stay empty until a person has done them.

## Skeleton needs

Checked in task 1.1 against `skeleton/index.ts`, the manifest parser, `session/controller.ts`, `slots/router.ts` and `recap/*`.

| # | Addition | Exists? | Where / what is missing |
|---|---|---|---|
| G1 | Ordered steps: `Item.steps`, a step state in the session controller, `targetFor(item, ctx)` with a second argument | No | `AppRegistration.targetFor` takes `(item)` for stroke and transcript Checkers; `lessonScreen.ts` wraps it with one argument; the router judges any Transcript or Done without a step. Built by task 6. |
| G2 | Stroke guide and `guideModes` | No | No guide drawing, no `guideModes` in `LessonManifest`. Built by task 7. |
| G3 | `beatBpm` on `RecapRequest`, beat player, read recap aloud | No | `RecapRequest` has only `plainText` and `creativeStyle`; no beat player or recap-speech event in `skeleton/voice/events.ts`. Built by task 8. |
| G4 | Step progress text | No | Part of G1 (task 6.4). |

What already exists and is reused: the Touch_Canvas, the air pen with loss handling, Done, Clear and Undo (shown because the App registers a stroke Checker and no Interpreter), the typed answer, Push_To_Talk, the `ghost` Coach_Skin, the recap flow, Practice_Test_Mode (`practiceTest` plus `?test=1`), `normaliseStrokes` and `normaliseTranscript`.

## Findings

None yet.
