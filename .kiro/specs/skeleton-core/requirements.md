# Requirements Document

> Note: Bones Sign, Ghost Writer and Air Braille were removed on 2 Dec 2026. Mentions of them below are historical.

> Note: hand tracking, Author Mode, voice and the server were removed on 3 Dec 2026 (lean-skeleton). Mentions of them below are historical.

## Introduction

The Skeleton is the reusable template in `/skeleton` that powers every Ghost Tuition app. It watches the learner through the webcam as a skeleton (body pose, both hands, face), judges movements with deterministic code, teaches through Bones (a friendly skeleton character), and talks through Amazon Nova Sonic. Apps in `/apps/*` supply only a `lesson.json`, a checker module (and, where the App needs one, an interpreter module), a theme and an `index.ts` registration, and use only the single public entry `skeleton/index.ts`.

Each App declares three things the Skeleton acts on: which landmarkers it needs (any subset of pose, hands, face), which normalisation mode it uses (`body`, shoulder-based, or `hand`, wrist-based per hand), and, optionally, an Interpreter. The Tracker runs only the declared landmarkers. A Checker judges a movement against a target and returns `correct`, `mistake` or `uncertain`. An Interpreter is a stateful, deterministic module that turns a stream of frames into typed App events (for example a bead moved or a chord completed).

This spec covers nine parts: Tracker, Recorder/Player, Checker interface, Interpreter interface, Lesson engine, Bones avatar, Voice coach, App registry with shell, and Author mode. It also covers the public API boundary and the property-based tests that protect the correctness-critical invariants.

## Glossary

- **Skeleton**: The template in `/skeleton` that provides tracking, judging, teaching and voice to apps.
- **App**: A module in `/apps/<name>/` made of a `lesson.json`, a checker module, an optional interpreter module, a theme and an `index.ts` registration.
- **Public_API**: The single entry `skeleton/index.ts`, the only import surface available to Apps.
- **Tracker**: The Skeleton module that turns webcam video into per-frame landmarks using MediaPipe Tasks Vision (pose, hand and face landmarkers).
- **Declared_Landmarkers**: The set of landmarkers an App declares in its Lesson_Manifest, being any non-empty subset of `pose`, `hands` and `face`.
- **Required_Parts**: The body parts that must be detected for an App to be judged, derived from the Declared_Landmarkers and the Normalisation_Mode: both shoulders when `pose` is declared, the head when `face` is declared, and each hand named in the App's `requiredHands` list (default: left and right) when `hands` is declared.
- **Landmark_Frame**: One timestamped set of landmarks, for the Declared_Landmarkers only, with per-landmark and per-frame confidence.
- **Raw_Frame**: The Landmark_Frame coordinates in image space (x and y in the range 0 to 1 relative to the camera image, with z as reported by MediaPipe), before any normalisation.
- **Normalisation_Mode**: The mode an App declares for converting a Landmark_Frame into a Normalised_Frame: `body` or `hand`.
- **Normalised_Frame**: A Landmark_Frame expressed under the App's Normalisation_Mode. In `body` mode the frame is relative to the shoulders. In `hand` mode each hand is expressed relative to its own wrist. In both modes the frame is invariant to translation and uniform scale.
- **Confidence_Threshold**: A named constant giving the minimum per-frame confidence for a frame to be judged.
- **Tracking_Loss**: The state in which Required_Parts are not detected, or per-frame confidence is below the Confidence_Threshold, for longer than the Loss_Debounce_Window.
- **Loss_Debounce_Window**: A named constant giving the number of milliseconds of continuous low confidence before Tracking_Loss is declared.
- **Paused_State**: The state entered on Tracking_Loss in which the lesson is paused and the "paused, come back into view" message is shown.
- **Pause_Status**: The Skeleton's pause indicator, which has exactly one of two values at any time: Paused or Active. The value is Paused while the Skeleton is in Paused_State and Active otherwise.
- **Calibration**: The pre-lesson step in which the Tracker confirms that the Required_Parts are visible.
- **Recorder**: The Skeleton module that captures a sequence of Normalised_Frames into a Recording.
- **Recording**: A JSON document holding a format version, frame rate, Normalisation_Mode, and an ordered sequence of Normalised_Frames.
- **Recording_Serializer**: The component that converts a Recording to JSON text.
- **Recording_Parser**: The component that converts JSON text to a Recording.
- **Player**: The Skeleton module that replays a Recording as an animated skeleton.
- **Checker**: An App-supplied module implementing the Skeleton Checker interface.
- **Checker_Registry**: The Skeleton component that stores Checkers registered by Apps.
- **Check_Result**: The object `{status, mistake?}` returned by a Checker, where status is `correct`, `mistake` or `uncertain`.
- **Mistake_Event**: The structured object `{code, bodyPart, expected, actual, hint}` describing one mistake.
- **Interpreter**: A stateful, deterministic App-supplied module implementing the Skeleton Interpreter interface. It receives Interpreter_Inputs and emits App_Events.
- **Interpreter_Input**: One input delivered to an Interpreter: either a frame input (the Normalised_Frame, the Raw_Frame and the timestamp) or a key input (the key and the timestamp).
- **App_Event**: A typed object `{type, payload}` emitted by an Interpreter (for example a bead moved or a chord completed), whose `type` is one of the event types the App declared when registering the Interpreter.
- **Interpreter_Registry**: The Skeleton component that stores Interpreters registered by Apps.
- **In_Progress_Gesture**: The partial state held inside an Interpreter for a gesture that has started but has not produced an App_Event.
- **Attempt_Boundary**: The point at which an App treats one attempt as finished. An App defines the Attempt_Boundary as a hold duration, an explicit gesture or a key press.
- **Static_Pose_Helper**: The built-in helper that compares one Normalised_Frame against a target pose.
- **Sequence_Helper**: The built-in helper that compares a sequence of Normalised_Frames against a target Recording using dynamic time warping (DTW).
- **Lesson_Manifest**: The parsed contents of a `lesson.json` file: items, levels, pass criteria, support levels, source citations, Declared_Landmarkers and Normalisation_Mode.
- **Manifest_Parser**: The component that converts `lesson.json` text to a Lesson_Manifest and reports validation errors.
- **Manifest_Printer**: The component that converts a Lesson_Manifest to `lesson.json` text.
- **Lesson_Engine**: The Skeleton module that runs a lesson: it tracks attempts, mistakes per item and streaks, and chooses the next item and support level.
- **Item**: One teachable unit in a Lesson_Manifest (for example one sign, one digit, one letter).
- **Support_Level**: An ordered level of assistance defined in a Lesson_Manifest, from most support to least support.
- **Weak_Item**: An Item whose mistake count, within the current session, meets or exceeds the Weak_Item_Threshold.
- **Weak_Item_Threshold**: A named constant giving the mistake count at which an Item becomes a Weak_Item.
- **Lesson_State**: The complete state of the Lesson_Engine, including attempts, mistakes, streaks, pass status and current Support_Level.
- **Avatar**: The Skeleton module that draws Bones and the learner's skeleton on a 2D canvas.
- **Bones**: The friendly skeleton character drawn in bone-white.
- **Voice_Coach**: The client-side Skeleton module that exchanges structured events with the Relay and presents speech and captions.
- **Relay**: The Node WebSocket service in `/server` that streams to Amazon Nova Sonic and holds the AWS credentials.
- **Voice_Event**: A structured event sent from the Voice_Coach to the Relay: lesson start, mistake, success or question.
- **Caption_Panel**: The on-screen text area that shows every spoken prompt.
- **Registry**: The Skeleton component that lists the Apps whose `lesson.json` files were discovered at build time.
- **Build_Time_Discovery**: The mechanism (for example Vite `import.meta.glob`) by which the build tool finds every `apps/*/lesson.json` and includes its text in the bundle.
- **Shell**: The Skeleton home screen that shows the Registry and launches an App or Author_Mode.
- **Author_Mode**: The Shell mode in which an author records a Recording for a named Item, previews it with the Player and saves it as a JSON file download.
- **Reduced_Motion**: The user preference exposed by the `prefers-reduced-motion` media query.

