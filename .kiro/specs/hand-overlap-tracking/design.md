# Bugfix Design: Hand overlap tracking

## Overview

When the learner's hands come together, MediaPipe often gives both the same handedness label. `labelHands` then drops both hands, the frame is not good, and 300 ms later the gate pauses. Brief detection gaps near overlap do the same. The fix has six parts, all generic and inside `/skeleton`:

1. Resolve sides geometrically (pose wrists first, then the previous frame, then the label) instead of dropping hands.
2. Hold the last good landmarks of a hand for `HAND_HOLD_MS` and mark them `held`, so a short gap is not a loss.
3. Mark held, overlapping and duplicate-label hands as unreliable. A checker that does not declare itself occlusion-aware gets `uncertain` for windows containing them (safe default).
4. Tune the hand landmarker options with documented rationale.
5. **Occlusion-aware checking.** Reusable checker helpers judge each feature only from data that was visible: pose-derived features (location, contact, movement) from the pose wrists and elbows, hand-derived features (handshape) only from clearly visible hand frames. A feature never visible during the attempt gives `uncertain` plus a "could not see" notice, never a false mistake. Two-handed and touching signs stay teachable.
6. **Demonstration always available.** The demonstration controls (with slow motion) are offered for every item with a recording, in every session state, and a helper reports how fully an item can be graded.

Correctness rules kept: judgement stays deterministic code, tracking trouble is never `correct` or `mistake` (correctness.md), the LLM never sees or decides any of this.

## Glossary

- **Hand flag**: a per-side marker on a frame: `held`, `overlap` or `duplicate-label`. A side with no flag is live.
- **Held hand**: a hand not detected in this frame whose last live landmarks are younger than `HAND_HOLD_MS`.
- **Live hand**: detected in this frame and resolved to a side.
- **Feature**: one thing a checker judges, for example "handshape of the right hand", "location at the chin", "contact between the hands", "movement of the wrists". A feature is a named group of `PartSpec`s.
- **Pose-derived feature**: every landmark comes from the pose (wrists, elbows and so on). Visible when each of its pose landmarks has visibility at or above `CONFIDENCE_THRESHOLD`. It does not depend on hand flags.
- **Hand-derived feature**: uses hand landmarks. Visible on a frame only when that hand is present and unflagged (clear).
- **Clear hand frame**: a frame where the side is detected and has no hand flag, and which is not within `HAND_OVERLAP_SETTLE_MS` after the last overlapping frame.
- **Unseen feature**: a required feature visible in fewer than `MIN_FEATURE_VISIBLE_FRAMES` frames of the attempt.
- **Occlusion-aware checker**: a Checker that declares `occlusionAware: true`, meaning it judges through the feature helpers and never reads hand landmarks from flagged frames itself.
- **Pose wrist**: pose landmark 15 (anatomical left) or 16 (anatomical right), usable when visibility is at least `CONFIDENCE_THRESHOLD`.

## MediaPipe docs findings (Context7, `/websites/developers_google_edge_mediapipe`, Hand Landmarker)

Recorded on the date of this spec. The repo pins `@mediapipe/tasks-vision` 1.2.3. **Re-checked at implementation (task 7.2):** Context7 (`/websites/developers_google_edge_mediapipe`, Web options of the Hand Landmarker) and the option names in the installed package's `vision.d.ts` give the same names, defaults and meanings, so nothing in this table or in the constants changed. The "Current repo value" column is the value before the fix; after task 7.1 `createHands` uses the `HAND_*` constants listed under "Tuning decisions".

| Option | Docs say | Default | Current repo value |
|---|---|---|---|
| `numHands` | Maximum number of hands detected, integer > 0. | 1 | 2 (via `createHands`) |
| `minHandDetectionConfidence` | Minimum confidence for palm detection to count as successful. | 0.5 | 0.5 (`MP_MIN_DETECTION_CONFIDENCE`) |
| `minHandPresenceConfidence` | Minimum confidence for hand presence in the landmark model. In VIDEO and LIVE_STREAM modes, a score below it re-triggers palm detection; otherwise lightweight tracking locates the hands. | 0.5 | 0.5 (shared constant) |
| `minTrackingConfidence` | Minimum bounding-box IoU between consecutive frames for tracking to count as successful in VIDEO and LIVE_STREAM modes. | 0.5 | 0.5 (shared constant) |

Other facts from the docs that matter here:

