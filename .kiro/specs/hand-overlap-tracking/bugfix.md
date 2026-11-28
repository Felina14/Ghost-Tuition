# Bugfix Requirements Document

## Introduction

During real-webcam testing in Author Mode, body pose, both hands in `hand` mode, calibration and the Paused screen all work. When the learner's two hands come close together or overlap, one hand disappears or its landmarks are distorted, and the lesson pauses ("Paused: come back into view") although the learner never left the view.

This bug is in `/skeleton` (tracker, gate and judging guards). It affects every app that declares `hands`, so it is fixed generically, with no app names or ids in `/skeleton` (skeleton-boundary.md).

Scope of this spec:

1. Hand label resolution when MediaPipe returns the same handedness label for both hands.
2. Brief hand occlusion must not pause the lesson.
3. Hand landmarker options reviewed against the current MediaPipe Tasks Vision docs.
4. Property tests for the three invariants above.
5. Occlusion-aware checking: two-handed and touching signs must still be teachable, so a frame with an occluded hand is not blanket-uncertain. Each feature is judged only from data that was really visible (reusable checker helper behaviour, no app names in `/skeleton`).
6. The demonstration (Bones replaying the recording, with slow motion) is always available, however well the item can be graded.

Out of scope: pose or face loss, new recognition features, changes to the Avatar drawing, voice, apps.

Anything that needs a real camera to verify is marked **(needs human)**.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN MediaPipe returns two hands with the same handedness label (both `Left` or both `Right`), which happens when the hands are close or overlapping, THEN `labelHands` omits both hands, so `parts.leftHand` and `parts.rightHand` are undetected and the frame is not good.

1.2 WHEN a Required_Part hand is missing for more than `LOSS_DEBOUNCE_WINDOW_MS` (300 ms), even though it was tracked a few frames earlier, THEN the gate enters Paused_State, shows "Paused: come back into view", and resets the Interpreter gesture and the attempt buffer.

1.3 WHEN one hand drops out for a single frame or a few frames while the hands are close (palm detection is re-triggered), THEN the frame has no landmarks for that hand, and nothing keeps the last good landmarks, so any short gap counts toward the 300 ms loss window.

1.4 WHEN the hands overlap and MediaPipe still returns two differently-labelled hands, THEN the (possibly swapped or distorted) landmarks are delivered as normal frames and checkers can return `correct` or `mistake` from them, including for handshape, which is exactly the feature that overlap makes unreliable.

1.5 WHEN pose is tracked and both pose wrists are visible, THEN `labelHands` still ignores the pose wrists, so a wrong label cannot be corrected and the learner's left and right hands can be swapped.

1.6 WHEN a hand is lost and then reappears within a moment, THEN there is no continuity with the previous frame, so a label that flips on re-detection moves the hand to the other side.

1.7 WHEN a checker judges a sign in which the hands touch or overlap on purpose THEN there is no way to tell it which features stay reliable: location, contact and movement can come from the pose wrists and elbows, which stay visible, while handshape cannot. A blanket "any flagged hand makes the frame uncertain" guard (the first version of this spec) would make every touching sign ungradeable.

1.8 WHEN a required feature was never visible during an attempt THEN the current judging code has no way to say so. A checker either guesses from bad landmarks (a false `mistake`) or returns a bare `uncertain` that tells the learner nothing.

1.9 WHEN an item cannot be graded well THEN nothing guarantees that the learner can still see the demonstration, slowed down.

### Expected Behavior (Correct)

2.1 WHEN two hands are detected with the same handedness label THEN the system SHALL still assign each hand an anatomical side. It SHALL use the nearest pose wrist when pose is tracked (visible wrists), and otherwise the horizontal position relative to the previous frame, and it SHALL NOT drop both hands. A frame with a duplicate label SHALL mark both hands `duplicate-label`.

