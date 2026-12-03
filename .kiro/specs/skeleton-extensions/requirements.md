# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

This spec extends the Skeleton defined in `.kiro/specs/skeleton-core` with exactly three generic parts. Nothing else is added.

1. **Input slots.** Three new kinds of input reach an Interpreter or a Checker through the Public_API: touch strokes (pointer events on a canvas), air-pen strokes (the tracked index fingertip, delivered as the same Stroke type as touch), and transcripts (push-to-talk speech to text through the Relay using Amazon Transcribe streaming, in a language chosen from en-IN, en-US, ta-IN and hi-IN). A typed-text path delivers the same Transcript type for learners who cannot or do not want to use the microphone.
2. **Coach skin.** The coach character is themable per App: Bones the skeleton or a friendly ghost. Both skins have identical demonstrate, feedback and voice behaviour.
3. **Session recap.** At lesson end the Skeleton emits a recap of the Items learned. An App may supply an optional Recap_Generator. A creative recap (for example a short rhyme from today's words) may be produced by Amazon Bedrock through the Relay. It is creative output only, never used for judging, and has a deterministic plain-text fallback.

All judging stays deterministic code. A Stroke, a Transcript or a Recap_Text never decides whether an answer is correct. Only a Checker or an Interpreter does, and only the Check_Result or App_Event it returns can change Lesson_State. AWS credentials stay in `/server`. Terms defined in skeleton-core keep their meaning here.

### Verified Amazon Transcribe streaming languages

Checked against the AWS documentation ("Supported languages and language-specific features", Amazon Transcribe Developer Guide, read through the AWS documentation MCP):

| Required language | Code | Streaming | Note |
|---|---|---|---|
| English, Indian | `en-IN` | yes | |
| English, US | `en-US` | yes | |
| Hindi, Indian | `hi-IN` | yes | |
| Tamil | `ta-IN` | yes, marked `*` | Streaming for `*` languages is not available in af-south-1, ap-northeast-1, ap-southeast-5, ap-southeast-7 and cn-northwest-1. The Relay must run in another Region. |

All four required languages support streaming. Streaming via the AWS SDK is supported for JavaScript v3, which `/server` uses.

## Glossary

- **Input_Slot**: A named kind of input the Skeleton delivers to an Interpreter or a Checker. This spec adds `stroke` and `transcript`.
- **Stroke_Point**: A point `{x, y, t}` where x and y are in the Stroke_Space and t is a timestamp in milliseconds.
- **Stroke**: An ordered sequence of Stroke_Points from one pen-down to the following pen-up. Touch and air-pen produce the same Stroke type.
- **Stroke_Space**: The coordinate space of a Stroke_Point. The unit is one pixel of the drawing canvas for touch and one image-width unit (y scaled by the aspect ratio, x reflected for the writer's view) for air-pen. Only normalised strokes reach a Checker, so the unit does not matter to judging.
- **Stroke_Source**: The origin of a Stroke: `touch` or `air`. It is metadata and never changes the Stroke type.
- **Stroke_Attempt**: The ordered list of Strokes captured since the last Clear and delivered when the learner activates the Done control.
- **Normalised_Strokes**: A Stroke_Attempt after Stroke_Normalisation, expressed with its bounding box origin at (0, 0) and its longer bounding box side equal to 1.
- **Stroke_Normalisation**: The pure function that turns a Stroke_Attempt into Normalised_Strokes.
- **Touch_Canvas**: The canvas the Skeleton provides for finger writing.
- **Air_Pen**: The input that turns the tracked index fingertip into Strokes while the Pen_Control is active.
- **Pen_Control**: The keyboard-operable control (a key and an on-screen button) that sets the Air_Pen to pen-down.
- **Transcript**: A final speech-to-text result `{text, language, source, timestamp}` where `source` is `speech` or `typed`.
- **Speech_Language**: One of the language codes `en-IN`, `en-US`, `ta-IN` and `hi-IN`.
- **Push_To_Talk**: The control that starts and stops microphone capture for one spoken answer.
- **Transcribe_Stream**: One Amazon Transcribe streaming session that the Relay opens for one Push_To_Talk.
- **Partial_Transcript**: A non-final result from the Transcribe_Stream, shown as a live caption only.
- **Coach**: The coach character on screen. It demonstrates, shows feedback and carries the voice.
- **Coach_Skin**: A named drawing style for the Coach: `bones` (the skeleton) or `ghost` (a friendly ghost).
- **Session_Recap**: The object `{lessonId, coach, learned, practise, totals}` built from a Lesson_State snapshot at lesson end.
- **Recap_Generator**: An optional App-supplied pure function that receives the Session_Recap and returns a Recap_Request.
- **Recap_Request**: The object `{plainText, creativeStyle?}` where `creativeStyle` is `rhyme` or `story`.
- **Recap_Text**: The text the Skeleton shows as the recap: either the plain text or the creative text.
- **Creative_Recap**: Recap_Text produced by Amazon Bedrock through the Relay.
- **Plain_Recap**: Recap_Text produced locally and deterministically from the Session_Recap or the Recap_Request.

## Requirements

### Requirement 1: Input declaration and Public_API surface

**User Story:** As an app author, I want to declare which inputs my app uses, so that the Skeleton enables only those and my app never touches pointers, the camera or the microphone directly.

#### Acceptance Criteria

1. THE Lesson_Manifest SHALL accept an optional `inputs` list whose values are `touch`, `air` and `voice`.
2. IF the `inputs` list contains a value other than `touch`, `air` or `voice`, THEN THE Manifest_Parser SHALL return an error naming the unknown value and its field path.
3. IF the `inputs` list contains `air` and the Declared_Landmarkers do not include `hands`, THEN THE Manifest_Parser SHALL return an error stating that air-pen input requires the `hands` landmarker.
4. WHERE the `inputs` list contains `touch` or `voice` and no `air` value, THE Manifest_Parser SHALL accept an empty Declared_Landmarkers list and no Normalisation_Mode.
5. WHILE the Declared_Landmarkers list is empty, THE Skeleton SHALL NOT start the camera, run Calibration or declare Tracking_Loss, and the camera permission flow of skeleton-core Requirement 2 SHALL NOT be shown.
6. THE Skeleton SHALL start the Touch_Canvas, the Air_Pen or Push_To_Talk only for the Input_Slots the active App declares.
7. THE Public_API SHALL deliver Strokes and Transcripts to Apps only as Interpreter_Inputs (for an Interpreter) or as Normalised_Strokes and Transcripts passed to the Checker (for a Checker).
8. THE Public_API SHALL expose no pointer event, canvas context, camera stream, MediaPipe object, audio context, microphone stream or WebSocket to an App.
9. THE Public_API types for Stroke, Normalised_Strokes, Transcript, Speech_Language, Coach_Skin, Session_Recap and Recap_Request SHALL contain no `any` type.
10. THE Skeleton SHALL contain no App names, App identifiers or App-specific branches for these parts.

### Requirement 2: Touch strokes

**User Story:** As a child with a phone or tablet, I want to write with my finger on the screen, so that Bones can check what I wrote.

#### Acceptance Criteria

1. WHERE the active App declares `touch`, THE Skeleton SHALL show the Touch_Canvas and SHALL build Strokes from pointer events on it.
2. WHEN a primary pointer goes down on the Touch_Canvas, THE Skeleton SHALL start a Stroke, and WHEN that pointer goes up, THE Skeleton SHALL end the Stroke and deliver it.
3. THE Skeleton SHALL capture the pointer on the Touch_Canvas for the duration of a Stroke so that a Stroke continues when the finger leaves the canvas edge.
4. THE Skeleton SHALL ignore pointers other than the primary pointer while a Stroke is in progress.
5. IF the pointer is cancelled, THEN THE Skeleton SHALL discard the Stroke in progress and deliver nothing.
6. THE Skeleton SHALL set the Touch_Canvas so that finger drawing does not scroll or zoom the page.
7. THE Skeleton SHALL drop a Stroke_Point that lies within Min_Stroke_Point_Distance of the previous Stroke_Point and SHALL end a Stroke that reaches Max_Stroke_Points.
8. THE Skeleton SHALL define Min_Stroke_Point_Distance and Max_Stroke_Points as named constants with comments on how their values were chosen.
9. THE Skeleton SHALL tag each Stroke with the Stroke_Source `touch`.
10. THE Touch_Canvas SHALL be reachable by keyboard, show a visible focus indicator, and have a text label stating what to write; every control that depends on pointer drawing SHALL have a non-pointer path described in Requirement 5.
11. THE Skeleton SHALL NOT retain the pixels or Stroke_Points of a Stroke_Attempt after the lesson ends and SHALL send none of them to any server.

### Requirement 3: Air-pen strokes

**User Story:** As a learner without a touch screen, I want to write in the air with my index finger, so that I can practise writing with only a webcam.

#### Acceptance Criteria

1. WHERE the active App declares `air`, THE Skeleton SHALL build Strokes from the index fingertip landmark of the hand named by the App's `penHand` value (`left` or `right`, default `right`).
2. WHILE the Pen_Control is active and the Skeleton is not in Paused_State, THE Skeleton SHALL append a Stroke_Point from the index fingertip of every non-low-confidence Raw_Frame in which that hand is detected.
3. WHEN the Pen_Control becomes inactive, THE Skeleton SHALL end the Stroke in progress and deliver it.
4. THE Skeleton SHALL give an air-pen Stroke the same type, the same fields and the same Min_Stroke_Point_Distance and Max_Stroke_Points limits as a touch Stroke, and SHALL tag it with the Stroke_Source `air`.
5. THE Skeleton SHALL express air-pen Stroke_Points in the learner's view: x reflected so that a letter written in the air reads the same way round as the same letter written by finger on a touch screen, and y scaled by the image aspect ratio so that x and y have the same unit.
6. THE reflection in Acceptance Criterion 5 SHALL depend only on the Stroke_Space and SHALL NOT change the anatomical side used for `penHand` (skeleton-core Requirement 6).
7. IF the pen hand is not detected, or the frame is low-confidence, or the frame is not normalisable, THEN THE Skeleton SHALL append no Stroke_Point for that frame.
8. WHEN Tracking_Loss is declared or the Skeleton enters Paused_State while a Stroke is in progress, THE Skeleton SHALL discard the Stroke in progress, SHALL deliver nothing for it, and SHALL keep the Strokes already completed in the Stroke_Attempt.
9. WHILE the Pen_Control is active and the pen hand is not detected, THE Skeleton SHALL show a text message that the pen hand is not visible.
10. THE Pen_Control SHALL be operable by keyboard (a named key, press and hold, or activate to start and activate again to stop) and by an on-screen button, and SHALL show its state with text and an icon in addition to colour.
11. FOR ALL sequences of Raw_Frames that contain only Tracking_Loss or low-confidence frames, THE Skeleton SHALL deliver no Stroke (air-pen tracking-loss property).
12. THE Skeleton SHALL draw the air-pen trail on the Avatar canvas in the learner accent colour with a shape or dash style in addition to colour, and WHERE Reduced_Motion is set, THE Skeleton SHALL draw the trail without glow or fade animation.

### Requirement 4: Stroke_Attempt and stroke normalisation

**User Story:** As an app author, I want strokes that do not depend on where or how big the learner wrote, so that my checker compares the shape and not the position.

#### Acceptance Criteria

1. THE Skeleton SHALL collect delivered Strokes into the current Stroke_Attempt in the order they ended.
2. WHEN the learner activates the Done control, THE Skeleton SHALL apply Stroke_Normalisation to the Stroke_Attempt and deliver the Normalised_Strokes to the Checker (or, for an Interpreter, SHALL deliver an end-of-attempt input with the timestamp).
3. WHEN the learner activates the Clear control, THE Skeleton SHALL empty the Stroke_Attempt and deliver nothing.
4. WHEN the learner activates the Undo-last-stroke control, THE Skeleton SHALL remove the most recent Stroke from the Stroke_Attempt and deliver nothing.
5. THE Done, Clear and Undo-last-stroke controls SHALL be operable by keyboard and have text labels.
6. WHEN an Interpreter is registered for the App, THE Skeleton SHALL also deliver each completed Stroke to it as a stroke input carrying the Stroke, in the order it ended, with its timestamps.
7. THE Stroke_Normalisation SHALL compute the bounding box of all Stroke_Points of the whole Stroke_Attempt, subtract the bounding box minimum corner from every point, and divide every point by the longer side of the bounding box, using one scale factor for x and y.
8. THE Stroke_Normalisation SHALL preserve the number of Strokes, the order of Strokes, the number of points in each Stroke, and the timestamps.
9. IF the longer side of the bounding box is less than Min_Stroke_Extent, or the Stroke_Attempt holds no Stroke_Point, THEN THE Stroke_Normalisation SHALL report the Stroke_Attempt as not normalisable, and THE Skeleton SHALL NOT call the Checker for it and SHALL show a text prompt asking the learner to write bigger.
10. THE Skeleton SHALL define Min_Stroke_Extent as a named constant with a comment on how its value was chosen.
11. FOR ALL Stroke_Attempts and all translations, normalising the translated Stroke_Attempt SHALL produce Normalised_Strokes equal to the original within a floating-point tolerance (stroke translation invariance).
12. FOR ALL Stroke_Attempts and all positive uniform scale factors, normalising the scaled Stroke_Attempt SHALL produce Normalised_Strokes equal to the original within a floating-point tolerance (stroke scale invariance).
13. FOR ALL normalisable Stroke_Attempts, every coordinate of the Normalised_Strokes SHALL lie in the range 0 to 1 inclusive and the longer bounding box side SHALL equal 1 within a floating-point tolerance.
14. FOR ALL identical Stroke_Attempts, THE Stroke_Normalisation SHALL return identical Normalised_Strokes (determinism).
15. FOR ALL paths, a touch Stroke_Attempt and an air-pen Stroke_Attempt built from the same sequence of points SHALL produce identical Normalised_Strokes, and the Stroke type of both SHALL be the same (touch and air-pen equivalence property).

### Requirement 5: Non-pointer path for writing

**User Story:** As a learner who cannot draw with a finger or in the air, I want another way to give an answer, so that I can still use the app.

#### Acceptance Criteria

1. WHERE the active App declares `touch` or `air`, THE Skeleton SHALL show a typed-answer control that delivers a Transcript with `source` `typed`, as in Requirement 8.
2. THE typed-answer control SHALL be operable by keyboard and SHALL have a text label.
3. THE Skeleton SHALL leave to the App's Checker whether a typed Transcript is accepted for an Item, and SHALL pass it through the Checker path of Requirement 9 and no other.

### Requirement 6: Push-to-talk transcript input

**User Story:** As a learner, I want to say my answer aloud in my language and have it turned into text, so that Bones can check what I said.

#### Acceptance Criteria

1. WHERE the active App declares `voice`, THE Skeleton SHALL show a Push_To_Talk control and a language selector.
2. THE App's `speechLanguages` list in the Lesson_Manifest SHALL contain one or more Speech_Languages, and the language selector SHALL offer exactly those, with the first as the default.
3. IF the `speechLanguages` list is missing or empty while `inputs` contains `voice`, or contains a code other than `en-IN`, `en-US`, `ta-IN` or `hi-IN`, THEN THE Manifest_Parser SHALL return an error naming the field path and the code.
4. THE language selector SHALL label each language by its name in text (for example "Tamil") in addition to its code.
5. WHEN the learner first activates Push_To_Talk, THE Skeleton SHALL display a message explaining why the microphone is needed and that audio goes to the Relay only while Push_To_Talk is active, before requesting microphone permission (reusing skeleton-core Requirement 20, Acceptance Criterion 10).
6. IF the learner denies microphone permission or no microphone is found, THEN THE Skeleton SHALL display a text message and SHALL offer the typed-answer control of Requirement 8.
7. WHILE Push_To_Talk is active, THE Skeleton SHALL capture microphone audio as 16 kHz signed 16-bit little-endian PCM in chunks of at most 100 ms and send it to the Relay, and SHALL show the recording state with text and an icon in addition to colour.
8. THE Push_To_Talk control SHALL be operable by keyboard (press and hold, or activate to start and activate again to stop).
9. WHEN Push_To_Talk has been active for Max_Push_To_Talk_Duration, THE Skeleton SHALL stop it as if the learner had released it.
10. THE Skeleton SHALL define Max_Push_To_Talk_Duration as a named constant with a comment on how its value was chosen.
11. WHEN the Relay sends a Partial_Transcript, THE Skeleton SHALL show it in the Caption_Panel labelled as a live preview and SHALL NOT deliver it to any Checker or Interpreter.
12. WHEN the Relay sends the final transcript for a Push_To_Talk, THE Skeleton SHALL deliver one Transcript with `source` `speech`, the chosen Speech_Language, and the final text, to the Checker path of Requirement 9.
13. IF the final transcript is empty after trimming, THEN THE Skeleton SHALL deliver no Transcript and SHALL show a text prompt asking the learner to try again, and the empty result SHALL NOT count as a mistake or as correct.
14. THE Skeleton SHALL deliver at most one Transcript per Push_To_Talk.
15. WHILE the Skeleton is in Paused_State, THE Skeleton SHALL deliver no Transcript to a Checker or an Interpreter and SHALL stop any Push_To_Talk in progress without delivering its result.
16. THE Skeleton SHALL NOT retain microphone audio after it has been sent and SHALL NOT use any audio for anything other than the Transcribe_Stream.

### Requirement 7: Relay transcription over Amazon Transcribe streaming

**User Story:** As a maintainer, I want the Relay to hold the credentials and call Amazon Transcribe, so that no AWS secret reaches the browser.

#### Acceptance Criteria

1. THE Relay SHALL extend the `audio_start` message with a required `purpose` field whose value is `question` (existing Nova Sonic question path) or `answer`, and for `answer` a required `language` field holding a Speech_Language.
2. WHEN the Relay receives `audio_start` with `purpose` `answer`, THE Relay SHALL open one Transcribe_Stream for that language using Amazon Transcribe streaming with 16 kHz PCM, and SHALL forward `audio_chunk` messages for the same `id` to it.
3. IF the `language` is not one of `en-IN`, `en-US`, `ta-IN` or `hi-IN`, THEN THE Relay SHALL reply with an `error` and SHALL open no stream.
4. THE Relay SHALL NOT use automatic language identification and SHALL transcribe only in the language the learner chose.
5. WHEN the Transcribe_Stream produces a partial result, THE Relay SHALL send a `transcript` message with `final` false; WHEN `audio_end` has been received and the stream produces its last result, THE Relay SHALL send one `transcript` message with `final` true and the full final text.
6. THE Relay SHALL send the `transcript` message with fields `id`, `text`, `language` and `final` and SHALL add no judging field.
7. IF the Transcribe_Stream fails, is denied, or the Relay's Region does not support streaming for the chosen language, THEN THE Relay SHALL send `unavailable` with a `reason` and `retryable` flag and without SDK error text, and THE Skeleton SHALL keep the lesson running and offer the typed-answer control.
8. THE Relay SHALL end the Transcribe_Stream when it receives `audio_end`, when the connection closes, or when Max_Push_To_Talk_Duration plus a grace period has passed.
9. THE Relay SHALL hold the AWS credentials, use the instance role from the default credential chain, and SHALL receive no AWS value from the browser.
10. THE Relay's IAM policy for transcription SHALL allow only the Amazon Transcribe streaming action the SDK requires and nothing else, with the exact action and resource form confirmed against current AWS documentation at implementation.
11. THE Relay SHALL log message types and ids only and SHALL NOT log audio or transcript text.
12. THE Relay SHALL apply the same Origin allow-list, message size, rate, concurrency and session limits as skeleton-core, and SHALL allow at most one Transcribe_Stream per connection at a time.
13. THE Relay and the Skeleton SHALL share only message type definitions for the new messages.

### Requirement 8: Transcript type and typed input

**User Story:** As a learner without a microphone, I want to type my answer, so that I can still answer by words.

#### Acceptance Criteria

1. THE Skeleton SHALL provide a text input and a submit control that deliver a Transcript with `source` `typed` and the chosen Speech_Language, for any App that declares `voice`, `touch` or `air`.
2. THE Skeleton SHALL normalise Transcript text to Unicode NFC and trim leading and trailing whitespace, and SHALL do nothing else to it (no case folding, no punctuation removal, no spelling correction).
3. THE Skeleton SHALL limit Transcript text to Max_Transcript_Chars characters and SHALL discard the remainder.
4. THE Skeleton SHALL define Max_Transcript_Chars as a named constant with a comment on how its value was chosen.
5. FOR ALL strings, THE Skeleton's Transcript normalisation SHALL return the same output for the same input (determinism) and SHALL be idempotent.
6. THE typed-answer control SHALL be operable by keyboard and have a text label.

### Requirement 9: Transcripts are inputs to deterministic checking

**User Story:** As a maintainer, I want every spoken or typed answer to pass through a deterministic checker, so that a speech service or a language model can never decide correctness.

#### Acceptance Criteria

1. THE Public_API SHALL deliver a Transcript only to a registered Checker or Interpreter of the active App, and SHALL expose no function that produces a Check_Result, an App_Event or a Lesson_State change from a Transcript without calling that Checker or Interpreter.
2. WHEN a Transcript is delivered and the active App has no Checker or Interpreter that accepts the `transcript` Input_Slot, THE Skeleton SHALL discard the Transcript, change no Lesson_State, and log a diagnostic naming the App.
3. THE Skeleton SHALL send no Transcript text to any language model for judging and SHALL use no text received from the Relay (Transcribe, Nova Sonic or Bedrock) as input to any Check_Result, App_Event or Lesson_State change other than as the Transcript delivered under Requirement 6.
4. THE Lesson_Engine SHALL change Lesson_State from a Transcript only through the Check_Result returned by the Checker (or the App_Event returned by the Interpreter), in the same way as for any other input (skeleton-core Requirement 16).
5. THE Checker interface SHALL accept a Checker declared for the `stroke` or `transcript` Input_Slot and SHALL validate its result as in skeleton-core Requirement 11, Acceptance Criteria 4 to 8.
6. WHEN a Checker for the `transcript` Input_Slot cannot decide between `correct` and `mistake` (for example the text is empty or in another script than the chosen language), THE Checker SHALL return `uncertain`.
7. THE Skeleton SHALL NOT call a Checker for a Transcript or Normalised_Strokes while it is in Paused_State, and SHALL NOT treat a missing, empty or failed transcription as a Check_Result.
8. WHEN a Checker returns `mistake` for a Transcript, THE Voice_Coach SHALL phrase the feedback from the Mistake_Event fields only, as in skeleton-core Requirement 20.
9. THE Skeleton SHALL expose pure, deterministic functions only for judging, and FOR ALL identical Transcripts and targets, a Checker built with the Skeleton helpers SHALL return identical Check_Results.
10. FOR ALL Transcripts and all Skeleton states, no Check_Result, App_Event or Lesson_State change SHALL occur unless the registered Checker or Interpreter was invoked with that Transcript (transcript-never-bypasses-checker property).

### Requirement 10: Coach skin selection

**User Story:** As an app author, I want to choose the coach character for my app, so that Ghost Writer feels like a ghost and Bones Sign feels like a skeleton without any change to how teaching works.

#### Acceptance Criteria

1. THE Lesson_Manifest SHALL accept an optional `coach` field whose value is `bones` or `ghost`, defaulting to `bones`.
2. IF the `coach` value is anything else, THEN THE Manifest_Parser SHALL return an error naming the field path and the value.
3. THE Skeleton SHALL provide exactly two Coach_Skins, `bones` and `ghost`, and SHALL NOT accept skin drawing code from an App.
4. THE Coach_Skin SHALL be the only thing that differs between the two: both skins SHALL use the same Player, the same Recordings, the same demonstrate, replay, speed and retry controls, the same Check_Result feedback rules, the same Caption_Panel and the same Voice_Coach events.
5. THE Skeleton SHALL expose the active Coach_Skin name and the Coach's display name in text where skeleton-core shows "Bones" (captions, labels and ARIA text), so that a ghost-skin App never shows "Bones says" for the Coach.
6. THE Avatar SHALL draw the `ghost` skin from the same Normalised_Frames and Recording the `bones` skin uses, with the head, body, arms and hands following the same landmark positions.
7. THE Avatar SHALL draw both skins in bone-white with the soft glow of the theme, on the dark background, with text contrast of WCAG AA or better, using the shared colour tokens, and an App theme SHALL override only the allowed accents.
8. THE Avatar SHALL keep the learner's skeleton in the single learner accent colour for both skins.
9. THE Avatar SHALL show the Mistake_Event body part with an outline and a text label on the learner's skeleton in both skins, and SHALL show success with the success glow (or the static indicator under Reduced_Motion) in both skins.
10. THE Avatar SHALL keep the rendering rate at or above 20 frames per second with either skin on the reference laptop.
11. THE `ghost` skin SHALL use rounded, friendly shapes and a smiling or neutral face, SHALL NOT show an angry, sad, shocked or mocking expression for any state, and SHALL NOT use gore, sharp teeth, empty dark eye sockets, sudden flashes or any sudden movement or sound.
12. THE `bones` skin SHALL keep the same friendly rules as Acceptance Criterion 11.
13. WHEN a Check_Result has status `mistake`, THE Coach SHALL show an encouraging, neutral expression and the Voice_Coach SHALL use a warm tone, never blaming or mocking the learner.
14. THE Voice_Event types of skeleton-core SHALL carry a `coach` field with the value `bones` or `ghost`, and THE Relay SHALL choose between two fixed child-safe persona lines by that field only, and SHALL phrase feedback only from the other fields of the event.
15. WHEN the Coach_Skin is `ghost`, THE Avatar SHALL show the same Paused_State, mistake and success signals with text or an icon in addition to colour, and the ARIA live region SHALL announce the same states as for `bones`.
16. FOR ALL Lesson_States and Check_Result sequences, running the Lesson_Engine with the `bones` skin and with the `ghost` skin SHALL produce identical Lesson_States (skin-independence property).

### Requirement 11: Session recap emission

**User Story:** As a learner, I want a recap at the end of a lesson, so that I remember what I learned today.

#### Acceptance Criteria

1. WHEN the Lesson_Engine reports the lesson as complete, or the learner ends the session from the Shell, THE Skeleton SHALL build one Session_Recap from an immutable Lesson_State snapshot and emit it once.
2. THE Session_Recap SHALL contain the lesson identifier, the Coach_Skin, the labels of the Items marked passed (`learned`) in manifest order, the labels of the Items attempted but not passed (`practise`) in manifest order, and the totals of attempts and mistakes.
3. THE Session_Recap SHALL contain no learner audio, no Transcript text, no Stroke_Points, no video and no landmarks.
4. FOR ALL identical Lesson_State snapshots and manifests, THE Skeleton SHALL build an identical Session_Recap (determinism).
5. WHEN the Session_Recap lists no learned Items, THE Skeleton SHALL still show a recap with a short encouraging line and the `practise` list.
6. THE Skeleton SHALL show the Recap_Text in a recap panel with a text heading, keyboard-operable close and "practise again" controls, and SHALL announce it through the ARIA live region.
7. THE Skeleton SHALL render the Recap_Text as plain text, never as markup.
8. WHILE the Skeleton is in Paused_State at lesson end, THE Skeleton SHALL emit the Session_Recap on resume or when the learner ends the session, and tracking loss SHALL NOT change its contents.

### Requirement 12: Recap generator and deterministic Plain_Recap

**User Story:** As an app author, I want to shape the recap for my app, and as a learner I want a recap even when I am offline.

#### Acceptance Criteria

1. WHERE the App registers a Recap_Generator, THE Skeleton SHALL call it once per Session_Recap with the Session_Recap and SHALL use the returned Recap_Request.
2. THE Recap_Generator SHALL be a pure function that reads no clock, camera, microphone, network or Lesson_Engine and returns a plain serialisable Recap_Request.
3. IF the Recap_Generator throws, returns a malformed Recap_Request, or returns a `plainText` that is empty or longer than Max_Recap_Chars, THEN THE Skeleton SHALL use the default Plain_Recap and log a diagnostic naming the App.
4. WHERE the App registers no Recap_Generator, THE Skeleton SHALL build the default Plain_Recap in the form "Today you learned: <learned labels>. Keep practising: <practise labels>." with the clauses omitted when their lists are empty.
5. THE Skeleton SHALL show the Plain_Recap immediately and SHALL NOT wait for the network to do so.
6. THE Skeleton SHALL define Max_Recap_Chars as a named constant with a comment on how its value was chosen.
7. FOR ALL Session_Recaps, THE default Plain_Recap SHALL name every learned label and every practise label exactly once.

### Requirement 13: Creative recap through the Relay

**User Story:** As a child, I want a little rhyme made from today's words, so that the end of the lesson is fun.

#### Acceptance Criteria

1. WHERE the Recap_Request has a `creativeStyle` and the Relay is connected, THE Skeleton SHALL send one `recap_request` message with `id`, `coach`, `style`, `language` (the active Speech_Language or `en-US`), and the `learned` and `practise` labels.
2. THE `recap_request` message SHALL contain no Transcript text, no audio, no Stroke_Points, no landmarks and no identifiers of the learner.
3. WHEN the Relay receives a valid `recap_request`, THE Relay SHALL ask Amazon Bedrock (Converse API, one model id from configuration) for at most Max_Recap_Chars characters of text in the requested style, using a fixed child-safe system prompt (friendly-spooky, warm, never scary or mocking, uses only the given words) and the labels as data.
4. WHEN Bedrock returns text, THE Relay SHALL send a `recap_text` message with `id` and `text`, and SHALL cut the text to Max_Recap_Chars.
5. WHEN the Skeleton receives a `recap_text` within Recap_Timeout, THE Skeleton SHALL show it as the Creative_Recap in place of the Plain_Recap, labelled "Made by AI" in text.
6. IF the Relay is unreachable, replies `unavailable`, sends `error`, returns empty text, or does not answer within Recap_Timeout, THEN THE Skeleton SHALL keep the Plain_Recap on screen and show no error that blocks the learner.
7. THE Skeleton SHALL define Recap_Timeout as a named constant with a comment on how its value was chosen.
8. THE Relay SHALL hold the AWS credentials, use the instance role, and SHALL receive no AWS value from the browser; THE browser SHALL contain no Bedrock model id and no credentials.
9. THE Relay's IAM policy for the recap SHALL allow only the Bedrock invoke action the Converse API requires, on the single configured model, with the exact action and resource form confirmed against current AWS documentation at implementation.
10. THE Relay SHALL log message types and ids only and SHALL NOT log labels or generated text.
11. THE Relay SHALL apply the same Origin allow-list, message size, rate, concurrency and session limits as skeleton-core, and SHALL allow at most one `recap_request` per connection per lesson.
12. THE Skeleton SHALL treat the Creative_Recap as display text only: it SHALL NOT parse it, use it as input to any Checker, Interpreter, Lesson_Engine or Voice_Event, or store it in Lesson_State.
13. THE Skeleton SHALL render the Creative_Recap as plain text and the Skeleton SHALL make the Creative_Recap available to assistive technology through the ARIA live region and the recap panel text.

### Requirement 14: Recap never changes Lesson_State

**User Story:** As a maintainer, I want the recap to be a read-only view of the lesson, so that creative text can never affect progress or judging.

#### Acceptance Criteria

1. THE recap code SHALL receive an immutable Lesson_State snapshot and SHALL hold no reference through which Lesson_State can be changed.
2. FOR ALL Lesson_States and all recap outcomes (default Plain_Recap, App Recap_Generator, Creative_Recap, timeout, Relay error, Relay unavailable, malformed reply), the Lesson_State after the recap SHALL equal the Lesson_State before it (recap-never-changes-state property).
3. THE Skeleton SHALL NOT change a Check_Result, an Item's passed status, a streak, a Support_Level or the Lesson_Engine undo history as a result of a recap.
4. WHEN the learner chooses "practise again" in the recap panel, THE Skeleton SHALL start a new lesson session through the same path as the Shell uses for a new session and SHALL NOT carry state from the recap into it.
5. THE Skeleton SHALL show the Plain_Recap with the network disabled and the Relay absent.

### Requirement 15: Public API boundary, privacy and accessibility for the extensions

**User Story:** As a maintainer, I want these parts to keep the boundary and accessibility rules of the Skeleton, so that Apps stay small and every learner can use them.

#### Acceptance Criteria

1. THE Public_API SHALL expose the new types, the Checker and Interpreter Input_Slot declarations, `registerRecapGenerator` (or a field on the App registration), and the new constants Apps may read, and SHALL expose nothing else for these parts.
2. WHEN an App imports a path under `skeleton/` other than `skeleton/index.ts`, THE build check of skeleton-core Requirement 25 SHALL fail and report the file and import.
3. THE Skeleton SHALL send no video, landmarks, Stroke_Points or pointer data to any server.
4. THE Skeleton SHALL send microphone audio only to the Relay and only while Push_To_Talk is active, and SHALL send Session_Recap labels only in the `recap_request` message.
5. THE Skeleton SHALL display a caption in the Caption_Panel or an on-screen text for every spoken prompt added by this spec, and every new control (Touch_Canvas, Pen_Control, Done, Clear, Undo-last-stroke, Push_To_Talk, language selector, typed-answer control, recap close and practise again) SHALL be reachable and operable with the keyboard with a visible focus indicator.
6. THE Skeleton SHALL pair every colour-coded state added by this spec with a text label, icon, shape or position.
7. WHERE Reduced_Motion is set, THE Skeleton SHALL replace glows, trail fades, ghost floating or bobbing, and flashes added by this spec with static indicators.
8. THE Skeleton SHALL define every threshold, tolerance, duration and count added by this spec as a named constant with a comment on how its value was chosen.
9. WHILE the Relay is unavailable, THE Skeleton SHALL continue to run lessons with unchanged judging results, using touch strokes, air-pen strokes, typed answers and the Plain_Recap.

### Requirement 16: Property-based test coverage

**User Story:** As a maintainer, I want the correctness-critical invariants of these parts verified by property-based tests, so that regressions are found automatically.

#### Acceptance Criteria

1. THE Skeleton test suite SHALL include fast-check property tests showing that Stroke_Normalisation is invariant to translation and to positive uniform scale, and that its output lies in the range 0 to 1 (Requirement 4, Acceptance Criteria 11, 12 and 13).
2. THE Skeleton test suite SHALL include a fast-check property test showing that a touch Stroke_Attempt and an air-pen Stroke_Attempt built from the same points produce the same Stroke type and identical Normalised_Strokes (Requirement 4, Acceptance Criterion 15, and Requirement 3, Acceptance Criterion 4).
3. THE Skeleton test suite SHALL include a fast-check property test showing that Tracking_Loss and low-confidence frames never produce an air-pen Stroke (Requirement 3, Acceptance Criterion 11).
4. THE Skeleton test suite SHALL include a fast-check property test showing that no Transcript, in any Skeleton state, causes a Check_Result, an App_Event or a Lesson_State change unless the registered Checker or Interpreter was invoked with it, and that a Transcript during Paused_State invokes none (Requirement 9, Acceptance Criteria 7 and 10).
5. THE Skeleton test suite SHALL include a fast-check property test showing that Transcript normalisation is deterministic and idempotent (Requirement 8, Acceptance Criterion 5).
6. THE Skeleton test suite SHALL include a fast-check property test showing that, for every Lesson_State and every recap outcome, the recap leaves Lesson_State unchanged (Requirement 14, Acceptance Criterion 2).
7. THE Skeleton test suite SHALL include a fast-check property test showing that the default Plain_Recap names every learned and practise label exactly once and is deterministic (Requirement 11, Acceptance Criterion 4, and Requirement 12, Acceptance Criterion 7).
8. THE Skeleton test suite SHALL include a fast-check property test showing that the Lesson_Engine produces identical Lesson_States for the `bones` and `ghost` skins (Requirement 10, Acceptance Criterion 16).
9. THE Skeleton test suite SHALL include a fast-check property test showing that the Manifest_Parser rejects every manifest with an unknown `inputs` value, `air` without `hands`, a `voice` input without a valid `speechLanguages` list, an unsupported language code, or an unknown `coach` value (Requirement 1, Acceptance Criteria 2 and 3, Requirement 6, Acceptance Criterion 3, and Requirement 10, Acceptance Criterion 2), and that printing then parsing a valid manifest with these fields returns an equal manifest.
10. THE Relay test suite SHALL include tests, without network access and with the AWS clients replaced by fakes, showing that the Relay rejects an unsupported `language`, forwards audio only for a valid `answer` stream, sends `transcript` messages with `final` true only once, and falls back to `unavailable` on stream failure; and that the `recap_request` path cuts the text to Max_Recap_Chars and never exposes SDK error text.
11. THE Skeleton test suite SHALL run each property test for at least 100 generated cases.
12. THE Skeleton test suite SHALL run without a camera, microphone or network connection.

## Decisions made without the user

1. **Strokes carry a source tag but one type.** `touch` and `air` differ only in a metadata field, so a Checker cannot depend on the source by accident. This is how the touch/air equivalence property is stated.
2. **Air-pen x is reflected into the learner's view.** The camera sees the writer from the front, so a letter written in the air is reversed in raw image space. Reflecting x makes it read like a touch letter. Anatomical left/right of hands is unchanged.
3. **Pen-down for the air-pen is an explicit control** (key or on-screen button), not a gesture. A gesture would need its own judging and thresholds. A pinch or dwell pen-down can be added later.
4. **Normalisation works on the whole Stroke_Attempt, not per Stroke**, so the relative position of strokes in a letter survives. The Skeleton ships no stroke matcher or resampler. The App's Checker does its own matching.
5. **A Stroke_Attempt ends with a Done control**, not a timer. Children write at different speeds, and an automatic timer would risk committing an unfinished letter. A Checker-based App therefore does not use the skeleton-core capture window for strokes.
6. **Apps with only touch or voice input may declare no landmarkers.** This amends skeleton-core Requirement 15 (non-empty landmarkers), 3 (Calibration) and 7 (Tracking_Loss) for such Apps only, so a Ghost Writer lesson works on a tablet without the camera.
7. **Typed text is the non-pointer, non-microphone path**, and it is the same Transcript type with `source` `typed`. It is the simplest way to meet the rule that every feature has a non-camera or non-voice path where feasible.
8. **Transcripts use final results only for judging.** Partial results are a live caption. No per-word confidence is used, because the checker must decide from text alone and return `uncertain` when it cannot.
9. **Transcript normalisation is only NFC and trim.** Case folding, spelling and script handling for en, ta and hi differ per app, so they belong in the App's Checker.
10. **No automatic language identification.** The learner or App chooses one language. This avoids a wrong-language transcript being judged.
11. **`audio_start` gets a `purpose` field** instead of new audio message types, so the existing push-to-talk chunk and end messages are reused. `question` keeps the skeleton-core Nova Sonic path.
12. **Tamil streaming needs a supported Region.** The AWS docs mark `ta-IN` streaming as unavailable in five Regions. The Relay's Region is chosen at implementation from outside that list. This spec creates no AWS resources.
13. **Two fixed skins only, chosen in the manifest.** Apps cannot ship skin code, which keeps the skeleton-boundary rule. The ghost is drawn from the same landmarks as Bones, so no new animation data is needed.
14. **The Relay chooses a persona line from the `coach` field.** This is the only skin-specific content in `/server`, and it keys off the skin, not an App.
15. **Stroke demonstration (an animated letter guide) is not included.** The Coach demonstrates through existing Recordings. A letter-formation animation would be a fourth part and is left for a later spec.
16. **Recap generator returns a request, not creative text.** The App chooses `plainText` and an optional style (`rhyme` or `story`). The Skeleton owns the network call, so Apps never touch the Relay and credentials stay in `/server`.
17. **Recap is shown as text and announced by the ARIA live region, not spoken by Nova Sonic.** Speaking it would add a new Voice_Event type.
18. **Recap input is labels only.** No Transcripts or strokes leave the browser for the recap. Item labels come from the authored `lesson.json`, which limits prompt-injection risk. Output is cut to Max_Recap_Chars and rendered as plain text.
19. **No Bedrock Guardrails resource is required.** The system prompt, the label-only input, the length cap and the plain-text fallback are the simplest protection consistent with the no-new-AWS-resources instruction. Guardrails can be added at deployment.
20. **The recap is emitted once**, on lesson completion or when the learner ends the session, and "practise again" starts a fresh session that does not inherit recap state.
21. **The Bedrock model id, Transcribe action names and IAM resource forms are not fixed here.** They are checked against current AWS docs at implementation, as tech.md requires.
22. **The Voice_Event cooldown of skeleton-core does not apply to Transcripts**, since a Transcript is a learner input and not a Voice_Event.