## Requirements

### Requirement 1: Tracker frame production

**User Story:** As a learner, I want the system to see my body, hands and face in real time, so that Bones can respond to what I do.

#### Acceptance Criteria

1. WHILE the camera is active, THE Tracker SHALL produce Landmark_Frames containing landmarks for each of the Declared_Landmarkers of the active App.
2. THE Tracker SHALL initialise and run only the landmarkers in the Declared_Landmarkers of the active App.
3. WHILE the camera is active and the Required_Parts are visible, THE Tracker SHALL produce Landmark_Frames at a sustained rate of at least 20 frames per second with the Declared_Landmarkers running, measured over any 5-second window.
4. WHERE the Declared_Landmarkers include `hands`, THE Tracker SHALL label each hand landmark set with the learner's anatomical side (left or right).
5. THE Tracker SHALL attach a timestamp in milliseconds to each Landmark_Frame.
6. THE Tracker SHALL run entirely in the browser and SHALL send no video frames or landmarks to any server.
7. THE Tracker SHALL provide the Raw_Frame alongside each Normalised_Frame it delivers.
8. IF the anatomical side of a detected hand cannot be labelled or is ambiguous, THEN THE Tracker SHALL omit the landmark set of that hand from the Landmark_Frame.

### Requirement 2: Camera permission flow

**User Story:** As a learner, I want to understand why the camera is needed before I grant access, so that I can decide with confidence.

#### Acceptance Criteria

1. WHEN the Shell launches an App that requires tracking, THE Tracker SHALL display a message explaining why camera access is needed and that video stays in the browser, before requesting permission.
2. WHEN the learner confirms the explanation, THE Tracker SHALL request camera permission from the browser.
3. IF the learner denies camera permission, THEN THE Tracker SHALL display a message stating that the camera is unavailable and SHALL offer the non-camera path for the App where the App provides one.
4. IF no camera device is found, THEN THE Tracker SHALL display a message stating that no camera was detected and SHALL offer the non-camera path for the App where the App provides one.
5. WHEN the learner leaves an App, THE Tracker SHALL stop all camera tracks.

### Requirement 3: Calibration

**User Story:** As a learner, I want guidance on where to stand, so that tracking works before the lesson starts.

#### Acceptance Criteria

1. WHEN tracking starts, THE Tracker SHALL enter Calibration and display a prompt naming the Required_Parts of the active App (for example "Stand so your head and hands are visible").
2. WHILE Calibration is active, THE Tracker SHALL display for each of the Required_Parts whether the body part is detected, using text and an icon in addition to colour.
3. WHEN all Required_Parts have been detected at or above the Confidence_Threshold for a continuous Calibration_Hold_Duration, THE Tracker SHALL complete Calibration and report the ready state.
4. WHILE Calibration is active, THE Lesson_Engine SHALL accept no attempts.
5. WHILE Calibration is active, THE Skeleton SHALL invoke no Checker and no Interpreter.
6. WHERE the Declared_Landmarkers do not include `face`, THE Tracker SHALL omit the head-visibility check for that App.
7. WHERE the Declared_Landmarkers do not include `pose`, THE Tracker SHALL omit the shoulder-visibility check for that App.
8. WHERE the Declared_Landmarkers do not include `hands`, THE Tracker SHALL omit the hand-visibility checks for that App.
9. THE Skeleton SHALL define Calibration_Hold_Duration as a named constant with a comment on how its value was chosen.
10. IF the detection confidence of any Required_Part falls below the Confidence_Threshold during the Calibration_Hold_Duration, THEN THE Tracker SHALL reset the hold timer to zero.
11. WHEN the hold timer has been reset, THE Tracker SHALL require a new continuous hold of the full Calibration_Hold_Duration before completing Calibration.

### Requirement 4: Per-frame confidence

**User Story:** As a developer, I want a confidence value on every frame, so that checkers, interpreters and the lesson engine can ignore unreliable data.

#### Acceptance Criteria

1. THE Tracker SHALL attach to each Landmark_Frame a per-frame confidence value in the range 0 to 1 inclusive, computed from the Required_Parts of the active App.
2. THE Tracker SHALL attach to each landmark a visibility or presence value in the range 0 to 1 inclusive.
3. THE Skeleton SHALL define the Confidence_Threshold as a named constant with a comment on how its value was chosen.
4. WHEN the per-frame confidence is below the Confidence_Threshold, THE Tracker SHALL mark the Landmark_Frame as low-confidence.
5. WHEN the per-frame confidence equals the Confidence_Threshold, THE Tracker SHALL leave the Landmark_Frame unmarked as low-confidence.