2.2 WHEN a hand that was live within the last `HAND_HOLD_MS` is not detected THEN the system SHALL keep that hand's last good landmarks, mark the part and the frame as `held`, and treat the frame as good for the gate. A gap shorter than `HAND_HOLD_MS` SHALL NOT enter Paused_State. A gap of `HAND_HOLD_MS` or longer follows the normal loss path (`LOSS_DEBOUNCE_WINDOW_MS`), unchanged.

2.3 WHEN a frame contains a held hand, an overlapping hand pair, or a duplicate-label hand pair THEN a checker that does not declare itself occlusion-aware SHALL get `uncertain` (never `correct`, never `mistake`) for any window containing such a frame. A checker that declares itself occlusion-aware SHALL be judged under 2.7 to 2.10 instead. Interpreters SHALL NOT receive such frames as committing input, and no frame like this SHALL count toward calibration or toward resume from Paused_State.

2.4 WHEN pose wrists are visible THEN label resolution SHALL never swap anatomy: each hand goes to the side of its nearest pose wrist, whatever MediaPipe's label says.

2.5 The hand landmarker options SHALL be reviewed against the current MediaPipe Tasks Vision docs (Context7). The docs findings SHALL be recorded in `design.md`, and the hand-specific values SHALL be named constants with a rationale comment.

2.6 WHEN the fix is complete THEN property-based tests (fast-check, at least 100 runs) SHALL cover: (a) overlapping or duplicate-label frames never produce `correct` or `mistake`; (b) label resolution never swaps anatomy when pose wrists are present; (c) a hand gap shorter than `HAND_HOLD_MS` never enters Paused_State.

2.7 **(a) Pose-derived features.** WHEN hands overlap THEN the skeleton's checker helpers SHALL let location, contact and movement be judged from the pose landmarks (wrists and elbows), which stay visible, whatever the hand flags say. A feature is pose-derived when all its landmarks come from the pose. Each pose landmark counts as visible only at or above `CONFIDENCE_THRESHOLD`.

2.8 **(b) Hand-derived features.** WHEN a feature uses hand landmarks (handshape, finger positions) THEN the helpers SHALL judge it only on frames where that hand is clearly visible: detected, resolved, not `held`, not `overlap` and not `duplicate-label`, and not within `HAND_OVERLAP_SETTLE_MS` after the last overlapping frame (the frames just before and after the contact). Occluded and held frames SHALL NOT decide handshape, whatever their landmarks contain.

2.9 **(c) Never seen.** WHEN a required feature was visible in fewer than `MIN_FEATURE_VISIBLE_FRAMES` frames of the attempt THEN the result SHALL be `uncertain`, never `correct` and never `mistake`, even if other features look wrong. The result SHALL name what could not be seen. The coach SHALL then say, from a fixed deterministic template, what it could not see and ask the learner to turn slightly or slow down. This notice is not a mistake: it does not count as an attempt outcome, a mistake, a weak item or a support change.

2.10 **(d) The demonstration is always available.** For every item that has a recording, the lesson controls SHALL offer the demonstration (play, pause, step, replay, speed down to `PLAYBACK_SPEED_MIN`) in every session state: before an attempt, after `correct`, `mistake`, `uncertain` and "could not see", and while Paused. A helper SHALL report from the recording itself how well an item can be graded (`full`, `partial`, `demo-only`), so Author Mode can warn the author and the learner is told when a part cannot be checked. A `demo-only` item stays practisable with the demonstration and can still be set aside with the existing abandon and next controls.