- Palm detection is slow, so in VIDEO mode the landmark model's box from one frame localises the hands in the next. Palm detection re-runs only when presence is lost or tracking fails. That re-run is the likely source of the short gaps seen when hands meet: two boxes that merge or move fast have a low frame-to-frame IoU.
- `handedness` "corresponds to the subject's hands, not the viewer; passing a horizontally mirrored image inverts these labels." The repo feeds the un-mirrored video and swaps the label (skeleton-core decision 6, confirmed on a real camera). A literal reading of the docs would not swap. The real-camera result stays the rule, and the fix makes the code less dependent on it: with pose wrists present the label is not used at all. **(needs human)** Re-check the swap on a real camera as part of the verification task. *Superseded by camera-mirror-fix: the real-camera test of 30 Nov 2026 contradicted the swap, so `toAnatomicalSide` no longer swaps (constant `HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT` is false).*
- The docs describe no limit or guarantee on labels for overlapping hands, so duplicate labels must be handled by us.
- `numHands` above 2 is not useful: a learner has two hands, and extra detections would be ghosts the resolver would have to reject.

### Tuning decisions

| Constant | Value | Rationale |
|---|---|---|
| `HAND_NUM_HANDS` | 2 | Two hands, as before. Named so it stops being a literal. |
| `HAND_MIN_DETECTION_CONFIDENCE` | 0.5 | Palm detection. Lowering it admits false palms (faces, fists on the table), which then compete in label resolution. Keep the default. |
| `HAND_MIN_PRESENCE_CONFIDENCE` | 0.4 | Slightly under the default. A lower threshold keeps the cheap tracker alive through partial occlusion by the other hand, so palm detection is re-triggered less often. Not lower, because a very low value keeps tracking a distorted hand; those frames are flagged anyway, but a hand that is really gone should go. |
| `HAND_MIN_TRACKING_CONFIDENCE` | 0.3 | The docs define it as frame-to-frame box IoU. When hands meet, boxes jump and merge, and 0.5 declares tracking failed. 0.3 tolerates faster hand motion and partial overlap. Distortion risk is covered by the overlap flag. |

These are starting values chosen from the docs' definitions, not measured. **(needs human)** Tune on a real webcam (hands approaching, touching, crossing, clapping at slow speed) and adjust the three constants in `constants.ts`. Pose and face keep `MP_MIN_DETECTION_CONFIDENCE` and `MP_MIN_TRACKING_CONFIDENCE` unchanged.

## Bug Details

### Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT:  X = sequence of MediaPipe results for the hands landmarker (plus the pose result)
  OUTPUT: boolean

  RETURN (X has a frame with two hands with equal handedness labels)           // 1.1, 1.5
      OR (X has a gap g in a hand's detection, 0 < g < HAND_HOLD_MS,           // 1.2, 1.3
          while the hand is a Required_Part)
      OR (X has a frame with two hands whose boxes overlap by IoU >= HAND_OVERLAP_IOU
          and the frame is judged)                                              // 1.4
