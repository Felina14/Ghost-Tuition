# Ghost Writer

A friendly ghost shows a letter or a short word (English and Tamil first). The child writes it with a finger or in the air, and the ghost checks the shape and stroke order with deterministic code. Then the ghost says the word and asks the child to say it back. For children aged 4 to 8. Ghost Writer is a practice companion, not a replacement for a teacher.

This README is built up task by task (`.kiro/specs/app-ghostwriter/tasks.md`). Sections that need real measurements or reviews are marked **(needs human)** and stay empty until a person has done them.

## Skeleton needs

Checked in task 1.1 against `skeleton/index.ts`, the manifest parser, `session/controller.ts`, `slots/router.ts` and `recap/*`.

| # | Addition | Exists? | Where / what is missing |
|---|---|---|---|
| G1 | Ordered steps: `Item.steps`, a step state in the session controller, `targetFor(item, ctx)` with a second argument | **Built (task 6)** | `skeleton/session/steps.ts` (reducer), `skeleton/manifest/steps.ts` (parser), `slots/router.ts` (step gating), `session/controller.ts` (wiring). An Item with `steps` needs no hand recording. `stepNoun` in the manifest sets the progress word ("Letter"). `StepContext` is exported by `skeleton/index.ts`. |
| G2 | Stroke guide and `guideModes` | **Built (task 7)** | `skeleton/strokes/guide.ts` (model), `guideDraw.ts` (drawing on a `CanvasLike`), `guideView.ts` (control and demonstration); `guideModes` is parsed and printed with the manifest. The visual check at 320, 900 and 1280 px is task 7.5 (needs human). |
| G3 | `beatBpm` on `RecapRequest`, beat player, read recap aloud | No | `RecapRequest` has only `plainText` and `creativeStyle`; no beat player or recap-speech event in `skeleton/voice/events.ts`. Built by task 8. |
| G4 | Step progress text | **Built (task 6.4)** | The progress line, the live-region text after each finished step, the step prompt, and the talk control's language preselect are on the lesson screen. |

What already exists and is reused: the Touch_Canvas, the air pen with loss handling, Done, Clear and Undo (shown because the App registers a stroke Checker and no Interpreter), the typed answer, Push_To_Talk, the `ghost` Coach_Skin, the recap flow, Practice_Test_Mode (`practiceTest` plus `?test=1`), `normaliseStrokes` and `normaliseTranscript`.

## Findings

None yet.
