# Requirements Document

## Introduction

Bones Sign (`/apps/sign`) helps hearing volunteers, families and Deaf learners without access to a sign school practise a small set of everyday American Sign Language (ASL) signs. Bones demonstrates a sign by replaying a recorded skeleton, says "your turn", watches the learner copy it, names the exact mistake ("your hand should be at your chin, not your cheek"), lets the learner retry, and adapts: after two misses on a sign Bones replays the demonstration in slow motion. A short conversation level has Bones sign a word and ask by voice "what did I say?". A volunteer-phrases level orders the vocabulary around what a volunteer wants to say first.

Bones Sign checks single isolated signs only: handshape, location, movement and, where a sign has one, a facial cue. It never claims sentence-level or grammar recognition. It is a practice companion, not a replacement for Deaf teachers (sign-accuracy.md).

The first release has a vocabulary of 12 signs, chosen to be distinct from one another. Each sign has 3 to 5 reference recordings (takes), possibly from different people, and the checker matches the attempt against the closest take. A confusion check tool compares every take of every sign with every other sign's takes and reports pairs that are too similar, so the vocabulary can be chosen for distinctiveness.

Many ASL signs touch the body or have one hand cover the other. The App therefore relies on the occlusion-aware helpers of hand-overlap-tracking: location, contact and movement are judged from pose wrists and elbows when hands overlap, handshape is judged only on frames where that hand is clearly visible, a feature that was never visible gives `uncertain` plus the coach's "could not see" notice, and the demonstration is always available.

The App is only a `lesson.json`, a Checker, a transcript Checker for the spoken answer, a recap generator, a theme and an `index.ts` registration. It uses only the Public_API in `skeleton/index.ts`, including the skeleton-extensions inputs (voice transcript), the Coach_Skin, the Session_Recap, the occlusion-aware helpers and the shared tokens and components of visual-design. It follows all steering files: correctness, accessibility, theme (the theme overrides other style guidance), sign-accuracy, skeleton-boundary and structure.

Real reference recordings and sign accuracy need a human. Recordings are captured by Felina in Author Mode and reviewed by someone who signs. Kiro does not write sign descriptions as if they were verified: every sign cites a public ASL dictionary entry, and every item whose recordings or review are missing is marked pending. Anything that needs a camera, a signer or a person to judge is marked **(needs human)**.

Out of scope: sentences, grammar, fingerspelling, signs beyond the 12, other sign languages, and any AWS resource, deployment or credential.

## Glossary

- **App**: Bones Sign in `/apps/sign`.
- **Skeleton**, **Public_API**, **Lesson_Manifest**, **Lesson_Engine**, **Lesson_State**, **Item**, **Level**, **Support_Level**, **Checker**, **Check_Result**, **Mistake_Event**, **Tracking_Loss**, **Paused_State**, **Raw_Frame**, **Normalised_Frame**, **Recording**, **Player**, **Author_Mode**, **Coach_Skin**, **Session_Recap**, **Transcript**, **Hand_Flags** (held, overlap, duplicate-label), **Citation**: as defined in skeleton-core, skeleton-extensions and hand-overlap-tracking.
- **Feature_Helpers**: The occlusion-aware helpers exported by the Public_API (`judgeFeatures`, `isFeatureVisible`, `visibleFrames`, `contactFromPose`, `gradeability`, `featureKind`) and `compareSequence`.
- **Sign**: One isolated ASL sign, one Item in `lesson.json`.
- **Take**: One reference Recording of a Sign, made in Author_Mode by one person. A Sign has 3 to 5 Takes.
- **Closest_Take**: The Take with the smallest sequence distance to the attempt. Ties go to the lowest take number.
- **Feature**: One checkable part of a Sign. The App uses four kinds: `handshape`, `location`, `movement` and `face`, plus the hand-use check `hand` (which hand signs).
- **Location_Zone**: One of `forehead`, `chin`, `chest`, `neutral`. A zone is a region of the Normalised_Frame (body mode, relative to the shoulders), not a camera region.
- **Dominant_Hand**: The hand that carries the Sign's main handshape and movement. The App uses the learner's anatomical right hand as the Dominant_Hand, and accepts the left hand as a mirrored signing only where Requirement 8 says so.
- **Pending_Status**: A per-Item value in `target.status`: `pending-recording` (no Takes yet), `pending-review` (Takes exist, no signer has reviewed them) or `reviewed` (a signer has reviewed the Takes and the Citation).
- **Review_Record**: The text in an Item's `target.reviewedBy` that names the reviewer's role (not a personal name unless they agree) and the review date. It is absent until a signer has reviewed the Item.
- **Release_Check**: The check in Requirement 3 that decides whether a Sign may ship to learners.
- **Confusion_Check**: The tool of Requirement 14 that compares Takes of every Sign with Takes of every other Sign.
- **Confusion_Pair**: Two Signs where some Take of one is closer to a Take of the other than `CONFUSION_MAX_DISTANCE` allows.
- **Conversation_Level**: The Level in which Bones signs and asks "what did I say?".
- **Volunteer_Level**: The Level of Requirement 12, the "volunteer phrases" level.
- **Practice_Test_Mode**, **Attempt_Record**, **Practice_Tally**: as defined in app-abacus Requirement 21 and built in the Skeleton.
- **Skeleton_Additions**: The generic components Requirement 15 lists as needed from `/skeleton` before this App can be built.

## Requirements

### Requirement 1: Manifest and registration

**User Story:** As a maintainer, I want the App to be only a manifest, a Checker, a recap generator and a theme, so that it proves the skeleton is a lean template.

#### Acceptance Criteria