### Requirement 5: Landmark normalisation

**User Story:** As an app author, I want landmarks that do not depend on where the learner stands or how far away the camera is, in a mode that suits my app, so that my checker or interpreter compares movement and not position.

#### Acceptance Criteria

1. THE App SHALL declare exactly one Normalisation_Mode in its Lesson_Manifest, being `body` or `hand`.
2. WHEN a Landmark_Frame is delivered to a Checker or an Interpreter, THE Tracker SHALL deliver the Normalised_Frame computed from it under the Normalisation_Mode of the active App.
3. WHILE the Normalisation_Mode is `body`, THE Tracker SHALL compute each Normalised_Frame with the origin at the midpoint of the two shoulder landmarks and the unit length equal to the distance between the two shoulder landmarks.
4. WHILE the Normalisation_Mode is `hand`, THE Tracker SHALL compute, separately for each detected hand, a Normalised_Frame with the origin at the wrist landmark of that hand and the unit length equal to the distance from that wrist landmark to the middle-finger MCP landmark of that hand.
5. FOR ALL Landmark_Frames and all translations, normalising the translated frame in `body` mode SHALL produce a Normalised_Frame equal to the original Normalised_Frame within a floating-point tolerance (body-mode translation invariance).
6. FOR ALL Landmark_Frames and all positive uniform scale factors, normalising the scaled frame in `body` mode SHALL produce a Normalised_Frame equal to the original Normalised_Frame within a floating-point tolerance (body-mode scale invariance).
7. FOR ALL hand landmark sets and all translations, normalising the translated hand in `hand` mode SHALL produce a Normalised_Frame equal to the original Normalised_Frame within a floating-point tolerance (hand-mode translation invariance).
8. FOR ALL hand landmark sets and all positive uniform scale factors, normalising the scaled hand in `hand` mode SHALL produce a Normalised_Frame equal to the original Normalised_Frame within a floating-point tolerance (hand-mode scale invariance).
9. IF the Normalisation_Mode is `body` and either shoulder landmark is missing or the shoulder distance is less than the Min_Shoulder_Distance, THEN THE Tracker SHALL mark the frame as not normalisable and SHALL NOT deliver the frame to any Checker or Interpreter.
10. IF the Normalisation_Mode is `hand` and the wrist landmark or the middle-finger MCP landmark of a hand is missing, or the wrist-to-MCP distance of that hand is less than the Min_Wrist_MCP_Distance, THEN THE Tracker SHALL mark that hand as not normalisable and SHALL omit that hand from the delivered Normalised_Frame.
11. IF the Normalisation_Mode is `hand` and no hand is normalisable, THEN THE Tracker SHALL mark the frame as not normalisable and SHALL NOT deliver the frame to any Checker or Interpreter.
12. WHILE the Normalisation_Mode is `hand`, THE Tracker SHALL deliver a frame that meets Acceptance Criteria 4 and 10 regardless of whether the shoulder landmarks are present.
13. WHILE the Normalisation_Mode is `body`, THE Tracker SHALL deliver a frame that meets Acceptance Criteria 3 and 9 regardless of whether any hand landmarks are present.
14. THE Skeleton SHALL define Min_Shoulder_Distance and Min_Wrist_MCP_Distance as named constants with comments on how their values were chosen.

### Requirement 6: Mirroring preserves anatomy

**User Story:** As a learner, I want a mirror-style preview without my left and right hands being swapped, so that corrections about "your left hand" are correct.

#### Acceptance Criteria

1. WHERE the preview is mirrored, THE Avatar SHALL flip only the drawing of the preview and SHALL leave the Landmark_Frame data unchanged.
2. THE Tracker SHALL assign "left" to the hand that is the learner's anatomical left, regardless of whether the preview is mirrored and regardless of the Normalisation_Mode.
3. FOR ALL Landmark_Frames, applying the preview mirror transform and then reading the anatomical left and right landmark sets SHALL return the same sets as before the transform (mirroring preserves left/right anatomy).
4. FOR ALL hand landmark sets in `hand` mode, applying the preview mirror transform and then reading the anatomical side of each Normalised_Frame hand SHALL return the same side as before the transform (hand-mode mirroring preserves anatomical side).
5. WHEN a Mistake_Event names a hand, THE Skeleton SHALL use the learner's anatomical side in the `bodyPart` field.

### Requirement 7: Tracking-loss detection and pause

**User Story:** As a learner, I want the lesson to pause when I step out of view, so that I am never blamed for the camera losing me.

#### Acceptance Criteria

1. WHEN the Required_Parts of the active App are undetected or per-frame confidence stays below the Confidence_Threshold for longer than the Loss_Debounce_Window, THE Tracker SHALL declare Tracking_Loss.
2. WHERE the Declared_Landmarkers of the active App exclude a landmarker, THE Tracker SHALL NOT treat the undetected state of that landmarker's body parts as Tracking_Loss.
3. WHEN Tracking_Loss is declared, THE Skeleton SHALL enter Paused_State and display the message "Paused: come back into view".
4. WHILE the Skeleton is in Paused_State, THE Skeleton SHALL NOT produce a Check_Result with status `correct` or `mistake` and SHALL NOT emit an App_Event.
5. WHILE the Skeleton is in Paused_State, THE Lesson_Engine SHALL NOT change attempts, mistakes, streaks, pass status or Support_Level.
6. WHEN the Required_Parts are detected at or above the Confidence_Threshold for a continuous Resume_Hold_Duration, THE Skeleton SHALL leave Paused_State and resume the lesson at the start of the current attempt.
7. FOR ALL sequences of Landmark_Frames that contain only Tracking_Loss or low-confidence frames, THE Skeleton SHALL produce no Check_Result with status `correct` or `mistake` and no App_Event (tracking-loss property).
8. THE Skeleton SHALL define Loss_Debounce_Window and Resume_Hold_Duration as named constants with comments on how their values were chosen.
9. WHEN the Skeleton enters Paused_State, THE Skeleton SHALL set the Pause_Status to Paused.
10. WHEN the Skeleton leaves Paused_State, THE Skeleton SHALL set the Pause_Status to Active.

### Requirement 8: Recorder

**User Story:** As a lesson author, I want to record a movement from the webcam, so that Bones can later demonstrate it.

#### Acceptance Criteria