2.11 WHEN the fix is complete THEN, in addition to 2.6, property-based tests SHALL cover: occluded or held frames never decide handshape; pose-derived features are judged identically with or without hand flags; a feature that was never visible gives `uncertain` naming that feature, never `correct` or `mistake`; the demonstration is available in every session state. The properties in 2.6 stay.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN both hands are detected with different labels, are well apart, and are live THEN the system SHALL CONTINUE TO deliver them on the sides given by the existing swapped-label rule (MediaPipe `Left` is the learner's anatomical right) with unchanged landmarks, and checkers SHALL CONTINUE TO judge them as before.

3.2 WHEN a hand is missing for `HAND_HOLD_MS` or longer, or the learner has left the view, THEN the system SHALL CONTINUE TO pause after `LOSS_DEBOUNCE_WINDOW_MS` of not-good frames, and resume after `RESUME_HOLD_DURATION_MS` of good frames.

3.3 WHEN a single hand has a handedness score below `HAND_LABEL_MIN_SCORE` and neither pose wrists nor a previous frame can place it THEN the system SHALL CONTINUE TO omit that hand.

3.4 WHEN a frame has low confidence for any other reason (pose visibility, face) or tracking is lost THEN the system SHALL CONTINUE TO pause the lesson through the gate and SHALL CONTINUE TO never count it as correct or as a mistake (correctness.md).

3.5 Mirroring the preview SHALL CONTINUE TO never change left/right anatomy. Label resolution works on un-mirrored coordinates.

3.6 Pose-only apps, `body` mode normalisation, `hand` mode normalisation (origin, unit, `MIN_WRIST_MCP_DISTANCE`), DTW, the static-pose helper and the lesson engine SHALL CONTINUE TO give identical results for frames with no hand flags.

3.7 The calibration view and Raw_Frame consumers SHALL CONTINUE TO receive every frame. The `lowConfidence` rule (`confidence < CONFIDENCE_THRESHOLD`) SHALL CONTINUE TO be unchanged.

3.8 The skeleton-boundary rules SHALL CONTINUE TO hold: no app names or ids in `/skeleton`, no new imports from `/apps`, no `any` in public API types.

3.9 WHEN a checker uses none of the new helpers and does not declare itself occlusion-aware THEN it SHALL CONTINUE TO work as before for flag-free frames, and for flagged frames it gets `uncertain` (2.3).

3.10 Existing results of `comparePose`, `compareSequence` and DTW SHALL CONTINUE TO be identical when every part is visible in every frame, including the comparison with the naive full-matrix DTW reference.

3.11 `uncertain` SHALL CONTINUE TO leave the lesson engine unchanged: no attempt, mistake, streak or support change (the "could not see" notice included).

## Root Cause

Three causes, all in the tracker's hand path.

1. **Both hands dropped on a duplicate label** (`skeleton/tracker/hands.ts`, `labelHands`). The skeleton-core design decision 5 ("Hands with a duplicate label are both omitted. No cross-checking against pose wrists.") treats a repeated label as ambiguity and removes both hands. MediaPipe's handedness is a per-hand classifier on each cropped hand, so close or overlapping hands often get the same label. The rule fires exactly in the situation where the learner's hands are in view, and the Required_Parts become undetected.

2. **No temporal memory.** `toLandmarkFrame` is a pure function of one MediaPipe result. Nothing keeps the last good landmarks, so a gap of a few frames (palm detection re-triggered when the hand tracker's bounding-box IoU between frames falls under `minTrackingConfidence`, see the docs findings in `design.md`) is a run of not-good frames, and 300 ms of them is a pause.

3. **No quality signal for overlapping hands, and no use of pose.** Landmarks of overlapping hands can be swapped or distorted, but the frame is delivered as normal, and the pose wrists (which locate each hand independently of its label) are never used to place a hand.

4. **No per-feature visibility.** The Normalised_Frame carries no pose visibility, and checkers have no shared way to say which of their features rest on pose landmarks (which stay visible when hands overlap) and which on hand landmarks (which do not). The first version of this fix would therefore have had to mark whole frames `uncertain`. The skeleton also has no result for "I could not see this", and nothing ties the demonstration controls to every item regardless of grading.

Hand landmarker options also stay at MediaPipe's defaults through the shared constants `MP_MIN_DETECTION_CONFIDENCE` and `MP_MIN_TRACKING_CONFIDENCE`, which are shared with pose and face and were never tuned for hands (a contributing factor, not the main cause).