1. THE App SHALL consist of `lesson.json`, `checker.ts`, `answer.ts`, `recap.ts`, `theme.css`, `index.ts`, a `recordings/` folder of Take files and `tests/`, and nothing else is required to run it.
2. THE `lesson.json` SHALL set `id` to `sign`, `title` to "Bones Sign", `icon` to an icon id from the Skeleton's fixed set that suits a hand, a non-empty `audience` of at most 80 characters, `coach` to `bones`, and a `description` that says Bones Sign is a practice companion, not a replacement for Deaf teachers, and checks single signs only.
3. THE `lesson.json` SHALL declare `landmarkers` as `["pose", "hands", "face"]`, `normalisation` as `body`, `requiredHands` as `["right"]`, `inputs` as `["voice"]` and `speechLanguages` as `["en"]`.
4. THE `lesson.json` SHALL set `requiresCitation` to `true` and `practiceTest` to `true`, and these SHALL be the only things the App does to take part in Practice_Test_Mode (no App code).
5. THE `lesson.json` SHALL declare `supportLevels` as `["slow-motion", "normal"]`, from most support to least support. The Lesson_Engine starts at `normal` and raises support to `slow-motion` as in Requirement 9.
6. THE `lesson.json` SHALL declare one Item per Sign (12 Items) and the Items of the Conversation_Level, as set out in Requirements 2, 11 and 12, and three Levels in the order: Level 1 "Learn the signs", Level 2 "Volunteer phrases", Level 3 "Conversation".
7. THE `index.ts` SHALL call `registerApp("sign", ...)` with the frame Checker and its `targetFor`, the transcript Checker and its `targetFor`, the recap generator, `features` and `onAppEvent` only if needed, and `nonCameraPath: false`. The App SHALL declare the frame Checker `occlusionAware`.
8. THE App SHALL parse and print through the Skeleton's Manifest_Parser and Manifest_Printer without error, and parse then print then parse SHALL give an equal manifest.
9. THE App SHALL import only from `skeleton/index.ts` and SHALL satisfy the forbidden-import rules of skeleton-boundary.md (no `@mediapipe/*`, `getUserMedia`, `navigator.mediaDevices`, `AudioContext`, WebSocket, `/server`, or deep `skeleton/<internal>` imports).
10. THE `/skeleton` SHALL contain no reference to `sign`, `ASL`, `Bones Sign`, handshape or any Sign name. Every Skeleton_Addition is generic (Requirement 15).
11. THE App SHALL contain no secret, credential or AWS resource, and its tests SHALL run without a camera, a microphone, a network or an AWS credential.

### Requirement 2: The vocabulary and the data each Sign carries

**User Story:** As a learner, I want a small set of everyday signs that look different from one another, so that I can tell them apart and Bones can judge them reliably.

#### Acceptance Criteria

1. THE vocabulary SHALL be exactly these 12 Signs, with the ids shown: `hello`, `thank-you`, `please`, `yes`, `no`, `eat`, `drink`, `more`, `help`, `sorry`, `friend`, `good`.
2. EACH Sign's Item SHALL have a `label` (the English gloss), a `recordings` list of 3 to 5 Take paths (Requirement 15, Addition 1) once recorded, a `citation`, a `pass` criterion of two correct in a row, and a `target` object holding `status` (Pending_Status), `features` (Requirement 4), `hands` (`one` or `two`), `touches` (true when the Sign touches the body or the other hand) and `variant`.
3. EACH Sign's `citation` SHALL name a public ASL dictionary (`source`), the entry (`url`, the full address of that Sign's own entry page) and the variant the Takes show (`variant`, for example "dictionary headword form"), as sign-accuracy.md requires. WHERE a Sign has regional or dictionary variants, THE `variant` field SHALL say which one is used.
4. THE App SHALL NOT describe a Sign's handshape, location or movement in `lesson.json` as if verified. Until a signer has reviewed the Item, the `features` of the Item SHALL be marked `target.status` of `pending-recording` or `pending-review`, and any feature text written before review SHALL be a draft that Requirement 3 prevents from shipping.
5. THE `features` of a Sign SHALL be derived at the end from its reviewed Takes and the reviewer's check, not from memory of how a sign looks. Where the data is missing, the Item SHALL hold the structure with empty values and `status: "pending-recording"`.
6. EACH Sign SHALL list the expected hand use: `one` (one Dominant_Hand) or `two` (both hands carry meaning), and `touches` (whether the sign contacts the body or the other hand), so that Requirement 6 applies the right helpers.
7. THE `lesson.json` SHALL give every Item a short English `label` and a Level membership, and no Item id SHALL repeat.
8. THE App SHALL show, for each Sign, the dictionary name and a link to the entry on the lesson screen, so that the learner can check the Sign against the source.

### Requirement 3: Citation, pending status and the Release_Check

**User Story:** As Felina, I want the App to refuse to ship a sign that has no source or no reviewed recording, so that it never teaches a wrong sign.

#### Acceptance Criteria