1. WHEN the author starts recording, THE Recorder SHALL capture each Normalised_Frame delivered by the Tracker, together with its timestamp, into a Recording.
2. WHEN the author stops recording, THE Recorder SHALL return the Recording and its frame count and duration in milliseconds.
3. WHILE the Skeleton is in Paused_State, THE Recorder SHALL discard the frames received and SHALL mark the Recording as containing a gap.
4. IF the author stops recording with zero captured frames, THEN THE Recorder SHALL return an error stating that the Recording is empty.
5. THE Recorder SHALL write a format version number into each Recording.
6. THE Recorder SHALL write the Normalisation_Mode under which the frames were captured into each Recording.

### Requirement 9: Recording serialisation

**User Story:** As a lesson author, I want recordings stored as JSON files, so that they can be committed with the lesson and cited in review.

#### Acceptance Criteria

1. THE Recording_Serializer SHALL convert a Recording to JSON text that includes the format version, frame rate, Normalisation_Mode and all frames.
2. WHEN valid Recording JSON text is provided, THE Recording_Parser SHALL produce the corresponding Recording.
3. IF the JSON text is malformed, has an unsupported format version, has an unknown Normalisation_Mode, or contains a frame with a missing or non-numeric landmark value, THEN THE Recording_Parser SHALL return an error that names the failing field and its position.
4. FOR ALL valid Recordings, parsing the serialised Recording SHALL produce a Recording equal to the original (round-trip property).
5. FOR ALL valid Recording JSON texts produced by the Recording_Serializer, serialising the parsed text SHALL produce text equal to the original text (print-parse-print stability).

### Requirement 10: Player

**User Story:** As a learner, I want to watch Bones perform the movement, so that I know what to copy.

#### Acceptance Criteria

1. WHEN a Recording is loaded and play is requested, THE Player SHALL animate the Avatar by presenting the Recording's frames in timestamp order at the Recording's frame rate.
2. WHERE a playback speed is set, THE Player SHALL scale playback timing by that speed, with supported speeds from 0.25 to 2 times real time.
3. WHEN the Recording ends, THE Player SHALL report completion.
4. WHEN pause, resume or restart is requested, THE Player SHALL pause, resume from the paused frame, or restart from the first frame respectively.
5. WHERE Reduced_Motion is set, THE Player SHALL offer step-by-step frame advance controls and SHALL NOT start playback automatically.
6. WHEN a frame index is requested, THE Player SHALL display that frame as a static pose.
7. WHEN restart is requested together with pause or resume at the same time, THE Player SHALL apply restart and ignore the pause or resume request.

### Requirement 11: Checker interface and registration

**User Story:** As an app author, I want to plug my own judging rule into the skeleton, so that my app decides what "correct" means without touching tracking code.

#### Acceptance Criteria

1. THE Public_API SHALL expose a Checker interface that receives Normalised_Frames and a target and returns a Check_Result.
2. WHEN an App registers a Checker, THE Checker_Registry SHALL store the Checker under the App's identifier.
3. IF an App registers a Checker under an identifier already in use, THEN THE Checker_Registry SHALL reject the registration with an error naming the identifier.
4. THE Check_Result status SHALL be exactly one of `correct`, `mistake` or `uncertain`.
5. WHEN the status is `mistake`, THE Check_Result SHALL include a Mistake_Event with non-empty `code`, `bodyPart`, `expected`, `actual` and `hint` fields.
6. WHEN the status is `correct` or `uncertain`, THE Check_Result SHALL omit the Mistake_Event.
7. IF a Checker returns an object that violates Acceptance Criteria 4 to 6, THEN THE Skeleton SHALL treat the result as `uncertain` and log a diagnostic naming the Checker.
8. IF a Checker throws an error, THEN THE Skeleton SHALL treat the result as `uncertain` and log a diagnostic naming the Checker.
9. WHEN a Checker receives input from a frame that is low-confidence or from Paused_State, THE Skeleton SHALL NOT invoke the Checker for that input.
10. WHEN a Checker cannot decide between `correct` and `mistake`, THE Checker SHALL return `uncertain`.
11. FOR ALL identical inputs, THE Skeleton SHALL return an identical Check_Result (determinism).

### Requirement 12: Interpreter interface and registration

**User Story:** As an app author, I want to plug in a stateful interpreter that turns a stream of frames into typed events, so that apps like an abacus or a Braille writer can react to gestures without touching tracking code.

#### Acceptance Criteria

1. THE Public_API SHALL expose an Interpreter interface that receives Interpreter_Inputs (frame inputs carrying the Normalised_Frame and the Raw_Frame, and key inputs) and returns zero or more App_Events.
2. WHEN an App registers an Interpreter, THE Interpreter_Registry SHALL store the Interpreter under the App's identifier together with the list of App_Event types the Interpreter declares.
3. IF an App registers an Interpreter under an identifier already in use, THEN THE Interpreter_Registry SHALL reject the registration with an error naming the identifier.
4. IF an App registers an Interpreter that declares no App_Event types or declares a duplicate App_Event type, THEN THE Interpreter_Registry SHALL reject the registration with an error naming the identifier and the offending type.
5. WHEN a lesson session starts, THE Skeleton SHALL create a fresh Interpreter instance for that session with no In_Progress_Gesture.
6. THE Interpreter SHALL derive all timing from the timestamps of the Interpreter_Inputs and SHALL NOT read a clock, the camera or the network.
7. THE App SHALL define the Attempt_Boundary as one of a hold duration, an explicit gesture or a key press.
8. WHERE an App defines the Attempt_Boundary as a key press, THE Skeleton SHALL deliver the key press to the Interpreter as a key input with its timestamp.
9. WHERE an App defines the Attempt_Boundary as a hold duration, THE App SHALL declare the hold duration as a named constant with a comment on how its value was chosen.
10. WHEN the Interpreter completes a gesture, THE Interpreter SHALL emit an App_Event whose `type` is one of the declared types and whose `payload` is a plain serialisable object.
11. WHEN the Skeleton enters Paused_State or Tracking_Loss is declared, THE Skeleton SHALL reset the In_Progress_Gesture of the Interpreter and SHALL emit no App_Event as a result of the reset.
12. WHEN a frame is low-confidence or the Skeleton is in Paused_State, THE Skeleton SHALL NOT invoke the Interpreter with that frame.
13. WHEN the Tracker has marked a frame as not normalisable, THE Skeleton SHALL NOT invoke the Interpreter with that frame.
14. IF an Interpreter returns an App_Event whose `type` is not declared, or whose structure violates Acceptance Criterion 10, THEN THE Skeleton SHALL discard that App_Event, SHALL emit no event for it, and SHALL log a diagnostic naming the Interpreter.
15. IF an Interpreter throws an error, THEN THE Skeleton SHALL emit no App_Event for that input, SHALL reset the In_Progress_Gesture of the Interpreter, and SHALL log a diagnostic naming the Interpreter.
16. FOR ALL sequences of Interpreter_Inputs that contain only Tracking_Loss or low-confidence frames, THE Skeleton SHALL emit no App_Event (interpreter tracking-loss property).
17. FOR ALL Interpreter_Input sequences, feeding the sequence to a fresh Interpreter instance twice SHALL produce identical App_Event sequences (interpreter determinism), including when the second run uses a newly created instance.
18. FOR ALL Interpreter_Input sequences containing a Tracking_Loss interval, no App_Event SHALL be emitted during the interval and the first App_Event after the interval SHALL depend only on inputs received after the interval (loss resets the In_Progress_Gesture).

