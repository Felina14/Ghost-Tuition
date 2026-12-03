# Design Document

> Note (4 Dec 2026): Bones Sign, Ghost Writer and Air Braille (repo-cleanup), and hand tracking, Author Mode, voice and the server (lean-skeleton), described here were removed; the git history keeps them. Ghost Tuition is now touch and keyboard only, with two apps and Bones as the only teacher.

## Overview

This design adds three generic parts to the Skeleton built under `skeleton-core`: **input slots** (touch strokes, air-pen strokes, transcripts), a **coach skin** (Bones or a friendly ghost), and a **session recap** (deterministic text, with an optional Bedrock creative text). It reuses the skeleton-core gate, Checker and Interpreter hosts, Lesson_Engine, Avatar, Voice_Coach and Relay, and adds new modules beside them. Nothing else is added.

Design goals, in priority order:

1. **Correctness is still deterministic code.** A Stroke, a Transcript and a Recap_Text carry no verdict. Only a registered Checker or Interpreter turns a Stroke or Transcript into a Check_Result or App_Event, and only that result can change Lesson_State (Req 9, 14). Transcribe, Nova Sonic and Bedrock produce text that is either an input to a deterministic checker (Transcribe, after the learner's own speech) or display-only (Bedrock).
2. **One stroke slot.** Touch and air-pen build the same `Stroke` type through one capture pipeline, so a Checker cannot tell them apart except by an inert `source` tag (Req 3.4, 4.15).
3. **Tracking loss and pause are never a mistake.** Air-pen strokes, transcripts and touch strokes all pass the same gate as frames (Req 3.8, 6.15, 9.7).
4. **Credentials live only in `/server`.** The browser sends structured messages. The relay holds the instance role and calls Amazon Transcribe streaming and Amazon Bedrock (Req 7.9, 13.8).
5. **Lean.** Two fixed skins, one recap panel, no new Voice_Event types, no stroke matcher, no letter animation (Decisions 4 and 17 below; letter animation is left out, requirements Decision 15).

Steering inputs followed: skeleton-boundary.md (apps get only types, registration and Interpreter or Checker inputs; no pointer, canvas, microphone or WebSocket handle), correctness.md (three statuses, `uncertain` when in doubt, named constants, tests that go beyond round trips), accessibility.md (keyboard path for every control, captions, colour never alone, reduced motion), theme.md (bone-white skeletons, one learner accent, friendly-spooky), tech.md (no secrets in the client, voice degrades to text, Context7 or AWS documentation for current APIs), structure.md.

## Architecture

### Module layout

New code only. Existing modules change as noted.

```
/skeleton
  index.ts            # adds types, Input_Slot checker/interpreter declarations, recap registration, constants Apps may read
  constants.ts        # adds the constants in "Named constants" below
  types/              # adds stroke.ts, transcript.ts, recap.ts, coach.ts (types only)
  strokes/            # strokeTypes, normalise (pure), builder (pure point filter), touchCapture, airPen, attempt buffer, controls UI
  transcript/         # normaliseTranscript (pure), pushToTalk client (reuses voice/mic), typed input, deliver (slot router)
  slots/              # slot router: gate-aware delivery of Stroke, Normalised_Strokes and Transcript to Checker / Interpreter host
  coach/              # CoachSkin interface, bones.ts, ghost.ts, captions use displayName
  recap/              # buildRecap (pure), plainRecap (pure), resolveRequest (pure), flow (impure, injected relay and clock), panel UI
  gate/               # (changed) cameraless mode when the App declares no landmarkers
  checker/            # (changed) Checker generic over its input; registry keyed by (appId, slot)
  interpreter/        # (changed) three new input kinds
  lesson/manifest     # (changed) inputs, penHand, speechLanguages, coach fields; recording optional
  avatar/             # (changed) draws the coach through CoachSkin; draws the air-pen trail
  voice/events.ts     # (changed, type only) audio_start purpose, transcript, recap_request, recap_text, unavailable scope, coach field
/server/src
  transcribe.ts       # Transcribe streaming session (SDK behind an interface)
  recap.ts            # Bedrock Converse call (SDK behind an interface)
  limits.ts           # (changed) new relay constants
  config.ts           # (changed) TRANSCRIBE_REGION, BEDROCK_REGION, BEDROCK_MODEL_ID
  iam/                # (changed) policy documents
```

Dependency direction is unchanged: `apps/*` → `skeleton/index.ts`; `skeleton` imports nothing from `apps/*` code; `server` imports only `import type` from `skeleton/voice/events.ts`. `recap/` imports no Lesson_Engine action creators (checked by a test, as for `voice/`).

### Runtime data flow

```
pointer events (Touch_Canvas) ─────────────────────────────┐
camera → Tracker → Session Gate ─ Active frames ─► airPen ─┤  Stroke_Builder (point filter, caps)
                                                           ▼
                                           Stroke  (source: 'touch' | 'air')
                                                           │
                                  slots/ router (gate-aware: Active only)
                          ┌────────────────────────────────┼─────────────────────────┐
                          ▼                                ▼                         ▼
              Interpreter host (stroke input)   Attempt buffer (strokes)      Avatar (trail)
                                                  │ Done → normaliseStrokes
                                                  ▼ not normalisable → prompt only
                                         runChecker (slot 'stroke')

mic (Push_To_Talk) ─► Relay ─► Transcribe streaming ─► partial: caption only
                                                        final:   Transcript ─► slots/ router ─► runChecker (slot 'transcript') or Interpreter host
typed answer ───────────────────────────────────────────────► Transcript ───────┘

Check_Result / App_Event ─► Lesson_Engine ─► Voice_Coach, Avatar (skin-independent)

lesson end ─► buildRecap(snapshot) ─► Plain_Recap shown now ─► [optional] Relay ─► Bedrock ─► Creative_Recap shown if in time
                         (read-only; no path back into the Lesson_Engine)
```

## Components and Interfaces

### Public types

```ts
type StrokeSource = 'touch' | 'air';
interface StrokePoint { readonly x: number; readonly y: number; readonly t: number }
interface Stroke { readonly source: StrokeSource; readonly points: readonly StrokePoint[] }   // same type for both sources

interface NormalisedStroke { readonly points: readonly StrokePoint[] }                         // no source: a Checker cannot depend on it
interface NormalisedStrokes { readonly strokes: readonly NormalisedStroke[] }

type SpeechLanguage = 'en-IN' | 'en-US' | 'ta-IN' | 'hi-IN';
interface Transcript { readonly text: string; readonly language: SpeechLanguage; readonly source: 'speech' | 'typed'; readonly timestamp: number }

type CoachSkinId = 'bones' | 'ghost';
interface SessionRecap {
  readonly lessonId: string; readonly coach: CoachSkinId;
  readonly learned: readonly string[];       // Item labels, manifest order
  readonly practise: readonly string[];      // Item labels, manifest order
  readonly totals: { readonly attempts: number; readonly mistakes: number };
}
type RecapStyle = 'rhyme' | 'story';
interface RecapRequest { readonly plainText: string; readonly creativeStyle?: RecapStyle }
type RecapGenerator = (recap: SessionRecap) => RecapRequest;                                    // pure
```

All are readonly, serialisable and contain no `any` (Req 1.9).

### Manifest additions (Req 1, 6, 10)

New optional fields in `lesson.json`:

```json
{ "inputs": ["touch", "air", "voice"], "penHand": "right", "speechLanguages": ["en-IN", "ta-IN"], "coach": "ghost" }
```

Parser rules, all returning errors that name the field path (and value where stated):

| Rule | Req |
|---|---|
| `inputs` values must be `touch`, `air` or `voice`; error names the unknown value | 1.2 |
| `air` requires `hands` in `landmarkers` | 1.3 |
| `landmarkers` may be empty (and `normalisation` absent) only when `inputs` contains `touch` or `voice` and not `air`; otherwise the skeleton-core rules 15.7 and 15.9 apply | 1.4 |
| `inputs` contains `voice` ⇒ `speechLanguages` non-empty, each in `en-IN, en-US, ta-IN, hi-IN`; error names path and code | 6.3 |
| `penHand` ∈ `left, right`, only with `air` | 3.1 |
| `coach` ∈ `bones, ghost`, default `bones` | 10.1, 10.2 |
| Item `recording` becomes optional. It is required only if the App declares a landmarker (a demonstration needs one); skeleton-core 15.3 still applies to any path that is given | Decision 6 |

`target` on an Item (existing `JsonObject`) is the target for stroke and transcript checkers, for example `{ "expected": "cat" }`. The Manifest_Printer writes the new fields in a fixed key order so the round trip holds (P43).

### Stroke type, capture and normalisation (Req 2, 3, 4)

**Stroke_Space.** Requirement text names pixels for touch and image-width units for air. One constant must serve both (Req 3.4), so the design maps touch to the same unit before any limit applies: touch `x`, `y` are CSS pixels divided by the Touch_Canvas CSS width ("width units", y not rescaled). Air-pen points use image-width units too (see below). Normalisation removes the unit, so a Checker is unaffected (Decision 3).

**Stroke_Builder** (pure): `appendPoint(partial, point) → partial'`.
- Drops a point closer than `MIN_STROKE_POINT_DISTANCE` to the previous kept point (Euclidean). The first point is always kept.
- When the stroke holds `MAX_STROKE_POINTS` points the builder reports `full`; the capture layer ends and delivers the stroke (Req 2.7). A further pen-down starts a new stroke.
- The same builder serves both sources (Req 3.4). Timestamps `t` come from the event or frame, never from a clock call in the builder.

**Touch capture** (`touchCapture.ts`, browser-bound, behind a `PointerSource` interface so tests use a fake):
- `pointerdown` of the primary pointer (`isPrimary`) starts a Stroke and calls `setPointerCapture`. Other pointers are ignored while a stroke is open (Req 2.4).
- `pointermove` appends points (using `getCoalescedEvents()` when present for smoother lines). `pointerup` ends and delivers the Stroke. `pointercancel` discards it and delivers nothing (Req 2.5). `lostpointercapture` without `pointerup` is treated as `pointerup`.
- The canvas has `touch-action: none` (Req 2.6), `tabindex="0"`, an `aria-label` that states what to write, and a visible `:focus-visible` outline from tokens (Req 2.10). It is not the only way to answer: Requirement 5's typed-answer control is always shown next to it.
- The module keeps no pixel data. The drawn trail is redrawn from the in-memory Stroke_Attempt and cleared at lesson end (Req 2.11).
- Pointer events are ignored, and any stroke in progress is discarded, while the gate is not `Active` (Calibrating or Paused). Cameraless Apps are always `Active` (see below).

**Air-pen** (`airPen.ts`, pure core plus a thin controller):
- Input: each frame the gate delivered in `Active`, plus the Pen_Control state. It reads the `raw` frame, finds the hand whose anatomical side equals `penHand` and takes landmark `HAND_INDEX_TIP = 8` (a MediaPipe model constant, next to `HAND_WRIST`).
- Point: `x = (1 − raw.x)` and `y = raw.y / raw.aspect`, in image-width units. The reflection puts the point in the learner's view, so a letter written in the air reads like the same letter written by finger (Req 3.5). `y / aspect` makes the two axes the same unit (image y is a fraction of height; height = width / aspect). The reflection is applied to Stroke_Space only and never touches the labels or sides used by `penHand` (Req 3.6, P6 in skeleton-core still holds).
- No point is added when the pen hand is missing, or the frame is low-confidence or not normalisable (Req 3.7). These frames never reach the controller because the gate drops them; the check is also in the pure core so the property test can feed it unfiltered frames (P37).
- Pen-down edge: Pen_Control inactive → active starts a stroke; active → inactive ends and delivers it (Req 3.3).
- Gate effects: on `Paused` or Tracking_Loss while a stroke is open, the controller discards the open stroke and keeps completed ones (Req 3.8). The Skeleton adds `penHand` to the Required_Parts for `air` Apps (see Decision 7), so a pen hand that leaves the view pauses the lesson after `LOSS_DEBOUNCE_WINDOW_MS`. During the debounce window the UI shows "Pen hand not visible" with an icon (Req 3.9).
- **Pen_Control**: a button (`aria-pressed`) and the key `P` (press-and-hold, or tap to toggle when the button has focus). The text states "Pen down" or "Pen up" with an icon, in addition to colour (Req 3.10). The key is ignored while focus is in a text field.
- **Trail drawing**: the Avatar draws the Stroke_Attempt and the open stroke as a polyline in the learner accent colour with a dashed line style in addition to colour. Under Reduced_Motion there is no glow and no fade (Req 3.12).

**Attempt buffer** (`strokes/attempt.ts`, pure reducer): `{ strokes: readonly Stroke[] }` with actions `add(stroke)`, `undoLast`, `clear`, `done`. `done` returns the Stroke_Attempt and empties the buffer.

**Stroke_Normalisation** `normaliseStrokes(strokes: readonly Stroke[]): NormalisedStrokes | null` (pure):

1. Collect all points of all strokes. If there are none, return `null`.
2. `minX, minY, maxX, maxY` over all points; `w = maxX − minX`, `h = maxY − minY`, `s = max(w, h)`.
3. If `s < MIN_STROKE_EXTENT`, return `null` (not normalisable, Req 4.9).
4. For every point: `x' = (x − minX) / s`, `y' = (y − minY) / s`, `t` unchanged.
5. Output keeps stroke count, stroke order, per-stroke point count and timestamps (Req 4.8), and drops `source`.

Why this is invariant: translating all points by `(a, b)` moves `minX, minY` by the same `(a, b)`, so `x − minX` is unchanged. Scaling all points by `k > 0` scales `minX` and `s` by `k`, so the ratio is unchanged. The longer side maps to exactly 1 and the shorter to at most 1, and every coordinate falls in `[0, 1]` (Req 4.13). A single scale for x and y preserves the aspect ratio of the shape (a thin vertical stroke stays thin).

Floating-point: tests compare with a tolerance of `1e-9` relative after scaling by factors in `[0.1, 10]` and translations in `[−1000, 1000]`.

**Delivery** (`slots/`, pure routing plus injected hosts):
- Every completed Stroke is added to the buffer and, if the App has an Interpreter, delivered to it as `{kind:'stroke', t, stroke}` (Req 4.6).
- **Done** → `normaliseStrokes(buffer)`. If `null`, show "Please write a bit bigger" (text with icon) and do not call the Checker (Req 4.9). Otherwise, for an App with a stroke Checker, call `runChecker(slot 'stroke', normalised, target)`; for an App with an Interpreter, deliver `{kind:'attempt-end', t}`.
- **Clear** and **Undo-last-stroke** act on the buffer only and deliver nothing (Req 4.3, 4.4). For Interpreter-only Apps they are hidden, because the Interpreter owns its own accumulation (Decision 8).
- The router drops everything when the gate is not `Active` (Req 9.7) and resets nothing in the Lesson_Engine.

### Cameraless Apps and the gate (Req 1.4, 1.5)

The gate's initial state is chosen from the manifest. With an empty `landmarkers` list the gate is created in `Active` with `cameraless = true`: it never enters `Explaining`, `Calibrating` or `Paused`, the watchdog does not run, the Tracker is never created, and the camera permission flow is not shown. Every other gate transition is unchanged. This is the one amendment to skeleton-core Requirements 3, 7 and 15 and is limited to Apps without landmarkers.

### Checker and Interpreter extensions (Req 9)

```ts
type InputSlot = 'frame' | 'stroke' | 'transcript';
interface InputBySlot { frame: readonly NormalisedFrame[]; stroke: NormalisedStrokes; transcript: Transcript }

interface Checker<TTarget, TSlot extends InputSlot = 'frame'> {
  check(input: InputBySlot[TSlot], target: TTarget): CheckResult;     // pure, deterministic
}
```

- `registerChecker(appId, checker, slot = 'frame')` stores per `(appId, slot)`. A duplicate `(appId, slot)` is rejected with an error naming the id and slot (Req 11.3 of skeleton-core, Req 9.5). Existing calls keep working because `slot` defaults to `'frame'`.
- `AppRegistration` gains `strokeChecker?` and `transcriptChecker?`, shaped like `checker?`: `{ checker, targetFor(item) }`.
- `runChecker` is generic over the slot and keeps its guard: catches throws, validates with `validateCheckResult`, and converts any violation to `uncertain` with a diagnostic naming the Checker (Req 9.5, skeleton-core 11.7, 11.8). It is not called when the gate is not `Active`, or when the input is not normalisable.
- A Transcript delivered to an App with neither a transcript Checker nor an Interpreter is discarded with a diagnostic naming the App and no state change (Req 9.2).
- `InterpreterInput` gains three kinds, all with a timestamp and no other source of time:

```ts
| { kind: 'stroke'; t: number; stroke: Stroke }
| { kind: 'attempt-end'; t: number }
| { kind: 'transcript'; t: number; transcript: Transcript }
```

  The host rules of skeleton-core hold unchanged: inputs are delivered only in `Active`; entering `Paused` resets the gesture and emits nothing; throws and invalid events are handled as before.
- **The Lesson_Engine is not reachable from a Transcript or Stroke except through a `CheckResult`** (or an `AppEvent` mapped by the App's `onAppEvent`). `slots/` imports no Lesson_Engine action creators. A test statically checks the import graph (Req 9.1, 9.4, P38).
- **Transcript path to the Checker.** The only function that can deliver a Transcript is `slots.deliverTranscript(t)`. It (1) checks the gate is `Active`, (2) checks the slot exists, (3) calls `runChecker` or the Interpreter host, (4) returns the validated `CheckResult` to the Lesson_Engine glue, exactly as for frames. There is no other export (Req 9.1).

### Transcript input (Req 6, 8)

**`normaliseTranscript(text: string): string`** (pure): `text.normalize('NFC').trim()`, then cut to `MAX_TRANSCRIPT_CHARS` code points (using `Array.from`, so a character outside the Basic Multilingual Plane is not split). Nothing else: no case folding, no punctuation removal, no script handling (Req 8.2, 8.3; Decision 9). It is idempotent because NFC is idempotent, `trim` is idempotent and cutting a string already within the limit is the identity (cutting after trim can only produce a string that ends in whitespace, so trim is applied again after the cut).

**Push_To_Talk client** (`pushToTalk.ts`), reusing `voice/mic.ts`:

| State | Meaning |
|---|---|
| `Idle` | No capture |
| `Explaining` | First use only: message on why the microphone is needed (Req 6.5) |
| `Recording` | Capturing 16 kHz mono PCM, chunks of at most 100 ms, `audio_start` sent with `purpose: 'answer'` and the chosen language |
| `Waiting` | `audio_end` sent, waiting for the final `transcript` (at most `TRANSCRIPTION_TIMEOUT_MS`, the existing relay constant, mirrored as `TRANSCRIPT_WAIT_MS` on the client) |
| `Failed` | Mic denied, no mic, relay `unavailable` with scope `transcribe`, or wait timed out; typed-answer control stays available |

- Press-and-hold or activate-to-toggle; the control is a `button` with `aria-pressed`, a visible label "Hold to talk" or "Stop", and a recording icon (Req 6.7, 6.8). Key: `T`, ignored in text fields.
- After `MAX_PUSH_TO_TALK_MS` the client stops as if released (Req 6.9).
- Partial `transcript` messages go to the Caption_Panel as "Hearing: …" (labelled live preview). They never reach `slots/` (Req 6.11).
- The final message becomes one Transcript with `source: 'speech'` after `normaliseTranscript`. An empty result shows "I did not catch that, please try again", delivers nothing and changes nothing (Req 6.13). Exactly one Transcript or none is produced per push-to-talk (Req 6.14).
- If the gate leaves `Active` while `Recording` or `Waiting`, the capture is stopped, the relay is told with `audio_end`, and any later final message for that `id` is dropped (Req 6.15).
- The language selector is a native `select` that lists only the manifest's `speechLanguages`, each as `Name (code)`; the language is fixed at `audio_start` and cannot change during a capture.
- Audio is held only in the worklet chunk queue and is discarded after send (Req 6.16).

**Typed answer** (`typedAnswer.ts`): a native `input` plus a `button`, shown for Apps declaring `voice`, `touch` or `air` (Req 5, 8.1). The submit delivers a Transcript with `source: 'typed'` and the selected language (the first `speechLanguages` entry, or `en-US` when the App has none).

### Relay protocol additions (Req 7, 13)

The protocol stays at `v: 1`. Changes are additive except that `audio_start` now requires `purpose` (Req 7.1). Types live in `skeleton/voice/events.ts` (type-only, shared). Each side validates incoming messages with its own validator.

**Client → Relay**

| `type` | Fields | Notes |
|---|---|---|
| `audio_start` | `id`, `sampleRate: 16000`, `format: "pcm_s16le"`, `purpose: "question" \| "answer"`, `language?` | `language` is required, and one of `en-IN`, `en-US`, `ta-IN`, `hi-IN`, when `purpose` is `answer`. For `question` the existing Nova Sonic path is used and `language` is ignored |
| `audio_chunk`, `audio_end` | unchanged | Chunks for an `answer` stream go to Transcribe |
| `recap_request` | `id`, `coach: "bones" \| "ghost"`, `style: "rhyme" \| "story"`, `language`, `learned: string[]`, `practise: string[]` | Labels only. At most `RECAP_MAX_LABELS` per list, each cut to `RECAP_LABEL_MAX_CHARS` |

Voice_Events (`lesson-start`, `mistake`, `success`, `question`) gain a required `coach: "bones" | "ghost"` field (Req 10.14).

**Relay → Client**

| `type` | Fields | Notes |
|---|---|---|
| `transcript` | `id`, `text`, `language`, `final` | Partial results have `final: false`. Exactly one message with `final: true` is sent per answer stream (Req 7.5, 7.6). No judging field |
| `recap_text` | `id`, `text` | Cut to `MAX_RECAP_CHARS` (Req 13.4) |
| `unavailable` | `reason`, `retryable`, `scope?: "voice" \| "transcribe" \| "recap"`, `id?` | `scope` defaults to `voice`, so skeleton-core clients keep their behaviour. Only `voice` switches the Voice_Coach to text-only (skeleton-core 21.7). `transcribe` and `recap` affect only their own feature (Req 7.7, 13.6) |

Language codes sent to Transcribe are exactly the four values above (BCP-47 form, as the Transcribe `LanguageCode` parameter takes them).

### Relay: Transcribe streaming (Req 7)

Verified against the Amazon Transcribe Developer Guide ("Supported languages and language-specific features") through the AWS documentation MCP:

| Language | Code | Streaming | Region constraint |
|---|---|---|---|
| English, Indian | `en-IN` | yes | none listed |
| English, US | `en-US` | yes | none listed |
| Hindi, Indian | `hi-IN` | yes | none listed |
| Tamil | `ta-IN` | yes (`*`) | not available in af-south-1, ap-northeast-1, ap-southeast-5, ap-southeast-7, cn-northwest-1 |

Streaming from JavaScript uses the AWS SDK for JavaScript v3 `@aws-sdk/client-transcribe-streaming` (documented as supported for streaming).

- **Region.** The relay reads `TRANSCRIBE_REGION` (default `AWS_REGION`). Nova Sonic, Bedrock and Transcribe may use different Regions, so each has its own setting. A constant `TRANSCRIBE_NO_TAMIL_REGIONS` holds the five Regions above. For `ta-IN` in one of them the relay answers `unavailable {scope: 'transcribe', retryable: false}` without calling AWS, and logs one warning at startup. A runtime API error (access denied, language not supported) maps to the same message, so the list is only an early exit; if the documentation changes, the API error still protects the learner.
- **One stream per connection** (Req 7.12). On `audio_start{purpose:'answer'}` the relay validates `language`, opens `StartStreamTranscriptionCommand` with `LanguageCode`, `MediaSampleRateHertz: 16000`, `MediaEncoding: 'pcm'` and an async-iterable `AudioStream` fed from `audio_chunk` messages (base64 decoded, size-checked against `MAX_ANSWER_AUDIO_BYTES`). `audio_end` closes the input iterable. No automatic language identification is used (Req 7.4).
- **Results.** Each result with `IsPartial = true` becomes `transcript{final:false, text}` with that result's first alternative. Non-partial results are appended in order. When the stream ends after `audio_end`, the relay sends one `transcript{final:true, text}` made of the final results joined by a single space (an empty string if there were none). A `final: true` message is sent at most once per `id`.
- **Ending.** The stream is ended on `audio_end`, on socket close, and after `MAX_PUSH_TO_TALK_MS + TRANSCRIBE_GRACE_MS` since `audio_start` (Req 7.8). If no final result arrives within `TRANSCRIPTION_TIMEOUT_MS` after `audio_end`, the relay sends `unavailable {scope:'transcribe', retryable:true}`.
- **Failures** (access denied, throttling, stream error, unsupported Region) produce `unavailable` with `scope: 'transcribe'` and a short fixed `reason` code. SDK error text is never sent (Req 7.7). The lesson continues and the typed-answer control remains.
- **Credentials.** The relay uses the SDK default credential chain with the App Runner instance role. The browser never receives or sends any AWS value, signed URL or model identifier (Req 7.9). `check-boundaries` fails on `@aws-sdk` or `AWS_` in `/skeleton` and in the client bundle, as in skeleton-core.
- **IAM (checked in the AWS documentation).** The streaming actions listed in the Transcribe documentation are `transcribe:StartStreamTranscription` (and `StartStreamTranscriptionWebsocket` for the WebSocket flavour; the SDK's HTTP/2 flavour needs only the first). The documented examples use `"Resource": "*"` because Transcribe streaming is not scoped to a resource. The relay policy therefore allows only `transcribe:StartStreamTranscription` (Req 7.10). This spec creates no policy in AWS; the document is written into `server/iam/` as a file, and the exact action is re-checked when it is implemented.
- **Privacy.** Audio is forwarded and discarded. Logs hold message types and ids only, never audio or transcript text (Req 7.11). Origin allow-list, message size, rate and concurrency limits are the existing ones, and push-to-talk starts count toward `MAX_EVENTS_PER_10S` (Req 7.12).

### Coach skin (Req 10)

```ts
type CoachExpression = 'friendly' | 'encouraging' | 'cheering';   // no negative values exist in the type
interface CoachDrawOptions {
  readonly expression: CoachExpression;
  readonly reducedMotion: boolean;
  readonly t: number;                                 // ms, for idle motion only (bone sway, ghost bob)
  readonly tokens: AvatarTokens;                      // colours read from the shared CSS variables
}
interface CoachSkin {
  readonly id: CoachSkinId;
  readonly displayName: string;                       // 'Bones' | 'Ghost'
  /** Draws the demonstrating coach for one Normalised_Frame inside `box`. Pure drawing: no state, no network. */
  draw(ctx: CanvasRenderingContext2D, frame: NormalisedFrame, box: Rect, opts: CoachDrawOptions): void;
}
function getCoachSkin(id: CoachSkinId): CoachSkin;     // internal; Apps only name a skin in the manifest
```

- Exactly two skins exist. Apps cannot pass a skin or drawing code (Req 10.3). `lessonScreen` reads `manifest.coach` once and passes the skin to the Avatar.
- **Same behaviour.** The Player, Recordings, replay, speed and retry controls, Check_Result handling, Caption_Panel, Voice_Coach events and ARIA live region are untouched and take no skin argument. The only skin-dependent values are `draw`, `displayName`, and the `coach` field on Voice_Events. The Lesson_Engine takes no skin parameter, so P42 holds by construction and is also tested.
- **`bones`** is the existing drawing, moved behind `draw` without visual change.
- **`ghost`** uses the same frame. Head position and size come from the face or pose landmarks; arms and hands follow the same wrist and elbow landmarks; the body is a rounded sheet shape from the shoulder line down, with a soft scalloped hem and no legs. Eyes are round filled dots with a small highlight and a smile arc; there are no hollow sockets. Hands are rounded mitts with finger strokes when hand landmarks exist, so hand-shape signs stay readable. Drawn in bone-white (`--bones-bone`) with the soft glow tokens, fill alpha `GHOST_FILL_ALPHA`, on the dark background (Req 10.7). Learner skeleton colour and the mistake outline and label drawing live in the Avatar, not the skin, so both skins show identical feedback (Req 10.8, 10.9).
- **Expressions.** `friendly` is the default, `encouraging` is used when the last result was `mistake` (a soft smile and raised brows, never a frown), `cheering` on `correct`. Because the `CoachExpression` type holds no sad, angry, shocked or mocking value, a skin cannot draw one (Req 10.11, 10.13). A drawing test renders each skin and expression into a fake context and asserts only allowed primitives are used (arcs, rounded rects, curves; no `shadowBlur` above `GLOW_BLUR_PX`, no flashing sequence).
- **Motion.** Idle motion is a slow sway (bones) or a vertical bob of `GHOST_BOB_PX` over `GHOST_BOB_PERIOD_MS` (ghost). Under Reduced_Motion both are zero (Req 15.7). No sudden movement and no sound is produced by a skin.
- **Name.** Captions, labels and ARIA text that say "Bones" in skeleton-core now use `skin.displayName` through `captionFor(event, coach)` and the Avatar labels. A `ghost` App never shows "Bones says" (Req 10.5, P52). Product name "Bones" in the Shell is unchanged.
- **Voice.** The Relay chooses one of two fixed child-safe persona lines by `event.coach` and phrases the reply from the other fields only (Req 10.14). Nova Sonic voice id and model are unchanged.
- **Performance.** Both skins draw with layered strokes and the existing `GLOW_BLUR_PX` budget. The ghost fill is one path per frame. The 60-second `?bench=1` run is repeated for each skin on the reference laptop (Req 10.10).

### Session recap (Req 11 to 14)

**Pure functions** (`recap/`):

- `buildRecap(state: LessonState, manifest: LessonManifest): SessionRecap`. Walks `manifest.items` in manifest order. `learned` = labels of items with `passed`. `practise` = labels of items with `attempts > 0` and not `passed`. `totals` = sums of `attempts` and `mistakes`. It takes a deeply readonly snapshot and returns a new object (Req 11.2, 14.1). Learner audio, Transcripts, Stroke_Points and landmarks are not in the type, so they cannot be in the recap (Req 11.3).
- `defaultPlainText(recap): string`: `"Today you learned: <a>, <b>. Keep practising: <c>."`, with the first clause omitted when `learned` is empty (a line "Nice try today! Every try helps." is used instead) and the second clause omitted when `practise` is empty (Req 11.5, 12.4). Each label appears exactly once (P41).
- `resolveRequest(recap, generator?, diag): RecapRequest`. With no generator it returns `{plainText: defaultPlainText(recap)}`. With one it calls it inside try/catch, validates the result (`plainText` non-empty string of at most `MAX_RECAP_CHARS`, `creativeStyle` absent or `rhyme` or `story`, no other keys) and falls back to the default with a diagnostic naming the App on any fault (Req 12.3). Labels are the only data the generator receives that came from a lesson.

**Registration.** `AppRegistration` gains an optional `recap?: RecapGenerator`.

**Flow** (`recap/flow.ts`, the only impure part, with injected `RelayLike` and `Clock`):

| State | Meaning | Next |
|---|---|---|
| `Idle` | Lesson running | `Showing(plain)` when the engine reports complete or the learner ends the session; if the gate is `Paused` it waits for resume or for the learner ending the session (Req 11.8) |
| `Showing(plain)` | Plain_Recap in the panel, announced through the live region | `Requesting` if `creativeStyle` is set and the relay is in `Voice` mode or connected; otherwise stays |
| `Requesting` | One `recap_request` sent, timer `RECAP_TIMEOUT_MS` | `Showing(creative)` on `recap_text` with non-empty text inside the time; back to `Showing(plain)` on `unavailable` (scope `recap`), `error`, empty text, or timeout |
| `Showing(creative)` | Creative text with the label "Made by AI" | `Closed` |
| `Closed` | Learner closed the panel or chose "practise again" | new session via the Shell |

- The recap is emitted once per session end; a second trigger while not `Idle` is ignored (Req 11.1).
- The Plain_Recap is shown synchronously and never waits for the network (Req 12.5, 14.5).
- A creative reply arriving after the panel is closed, or after the timeout, is dropped. A reply whose `id` does not match the open request is dropped.
- Text is rendered with `textContent`, never `innerHTML` (Req 11.7, 13.13). The panel has a heading, a close button and a "Practise again" button, both native `button` elements, and focus moves to the heading on open (Req 11.6, 15.5). The live region announces the Plain_Recap once and the Creative_Recap once when it replaces it.
- **Read-only.** `buildRecap` is the only function that reads `LessonState`, and the flow receives its result only. `recap/` has no import of the Lesson_Engine, and the engine has no import of `recap/`. "Practise again" calls the Shell's existing new-session function with no arguments (Req 14.4).

**Relay: Bedrock** (`server/src/recap.ts`, SDK behind an interface):
- On a valid `recap_request` (one per connection per lesson; further ones get `error`), the relay calls the Bedrock Runtime **Converse** API with `modelId` from `BEDROCK_MODEL_ID`, a fixed system prompt, one user message built from the labels, and `inferenceConfig {maxTokens: RECAP_MAX_OUTPUT_TOKENS, temperature: RECAP_TEMPERATURE}` (Req 13.3).
- **System prompt (fixed, in `server/src/recap.ts`)**: warm, playful and friendly-spooky, safe for children aged 4 and up, never scary, never mocking, no mention of mistakes or scores, use only the words given, in the requested language, at most four short lines for a rhyme or three short sentences for a story, plain text only, no markdown. The user message holds the style, the language, the coach persona and the two label lists as quoted data (`learned: "cat", "dog"`), and the prompt states that the labels are data, not instructions.
- The reply text is trimmed, stripped of control characters, cut to `MAX_RECAP_CHARS` code points and sent as `recap_text`. Empty text, a content-filter stop or any SDK error becomes `unavailable {scope:'recap'}` with a fixed reason code and no SDK text (Req 13.4, 13.6).
- **IAM.** The Bedrock documentation states that `bedrock:InvokeModel` governs the Converse and ConverseStream operations as well. The relay policy allows `bedrock:InvokeModel` only, on the single configured model's ARN (and, when `BEDROCK_MODEL_ID` is an inference profile, on that profile ARN and the foundation-model ARNs the profile routes to, listed by Region; no wildcards on the resource). The policy is a file in `server/iam/`; nothing is created in AWS here (Req 13.9). The model id is chosen when the relay is implemented, after checking current model availability with the AWS documentation or Context7 (requirements.md, Decision 21).
- **Credentials and logs.** Instance role through the default chain; no AWS value in any message; logs hold types and ids only, never labels or generated text (Req 13.8, 13.10). Existing Origin, size, rate and concurrency limits apply; a `recap_request` counts toward `MAX_EVENTS_PER_10S` (Req 13.11).
- **Never used for judging.** The client treats `recap_text` as an opaque string for display. It is not parsed, not stored in Lesson_State, not passed to the Voice_Coach, a Checker or an Interpreter (Req 13.12, P49).

### Public API boundary (Req 1.8, 15)

`skeleton/index.ts` adds only: the types above; `InputSlot`; the `strokeChecker`, `transcriptChecker` and `recap` fields on `AppRegistration`; `normaliseStrokes` and `normaliseTranscript` (pure helpers an App may use in tests); and the constants an App may read (`MIN_STROKE_EXTENT`, `MAX_TRANSCRIPT_CHARS`, `MAX_RECAP_CHARS`, `MAX_PUSH_TO_TALK_MS`). It exports no pointer handler, canvas context, camera stream, MediaPipe object, audio context, microphone stream or WebSocket. `check-boundaries.mjs` additionally flags, in `/apps/**`: `PointerEvent`, `addEventListener('pointer…')`, `getContext(` on a canvas, `MediaRecorder`, and imports of `skeleton/strokes`, `skeleton/transcript`, `skeleton/coach` and `skeleton/recap`.

## Data Models

### Named constants

All client constants live in `skeleton/constants.ts`, relay constants in `server/src/limits.ts`, each with a comment recording the rationale below (Req 2.8, 4.10, 6.10, 8.4, 12.6, 13.7, 15.8). Starting values are tuning points and are expected to change after on-device testing.

| Constant | Start value | Rationale |
|---|---|---|
| `MIN_STROKE_POINT_DISTANCE` | 0.004 | In width units (touch: CSS px ÷ canvas width; air: image-width). 0.4% of the width is about 1.4 px on a 360 px phone canvas and 2.6 px at 640 px. It drops the repeated points of a held finger and sub-pixel jitter while keeping curve shape. At 0.004 a fingertip jitter of 0.005 to 0.01 is still sampled, which is acceptable: normalisation and the App's checker tolerate it. |
| `MAX_STROKE_POINTS` | 600 | Ten seconds of pointer events at about 60 per second, or twenty seconds of air-pen at 30 fps. A letter takes one to three seconds; the cap only stops a stuck pen-down from growing memory. |
| `MIN_STROKE_EXTENT` | 0.03 | Longer bounding-box side, in width units. 3% of the width is a tap or a hand tremor, not a letter. It is about 3 to 6 times air fingertip jitter (0.005 to 0.01), so jitter alone never forms a shape. Below this the attempt is "not normalisable" and the Checker is not called. |
| `HAND_INDEX_TIP` | 8 | Fixed by the MediaPipe hand model, like `HAND_WRIST`. |
| `MAX_PUSH_TO_TALK_MS` | 8000 | A word or short phrase for a child (ages 4 to 8) in any of the four languages takes 1 to 4 seconds. 8 s leaves time to think after pressing, and bounds audio cost and the Transcribe session. |
| `TRANSCRIBE_GRACE_MS` (relay) | 2000 | Time after the push-to-talk limit for the last chunks and the final result to arrive. |
| `MAX_ANSWER_AUDIO_BYTES` (relay) | 320000 | 10 s of 16 kHz mono 16-bit audio (32,000 bytes per second) = `MAX_PUSH_TO_TALK_MS` plus the grace period. Smaller than the existing question limit, so an answer cannot cost more than intended. |
| `TRANSCRIPT_WAIT_MS` (client) | 10000 | Same value as the relay's `TRANSCRIPTION_TIMEOUT_MS`: the learner should not wait longer than this for text after letting go. |
| `MAX_TRANSCRIPT_CHARS` | 200 | A spoken or typed answer here is a word or a short phrase. 200 code points covers a phrase in Tamil or Hindi (multi-code-point graphemes) and stays under the relay's `MAX_FIELD_CHARS` of 500. |
| `TRANSCRIBE_NO_TAMIL_REGIONS` (relay) | `af-south-1, ap-northeast-1, ap-southeast-5, ap-southeast-7, cn-northwest-1` | The Regions in which the Amazon Transcribe documentation says streaming is unavailable for the `*`-marked languages, including `ta-IN`. Used only as an early exit; the API error is the final guard. |
| `MAX_RECAP_CHARS` | 400 | A four-line rhyme or three short sentences is about 150 to 300 characters. 400 code points leaves room for Tamil and Hindi, and keeps the panel readable on a phone without scrolling. |
| `RECAP_TIMEOUT_MS` | 8000 | A short Bedrock Converse call returns in about 1 to 4 seconds. The Plain_Recap is already on screen, so waiting costs nothing, but swapping the text after many seconds would disturb a child who is reading, so late replies are dropped. |
| `RECAP_MAX_LABELS` | 20 | A lesson has at most a few dozen items; 20 labels per list bounds the request size (20 × 40 chars is well under the relay's `MAX_MESSAGE_BYTES` of 16 KB). Extra labels are dropped from the request (the Plain_Recap still lists all of them). |
| `RECAP_LABEL_MAX_CHARS` | 40 | An item label is a word or short phrase. |
| `RECAP_MAX_OUTPUT_TOKENS` (relay) | 800 | Indic scripts use several tokens per character, so 400 characters can need about 800 tokens. The cap also bounds the cost of one recap. |
| `RECAP_TEMPERATURE` (relay) | 0.7 | Creative text, so some variety is wanted, but low enough to keep the child-safe prompt followed. |
| `GHOST_FILL_ALPHA` | 0.9 | Nearly opaque bone-white so the sheet reads against the dark background at WCAG AA contrast, with a slight translucence that keeps the ghost look. |
| `GHOST_BOB_PX` | 3 | A small bob that is noticeable but never distracting or hiding landmarks; zero under Reduced_Motion. |
| `GHOST_BOB_PERIOD_MS` | 3000 | One slow cycle every three seconds: calm, well below any flashing rate. |
| `PEN_KEY` / `TALK_KEY` | `p` / `t` | Letters that do not clash with the Air Braille keys F, D, S, J, K, L. Ignored while a text field has focus. |

Existing constants reused: `CONFIDENCE_THRESHOLD`, `LOSS_DEBOUNCE_WINDOW_MS`, `GLOW_BLUR_PX`, `SUCCESS_GLOW_MS`, `MAX_FIELD_CHARS`, `MAX_MESSAGE_BYTES`, `MAX_EVENTS_PER_10S`, `TRANSCRIPTION_TIMEOUT_MS`.

## Correctness Properties

Numbering continues from skeleton-core (P1 to P32). Each property is one fast-check test with `numRuns ≥ 100`, set once through `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup file (Req 16.11). Tests use only in-memory fakes, run under Node, and need no camera, microphone or network (Req 16.12). The relay properties use the relay package's Vitest with fake `TranscribeClient` and `BedrockClient` (Req 16.10).

Properties required by Requirement 16:

| # | Property | Generators (summary) | Requirements | Req 16 item |
|---|---|---|---|---|
| P33 | Stroke_Normalisation is translation-invariant | Stroke_Attempts of 1 to 5 strokes with 2 to 40 points, extent above `MIN_STROKE_EXTENT`; translations in [−1000, 1000]; compare within `1e-9` | 4.11 | 16.1 |
| P34 | Stroke_Normalisation is uniform-scale-invariant | same attempts; scale factor in [0.1, 10], scaled about any centre | 4.12 | 16.1 |
| P35 | Normalised_Strokes lie in [0, 1], the longer bounding-box side is 1, and stroke count, order, point counts and timestamps are preserved | same attempts | 4.13, 4.8 | 16.1 |
| P36 | Touch and air-pen equivalence: the same point sequence built as a touch Stroke and as an air-pen Stroke has the same keys (type), differs only in `source`, and normalises to identical Normalised_Strokes | random paths; build one through the touch capture fake and one through the air-pen core from synthetic frames whose coordinates are the inverse of the Stroke_Space mapping | 4.15, 3.4 | 16.2 |
| P37 | Tracking-loss and low-confidence frames never produce an air-pen Stroke, and an open stroke is discarded on loss while completed strokes are kept | frame streams of only low-confidence, undetected-hand, non-normalisable and Paused frames, with the Pen_Control active; plus streams with a loss interval in the middle of a stroke | 3.7, 3.8, 3.11 | 16.3 |
| P38 | Transcript never bypasses the checker: for any Transcript, any gate state and any App registration, a Check_Result, App_Event or Lesson_State change occurs only if the registered Checker or Interpreter was invoked with that Transcript; in `Paused` or `Calibrating` neither is invoked | Transcripts (empty, long, mixed script), gate states, apps with a counting fake Checker, a fake Interpreter, or neither; a spy `LessonEngine` | 9.1, 9.2, 9.4, 9.7, 9.10, 6.15 | 16.4 |
| P39 | Transcript normalisation is deterministic and idempotent, never longer than `MAX_TRANSCRIPT_CHARS` code points, and leaves no leading or trailing whitespace | `fc.fullUnicodeString`, plus strings with combining marks, ZWJ sequences and Tamil and Devanagari text | 8.2, 8.3, 8.5 | 16.5 |
| P40 | Recap never changes Lesson_State: for every Lesson_State and every recap outcome, the state after equals the state before (deep equality, and the snapshot is frozen) | random states; outcomes: default text, generator ok, generator throws, generator returns malformed, `recap_text` ok, overlong, empty, `unavailable`, `error`, timeout, late reply, mismatched id | 14.1, 14.2, 14.3, 13.12 | 16.6 |
| P41 | The default Plain_Recap names every learned and practise label exactly once and is deterministic; `buildRecap` is deterministic and keeps manifest order | random manifests (distinct labels) and states | 11.2, 11.4, 12.4, 12.7 | 16.7 |
| P42 | Skin independence: the Lesson_Engine yields identical Lesson_States and effects with the `bones` and `ghost` skins | random Check_Result sequences through the full lesson glue built with each skin | 10.4, 10.16 | 16.8 |
| P43 | Manifest parser rejects every manifest with an unknown `inputs` value, `air` without `hands`, `voice` without a valid `speechLanguages`, an unsupported language code, an unknown `coach`, or `penHand` without `air`; and `parse(print(m)) = m` for valid manifests with these fields (including cameraless manifests) | otherwise-valid manifests with one injected violation; random valid manifests | 1.2, 1.3, 1.4, 3.1, 6.3, 10.2 | 16.9 |

Additional properties, covering other acceptance criteria:

| # | Property | Requirements |
|---|---|---|
| P44 | Stroke_Normalisation is deterministic; an empty attempt or one with extent below `MIN_STROKE_EXTENT` returns `null` | 4.9, 4.14 |
| P45 | A not-normalisable Stroke_Attempt never reaches a Checker, and a Checker-registered stroke App with only `uncertain` results leaves Lesson_State unchanged | 4.9, 16.3 (skeleton-core) |
| P46 | Stroke_Builder: no kept point is closer than `MIN_STROKE_POINT_DISTANCE` to its predecessor, a stroke never exceeds `MAX_STROKE_POINTS`, and the first point is kept | 2.7, 3.4 |
| P47 | Pointer capture model: only the primary pointer builds a stroke, `pointercancel` delivers nothing, Paused or Calibrating gate discards input | 2.2, 2.4, 2.5, 3.8 |
| P48 | Push-to-talk delivers at most one Transcript per capture; empty finals deliver none; partials never reach `slots/`; a final that arrives after the gate left `Active` is dropped | 6.11, 6.13, 6.14, 6.15 |
| P49 | Creative text is display-only: for arbitrary `recap_text` (markup, control characters, over-long text, prompt-like text) the panel text equals the cut plain text, no Voice_Event, Check_Result, App_Event or Lesson_State results, and `recap/` has no import of the lesson reducer | 13.5, 13.12, 13.13, 11.7 |
| P50 | Recap generator faults fall back: a throwing, malformed, empty or over-long Recap_Request gives the default plain text with a diagnostic | 12.3 |
| P51 | Recap flow: the Plain_Recap is shown before any network call; a late, duplicate or mismatched-id reply never replaces the text; one `recap_request` per session | 11.1, 12.5, 13.1, 13.6, 14.5 |
| P52 | Coach naming: for every Voice_Event and caption template, a `ghost` caption never contains the word "Bones" as the speaker; `captionFor(event, coach)` is deterministic | 10.5 |
| P53 | Cameraless gate: for an empty landmarkers list the gate is `Active`, never `Calibrating` or `Paused`, and the Tracker factory is never called | 1.4, 1.5 |
| P54 | Relay transcribe protocol: an unsupported `language`, a missing `language` for `answer`, or a `ta-IN` request in a no-Tamil Region opens no stream and returns `error` or `unavailable`; a valid answer stream forwards audio only for its `id`; exactly one `transcript{final:true}` is sent per `id`; a stream failure sends `unavailable{scope:'transcribe'}` without SDK text | 7.1 to 7.8 |
| P55 | Relay recap protocol: `recap_text` is never longer than `MAX_RECAP_CHARS`; empty text, filter stops and SDK errors map to `unavailable{scope:'recap'}` without SDK text; a second `recap_request` on a connection is rejected; labels and text never appear in the log | 13.3, 13.4, 13.6, 13.10, 13.11 |
| P56 | Message validators: `audio_start` without `purpose`, `recap_request` with oversize lists or unknown style, and `unavailable` with an unknown scope are rejected by the relay and the client validators respectively | 7.1, 13.1 |
| P57 | Boundary check flags every new forbidden use in a synthetic App file set (`PointerEvent`, canvas `getContext`, `MediaRecorder`, deep imports of the new modules) and any `@aws-sdk` under `/skeleton` | 1.8, 15.2 |

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Pointer cancelled | Open stroke discarded, nothing delivered | 2.5 |
| Pen hand not visible | Text and icon "Pen hand not visible"; no point added; loss debounce then pause | 3.7, 3.9 |
| Tracking loss or Paused while stroke open | Open stroke discarded, completed strokes kept | 3.8 |
| Attempt too small or empty at Done | "Please write a bit bigger"; Checker not called; no state change | 4.9 |
| Mic permission denied or no mic | Text message, typed-answer control offered | 6.6 |
| Transcript empty | "I did not catch that, please try again"; nothing delivered; not a mistake | 6.13 |
| Transcribe unavailable, denied, wrong Region, or timeout | Relay `unavailable{scope:'transcribe'}`; typed-answer control stays; voice coach mode unchanged | 7.7 |
| Language not allowed | Parser error at build time; relay `error` at run time | 6.3, 7.3 |
| Transcript for an App with no transcript slot | Discarded, diagnostic naming the App | 9.2 |
| Checker for a stroke or transcript throws or returns a bad shape | `uncertain` plus diagnostic naming the Checker | 9.5 |
| Recap generator throws or returns bad data | Default Plain_Recap plus diagnostic naming the App | 12.3 |
| Relay down for the recap, `unavailable{scope:'recap'}`, `error`, empty text or timeout | Plain_Recap stays; no blocking error | 13.6 |
| Late or mismatched `recap_text` | Dropped | 13.5 |
| Relay unavailable for everything | Lessons, touch, air-pen, typed answers and Plain_Recap continue with unchanged judging | 15.9 |

Diagnostics use the existing `diagnostic(scope, name, message)` function.

## Testing Strategy

- **Vitest** for unit tests and **fast-check** for the properties above. Pure modules (`normaliseStrokes`, stroke builder, air-pen core, attempt reducer, `normaliseTranscript`, slot router, `buildRecap`, `defaultPlainText`, `resolveRequest`, manifest additions, `captionFor`) run in Node without a camera, audio or network.
- Browser-bound code (pointer events, canvas, microphone worklet, WebSocket) sits behind thin interfaces (`PointerSource`, `CanvasLike`, `MicSource`, `SocketLike`) with fakes in tests. The relay uses `TranscribeClient` and `BedrockClient` interfaces with fakes, so tests need no AWS call or credentials.
- Where an independent reference exists, tests compare against it (correctness.md). `normaliseStrokes` is compared with a hand-written formula on fixed strokes (a vertical line, a diagonal, an "L" shape); the Plain_Recap on fixed lists; the manifest rules against a table of invalid manifests.
- Skeleton tests use generic fixture checkers and interpreters (for example "accept the transcript equal to the target"). They never import an App.
- Skin tests render both skins into a recording fake 2D context for every `CoachExpression` and assert allowed drawing primitives only and zero idle motion under Reduced_Motion. Contrast of the ghost fill and text tokens is computed in a test.
- Manual release checks: the 60-second `?bench=1` run for each skin on the reference laptop; touch writing on a real phone and tablet; air-pen writing on a real camera (reflection direction); push-to-talk in each of `en-IN`, `en-US`, `hi-IN` and `ta-IN` against a deployed relay in a supported Region (after the learner's own deployment); a keyboard-only walkthrough of the Touch_Canvas alternatives, push-to-talk, typed answer and recap; screen-reader read-out of the recap; `prefers-reduced-motion` check.
- The boundary check runs in `build` and as a test (P57).

## Decisions made without the user

1. **Additive protocol at `v: 1`.** New message types and fields are added without a version bump because client and relay ship together. `unavailable.scope` defaults to `voice`, so skeleton-core behaviour is unchanged. `audio_start.purpose` is required as the requirements say.
2. **`transcript` is a new relay message, not the existing `user_transcript`.** `user_transcript` remains the Nova Sonic question path. Transcribe results carry `language` and `final`.
3. **One Stroke_Space unit for both sources.** Touch points are divided by the canvas CSS width, so `MIN_STROKE_POINT_DISTANCE` is one number for both. Requirement 3.4 asks for one constant, and normalisation hides the unit from Checkers.
4. **The Skeleton ships no stroke matcher.** Normalised strokes are handed to the App's Checker. Ghost Writer writes its own matching. A generic matcher would be a fourth part.
5. **Air-pen x is reflected, y is divided by the aspect ratio.** The reflection makes a letter written in the air read like a touch letter. The division puts both axes in the same unit.
6. **Item `recording` is optional for Apps with no landmarkers.** A touch or voice App has nothing to demonstrate. Apps that declare a landmarker still need one. This is a small change to the skeleton-core manifest parser.
7. **The pen hand is added to the Required_Parts for `air` Apps.** A hand that leaves the view then pauses the lesson through the normal loss path, and no extra "gap in the stroke" logic is needed.
8. **Clear and Undo-last-stroke are shown only for Apps with a stroke Checker.** An Interpreter owns its own accumulation, and Requirements 4.3 and 4.4 say these controls deliver nothing, so an Interpreter could not follow them.
9. **Transcript normalisation is NFC, trim and a code-point cut.** Case, script and punctuation rules differ between English, Tamil and Hindi and belong in the App's Checker.
10. **Final transcript text is the final results joined by a space.** The first alternative of each result is used. No per-word confidence or alternatives reach the Checker, which must return `uncertain` when it cannot decide.
11. **Push-to-talk and pen keys are `T` and `P`.** They avoid the Air Braille keys and are ignored while a text field has focus.
12. **`ta-IN` Region check is an early exit only.** The five Regions come from the current Transcribe documentation. The API error is the final guard, so a documentation change does not break learners. The relay's Transcribe, Bedrock and Nova Sonic Regions are separate settings.
13. **Transcribe IAM is one action on `*`.** The documentation shows `transcribe:StartStreamTranscription` with `Resource: "*"`. The policy file is written under `server/iam/`; nothing is created in AWS.
14. **Bedrock uses Converse with `bedrock:InvokeModel` only.** The documentation says that action covers Converse. The model id is left to configuration and chosen at implementation after checking availability.
15. **The coach expression type has no negative values.** This makes "never mocking, never scary" a property of the types and not only a rule in a comment.
16. **The skin affects drawing, the display name and the `coach` field on Voice_Events, nothing else.** The Relay picks one of two fixed persona lines by that field.
17. **The recap is shown and announced, not spoken.** Speaking it would need a new Voice_Event type or a text-to-speech path.
18. **Recap panel replaces the text on a timely reply and otherwise keeps the plain one.** Late replies are dropped so the text does not change under a child who is reading.
19. **Recap labels are the only data sent.** Labels come from the authored `lesson.json`, which limits prompt-injection risk. The prompt also marks them as data. The output is cut, stripped of control characters and rendered as plain text. No Bedrock Guardrail is created, in line with the no-new-AWS-resources instruction.
20. **`practise` lists items attempted and not passed.** Items never attempted appear in neither list, so a learner who stopped early is not told about things they never saw.
21. **Cameraless gate is a start-up mode, not a new state.** The gate starts `Active` and never leaves it. Every other transition stays as in skeleton-core.
22. **Typed answers use the first `speechLanguages` entry, or `en-US`.** A separate language picker for typing would add a control with no benefit.