1. THE Release_Check SHALL pass for a Sign only WHEN the Sign has a `citation` with `source`, `url` and `variant`, 3 to 5 Takes that parse with the Recording_Parser, a `target.status` of `reviewed` and a Review_Record.
2. THE Release_Check SHALL be a pure function over the parsed manifest and the Take files, run as a unit test and as a script (`npm run sign:release-check`, or the repo's equivalent), and SHALL list every failing Sign with the missing item.
3. WHILE a Sign is not `reviewed`, THE App SHALL show on that Sign a visible text badge "Not yet reviewed by a signer" with an icon, and SHALL NOT present the Sign as verified in any caption, recap or Voice_Event.
4. THE Checker SHALL return `uncertain` with no mistake for a Sign that has no Takes, and SHALL NOT invent a target from the Sign's `features`.
5. THE App SHALL NOT be offered to learners as released while any Sign fails the Release_Check. The README SHALL say which Signs have been reviewed and which have not.
6. THE tests that need real Takes SHALL use small synthetic Recordings made in the test, never a claimed ASL sign, and SHALL be named as synthetic.
7. THE capture of Takes and the review by a signer SHALL be listed as tasks marked **(needs human)**. No task SHALL mark a Sign `reviewed` on Kiro's authority.

### Requirement 4: Features and mistake codes

**User Story:** As a learner, I want Bones to say which part of the sign was wrong, so that I know what to change.

#### Acceptance Criteria

1. THE Checker SHALL judge, for each Sign, only the features the Sign's `target.features` lists, from the set `handshape`, `location`, `movement`, `face` and `hand`.
2. THE Checker SHALL return exactly one Mistake_Event per attempt, for the first failing feature in the fixed priority order `hand`, `location`, `handshape`, `movement`, `face`, and the codes SHALL be `sign.hand`, `sign.location`, `sign.handshape`, `sign.movement` and `sign.face`.
3. THE Mistake_Event of each code SHALL fill `bodyPart`, `expected`, `actual` and `hint` from fixed templates and the Sign's own reviewed `features` (for example `bodyPart` "right hand", `expected` "at your chin", `actual` "at your cheek"), and the hint SHALL name the exact fix in plain words.
4. THE code `sign.hand` ("used other hand") SHALL be raised WHEN the Sign's Dominant_Hand movement is judged on the learner's other hand and the Sign is not one that Requirement 8 accepts with either hand.
5. THE `sign.location` check SHALL compare the Dominant_Hand wrist, or the fingertip the Sign names, against the Sign's Location_Zone, using the nearest-zone rule with a tolerance in a named constant `LOCATION_ZONE_TOLERANCE`. A position between two zones, within `UNCERTAIN_MARGIN` of the boundary, SHALL be `uncertain`, not a mistake.
6. THE `sign.movement` check SHALL use `compareSequence` against the Closest_Take (Requirement 5) with the Skeleton's DTW constants, and SHALL give `mistake` only when the distance exceeds `DTW_MATCH_THRESHOLD` plus `UNCERTAIN_MARGIN`, `correct` at or below `DTW_MATCH_THRESHOLD`, and `uncertain` in between.
7. THE `sign.handshape` check SHALL compare finger positions in `hand` terms against the Closest_Take, with a named tolerance `HANDSHAPE_TOLERANCE`, the same margin rule as Acceptance Criterion 5, and only on frames where that hand is clearly visible (Requirement 6).
8. THE `sign.face` check SHALL apply only to Signs whose reviewed `features` include a facial cue, and SHALL be judged from the face landmarks with a named tolerance. WHEN the face is not visible for `MIN_FEATURE_VISIBLE_FRAMES` frames, THE result SHALL be `uncertain` with the "could not see" notice, never a mistake.
9. EVERY threshold and tolerance of this Requirement SHALL be a named constant with a comment on how it was chosen. Values that depend on real recordings SHALL be marked **(needs human)** to tune and SHALL be listed in the README as untuned until measured.
10. THE Check_Result of a pure input SHALL be deterministic: the same frames, Takes and Sign give the same result, and FOR ALL attempts the Checker SHALL return one of `correct`, `mistake` or `uncertain`, and a `mistake` SHALL always carry a complete Mistake_Event.
11. WHEN the result is `correct`, THE Checker SHALL return no Mistake_Event. WHEN every listed feature is within tolerance, the result SHALL be `correct`. WHEN any feature is `uncertain` and none is a `mistake`, the result SHALL be `uncertain`.

### Requirement 5: Several Takes and the Closest_Take

**User Story:** As Felina, I want several recordings from different people for each sign, so that the checker accepts normal differences between signers instead of one person's style.

#### Acceptance Criteria

1. THE Checker SHALL compare an attempt with every Take of the Sign and SHALL judge against the Closest_Take, found by the smallest `compareSequence` distance on the Sign's movement parts.
2. THE Closest_Take SHALL be chosen once per attempt and SHALL be the same take for the `movement`, `handshape` and `location` checks of that attempt, so that the feedback never mixes features from two people.
3. WHEN the Sign has fewer than 3 Takes, THE App SHALL treat the Sign as `pending-recording`, SHALL still allow the demonstration of the Takes that exist, and SHALL return `uncertain` for judging (Requirement 3, criterion 4 for zero Takes). A Sign with 6 or more Takes SHALL be rejected by the manifest validation.
4. THE choice of the Closest_Take SHALL NOT depend on the order of the Takes in the file: FOR ALL permutations of a Sign's Takes, the result SHALL be the same (ties go to the Take that sorts first by its path, so the order of the list does not matter).
5. THE `mistake` hint SHALL be built from the Closest_Take, never from a Take chosen at random.
6. THE demonstration SHALL play the first Take by default and SHALL let the learner pick another Take by number ("Show another signer"), so that the learner sees that signers differ.
7. THE Takes MAY come from different people. THE App SHALL record, for each Take, an optional `signer` label (a role such as "Deaf signer" or "Volunteer", not a personal name) in the Take's file, and the README SHALL list how many Takes are from Deaf signers.

### Requirement 6: Two-handed and touching signs (occlusion-aware)

**User Story:** As a learner, I want signs where my hands touch each other or my body to be judged fairly, so that Bones never marks me wrong because it could not see my hand.

#### Acceptance Criteria

1. THE Checker SHALL declare itself `occlusionAware` and SHALL judge every Feature through the Feature_Helpers, and SHALL NOT read hand landmarks from a flagged frame itself.
2. THE `location`, contact and `movement` Features SHALL be judged from the pose landmarks (wrists and elbows), which stay visible when hands overlap, whatever the Hand_Flags say. A pose landmark counts as visible only at or above `CONFIDENCE_THRESHOLD`.
3. THE `handshape` Feature SHALL be judged only on frames where that hand is clearly visible: detected, resolved, not `held`, not `overlap`, not `duplicate-label`, and not within `HAND_OVERLAP_SETTLE_MS` after the last overlapping frame. Occluded and held frames SHALL NOT decide handshape.
4. WHEN a required Feature was visible in fewer than `MIN_FEATURE_VISIBLE_FRAMES` frames of the attempt, THE result SHALL be `uncertain`, never `correct` and never `mistake`, even if other Features look wrong, and the result SHALL carry `unseen` naming that Feature and its body part.
5. WHEN the result is `uncertain` with `unseen`, THE Skeleton's coach SHALL say, from its fixed template, what it could not see and ask the learner to turn slightly or slow down. THE App SHALL NOT replace this notice with its own text, and the notice SHALL NOT count as an attempt, a mistake, a weak Item or a support change.
6. FOR a Sign with `touches` true, THE `contact` Feature SHALL be judged with `contactFromPose` against a named distance, and SHALL be `unknown` (so `uncertain`) when a wrist is not visible.
7. FOR a Sign with `hands: "two"`, THE Checker SHALL require both hands as parts of that Sign and SHALL judge the non-dominant hand's location and movement from the pose, and its handshape only where clearly visible. The manifest's `requiredHands` (calibration) SHALL stay `["right"]`; the left hand SHALL be needed only by the Signs that name it, through `unseen`, so that one-handed Signs never need it.
8. THE Checker SHALL use the Skeleton's `gradeability` on each Sign's Takes, and the App SHALL tell the learner, in text, which part of a Sign cannot be checked when a Take is `partial` or `demo-only`.
9. THE demonstration (play, pause, step, replay, speed down to `PLAYBACK_SPEED_MIN`) SHALL be available for every Sign that has at least one Take, in every session state: before an attempt, after `correct`, `mistake`, `uncertain` and "could not see", and while Paused.
10. THE following properties SHALL hold and SHALL be tested: occluded or held frames never decide handshape; pose-derived Features are judged identically with or without Hand_Flags; a Feature that was never visible gives `uncertain` naming that Feature; a window with overlapping hands never gives a handshape `mistake`.
11. THE Hand_Flags in a Take (`handFlags` on the frames) SHALL be kept when the Take is recorded, so that the same visibility rules apply to the reference.

### Requirement 7: Tracking loss, mirroring and determinism

**User Story:** As a learner, I want leaving the camera view to pause the lesson without counting against me, and my left and right hand to be the real ones.

#### Acceptance Criteria

1. WHILE the Skeleton is in Paused_State, THE App SHALL commit no attempt, mistake or answer, and a Tracking_Loss during an attempt SHALL NOT count as a mistake and SHALL NOT count as correct (correctness.md).
2. THE Checker SHALL receive only Normalised_Frames and SHALL use anatomical left and right, never the mirrored preview. FOR ALL inputs, mirroring the preview SHALL NOT change a result.
3. THE Checker SHALL be pure: no clock, camera, network or random value, and no use of the language model's output.
4. WHEN the same attempt is checked twice, THE results SHALL be equal.
5. WHEN confidence is low or tracking is lost, THE result SHALL NOT be a `mistake`, and SHALL be `uncertain` or no result.

### Requirement 8: Which hand signs (left-handed learners)

**User Story:** As a left-handed learner, I want to sign with my left hand, so that Bones does not mark me wrong for a natural choice.

#### Acceptance Criteria

1. THE Checker SHALL accept a Sign made with the learner's left hand as the Dominant_Hand when the whole sign is mirrored (every hand-specific Feature is swapped left to right) and SHALL judge it against the same Takes by mirroring the attempt's anatomy, never the preview.
2. THE `sign.hand` mistake SHALL apply only when the learner mixes the hands within one attempt (for example the movement on one hand and the handshape on the other where the Sign has one Dominant_Hand), or when a one-handed Sign is made with both hands.
3. THE choice between right-handed and left-handed signing SHALL be made from the attempt, by comparing both mirrored and unmirrored distances to the Closest_Take and taking the smaller. The choice SHALL be deterministic, and ties SHALL go to the right hand.
4. THE manifest's `requiredHands` SHALL stay `["right"]` for calibration (Requirement 6, criterion 7). A left-handed learner whose right hand is not in view SHALL be covered by the `unseen` notice, not by a mistake. **(Needs human)** to confirm that calibration is acceptable for left-handed learners on a real camera.

### Requirement 9: Teaching loop and adaptation

**User Story:** As a learner, I want Bones to show me the sign, let me try, tell me what was wrong, and slow down when I struggle.

#### Acceptance Criteria

1. THE Lesson_Engine SHALL run the loop: Bones demonstrates the Sign (Player replays a Take), the coach says "your turn" (caption and voice), the learner signs, the Checker judges, the coach gives named feedback for a `mistake`, the learner may retry, and the Lesson_Engine moves on when the pass criterion is met.
2. WHEN a Check_Result is a `mistake`, THE coach SHALL phrase the feedback from the structured Mistake_Event `{code, bodyPart, expected, actual, hint}` only, and the language model SHALL NOT decide whether the attempt was right.
3. AFTER two misses on the same Sign (two `mistake` results in a row, `LOWER_SUPPORT_TRIGGER` of the Skeleton), THE Lesson_Engine SHALL set the support to `slow-motion`, and the demonstration of that Sign SHALL replay at slow speed (not slower than `PLAYBACK_SPEED_MIN`) until the Sign is passed or the learner chooses full speed.
4. WHEN a Sign is `correct` in a row at `slow-motion`, THE Lesson_Engine SHALL return to `normal` support as the Skeleton's `RAISE_SUPPORT_TRIGGER` rule says, and the App SHALL add no separate rule.
5. AN `uncertain` result (including "could not see") SHALL leave attempts, mistakes, streaks and support unchanged.
6. EVERY control SHALL be reachable and operable by keyboard: demonstrate, replay, slow motion, another signer, start, retry, next, skip this sign, pause. Skipping SHALL use the Skeleton's existing abandon control.
7. THE "your turn" prompt SHALL show its caption in the coach bubble whether or not the voice is on.
8. THE App SHALL show the Sign's label, the dictionary citation and the disclaimer of Requirement 13 on the lesson screen.
9. THE retry SHALL let the learner try again without leaving the Sign, and the demonstration SHALL stay available throughout (Requirement 6, criterion 9).

### Requirement 10: Level 1, learn the signs

**User Story:** As a beginner, I want to learn the 12 signs in a sensible order.

#### Acceptance Criteria

1. THE Level 1 SHALL list all 12 Signs, in an order that starts with signs of the most visible, least-touching kind and ends with the two-handed touching Signs: `hello`, `yes`, `no`, `good`, `thank-you`, `please`, `sorry`, `eat`, `drink`, `more`, `help`, `friend`. This order is a teaching order, not a claim about difficulty, and **(needs human)** a signer MAY reorder it.
2. THE Level 1 SHALL pass an Item after two correct results in a row, as in every Level.
3. THE Level 1 SHALL be complete WHEN every Sign is passed or abandoned.

### Requirement 11: Level 3, the conversation

**User Story:** As a learner, I want Bones to sign something and ask me what it was, so that I practise understanding as well as signing.

#### Acceptance Criteria

1. THE Conversation_Level SHALL hold Items that each name one Sign from the 12 and are of the kind "what did I say?". Bones SHALL replay a Take of that Sign, the coach SHALL ask by voice and caption "What did I say?", and the learner SHALL answer by voice (or typed text), or by signing the same Sign back.
2. THE answer by voice or typed text SHALL be a Transcript judged by the transcript Checker `answer.ts`, which SHALL normalise the Transcript (using the Public_API's `normaliseTranscript`) and SHALL accept the Sign's gloss and a small fixed list of synonyms in `target` (for example "thanks" for `thank-you`). The Checker SHALL return `correct` for a match, `mistake` with code `answer.wrong` for another of the 12 glosses, and `uncertain` for an empty, unparsable or out-of-list Transcript.
3. THE answer by signing back SHALL be judged by the frame Checker of Requirement 4 against the same Sign, and SHALL pass as `correct` in the same way. THE learner SHALL choose which way to answer, and both paths SHALL be offered, so no learner needs voice or a camera for the question alone: the typed answer is the non-voice path.
4. THE Conversation_Level SHALL NOT claim to understand a signed sentence. Each question has one Sign and one answer.
5. THE Transcript, a voice answer or the model's reply SHALL never decide `correct` or `mistake` except through the deterministic Checker, and the coach SHALL phrase the reveal ("That was HELLO") from the Item, not from the model's guess.
6. THE Conversation_Level MAY use only Signs that are passed or abandoned in Level 1 and `reviewed`; WHILE no Sign is `reviewed`, THE Conversation_Level SHALL show "Not yet available: signs are waiting for review" and SHALL NOT start.
7. THE App SHALL need no voice for the Conversation_Level: the typed answer and the sign-back answer are complete paths (accessibility.md).
8. THE spoken question SHALL carry its caption (Requirement 9, criterion 7).

### Requirement 12: Volunteer phrases level

**User Story:** As a volunteer who meets a Deaf child I cannot talk to, I want to learn the few signs I need first.

#### Acceptance Criteria

1. THE Volunteer_Level (Level 2) SHALL be made only of Signs from the 12: `hello`, `friend`, `help`, `thank-you`, `sorry`, `eat`, `drink`, `good`, and each SHALL be the same Item as in Level 1 (one Item can be in two Levels), with a short caption that says when a volunteer might use it ("to greet someone", "to offer help").
2. THE Volunteer_Level SHALL NOT include "my name", "water" or "play", because they are not in the 12 (Decision 2). The `drink` sign SHALL stand where a volunteer would offer water, and the caption SHALL NOT say it is the sign for water.
3. THE Volunteer_Level SHALL list isolated Signs, not sentences: each is judged on its own, and the Level SHALL NOT claim that signing them in a row is grammatical ASL.
4. THE Volunteer_Level SHALL show a short note that a Deaf person is the best teacher of signing in context, and that Bones Sign is a practice companion.
5. THE Level order SHALL be: `hello`, `friend`, `help`, `thank-you`, `sorry`, `good`, `eat`, `drink`.

### Requirement 13: Disclaimer and honest limits

**User Story:** As a Deaf community member, I want Bones Sign to be honest about what it is, so that it does not replace human teachers or overclaim.

#### Acceptance Criteria

1. THE home card, the lesson screen and the recap SHALL each show the visible text "Bones Sign is a practice companion, not a replacement for Deaf teachers." The text SHALL NOT be a tooltip only.
2. THE lesson screen SHALL say "Bones Sign checks single signs: handshape, location, movement and face. It does not understand sentences or grammar."
3. THE README SHALL repeat both texts, list the 12 Signs with their citation and review status, say how many Takes each has and from how many signers, say which dictionary variants are used, list the limits honestly (single signs only, 12 signs, camera and lighting, signers' variety, left-handed support untested, thresholds untuned until measured), and say review by a signer is required before release **(needs human)**.
4. NO text, caption, Voice_Event or recap SHALL claim sentence recognition, fluency, certification or Deaf-community endorsement.
5. THE disclaimer text SHALL meet WCAG AA contrast on `--bg-night` and `--bg-panel`.

### Requirement 14: Confusion check

**User Story:** As Felina, I want to know which signs look too alike to the checker, so that I can choose a vocabulary that Bones can tell apart.

#### Acceptance Criteria

1. THE Confusion_Check SHALL compare every Take of every Sign against every Take of every other Sign, using the same `compareSequence` and Feature_Helpers as the Checker, and SHALL report, for each Confusion_Pair, the two Signs, the two Takes and the distance.
2. A pair SHALL be a Confusion_Pair WHEN its smallest cross-sign distance is below `CONFUSION_MAX_DISTANCE`, a named constant with a comment on how it was chosen, tied to the Checker's `DTW_MATCH_THRESHOLD` (a Take of one Sign that the Checker would accept as the other Sign is a confusion).
3. THE Confusion_Check SHALL also report, per Sign, the largest distance between its own Takes (its spread), so that a Sign whose Takes disagree with each other is visible.
4. THE report SHALL be available as a pure function `confusionReport(signs)` in the App's tests, as a script (`npm run sign:confusion`, reading the Take files and printing a table and JSON), and, if the Skeleton provides it (Requirement 15, Addition 4), as an Author_Mode view.
5. THE report SHALL be deterministic: the same Takes give the same report, with pairs sorted by distance then by Sign ids.
6. THE report SHALL list Signs with fewer than 3 Takes as "not enough Takes" and SHALL NOT compute distances for them.
7. THE report SHALL be advice to the author. It SHALL NOT change the Checker, the Lesson_State or the vocabulary by itself.
8. FOR ALL Take sets, `confusionReport` SHALL be symmetric (the distance of A to B equals the distance of B to A, for the symmetric distance the helper uses), SHALL report no pair of a Sign with itself, and SHALL list every Confusion_Pair at most once.
9. THE choice of which Signs to keep SHALL stay with Felina and a signer **(needs human)**. The first release's pairs most likely to be confused (the Signs that both touch the mouth area, `eat` and `drink`, and the one-hand-on-chest Signs, `please` and `sorry`) SHALL be checked first when Takes exist, and a Sign MAY be replaced from the report.

### Requirement 15: Skeleton_Additions

**User Story:** As a maintainer, I want everything this App needs that the Skeleton lacks to be added generically, so that no Skeleton code is specific to sign language.

#### Acceptance Criteria

1. THE Skeleton SHALL provide these generic additions before the App's UI tasks, with no App name in them. IF a design check finds one already exists, THE App SHALL use it and the addition SHALL be dropped.
   1. **Several recordings per Item**: an optional `recordings` list of 1 to `MAX_TAKES_PER_ITEM` (5) paths on an Item (the existing `recording` stays valid for a single recording), with Manifest_Parser, Printer and validator support, Author_Mode support (Addition 3), and Player support to demonstrate any one of them.
   2. **Best-of-takes comparison**: a pure helper, exported through `skeleton/index.ts`, that runs `compareSequence` against each take and returns the Closest_Take and every distance, and is independent of the order of the takes.
   3. **Author_Mode, several takes per item**: Author_Mode SHALL let the author record, preview, re-record and delete each Take of an Item (take numbers 1 to 5), with an optional `signer` label per take, a gradeability warning per take, and a download for each Take file, all keyboard-operable.
   4. **Confusion view**: a generic Author_Mode view and pure helper that, for any App, reports pairs of Items whose Takes are closer than a threshold the App gives. The App only passes its threshold and Features.
   5. **Item prompt line and dual-slot Items**: a way for an Item to carry a spoken prompt text (caption and voice, for example "What did I say?") and to accept an answer in either the transcript slot or the frame slot. IF the Skeleton already provides this, THE App SHALL use it.
   6. **Practice-test mode** already exists in the Skeleton (app-abacus Requirement 21), so the App SHALL only enable it (Requirement 16).
2. IF the Skeleton does not yet provide a Skeleton_Addition, THEN THE App SHALL NOT work around it with its own drawing, camera, audio or voice code. The App's task list SHALL block on the addition.
3. THE Skeleton SHALL deliver the voice transcript and the frames to the App only as a Transcript passed to the transcript Checker and as Normalised_Frames passed to the frame Checker. THE App SHALL use no pointer handler, canvas context, camera, MediaPipe object, audio context or WebSocket of its own.
4. THE Skeleton additions SHALL NOT change any existing result: with no `recordings` list, an Item behaves as before, and the existing tests SHALL pass unchanged.
5. THE Skeleton additions SHALL have their own tests, including property tests that the closest-take choice does not depend on take order.

### Requirement 16: Practice-test mode

**User Story:** As Felina, I want to record what really happens on a camera and export it, so that I can measure real accuracy and put real numbers in the README.

#### Acceptance Criteria

1. THE App SHALL use the Skeleton's Practice_Test_Mode (app-abacus Requirement 21), which SHALL be on only WHEN the manifest sets `practiceTest` to `true` AND the page URL has `?test=1`, and SHALL otherwise be off with no control, text, tally or storage.
2. THE toggle SHALL be hidden: no link, button or text on the home screen or in a lesson SHALL offer it or name it while it is off.
3. WHILE on, THE Skeleton SHALL record one Attempt_Record per Check_Result with `itemId`, `verdict` (`correct`, `mistake` or `uncertain`), `mistakeCode` (the Mistake_Event `code` for a `mistake`, otherwise an empty string), `trackingLossCount` (the Tracking_Loss declarations during the attempt), `durationMs` (attempt start to result, measured with the Skeleton's injected Clock, including paused time) and `timestamp` (the Clock's epoch milliseconds).
4. THE Skeleton SHALL show a Practice_Tally (attempts, correct, mistake, uncertain) as labelled text with numbers, not by colour alone, in a region that does not cover the learner's panels, and SHALL offer keyboard-operable "Download CSV", "Download JSON" and "Clear log" controls, as specified in the Skeleton.
5. THE recorder SHALL NOT change any Check_Result, Lesson_State, Support_Level, caption, Voice_Event, gate state or the Checker's inputs, and tracking loss SHALL be counted and recorded without changing the verdict.
6. THE records SHALL hold only the six fields, kept in memory only, with nothing sent to a server. THE records SHALL include the `uncertain` results, so the measured accuracy counts them.
7. THE App SHALL need no code for this beyond `practiceTest: true` in `lesson.json`, and a test SHALL check that the manifest sets it.
8. THE README SHALL say how Felina runs a measurement session with `?test=1` and which numbers (correct, mistake and uncertain rates per Sign) go into the README. The real numbers SHALL come from a real camera session **(needs human)**, and no number SHALL be written before that session.

### Requirement 17: Session recap

**User Story:** As a learner or a volunteer, I want a short recap of what I practised, so that I know what to practise next.

#### Acceptance Criteria

1. THE App SHALL supply a recap generator that builds the Session_Recap from the Lesson_State: Signs learned (passed), Signs to practise (weak or abandoned), and totals, in plain text, with `coach` `bones`.
2. THE recap SHALL name the Signs by their English gloss, and for a Sign to practise SHALL name the most common mistake feature from the recorded `mistakeCodes` in plain words ("Your hand was often at the cheek, not the chin").
3. THE recap SHALL include the disclaimer of Requirement 13, criterion 1, and SHALL NOT mention any Sign as verified while its Item is not `reviewed`.
4. THE recap SHALL NOT change the Lesson_State (skeleton-extensions Requirement 14), SHALL be plain text with no creative model style in the first release, and SHALL stay within `MAX_RECAP_CHARS`.
5. THE recap SHALL contain no learner identity, landmark, video or audio.
6. FOR ALL Lesson_States, the recap SHALL be non-empty, within the limit, and SHALL list each passed Sign in learned and no passed Sign in practise.

### Requirement 18: Look and feel

**User Story:** As a child or an adult learner, I want the app to look like the rest of Bones, so that it feels friendly, polished and safe.

#### Acceptance Criteria

1. THE App SHALL inherit the shared look from the Skeleton's tokens and components (visual-design): the dark night background, bone-white skeletons, the mint learner skeleton, Bones as coach, the two-panel stage ("Bones shows you" and "You"), the coach speech bubble, one primary action, and the shared top bar.
2. THE `theme.css` SHALL override only `--accent-warm` and decoration, as theme.md allows, and SHALL hard-code no colour, radius, font or shadow of its own.
3. THE App SHALL use the shared App card with its `icon` and `audience`, and its card SHALL say the practice-companion text (Requirement 13).
4. THE mistake display SHALL highlight the named body part with an outline and a label (not colour alone), and success SHALL show a glow plus a check icon and text.
5. THE App SHALL be friendly-spooky and never scary, with no gore and no jump scares.
6. THE preview SHALL be mirrored and dimmed to about 25% opacity behind the mint skeleton, and the mirroring SHALL be visual only.
7. THE App SHALL show a friendly placeholder when the camera is off or denied, and SHALL say plainly that signing practice needs the camera, and that the demonstration and the typed answer of the conversation still work without it.

### Requirement 19: Accessibility

**User Story:** As any learner, including a Deaf learner, I want to use the app without relying on sound.

#### Acceptance Criteria

1. EVERY spoken prompt SHALL have an on-screen caption, and the whole lesson SHALL be completable with the voice off: the demonstration is visual, and every Bones prompt is also text.
2. EVERY control SHALL be reachable and operable by keyboard with a visible focus ring (the Skeleton's 3px `--focus-ring`).
3. COLOUR SHALL never be the only signal: mistakes show an outline and a label, `correct` shows a check icon and text, and the "Not yet reviewed" badge has an icon and text.
4. UNDER `prefers-reduced-motion: reduce`, THE App SHALL show static indicators in place of glows and loops, and the demonstration SHALL still play as a replay the learner controls (play, pause, step).
5. THE text contrast SHALL meet WCAG AA against the dark background, from the Skeleton's tokens.
6. THE camera permission flow SHALL explain why the camera is needed, and the App SHALL offer a non-camera path where feasible: the demonstration, the typed answers of the Conversation_Level, and the citation view. Signing practice itself needs the camera and SHALL say so.
7. THE captions of the demonstration SHALL describe the Sign only from the reviewed `features`; WHILE a Sign is pending, THE caption SHALL say "Watch Bones and copy" and no more.

### Requirement 20: Property-based and unit tests

**User Story:** As a maintainer, I want the correctness-critical rules covered by tests, so that the judging never drifts.

#### Acceptance Criteria

1. THE App's tests SHALL use Vitest and fast-check, with at least 100 runs per property, and SHALL run without a camera, microphone, network or AWS credential.
2. THE property tests SHALL cover: (a) a Check_Result is always one of the three statuses and a `mistake` always has a complete Mistake_Event; (b) tracking loss or low confidence never gives `mistake` or `correct`; (c) mirroring the preview never changes a result; (d) the Closest_Take choice does not depend on take order; (e) occluded or held frames never decide handshape; (f) pose-derived Features are judged identically with or without Hand_Flags; (g) a Feature never visible gives `uncertain` naming that Feature; (h) the Checker is deterministic; (i) a Sign's own Takes (synthetic) are `correct` against themselves; (j) `confusionReport` is symmetric and has no self-pairs; (k) the answer Checker never gives `mistake` for an empty or unparsable Transcript; (l) the recap is within the limit and lists each passed Sign in learned only.
3. THE tests SHALL use an independent reference where one is possible: a naive reference for the closest-take search, and a table-driven reference for the gloss and synonym matching.
4. THE tests SHALL check: the manifest parses and round-trips (Requirement 1, criterion 8); every Item has a Citation with `source`, `url` and `variant`; no Item id repeats; each Level lists only known Items; the Volunteer_Level has only Signs from the 12; the manifest sets `practiceTest`; the Release_Check lists missing items; no file under `apps/sign` imports a forbidden module; `/skeleton` has no reference to the App.
5. THE tests SHALL check the disclaimer text appears on the card, the lesson screen and the recap, and that each Item that is not `reviewed` shows the "Not yet reviewed" badge.
6. THE tests that need a camera, a signer or real Takes SHALL be listed as **(needs human)** tasks, not simulated as if verified.

### Requirement 21: Human tasks

**User Story:** As Felina, I want the work that only a person can do listed clearly, so that nothing unverified is released.

#### Acceptance Criteria

1. THE task list SHALL mark these **(needs human)**: choosing the exact dictionary entry and variant of each Sign and entering its `url`; recording 3 to 5 Takes of each Sign in Author_Mode, with at least one from a Deaf signer where possible; review of every Take and Citation by someone who signs, recorded in a Review_Record; tuning every threshold on real recordings; running the Confusion_Check and choosing the final vocabulary; running a practice-test session with `?test=1` and recording real accuracy numbers; checking left-handed signing and calibration; checking the app on a real camera and with real lighting.
2. NO task SHALL be marked done by Kiro for these items. Kiro MAY build the tools that support them.
3. THE `target.status` of an Item SHALL change to `reviewed` only by a person who has the Review_Record to enter.

## Decisions made without the user

1. **12 signs replace the earlier 20-sign list.** The brief asks for a small vocabulary of 12 distinct everyday signs. The 12 are `hello`, `thank-you`, `please`, `yes`, `no`, `eat`, `drink`, `more`, `help`, `sorry`, `friend`, `good`. They come from the first list plus `friend` and `good`, and they are a first guess to be confirmed or changed after the Confusion_Check **(needs human)**. `mother`, `father`, `water`, `name`, `love`, `bad`, `again` and `finish` were dropped.
2. **The volunteer phrases level uses only the 12 signs.** "My name", "water" and "play" are not in the 12, and adding them would mean signs that no one has checked for distinctiveness. `drink` stands where water would be offered. This is the simplest option; the brief allows adding signs carefully later.
3. **Phrases are lists of isolated signs.** No sentence or grammar is judged, as sign-accuracy.md requires.
4. **No sign description is written as fact.** Handshape, location and movement come only from reviewed Takes. Until then each Item is `pending-recording` or `pending-review`, and the Release_Check blocks shipping. The Item structure and the citation fields are in place; the exact dictionary entry URL is entered by Felina, because Kiro cannot confirm each entry page.
5. **The dictionary is a public ASL dictionary chosen by Felina.** Kiro does not pick the entry. The citation names the source, the entry URL and the variant for each sign, and the same dictionary SHOULD be used for all 12 so that variants are consistent.
6. **Several takes are a generic Skeleton addition.** The manifest's single `recording` does not hold 3 to 5. A `recordings` list, best-of-takes comparison, multi-take Author_Mode and a confusion view are generic and reusable. The old `recording` field stays valid.
7. **The confusion check is a script, a pure test function and a generic Author_Mode view.** The script works first, because it needs no UI. The Author_Mode view is part of the Skeleton addition and may follow.
8. **Practice-test mode is already generic in the Skeleton.** The App only sets `practiceTest: true`. No second implementation is made.
9. **The checker reports the first failing feature in a fixed order.** It is `hand`, `location`, `handshape`, `movement`, `face`. One mistake per attempt fits the Lesson_Engine's counting and gives the learner one thing to fix.
10. **One take is chosen for the whole attempt.** Mixing features from two takes would give feedback that no signer made.
11. **Right hand is the Dominant_Hand, with mirrored left-handed signing accepted.** The simplest option that does not mark a left-handed learner wrong. Calibration needs only the right hand, and a hidden right hand gives the "could not see" notice. This needs checking with a left-handed learner **(needs human)**.
12. **Support has two levels, `normal` and `slow-motion`.** The brief asks for a slow-motion demo after two misses, which is the Skeleton's existing `LOWER_SUPPORT_TRIGGER` rule.
13. **The conversation level has one question type.** Bones signs one of the 12 and asks what it was. The answer is spoken, typed or signed back, so no learner needs voice or a camera for the question alone. It does not start until a Sign is `reviewed`.
14. **Location zones are regions of the shoulder-relative frame.** Forehead, chin, chest and neutral. Values come from real Takes, so they are named constants to tune **(needs human)**.
15. **Thresholds are named constants, untuned.** Their first values are set from the Skeleton's DTW constants and are replaced after real measurement. The README lists them as untuned.
16. **The recap is plain text.** No creative style in the first release, so all text stays in the browser.
17. **Level order is a teaching order, not a difficulty claim.** A signer may reorder it.
18. **No AWS resource, credential or deployment is part of this spec.** The voice path uses the existing relay from skeleton-extensions.
19. **`target.status` and `target.reviewedBy` live in the Item's `target` object.** The manifest format has no status field, and `target` is the free-form place the format offers, so no manifest change is needed for them.