### Requirement 13: Static-pose comparison helper

**User Story:** As an app author, I want a ready-made way to compare a held pose to a target, so that I do not rewrite geometry for each app.

#### Acceptance Criteria

1. WHEN a Normalised_Frame and a target pose are provided, THE Static_Pose_Helper SHALL return for each configured body part the distance between actual and target landmarks.
2. WHEN every configured body part is within its tolerance, THE Static_Pose_Helper SHALL report a match.
3. WHEN a body part exceeds its tolerance by more than the Uncertain_Margin, THE Static_Pose_Helper SHALL report a mismatch that names that body part, the expected value and the actual value.
4. WHEN a body part exceeds its tolerance by no more than the Uncertain_Margin, THE Static_Pose_Helper SHALL report an uncertain result for that body part.
5. FOR ALL Normalised_Frames, comparing the frame with itself as the target SHALL report a match.
6. THE Skeleton SHALL define default tolerances and the Uncertain_Margin as named constants with comments on how their values were chosen.

### Requirement 14: Sequence comparison with dynamic time warping

**User Story:** As an app author, I want to compare a learner's movement to a recorded movement even when the timing differs, so that signing slightly faster or slower is not penalised.

#### Acceptance Criteria

1. WHEN a learner sequence and a target Recording are provided, THE Sequence_Helper SHALL compute a DTW distance between them using the configured landmark subset.
2. THE Sequence_Helper SHALL constrain the warping path with a band width given by a named constant, so that time scaling outside the range 0.5 to 2 times is not treated as a match.
3. WHEN the DTW distance is at or below the match threshold, THE Sequence_Helper SHALL report a match.
4. WHEN the DTW distance exceeds the match threshold by more than the Uncertain_Margin, THE Sequence_Helper SHALL report a mismatch and the per-body-part contribution to the distance.
5. WHEN the DTW distance exceeds the match threshold by no more than the Uncertain_Margin, THE Sequence_Helper SHALL report an uncertain result.
6. IF the learner sequence has fewer frames than the Min_Sequence_Frames constant, THEN THE Sequence_Helper SHALL report an uncertain result.
7. FOR ALL sequences, comparing the sequence with itself SHALL report a DTW distance of zero.
8. FOR ALL sequences and all time-stretch factors from 0.5 to 2 applied by resampling, comparing the stretched sequence with the original SHALL report a match (time-stretch property).
9. FOR ALL pairs of sequences, THE Sequence_Helper SHALL report equal DTW distance when the arguments are swapped (symmetry).

### Requirement 15: Lesson manifest parsing and printing

**User Story:** As an app author, I want a clear, validated `lesson.json` format, so that I find manifest mistakes before a learner does.

#### Acceptance Criteria

1. WHEN valid `lesson.json` text is provided, THE Manifest_Parser SHALL produce a Lesson_Manifest containing items, levels, pass criteria, Support_Levels, source citations, Declared_Landmarkers, Normalisation_Mode and, where present, the `requiredHands` list.
2. IF `lesson.json` text is malformed JSON or violates the manifest schema, THEN THE Manifest_Parser SHALL return errors that name each failing field path.
3. IF an Item lists a reference Recording path that does not resolve to a Recording included in the build, THEN THE Manifest_Parser SHALL return an error naming the Item and the path.
4. IF an Item lacks a source citation where the manifest declares `requiresCitation` as true, THEN THE Manifest_Parser SHALL return an error naming the Item.
5. IF a level references an Item identifier that does not exist, THEN THE Manifest_Parser SHALL return an error naming the level and the identifier.
6. IF two Items share an identifier, THEN THE Manifest_Parser SHALL return an error naming the identifier.
7. IF the manifest lacks a Declared_Landmarkers list or the list is empty, THEN THE Manifest_Parser SHALL return an error naming the field path.
8. IF the Declared_Landmarkers list contains a name other than `pose`, `hands` or `face`, THEN THE Manifest_Parser SHALL return an error naming the unknown landmarker and its field path.
9. IF the manifest lacks a Normalisation_Mode or declares a value other than `body` or `hand`, THEN THE Manifest_Parser SHALL return an error naming the field path and the value.
10. IF the Normalisation_Mode is `hand` and the Declared_Landmarkers do not include `hands`, THEN THE Manifest_Parser SHALL return an error stating that hand mode requires the `hands` landmarker.
11. IF the Normalisation_Mode is `body` and the Declared_Landmarkers do not include `pose`, THEN THE Manifest_Parser SHALL return an error stating that body mode requires the `pose` landmarker.
12. IF the manifest declares `requiredHands` and the Declared_Landmarkers do not include `hands`, or `requiredHands` contains a value other than `left` or `right`, THEN THE Manifest_Parser SHALL return an error naming the field path.
13. THE Manifest_Printer SHALL convert a Lesson_Manifest to valid `lesson.json` text.
14. FOR ALL valid Lesson_Manifests, parsing the printed manifest SHALL produce a Lesson_Manifest equal to the original (round-trip property).

### Requirement 16: Lesson engine state tracking

**User Story:** As a learner, I want my progress remembered during a session, so that Bones can adapt to what I find hard.

#### Acceptance Criteria

