# Ghost Writer

A friendly ghost shows a letter or a short word (English and Tamil first). The child writes it with a finger or in the air, and the ghost checks the shape and stroke order with deterministic code. Then the ghost says the word and asks the child to say it back. For children aged 4 to 8. Ghost Writer is a practice companion, not a replacement for a teacher.

This README is built up task by task (`.kiro/specs/app-ghostwriter/tasks.md`). Sections that need real measurements or reviews are marked **(needs human)** and stay empty until a person has done them.

## Skeleton needs

Checked in task 1.1 against `skeleton/index.ts`, the manifest parser, `session/controller.ts`, `slots/router.ts` and `recap/*`.

| # | Addition | Exists? | Where / what is missing |
|---|---|---|---|
| G1 | Ordered steps: `Item.steps`, a step state in the session controller, `targetFor(item, ctx)` with a second argument | **Built (task 6)** | `skeleton/session/steps.ts` (reducer), `skeleton/manifest/steps.ts` (parser), `slots/router.ts` (step gating), `session/controller.ts` (wiring). An Item with `steps` needs no hand recording. `stepNoun` in the manifest sets the progress word ("Letter"). `StepContext` is exported by `skeleton/index.ts`. |
| G2 | Stroke guide and `guideModes` | **Built (task 7)** | `skeleton/strokes/guide.ts` (model), `guideDraw.ts` (drawing on a `CanvasLike`), `guideView.ts` (control and demonstration); `guideModes` is parsed and printed with the manifest. The visual check at 320, 900 and 1280 px is task 7.5 (needs human). |
| G3 | `beatBpm` on `RecapRequest`, beat player, read recap aloud | **Built (task 8)** | `skeleton/recap/beat.ts` (pattern, fade, stop rule), `beatPlayer.ts` (player), `webBeatAudio.ts` (Web Audio), `chant.ts` and `chantView.ts` (controls and the visual beat), a `recap_speak` message in `skeleton/voice/events.ts`, and the relay's read-aloud turn in `server/src/connection.ts`. Listening checks are task 8.7 (needs human). |
| G4 | Step progress text | **Built (task 6.4)** | The progress line, the live-region text after each finished step, the step prompt, and the talk control's language preselect are on the lesson screen. |

What already exists and is reused: the Touch_Canvas, the air pen with loss handling, Done, Clear and Undo (shown because the App registers a stroke Checker and no Interpreter), the typed answer, Push_To_Talk, the `ghost` Coach_Skin, the recap flow, Practice_Test_Mode (`practiceTest` plus `?test=1`), `normaliseStrokes` and `normaliseTranscript`.

## Findings

- **Reading aloud is best effort (task 8.5).** Amazon Nova 2 Sonic has no mode that speaks a given text word for word. Its input events take a text turn (`USER`, cross-modal) and answer with speech; the `SYSTEM_SPEECH` role only controls how Hindi is written in transcripts (checked in the Nova 2 Sonic user guide, "Handling input events with the bidirectional API"). The relay therefore sends the recap text in a data block with a system prompt that says to read it word for word, as it already does for other lines. The model may still change a word. The text on screen is the recap; the voice is an extra. The `caption` messages show what was actually said.
- **No new AWS permission is needed.** The read-aloud turn uses the same Sonic stream and the same IAM action as every other spoken turn, so no policy file changed and nothing was created in AWS.
- **A reading cannot be cancelled.** The relay protocol has no message to stop a turn once it started. "Stop" ends the beat and the visual row at once; the voice finishes its sentence (at most the read-aloud timeout of 60 s). Turning the voice off in the top bar discards the audio. A cancel message would be a later protocol change.