END FUNCTION
```

### Examples

- Both hands in view, close together, labels `Left` and `Left`: today both are dropped and the lesson pauses after 300 ms. Expected: both hands kept on the correct sides, judged `uncertain`, no pause.
- Right hand hidden behind the left for 150 ms: today 150 ms of not-good frames (half the debounce, longer gaps pause). Expected: right hand held, flagged, no pause, `uncertain`.
- Hands apart, labels `Left` and `Right`: unchanged.
- Hand missing for 600 ms: unchanged, pauses after the debounce.
- A sign where the hands touch on purpose, location at the chin, handshape visible only before and after the contact: today any unreliable frame is guessed from distorted landmarks. Expected: location, contact and movement judged from pose wrists and elbows, handshape judged from the clear frames only, `uncertain` plus "I couldn't see your hand clearly, try turning a little or slowing down" when the handshape was never clear. The demonstration stays available throughout.
- A recording whose handshape is hidden in every frame: `gradeability` says `demo-only` for that feature. The learner sees the demonstration and a caption that it can't be checked yet.

## Expected Behavior (design level)

### Correctness properties

Each is one fast-check property, at least 100 runs, run in Node with fakes. `HAND_HOLD_MS` and the other constants are imported, never hard-coded in tests.

- **P-H1 (no judgement on unreliable hands by a checker that is not occlusion-aware).** For any frame sequence in which some frame has a held, overlapping or duplicate-label hand, `runChecker` with a fixture checker that does not declare `occlusionAware` and always answers `correct` (and one that always answers `mistake`) returns `uncertain` for a window containing that frame. For occlusion-aware checkers the same guarantee is given per feature by P-H7 to P-H9.
- **P-H2 (no anatomy swap with pose wrists).** For any two hands whose wrists are each within `HAND_POSE_WRIST_MAX_DIST` of a different pose wrist, and any MediaPipe labels (equal, swapped, correct) and scores, each hand is output on the side of its nearest pose wrist. Compared against an independent reference written in the test (nearest wrist by plain Euclidean distance), not against the implementation's own helper.
- **P-H3 (short gap never pauses).** For any sequence in which a Required_Part hand is live, then missing for a gap shorter than `HAND_HOLD_MS` (frames at 20 to 30 fps, jittered timestamps), then live again, with the other required parts good throughout, the gate never leaves Active. A gap of at least `HAND_HOLD_MS` plus `LOSS_DEBOUNCE_WINDOW_MS` does reach Paused (the unchanged loss path). A gap alone, under 250 ms, is already shorter than the 300 ms debounce, so on current code the property only fails when the gap follows duplicate-label frames (which today are also not-good). The hold matters for gaps in a hand that was live through overlap, and extends tolerance to about 550 ms in total.
- **P-H4 (a held frame never counts toward calibration or resume).** Held frames never advance the calibration hold or the resume hold.
- **P-H5 (hold is bounded).** A hand is never held for `HAND_HOLD_MS` or longer after its last live frame, and held frames do not refresh the last-live time.
- **P-H6 (unchanged path).** For frames with two differently-labelled, well-separated hands and no gap, the output equals the old `labelHands` output (a reference copy of the old rule lives in the test).
- **P-H7 (occluded or held frames never decide handshape).** For any window and any hand-derived feature judged through `judgeFeatures` with a fixture judge that depends on the landmarks it receives:
  1. *Invariance.* Replacing the hand landmarks of every flagged frame (held, overlap, duplicate-label, or inside the settle time) of that hand with arbitrary other landmarks never changes the result (status and mistake).
  2. *Reference.* The result equals the result of judging only the frames that the test itself selects as clear (an independent filter written in the test from the flags and the settle rule).
  3. *All occluded.* If no frame of the window is clear, or fewer than `MIN_FEATURE_VISIBLE_FRAMES` are, the result is `uncertain` naming that feature, never `correct` or `mistake`.
  4. The judge callback is never called with a frame in which that hand is flagged (checked by spying on its input).
- **P-H8 (pose-derived features ignore hand flags).** For any window with visible pose wrists and elbows, the verdict for location, contact and movement features is identical with and without hand flags and whatever the hand landmarks are, including garbage. Contact is judged from pose wrist distance only (compared with a reference distance computed in the test).
- **P-H9 (never seen gives `uncertain`, naming it).** For any set of required features with any visibility pattern, if at least one is unseen the result is `uncertain`, never `correct` and never `mistake`, even when another feature would be a mismatch. The `unseen` list is exactly the unseen features (reference computed in the test). A result with `unseen` leaves the lesson engine state unchanged (no attempt, mistake, streak or support change). The "could not see" caption is deterministic (same input, same text) and contains each unseen `bodyPart`.
- **P-H10 (the demonstration is always available).** For any session view (not started, in attempt, paused, after `correct`, `mistake`, `uncertain` and `uncertain` with `unseen`, gradeability `full`, `partial` or `demo-only`) the lesson controls model reports the demonstration as available when the item has a recording, with the speed choices including `PLAYBACK_SPEED_MIN`, and the demonstration controls are never disabled by the gate state.

### Fix Implementation

#### New named constants (`skeleton/constants.ts`, each with a rationale comment)

| Constant | Start value | Rationale |
|---|---|---|
| `HAND_HOLD_MS` | 250 | About 5 frames at the 20 fps minimum, long enough for the tracker to re-acquire after palm detection re-runs (one to three frames at 20 to 30 fps) and for a short occlusion. Short enough that a stale hand is never shown or judged for long. Added to the existing 300 ms debounce, so a really lost hand pauses after about 550 ms, still under a second. |
| `HAND_POSE_WRIST_MAX_DIST` | 0.15 | In image-width units after aspect correction. A hand's wrist and the pose wrist are normally within 0.05; 0.15 equals the upper end of a wrist-to-MCP length (0.08 to 0.15), so a hand more than a hand-length from every pose wrist is not matched by pose. |
| `HAND_CONTINUITY_MAX_AGE_MS` | 1000 | The previous-frame reference is only trusted for one second; after that the hand may be anywhere. |
| `HAND_CONTINUITY_MAX_DX` | 0.25 | Image-width units. Largest horizontal move of a wrist between the last live frame and this one that still counts as the same hand within `HAND_CONTINUITY_MAX_AGE_MS`. A quarter of the image is a fast arm swing in one second. |
| `HAND_ASSIGN_MARGIN` | 0.02 | Image-width units, about 2x wrist landmark jitter (0.01). When the best and second-best side assignments differ by less, the pair is too close to call and both hands get the `overlap` flag. |
| `HAND_OVERLAP_IOU` | 0.15 | Intersection over union of the two aspect-corrected hand bounding boxes. Hands side by side in a neutral pose share a thin border (IoU under 0.05); once boxes share a sixth of their area, fingers occlude each other and MediaPipe landmarks are often swapped or distorted. A start value to tune on camera **(needs human)**. |
| `HAND_NUM_HANDS`, `HAND_MIN_DETECTION_CONFIDENCE`, `HAND_MIN_PRESENCE_CONFIDENCE`, `HAND_MIN_TRACKING_CONFIDENCE` | 2, 0.5, 0.4, 0.3 | See "Tuning decisions". |
| `POSE_LEFT_WRIST`, `POSE_RIGHT_WRIST`, `POSE_LEFT_ELBOW`, `POSE_RIGHT_ELBOW` | 15, 16, 13, 14 | Fixed by the MediaPipe pose model, like `POSE_LEFT_SHOULDER`. |
| `HAND_OVERLAP_SETTLE_MS` | 100 | Two frames at 20 fps. After the boxes separate, the tracker needs a frame or two to recover clean landmarks, so hand frames right after contact are not clear. Also covers the frames just before contact where the IoU is below the threshold but fingers already hide each other. A start value **(needs human)**. |
| `MIN_FEATURE_VISIBLE_FRAMES` | 3 | At the 20 Hz sampling rate this is 150 ms of visibility. Rules out a one-frame glitch deciding a result, yet a fast sign of 0.5 s still has room to show every feature. |
| `POSE_CONTACT_DISTANCE` | 0.3 | In shoulder widths (normalised units). With hands touching, the two pose wrists are typically 0.1 to 0.3 apart, because the wrist landmark sits at the wrist and not at the touching fingers. Results between this value and `+ UNCERTAIN_MARGIN` are `uncertain`, as everywhere else. A start value **(needs human)**. |

`HAND_LABEL_MIN_SCORE` is unchanged (0.7) and now only applies when geometry cannot place a hand.

#### Types (`skeleton/types/frame.ts`)

- `HandFlag = 'held' | 'overlap' | 'duplicate-label'`.
- `HandFlags = { readonly left?: HandFlag; readonly right?: HandFlag }`. A side not listed is live.
- `LandmarkFrame.handFlags?: HandFlags` and `NormalisedFrame.handFlags?: HandFlags` (both variants). Present only when at least one side is flagged, so frames without flags are identical to today's.
- `PartStatus.held?: true`. A held part has `detected: true` and keeps the confidence of its last live frame.
- A helper `hasHandFlags(frame): boolean` in `skeleton/types/` (pure, used by the guards below).
- `NormalisedFrame` (body variant) gets `poseVisibility?: readonly number[]` (33 values, 0..1), copied by `normalise` from the Raw_Frame's pose visibility. This is what makes pose-derived features checkable for visibility after normalisation. Hand-mode frames have no pose, so pose-derived features are unseen there.
- `UnseenFeature = { readonly feature: string; readonly bodyPart: string }`, and `CheckResult` for `uncertain` gains an optional `unseen?: readonly UnseenFeature[]` (`skeleton/types/judging.ts`). `Checker` gains an optional `occlusionAware?: true`. `validateCheckResult` accepts `unseen` only on `uncertain`, each entry two non-blank strings, at most 8 entries, and drops anything else.

These are additive, optional fields; `skeleton/index.ts` re-exports the types.

#### Label resolution (`skeleton/tracker/hands.ts`, pure)

`resolveHands(detected, context) -> { hands, flags }` replaces the body of `labelHands`. `labelHands` stays as a thin wrapper so existing callers and tests keep compiling. The context holds `poseWrists` (`{left?, right?}` in image coordinates, only wrists with visibility at least `CONFIDENCE_THRESHOLD`), `previous` (`{left?, right?}` last live wrist position and time), `aspect`, and `t`.

Tiers, applied in order. Each tier assigns only hands and sides still free.

1. **Pose wrists.** For every (hand, visible pose wrist) pair compute the aspect-corrected 2D distance from the hand's wrist (landmark 0) to the pose wrist. Pairs with distance above `HAND_POSE_WRIST_MAX_DIST` are not candidates. Choose the injective assignment with the smallest total distance (at most two hands and two wrists, so all assignments are enumerated). The label and the score are not used in this tier. If the best and second-best totals differ by less than `HAND_ASSIGN_MARGIN`, the assignment is still the minimum-cost one (deterministic), and both hands get `overlap`.
2. **Previous frame.** For the remaining hands and sides with a `previous` entry younger than `HAND_CONTINUITY_MAX_AGE_MS`: cost is the horizontal distance `|x_hand_wrist - x_prev_wrist|` (aspect-corrected), candidates are costs up to `HAND_CONTINUITY_MAX_DX`, again the minimum-cost injective assignment.
3. **Label and horizontal order.** For hands still unassigned:
   - Two unassigned hands: the hand with the larger wrist x is the anatomical left hand (in the un-mirrored image the learner's left hand is on the image's right). This is a geometry rule that does not rely on the label. Both get `overlap` if their boxes overlap (below).
   - One unassigned hand: use the swapped label (`toAnatomicalSide`), only when its score is at least `HAND_LABEL_MIN_SCORE` and the side is free; otherwise omit it (unchanged behaviour, requirement 3.3).
4. **Duplicate label.** If two detected hands have the same label, both resolved hands get `duplicate-label` (unless already `overlap`; the flag value is only for diagnostics, the effect is the same).
5. **Overlap.** If both sides are live and the IoU of their aspect-corrected landmark bounding boxes is at least `HAND_OVERLAP_IOU`, both get `overlap`.

A resolved result never contains two hands on one side. More than two detected hands (not expected with `numHands` 2) keeps the two with the highest handedness scores.

#### Hold (`skeleton/tracker/handHold.ts`, pure reducer)

```
HandHoldState = { left?: { t, landmarks }, right?: { t, landmarks } }   // last LIVE frame per side
holdStep(state, resolved: HandsOf<Landmark>, flags, t) -> { state, hands, flags, heldParts }
```

- For each side live in `resolved`: record `{ t, landmarks }` (flagged live sides are recorded too, flagged hands are still real detections).
- For each side not in `resolved`: if a record exists and `t - record.t < HAND_HOLD_MS`, output the recorded landmarks, flag the side `held`, and report the part as held. Do not update the record's `t`. Otherwise the side is absent and the record is cleared.
- Timestamps go backwards or repeat (should not happen, frame loop forces strictly increasing): treat as not held.

The converter (below) also remembers `lastOverlapT`. While `t - lastOverlapT < HAND_OVERLAP_SETTLE_MS`, both live hands keep the `overlap` flag, so the frames just after the hands separate are not clear. The hold records every live frame, flagged or not, so a hand lost during overlap is still held (this is what keeps sustained overlap followed by a dropout from pausing).

#### Conversion (`skeleton/tracker/convert.ts`)

`toLandmarkFrame` stays a pure function of one result plus an optional `context` (`previousHands`, from the hold state). A new function `createFrameConverter()` returns a closure that owns the `HandHoldState` and the `previous` reference and calls `toLandmarkFrame` with them. `frameLoop` creates one converter per loop (so a restarted loop starts clean). With no context, `toLandmarkFrame` resolves tiers 1, 3, 4, 5 and holds nothing, so existing call sites and tests still work.

Part status: a held side gives `{ detected: true, confidence: <last live confidence>, held: true }`. Frame `confidence` and `lowConfidence` are computed as before, so a held hand does not trigger the low-confidence path and the gate sees a good frame. `handFlags` is added to the frame when any side is flagged.

#### Gate (`skeleton/gate/gate.ts`)

- `Active`: unchanged. A held hand is `detected: true`, so the frame is good, delivered, and clears `lowSince`. That is what keeps a short gap from pausing.
- `isGoodFrame` gets one extra rule for the `Calibrating` and `Paused` phases only: a Required_Part with `held: true` is not good. Calibration and resume must be based on real detections (P-H4). In `Active` the rule is not applied.

#### Feature helpers (`skeleton/checker/features.ts`, pure, generic, no app names)

These are the reusable behaviour that Apps such as a sign checker use. The skeleton only knows "feature", "pose", "hand", never an App or a sign.

```ts
interface FeatureSpec { name: string; bodyPart: string; parts: readonly PartSpec[] }   // PartSpec from checker/landmarks.ts
featureKind(f): 'pose' | 'hand' | 'face' | 'mixed'          // from the PartSpec sources
isFeatureVisible(frame, f): boolean
visibleFrames(frames, f): readonly NormalisedFrame[]
judgeFeatures(frames, features, judge): CheckResult          // judge(visibleFrames, feature) -> match | uncertain | mismatch(mistake)
contactFromPose(frame, { a, b }, maxDist = POSE_CONTACT_DISTANCE): 'contact' | 'apart' | 'unknown'
gradeability(recording, features): { level: 'full' | 'partial' | 'demo-only'; ungradable: UnseenFeature[] }
```

Visibility rules (`isFeatureVisible`), all parts of a feature must hold:

- `pose` source: the frame is a body frame and each used pose landmark has `poseVisibility` at or above `CONFIDENCE_THRESHOLD`. Hand flags are ignored. This is requirement 2.7: when hands overlap, location, contact and movement come from the wrists and elbows.
- `leftHand` / `rightHand` source: that side is present in `frame.hands`, has no entry in `frame.handFlags`, and is not inside the settle time (the settle time is already expressed as an `overlap` flag by the converter). This is requirement 2.8: handshape is judged only on clear frames, before and after the contact.
- `face` source: the face is present (the face landmarker has no per-landmark visibility, skeleton-core decision 4).

`judgeFeatures`:

1. For each required feature, collect `visibleFrames`. A feature with fewer than `MIN_FEATURE_VISIBLE_FRAMES` visible frames is unseen.
2. If any feature is unseen, return `{ status: 'uncertain', unseen: [...] }` (requirement 2.9). No other feature is allowed to produce a mistake in that result.
3. Otherwise call `judge(visible, feature)` for each feature with **only its visible frames** (so a hand-derived judge can never see an occluded or held frame). Any `mismatch` gives `mistake` (first in feature order, deterministic); else all `match` gives `correct`; else `uncertain`.

`contactFromPose` is the pose-derived contact feature: the distance between the two pose landmark groups (for example both wrists) compared with `POSE_CONTACT_DISTANCE`; within is `contact`, up to `+ UNCERTAIN_MARGIN` is `unknown`, beyond is `apart`. A pose landmark that is not visible gives `unknown`. A sign's checker compares this with the contact seen in the recording.

Existing helpers become visibility-aware without changing results for fully visible input (requirement 3.10):

- `comparePose` (static pose): a part whose landmarks are not visible in the frame has verdict `uncertain` (it already treats unmeasurable parts that way). Parts that are visible are judged as before, whatever the other parts do.
- `compareSequence` (DTW): per-pair cost averages only the parts visible in the learner frame. A pair with no visible part is left out of the average. Pose-derived parts therefore keep driving alignment and movement while hand parts are occluded. A part with fewer than `MIN_FEATURE_VISIBLE_FRAMES` visible aligned pairs is reported as unseen (status `uncertain`, with `unseen`).

`gradeability(recording, features)` runs the same visibility rules over the author's recording: `full` when every feature is visible in the recording for at least `MIN_FEATURE_VISIBLE_FRAMES` frames, `partial` when some are not (those are `ungradable`), `demo-only` when none are. A feature that is not visible in the recording cannot be compared against it, so it is never judged.

#### Judging guards and the "could not see" notice (generic)

- `runChecker` (`skeleton/checker/run.ts`): for the `frame` slot, if the input is an array of frames and any frame has `handFlags` and the checker does **not** declare `occlusionAware: true`, return `{ status: 'uncertain' }` without calling the checker (P-H1). An occlusion-aware checker is always called and is responsible for using the helpers above; `runChecker` still validates its result. Strokes and transcripts are not affected.
- `hostStep` (`skeleton/interpreter/host.ts`): next to the existing `raw.lowConfidence` refusal, refuse a frame whose `raw.handFlags` is set. Interpreters have no feature helpers, so they ignore unreliable frames (a gesture is neither advanced nor committed). Apps that need two-handed input through an interpreter can be given the same helpers later; that is out of scope here.
- `normalise`: copies `handFlags` and `poseVisibility` to the Normalised_Frame (hand mode: only sides still present).
- **Coach notice.** Where the session consumes a check result, an `uncertain` result carrying `unseen` triggers the notice, at most once per attempt. The caption comes from a fixed template in `skeleton/coach/text.ts`, `unseenCaption(unseen, coachName)`, for example: "I couldn't see your right hand clearly. Try turning a little, or slow down, then try again." With several features the body parts are joined with "and". The caption is local and always shown (every spoken prompt has a caption, accessibility.md); it is never produced by a language model. The voice message is a new type-only event `not-visible { coach, item, bodyParts[] }` in `skeleton/voice/events.ts`, validated by the relay and phrased by Nova Sonic within the existing cooldown (`VOICE_EVENT_COOLDOWN_MS`). If the relay rejects or is unavailable, only the caption shows (voice degrades to text, tech.md). The notice never changes the lesson engine state (requirement 3.11) and never feeds back into a judgement.
- **Demonstration.** `lessonControlsModel` gains `demo: { available: boolean; speeds }`. `available` is true whenever the item has a recording, in every view state, including Paused, after `uncertain`, and for `demo-only` items. `renderLessonControls` receives the Player for every item with a recording (it is currently optional). A `demo-only` or `partial` item also shows a fixed caption such as "I can't check your left hand for this one yet. Watch Bones and practise." (generated from `gradeability.ungradable`). Items stay settable aside through the existing abandon and next controls, because the lesson engine cannot pass an item whose features can never be judged (decision 17).
- **Author Mode.** After a recording, the author review shows the `gradeability` result and names the ungradable features, so an author can re-record with the hands apart before or after the contact.

Trade-off recorded: a flagged hand no longer makes the whole frame `uncertain` for a checker that uses the helpers. The cost moves to the helper contract: a checker that declares `occlusionAware` but reads hand landmarks directly is a bug in that checker, and P-H7 catches it for the helpers only. The safe default (no declaration, `uncertain`) protects every other checker.

#### Hand landmarker options (`skeleton/tracker/landmarkers.ts`)

`createHands` uses the four `HAND_*` constants. `createPose` and `createFace` keep the shared constants.

#### Superseded decision

skeleton-core design decision 5 ("Hands with a duplicate label are both omitted") is superseded by this spec. The fix task adds a one-line "Superseded by hand-overlap-tracking" note to that decision (no other change to the skeleton-core spec).

### Testing Strategy

- **Exploration tests (fail before the fix).** Written against seams that exist today: `toLandmarkFrame` and `createTracker` with the fakes already in `skeleton/tracker/tracker.test.ts`. They reproduce 1.1, 1.2, 1.5 and 1.6 and must fail on the current code for the stated reason.
- **Preservation tests (pass before and after).** Cover 3.1 to 3.4 and 3.9 to 3.11 with an in-test copy of the old `labelHands` rule as the reference for P-H6.
- **Property tests** P-H1 to P-H10 as listed, ≥ 100 runs from `tests/setup.ts`. Arbitraries for hands, pose wrists, labels and time gaps go to `tests/arbitraries.ts` or beside the tests.
- **Unit tests** for the feature helpers (visible and not visible per source, exactly `MIN_FEATURE_VISIBLE_FRAMES`, mixed features, `contactFromPose` bands, `gradeability` levels, masked DTW equal to the naive reference when everything is visible), the caption template, the validator for `unseen`, the tiers, the hold boundary at exactly `HAND_HOLD_MS` and one millisecond under, `HAND_ASSIGN_MARGIN`, the overlap IoU boundary, and each guard.
- **Needs a real camera: (needs human).** Hands approaching, touching, crossing and clapping slowly. Check: no Paused screen for brief overlap, hands stay on the correct sides, no flicker of the learner skeleton, and tune `HAND_HOLD_MS`, `HAND_OVERLAP_IOU` and the three landmarker confidences. Also re-check that MediaPipe's label swap still holds for single hands. And: perform a sign where the hands touch on purpose and check that location, contact and movement are judged while touching, handshape only before or after, and that turning slightly or slowing down changes a "could not see" notice into a result. Check that `POSE_CONTACT_DISTANCE` and `HAND_OVERLAP_SETTLE_MS` fit real touching hands, and that pose wrists really stay visible during contact (the assumption behind requirement 2.7).

## Decisions made without the user

1. **Held and overlapping frames are delivered and flagged, not treated as a loss.** What a flag means for judging is decided per feature (decisions 15 to 21). This is the reading of "mark them held/low-confidence so checkers return uncertain instead of the session pausing".
2. **`held` is its own flag, not a low confidence value.** Setting confidence under `CONFIDENCE_THRESHOLD` would push the frame into the existing loss path, which is the thing the bug asks to avoid. `lowConfidence` keeps its exact meaning (requirement 3.7).
3. **(Revised.) A flagged hand no longer makes the whole frame `uncertain` for occlusion-aware checkers.** The first version did, which made touching signs ungradeable. Now only checkers that do not declare `occlusionAware` get a blanket `uncertain`; the others judge per feature. The blanket rule stays as the safe default.
4. **Duplicate-label frames are not clear hand frames, even when resolution succeeds.** A duplicate label means MediaPipe's own labelling disagreed with itself, which only happens when hands are close. So hand-derived features (handshape) never use them, while pose-derived features still can.
5. **Pose wrists beat the label, and the label is last.** If pose and label disagree, pose wins. The pose model sees the whole arm, so its wrist side is independent of the hand crop's classification.
6. **Horizontal order (larger x is the anatomical left hand) is used for two unassigned hands.** It does not depend on the swap rule for labels, only on the learner facing the camera. Arms crossed in front of the body can invert it, which is the reason for the `overlap` flag in that case.
7. **Hold applies to all hands, not only Required_Parts.** Simpler and keeps the Avatar's skeleton from flickering. Only Required_Parts affect the gate.
8. **Held frames do not count for calibration or resume**, but do count for staying Active. Starting a lesson or resuming from a pause must rest on real detections.
9. **Hand landmarker tuning values are start values from the docs' definitions**, not measurements. `HAND_MIN_DETECTION_CONFIDENCE` stays at the default, presence goes to 0.4, tracking to 0.3. They need a real camera to confirm **(needs human)**.
10. **Pose and face options are untouched.** The bug is about hands; changing them would widen the blast radius.
11. **The label swap rule is kept**, despite the docs wording, because it was confirmed on a real camera (skeleton-core decision 6). The fix reduces reliance on it by preferring pose wrists. Re-check on camera **(needs human)**.
12. **Reproduction tests go through existing seams** (`toLandmarkFrame`, `createTracker` with the existing fakes), so they fail before the fix on behaviour, not on a missing import.
13. **Skeleton-core decision 5 gets a "superseded" note** instead of a rewrite, to keep that spec's history intact.
14. **No change to the Avatar.** Held hands are drawn like live hands. Drawing them differently (for example dashed) is a possible follow-up, not part of this fix.
15. **Occlusion-awareness is a declared capability on the Checker (`occlusionAware: true`), not a different interface.** It is additive and optional, so every existing checker keeps working and gets the safe `uncertain` default. The alternative, telling `runChecker` which features a checker uses, would need a second declaration and could drift from the checker's code.
16. **Visibility is derived from the `PartSpec` source, not declared per feature.** Pose parts are pose-derived, hand parts are hand-derived. One source of truth, and apps cannot mislabel a hand feature as pose-derived. A feature mixing sources needs all of them visible.
17. **A `demo-only` item cannot be passed by the lesson engine.** The engine and pass criteria are unchanged (out of scope). The learner is never stuck: the demonstration stays available, and abandon and next still work. An explicit "I practised this" mark is a possible follow-up for such items, not part of this fix.
18. **Any unseen required feature makes the whole result `uncertain`**, even if another visible feature is clearly wrong. It follows "never a false mistake", at the cost of withholding feedback on the visible part until the learner makes the other part visible. A softer rule (report the visible mistake) is a possible follow-up.
19. **`MIN_FEATURE_VISIBLE_FRAMES` counts frames, not time, and the frames need not be consecutive.** Simple and deterministic at the fixed 20 Hz sampling rate. Sign recordings with a short key moment may need a lower value for that feature later.
20. **The "could not see" notice is a new voice event type `not-visible`, not a `mistake` event.** Reusing `mistake` would make the language model phrase a non-mistake as one. This touches the relay's message schema and the shared type file only (no judging logic in `/server`). The caption is local and always shown, so voice trouble costs nothing. The relay change is code only, nothing is deployed.
21. **Pose features need body mode.** In `hand` mode there is no pose, so pose-derived features are unseen. Apps that need contact or location use `body` mode.
22. **`POSE_CONTACT_DISTANCE`, `HAND_OVERLAP_SETTLE_MS` and `MIN_FEATURE_VISIBLE_FRAMES` are start values**, reasoned from landmark geometry and the frame rate, not measured **(needs human)**.
23. **The pose-wrist-visibility assumption (wrists and elbows stay visible during contact) is not guaranteed.** When it fails, the feature is unseen and the result is `uncertain` with the notice, which is the safe outcome.
24. **Interpreters keep refusing flagged frames.** Only checkers get the per-feature rules in this fix, because interpreters (for example air-input apps) have no helper layer yet.
25. **Recordings carry which hands were flagged (`RecordingFrame.handFlags`, optional).** Without it, a recording made while the hands overlapped would look fully visible and `gradeability` would say `full` wrongly. Old recordings have no field and count as clear. Pose visibility is not recorded: pose landmarks of a recording count as visible, to keep recording files small.
26. **Apps list the features their checker judges through an optional `AppRegistration.features(item)`.** The Skeleton cannot know them otherwise. An App that does not list them gets no grading check (Author Mode says so) and no ungradable caption.
27. **The "could not see" caption is local and always shown, and the voice event is an extra.** In Voice mode the relay also captions its own phrasing, so the learner may see two lines; this is the cost of "every spoken prompt has a caption" with a relay that phrases freely.
28. **A recording that cannot be loaded gives a text note, not a silent gap.** `renderLessonControls` says that the demonstration could not be loaded.