1. WHEN a Check_Result with status `correct` is received for the current attempt, THE Lesson_Engine SHALL increment the attempt count and the streak for the current Item.
2. WHEN a Check_Result with status `mistake` is received for the current attempt, THE Lesson_Engine SHALL increment the attempt count and the mistake count for the current Item and SHALL reset the streak to zero.
3. WHEN a Check_Result with status `uncertain` is received, THE Lesson_Engine SHALL leave attempts, mistakes and streaks unchanged.
4. WHEN the pass criteria of an Item in the Lesson_Manifest are met, THE Lesson_Engine SHALL mark the Item as passed.
5. THE Lesson_Engine SHALL record each Mistake_Event against the Item together with its `code`.
6. THE Lesson_Engine SHALL expose the Lesson_State as an immutable snapshot.

### Requirement 17: Next-item selection and support adaptation

**User Story:** As a learner, I want Bones to repeat what I find hard and adjust how much help I get, so that I progress at my own pace.

#### Acceptance Criteria

1. WHEN an Item is passed or abandoned for the current round, THE Lesson_Engine SHALL choose the next Item according to the rules in this requirement.
2. WHILE at least one Weak_Item has not been passed, THE Lesson_Engine SHALL choose the next Item from the unpassed Weak_Items before any unpassed non-weak Item.
3. THE Lesson_Engine SHALL never choose an Item from a level whose preceding level has an unpassed Item.
4. THE Lesson_Engine SHALL never mark a level complete while any Item in that level is unpassed (no skipping).
5. WHEN the consecutive mistake count for an Item reaches the Lower_Support_Trigger, THE Lesson_Engine SHALL move the current Support_Level one step toward more support, if a more supportive level exists.
6. WHEN the streak for an Item reaches the Raise_Support_Trigger, THE Lesson_Engine SHALL move the current Support_Level one step toward less support, if a less supportive level exists.
7. WHEN the Lesson_Engine changes the Support_Level, THE Lesson_Engine SHALL emit an event stating the previous and new Support_Level and the reason.
8. WHEN all Items in all levels are passed, THE Lesson_Engine SHALL report the lesson as complete.
9. THE Skeleton SHALL define Weak_Item_Threshold, Lower_Support_Trigger and Raise_Support_Trigger as named constants with comments on how their values were chosen.
10. FOR ALL Lesson_States and all Check_Result sequences, the Lesson_Engine SHALL never present an Item from level N+1 while any Item in level N is unpassed (no-skip property).
11. WHEN an Item is marked passed, THE Lesson_Engine SHALL stop presenting that Item for the remainder of the session.
12. WHEN undo restores a Lesson_State in which an Item is unpassed, THE Lesson_Engine SHALL make that Item presentable again.

### Requirement 18: Lesson engine undo

**User Story:** As a learner, I want to undo my last action, so that an accidental or unfair result does not count against me.

#### Acceptance Criteria

1. WHEN the learner requests undo, THE Lesson_Engine SHALL restore the Lesson_State that existed before the most recent state-changing action.
2. THE Lesson_Engine SHALL keep an undo history of at least Undo_Depth actions, where Undo_Depth is a named constant.
3. IF the learner requests undo with an empty undo history, THEN THE Lesson_Engine SHALL leave the Lesson_State unchanged and report that nothing can be undone.
4. FOR ALL Lesson_States and all state-changing actions, applying the action and then undo SHALL produce a Lesson_State equal to the original (undo property).
5. WHEN the learner requests redo immediately after undo, THE Lesson_Engine SHALL restore the state that existed before the undo.
6. WHEN a new state-changing action is applied after an undo, THE Lesson_Engine SHALL clear the redo history.
7. IF the learner requests redo with an empty redo history, THEN THE Lesson_Engine SHALL leave the Lesson_State unchanged and report that nothing can be redone.

### Requirement 19: Bones avatar rendering

**User Story:** As a learner, I want to see Bones and my own skeleton side by side, so that I can compare my movement with the demonstration.

#### Acceptance Criteria

1. THE Avatar SHALL draw Bones in bone-white and the learner's skeleton in the single learner accent colour, on a 2D canvas, using colour tokens defined as shared CSS variables in `/skeleton`.
2. THE Avatar SHALL draw Bones beside the learner's skeleton in the same view.
3. WHEN a Check_Result has status `mistake`, THE Avatar SHALL draw an outline and a text label on the mismatched body part named in the Mistake_Event.
4. WHEN a Check_Result has status `correct`, THE Avatar SHALL show a success glow on the learner's skeleton.
5. WHERE Reduced_Motion is set, THE Avatar SHALL replace the success glow animation and flashes with a static indicator that uses an icon and text.
6. THE Avatar SHALL present every state, including mistake, success and Paused_State, using at least one signal in addition to colour.
7. WHILE the Avatar is rendering, THE Avatar SHALL keep the rendering rate at or above 20 frames per second on the reference laptop defined in the design document.
8. THE Avatar SHALL use rounded, playful shapes and SHALL NOT display gore or sudden flashing effects.
9. THE Avatar SHALL keep text contrast at WCAG AA or better against the dark background.

### Requirement 20: Voice coach events

**User Story:** As a learner, I want Bones to talk to me about what I just did, so that feedback feels like a teacher in the room.

#### Acceptance Criteria

1. WHEN a lesson starts, THE Voice_Coach SHALL send a lesson-start Voice_Event containing the lesson identifier and the first Item.
2. WHEN the Lesson_Engine records a mistake, THE Voice_Coach SHALL send a mistake Voice_Event containing the Mistake_Event fields `code`, `bodyPart`, `expected`, `actual` and `hint`.
3. WHEN the Lesson_Engine records a correct result, THE Voice_Coach SHALL send a success Voice_Event containing the Item and the current streak.
4. WHEN the learner asks a question by voice or by text input, THE Voice_Coach SHALL send a question Voice_Event containing the question text.
5. THE Voice_Coach SHALL send no judgement decision to the Relay and SHALL NOT use any text received from the Relay as input to any Check_Result, App_Event or Lesson_State change.
6. WHILE the Skeleton is in Paused_State, THE Voice_Coach SHALL send no mistake Voice_Event.
7. THE Voice_Coach SHALL send no more than one Voice_Event of each type per Voice_Event_Cooldown for the same Item.
8. THE Skeleton SHALL define Voice_Event_Cooldown as a named constant with a comment on how its value was chosen.
11. WHEN the Voice_Coach sends a Voice_Event of any type (lesson-start, mistake, success or question), THE Voice_Coach SHALL report one generic voice-event-sent indication that is the same for every Voice_Event type.
9. WHERE the learner has not granted microphone permission, THE Voice_Coach SHALL accept questions by text input.
10. WHEN the Voice_Coach requests microphone permission, THE Voice_Coach SHALL first display a message explaining why the microphone is needed.

### Requirement 21: Voice relay and text-only fallback

**User Story:** As a learner, I want the lesson to keep working when voice is unavailable, so that a network problem does not stop my practice.

#### Acceptance Criteria

1. WHEN the Relay receives a Voice_Event, THE Relay SHALL stream Amazon Nova Sonic speech audio and the matching caption text to the Voice_Coach.
2. THE Relay SHALL hold the AWS credentials and THE Voice_Coach SHALL contain no AWS credentials.
3. THE Relay SHALL contain no judging logic and SHALL phrase feedback only from the fields of the received Voice_Event.
4. WHEN the Voice_Coach receives caption text, THE Caption_Panel SHALL display the text.
5. THE Caption_Panel SHALL display the caption of every spoken prompt, including prompts spoken by the Relay.
6. IF the WebSocket connection to the Relay fails or closes, THEN THE Voice_Coach SHALL switch to text-only mode within the Fallback_Switch_Time and display caption text generated locally from the Voice_Event fields.
7. IF the Relay reports that Amazon Nova Sonic is unavailable, THEN THE Voice_Coach SHALL switch to text-only mode within the Fallback_Switch_Time and display caption text generated locally from the Voice_Event fields.
8. WHILE the Voice_Coach is in text-only mode, THE Skeleton SHALL continue to run the lesson with unchanged judging results.
9. WHILE the Voice_Coach is in text-only mode, THE Voice_Coach SHALL attempt to reconnect to the Relay at intervals given by the Reconnect_Interval constant.
10. THE Skeleton SHALL define Fallback_Switch_Time and Reconnect_Interval as named constants with comments on how their values were chosen.
11. THE Relay and the Voice_Coach SHALL share only the Voice_Event type definitions.

### Requirement 22: App registry

**User Story:** As a developer, I want apps discovered from their `lesson.json` at build time, so that adding an app needs no changes to the Skeleton and the shipped bundle needs no filesystem access.

#### Acceptance Criteria

1. WHEN the Skeleton is built, THE Build_Time_Discovery SHALL find each `apps/*/lesson.json` and include its text in the bundle.
2. THE Registry SHALL list only Apps whose `lesson.json` was included in the bundle by Build_Time_Discovery, so that the set of Apps is fixed at build time.
3. THE Registry SHALL perform no runtime filesystem listing and SHALL make no network request to discover Apps.
4. WHEN the Skeleton starts, THE Registry SHALL parse each bundled `lesson.json` text with the Manifest_Parser.
5. THE Registry SHALL record for each valid App its identifier, title, description and manifest.
6. IF a bundled `lesson.json` fails parsing, THEN THE Registry SHALL exclude the App and record the parse errors for display in the Shell.
7. THE Registry SHALL list Apps in the order given by an `order` field in the manifest, with ties broken by identifier in ascending order.
8. FOR ALL sets of valid Apps, the Registry listing SHALL be identical regardless of the order in which the bundled manifests are supplied to the Registry (confluence).

### Requirement 23: Home screen shell

**User Story:** As a learner, I want a home screen listing the available apps, so that I can choose what to practise.

#### Acceptance Criteria

1. THE Shell SHALL display a home screen listing each App from the Registry with its title and description.
2. WHEN the learner selects an App, THE Shell SHALL start the permission flow in Requirement 2 and then Calibration for that App.
3. THE Shell SHALL make every control reachable and operable by keyboard alone, with a visible focus indicator.
4. WHERE an App provides a non-camera path, THE Shell SHALL offer that path from the home screen.
5. IF the Registry holds zero valid Apps, THEN THE Shell SHALL display a message stating that no apps were found.
6. IF the Registry holds parse errors for an App, THEN THE Shell SHALL display the App identifier and its errors in a separate section.
7. THE Shell SHALL display the notice that Bones is a practice companion and not a replacement for human teachers.
8. THE Shell SHALL offer Author_Mode from the home screen.

### Requirement 24: Author mode

**User Story:** As a lesson author, I want to record, preview and save a reference recording for an Item from within the Shell, so that I can build lesson content without separate tooling.

#### Acceptance Criteria

1. WHEN the author selects Author_Mode, THE Shell SHALL offer a choice of an App from the Registry or no App.
2. WHEN the author selects an App, THE Shell SHALL run the camera permission explanation (Requirement 2) and Calibration (Requirement 3) using the Declared_Landmarkers, Required_Parts and Normalisation_Mode of that App.
3. WHERE the author selects no App, THE Shell SHALL require the author to choose Declared_Landmarkers and a Normalisation_Mode, and SHALL apply the validation rules of Requirement 15, Acceptance Criteria 7 to 11, to that choice.
4. WHEN the author enters an Item name, THE Shell SHALL trim leading and trailing whitespace from the name.
5. IF the trimmed Item name is empty, THEN THE Shell SHALL reject the name with an error stating that the Item name is required and SHALL NOT start recording.
6. IF an App is selected and the trimmed Item name does not match an Item identifier in that App's Lesson_Manifest, THEN THE Shell SHALL reject the name with an error naming the Item name and SHALL NOT start recording.
7. WHEN the author starts and stops recording, THE Recorder SHALL capture the Recording with the behaviour defined in Requirements 8, including rejection of empty Recordings and marking of gaps.
8. WHEN a Recording has been captured, THE Shell SHALL offer preview of the Recording with the Player, with the behaviour defined in Requirement 10.
9. WHEN a captured Recording contains a gap, THE Shell SHALL display a warning stating that the Recording contains a gap, using text and an icon in addition to colour.
10. WHEN the author requests save, THE Shell SHALL convert the Recording to JSON text with the Recording_Serializer and offer the text as a file download whose file name is derived from the trimmed Item name.
11. THE Shell SHALL save Recordings only as a local file download and SHALL send no Recording, frame or landmark to any server.
12. THE Shell SHALL make every Author_Mode control reachable and operable by keyboard alone, with a visible focus indicator.
13. FOR ALL Recordings saved in Author_Mode, parsing the downloaded text with the Recording_Parser SHALL produce a Recording equal to the captured Recording (saved-file round-trip, per Requirement 9, Acceptance Criterion 4).

### Requirement 25: Public API boundary

**User Story:** As a maintainer, I want a single, enforced entry point to the Skeleton, so that apps stay small and the template stays generic.

#### Acceptance Criteria

1. THE Public_API SHALL be the only module through which Apps access Tracker, Recorder, Player, Checker, Checker_Registry, Interpreter, Interpreter_Registry, Lesson_Engine, Avatar, Voice_Coach, Registry and Shell functionality.
2. THE Public_API types SHALL contain no `any` type.
3. THE Skeleton SHALL contain no App names, App identifiers or App-specific branches.
4. THE Skeleton SHALL import nothing from `/apps/*`, with the exception of the Build_Time_Discovery of `lesson.json` files, which SHALL read manifest text only and SHALL import no App code.
5. THE Skeleton SHALL import nothing from `_planning/`.
6. THE Public_API SHALL expose no function that lets an App obtain the camera stream, a MediaPipe object, an audio context or the Relay WebSocket.
7. THE Public_API SHALL expose to an Interpreter only the Interpreter_Inputs defined in Requirement 12 and SHALL give the Interpreter no access to the camera stream, a MediaPipe object, an audio context or the Relay WebSocket.
8. WHEN an App imports a path under `skeleton/` other than `skeleton/index.ts`, THE build check SHALL fail and report the file and import.

### Requirement 26: Determinism and named constants

**User Story:** As a maintainer, I want every threshold named and explained, so that tuning does not mean hunting for magic numbers.

#### Acceptance Criteria

1. THE Skeleton SHALL define every threshold, tolerance, duration and count used in judging, tracking, interpretation and adaptation as a named constant with a comment on how its value was chosen.
2. THE Skeleton SHALL implement all judging logic (Static_Pose_Helper, Sequence_Helper, Check_Result validation, App_Event validation, Lesson_Engine) as pure functions that need no camera, clock or network.
3. FOR ALL identical inputs, each judging function SHALL return identical outputs (determinism).

### Requirement 27: Accessibility of Skeleton interfaces

**User Story:** As a learner who cannot use a pointer or camera gestures, I want every Skeleton control to work with the keyboard and be understandable without colour, so that I can use Bones.

#### Acceptance Criteria

1. THE Skeleton SHALL make all controls (start, pause, retry, undo, speed, replay, voice toggle, text question input, and the Author_Mode controls) reachable and operable with the keyboard.
2. THE Skeleton SHALL display a caption in the Caption_Panel for every spoken prompt.
3. WHERE Reduced_Motion is set, THE Skeleton SHALL replace animated glows and flashes with static indicators.
4. THE Skeleton SHALL pair every colour-coded state with a text label, icon, shape or position.
5. WHEN the learner toggles voice off, THE Voice_Coach SHALL continue to show captions and SHALL send no audio to the learner.
6. THE Skeleton SHALL expose Paused_State, mistake and success changes to assistive technology through an ARIA live region.

### Requirement 28: Property-based test coverage

**User Story:** As a maintainer, I want the correctness-critical invariants verified by property-based tests, so that regressions are found automatically.

#### Acceptance Criteria

1. THE Skeleton test suite SHALL include a fast-check property test showing that Tracking_Loss and low-confidence frames never produce a Check_Result with status `correct` or `mistake` (Requirement 7, Acceptance Criterion 7).
2. THE Skeleton test suite SHALL include fast-check property tests showing that body-mode normalisation is invariant to translation and to uniform scale (Requirement 5, Acceptance Criteria 5 and 6).
3. THE Skeleton test suite SHALL include fast-check property tests showing that hand-mode normalisation is invariant to translation and to uniform scale (Requirement 5, Acceptance Criteria 7 and 8).
4. THE Skeleton test suite SHALL include a fast-check property test showing that mirroring the preview preserves left/right anatomy in body mode and anatomical side in hand mode (Requirement 6, Acceptance Criteria 3 and 4).
5. THE Skeleton test suite SHALL include a fast-check property test showing that a body-mode frame is not discarded for missing hand landmarks and a hand-mode frame is not discarded for missing shoulder landmarks (Requirement 5, Acceptance Criteria 12 and 13).
6. THE Skeleton test suite SHALL include a fast-check property test showing that Tracking_Loss and low-confidence frames never cause an Interpreter to emit an App_Event (Requirement 12, Acceptance Criterion 16).
7. THE Skeleton test suite SHALL include a fast-check property test showing that identical Interpreter_Input sequences produce identical App_Event sequences, including from a fresh Interpreter instance (Requirement 12, Acceptance Criterion 17).
8. THE Skeleton test suite SHALL include a fast-check property test showing that a Tracking_Loss interval resets the In_Progress_Gesture of the Interpreter (Requirement 12, Acceptance Criterion 18).
9. THE Skeleton test suite SHALL include a fast-check property test showing that the Lesson_Engine never presents an Item from a later level while an Item in an earlier level is unpassed (Requirement 17, Acceptance Criterion 10).
10. THE Skeleton test suite SHALL include a fast-check property test showing that applying an action then undo restores the prior Lesson_State (Requirement 18, Acceptance Criterion 4).
11. THE Skeleton test suite SHALL include fast-check round-trip property tests for the Recording_Parser and Recording_Serializer, and for the Manifest_Parser and Manifest_Printer (Requirement 9, Acceptance Criterion 4 and Requirement 15, Acceptance Criterion 14).
12. THE Skeleton test suite SHALL include fast-check property tests for the Sequence_Helper self-distance, time-stretch and symmetry properties (Requirement 14, Acceptance Criteria 7, 8 and 9).
13. THE Skeleton test suite SHALL include a fast-check property test showing that the Registry listing is independent of manifest supply order (Requirement 22, Acceptance Criterion 8).
14. THE Skeleton test suite SHALL include a fast-check property test showing that the Manifest_Parser rejects every manifest with an unknown landmarker name, a `hand` mode without `hands`, or a `body` mode without `pose` (Requirement 15, Acceptance Criteria 8, 10 and 11).
15. THE Skeleton test suite SHALL run each property test for at least 100 generated cases.
16. THE Skeleton test suite SHALL run without a camera, microphone or network connection.
