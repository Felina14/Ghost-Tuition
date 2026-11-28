# Design Document

## Overview

Bones Sign is a small App on top of the Skeleton. It adds no tracking, drawing, voice or lesson logic of its own. It supplies:

- `lesson.json`: 12 Sign Items, 12 conversation Items, three Levels, two support levels, and the flags `requiresCitation` and `practiceTest`.
- `checker.ts`: a frame Checker (`occlusionAware`) that judges one isolated sign from a window of Normalised_Frames against the Sign's Takes, and names the mistake.
- `answer.ts`: a transcript Checker for the spoken or typed answer to "What did I say?".
- `features.ts`, `orientation.ts`, `mirror.ts`, `location.ts`, `handshape.ts`, `face.ts`, `hints.ts`: the pure parts of the frame Checker.
- `releaseCheck.ts` and `confusion.ts`: pure functions behind the two author tools (Requirements 3 and 14). Two thin scripts under `/scripts` run them over the files on disk.
- `recap.ts`: the recap generator.
- `theme.css`, `index.ts`, `constants.ts`, `recordings/` (Take files, captured by a person), `tests/`.

Design goals, in priority order:

1. **Judging is deterministic, pure code.** The same frames, Takes and Sign give the same verdict. The language model only phrases a Mistake_Event or a "could not see" notice. Everything that can change a verdict is in the files above (correctness.md).
2. **Never a false mistake from something that was not seen.** Location, contact and movement come from pose wrists and elbows. Handshape comes only from frames where that hand was clearly visible. A required feature that was never visible gives `uncertain` plus `unseen`. A window with no hand raised, a missing Take or a missing review gives `uncertain`, never `mistake`.
3. **Nothing is claimed as verified.** No sign description lives in `lesson.json` as fact. A Sign ships only through the Release_Check. Pending items show a visible badge.
4. **Single signs only.** No sentence, grammar or fluency claim anywhere in code, captions or recap.
5. **Lean boundary.** The App draws nothing and reads no device. What the Skeleton lacks is listed as generic Skeleton additions (K0 to K10) and blocks the UI tasks, never worked around.

Steering inputs followed: correctness.md (three statuses, `uncertain` when in doubt, loss never a mistake, named constants), sign-accuracy.md (citation per sign, no sentence claims, variant recorded, disclaimer, review plan), accessibility.md (captions, keyboard, colour never alone, reduced motion), theme.md (shared tokens only, one mint learner accent; theme.md wins over style skills), skeleton-boundary.md, structure.md, tech.md (strict TypeScript, no `any`, pure judging, fast-check), product.md.

## Architecture

### Module layout

```
/apps/sign
  lesson.json        # manifest: 12 Signs + 12 questions, 3 Levels (Req 1, 2, 10, 11, 12)
  constants.ts       # every threshold, with rationale comment (Req 4.9)
  types.ts           # SignTarget, SignFeatures, Take, Zone, orientation types
  mirror.ts          # mirrorFrame: swap sides, negate x (pure, Req 8)
  orientation.ts     # which hands are in play, chosen side (pure, Req 4.4, 8)
  features.ts        # FeatureSpec builders per orientation and sign (pure, Req 6)
  location.ts        # zone anchors, zoneOf, location verdict (pure, Req 4.5)
  handshape.ts       # finger descriptor, halves, verdict (pure, Req 4.7)
  face.ts            # face-part verdict (pure, Req 4.8)
  hints.ts           # one table of Mistake_Event texts (Req 4.3)
  checker.ts         # Checker<SignTarget>, occlusionAware (Req 4 to 8)
  answer.ts          # transcript Checker, matchGloss (Req 11)
  releaseCheck.ts    # releaseCheck(manifest, takes) (Req 3)
  confusion.ts       # confusionReport(signs) (Req 14)
  recap.ts           # RecapGenerator (Req 17)
  theme.css          # accent and decoration only (Req 18)
  index.ts           # registerApp("sign", ...)
  recordings/        # <sign>-take<N>.json, made in Author_Mode by a person
  tests/             # Vitest + fast-check (Req 20)
/scripts
  sign-release-check.ts   # reads files, calls releaseCheck, exits non-zero on failure
  sign-confusion.ts       # reads files, calls confusionReport, prints table and JSON
```

Dependency direction: `index.ts` imports `checker`, `answer`, `recap`, `features` and `lesson.json`. `checker` imports `orientation`, `mirror`, `features`, `location`, `handshape`, `face`, `hints`, `constants`. `confusion` and `releaseCheck` import `features`, `constants`, `types`. Every Skeleton import is from `skeleton/index.ts`. The scripts import from `apps/sign` and use Node's `fs`; the forbidden-import rules apply to `apps/**` only, and the scripts read files, nothing else.

### Runtime data flow

```
camera -> Skeleton tracker/gate (body mode, hand flags, loss) -> attempt window of Normalised_Frames
Lesson_Engine start/retry -> attempt start; Practice observer (read-only, after the engine)
                                   |
Player(item.recordings[take]) -> "Bones shows you" panel (always available, any speed >= PLAYBACK_SPEED_MIN)
                                   v
frame Checker.check(frames, SignTarget{takes, features, hands, touches, status})
   1. no Takes or no features -> uncertain
   2. orientation from pose wrists (which hand is in play) -> frames' (mirrored for a left-handed sign)
   3. Closest_Take over movement parts (order-independent)
   4. judgeFeatures(frames', specs in priority order, judge) -> correct | mistake | uncertain{unseen}
                                   v
Lesson_Engine (attempts, mistakes, support) -> Voice_Coach phrases Mistake_Event / "could not see" template

microphone / typed -> Transcript -> answer Checker -> CheckResult  (conversation Items)
signing back -> frames -> the same frame Checker, same Sign
```

The Skeleton's gate sits in front: in Paused_State nothing is delivered. A window that contains a held, overlapping or duplicate-label hand reaches this Checker anyway because it declares `occlusionAware`; the Checker's own feature rules (below) decide what that window can say.

### Skeleton additions (design findings)

Requirements.md (approved, unchanged) names its additions in Requirement 15. Reading the Skeleton source for this design shows what exists and what does not. Each row says what to check first; where it already exists the addition is dropped (Req 15.1). Until each exists, the App's UI tasks block (Req 15.2).

| # | Addition | Finding | Shape (generic, no sign words) |
|---|---|---|---|
| K0 | Public exports | `skeleton/index.ts` does not export `parseRecording`, `framesOfRecording`, `POSE_LEFT_WRIST`/`POSE_RIGHT_WRIST`/`POSE_LEFT_ELBOW`/`POSE_RIGHT_ELBOW`, `MIN_FEATURE_VISIBLE_FRAMES`, `POSE_CONTACT_DISTANCE`, `HAND_OVERLAP_SETTLE_MS`, `MAX_ANSWER`-style limits. The App needs them to load Takes and build parts without hard-coded landmark numbers. | Export them from `skeleton/index.ts`. They are generic landmark and tuning constants. |
| K1 | Several recordings per Item (Req 15.1.1) | `Item.recording` is one path; the shell loads one recording per item (`lessonScreen.ts`). | Optional `recordings: string[]` (1 to `MAX_TAKES_PER_ITEM` = 5) on an Item, validated by the Manifest_Parser and Printer; `recording` stays valid for one. `Recording` gets an optional `meta: {take?: number; signer?: string}` that old parsers ignore. The shell loads all of them. |
| K1b | Takes reach the Checker | `targetFor(item)` is synchronous and never receives loaded recordings (abacus has no frame Checker). | `targetFor(item, takes)` where `takes` is the array of parsed Recordings in the order of `item.recordings`. The second argument is optional; existing Apps are unchanged. |
| K2 | Best-of-takes helper (Req 15.1.2) | Does not exist. | `closestTake(attempt, takes, config)`: runs `compareSequence` against each take, returns `{index, distance, comparison}` for the smallest distance and `distances[]`; ties go to the lowest index of the takes **sorted by a caller-given stable key** (the App passes the take path), so input order never matters. Exported. |
| K3 | Author_Mode, several takes (Req 15.1.3) | Author_Mode records one recording per item. | Take numbers 1 to 5 per Item, optional `signer` label, per-take gradeability warning, per-take download. Keyboard-operable. |
| K4 | Confusion view (Req 15.1.4) | Does not exist. | A generic `takeDistances(groups, config)` (symmetric matrix of take-to-take distances between named groups) exported for tests and scripts, and an Author_Mode view that lists pairs under a threshold the App supplies in its registration (`confusion: {parts, threshold}`). |
| K5 | Item prompt line and dual-slot items (Req 15.1.5) | Not found in `types/lesson.ts` or the manifest validator. To verify against the session controller first. | Optional `Item.prompt` text (caption and voice, spoken when the item starts). An Item may accept a result from the frame slot or the transcript slot; the first result ends the attempt. |
| K6 | Demonstration speed per support level | `lessonScreen.ts` has no support-level speed. | Optional manifest `demoSpeeds: {<supportLevel>: number}`. The Player speed is set from the current support level, clamped to `[PLAYBACK_SPEED_MIN, PLAYBACK_SPEED_MAX]`, default 1. The learner can still change speed (Req 6.9). |
| K7 | Item notices and lesson notes | The "Not yet reviewed" badge, the citation link and the disclaimer need a place on the lesson screen. | Optional `Item.notices: {icon, text}[]` (icon and text, never colour alone) and optional manifest `lessonNotes: string[]`. The shell shows the citation (`source`, `url`, `variant`) of the current Item as a link with text when present. If the shell already does this, only the notices and notes are added. |
| K8 | Level unavailable | Req 11.6 needs a Level that does not start. | Optional `Level.unavailable: string`. The shell shows the text and does not start the Level. |
| K9 | Recap detail | `SessionRecap` has labels and counts only, no mistake codes (`types/recap.ts`), but Req 17.2 names the most common mistake. | Optional `SessionRecap.practiseDetail: {label, codes: string[]}[]`, filled by the Lesson_Engine from `mistakeCodes`. Labels and fixed codes only. |
| K10 | Practice-test mode | Exists (`skeleton/practice/`, exported types and writers). | No addition. The App sets `practiceTest: true`. |

K5, K6, K7, K8 and K9 are small data shapes. If one is refused, the fallback is listed in Decisions 19 and 20.

## Components and Interfaces

### Manifest (`lesson.json`)

```jsonc
{
  "id": "sign", "title": "Bones Sign", "icon": "<hand icon id from the Skeleton set>",
  "audience": "Volunteers, families and Deaf learners without a sign school nearby.",
  "description": "Practise 12 everyday ASL signs one at a time. A practice companion, not a replacement for Deaf teachers. Checks single signs only.",
  "order": 2, "coach": "bones", "requiresCitation": true, "practiceTest": true,
  "landmarkers": ["pose", "hands", "face"], "normalisation": "body", "requiredHands": ["right"],
  "inputs": ["voice"], "speechLanguages": ["en"],
  "supportLevels": ["slow-motion", "normal"],
  "demoSpeeds": { "slow-motion": 0.5, "normal": 1 },
  "lessonNotes": ["Bones Sign is a practice companion, not a replacement for Deaf teachers.",
                  "Bones Sign checks single signs: handshape, location, movement and face. It does not understand sentences or grammar."],
  "items": [ /* 12 signs, then 12 questions */ ],
  "levels": [
    { "id": "learn",      "items": ["hello","yes","no","good","thank-you","please","sorry","eat","drink","more","help","friend"] },
    { "id": "volunteer",  "items": ["hello","friend","help","thank-you","sorry","good","eat","drink"] },
    { "id": "conversation","items": ["ask-hello", "…", "ask-friend"], "unavailable": "Not yet available: signs are waiting for review" }
  ]
}
```

A Sign Item (a pending one, as shipped before any recording):

```jsonc
{ "id": "hello", "label": "hello", "pass": { "consecutiveCorrect": 2 }, "attemptWindowMs": 4000,
  "recordings": [],
  "citation": { "source": "ASL dictionary entry to be chosen (pending)" },
  "notices": [{ "icon": "<warning icon id>", "text": "Not yet reviewed by a signer" }],
  "target": { "kind": "sign", "status": "pending-recording", "hands": "one", "touches": false,
              "variant": "", "features": {} } }
```

Notes:

- The `citation` of a pending Item has a `source` and no `url`. The validator does not require `url` (K1 keeps `Citation.url` optional); the Release_Check does (Req 3.1). `hands` and `touches` in a pending Item are placeholders until the reviewer fills them, so the pending Item makes no claim.
- `target.features` is `{}` until review. After review it holds only what the signer confirmed: `location: {zone}`, `handshape: {say?}`, `movement: {say?}`, `face: {indices, say}`, as plain data. Kiro writes no values (Req 2.4, 2.5).
- The 12 question Items are `{ "id": "ask-<sign>", "label": "What did I say? (<sign>)", "prompt": "What did I say?", "recordings": [<same paths as the Sign>], "citation": <same>, "target": {"kind": "ask", "sign": "<sign>"} }`. A test checks that `recordings` and `citation` equal the Sign's (Decision 7).
- Item ids never repeat. `hello` appears in two Levels as one Item (Req 12.1).
- `order: 2` places the App after Phantom Abacus. The app does not set `featured`.

### Named constants (`constants.ts`)

Every value needs a real-camera check (needs human, Req 4.9). They live in one file, each with a rationale comment directly above (a test enforces it, P25). Skeleton constants are read through K0 and not copied.

| Constant | Start value | Rationale |
|---|---|---|
| `MIN_TAKES` | 3 | Req 2.2 and 5.3: fewer than 3 takes is `pending-recording` for judging. |
| `MAX_TAKES` | 5 | Skeleton `MAX_TAKES_PER_ITEM`. Manifest validation rejects 6 or more (Req 5.3). |
| `FOREHEAD_ABOVE_NOSE` | 0.2 | Body frame unit is the shoulder width (about 38 cm). Nose to forehead is about 7 to 8 cm, so about 0.2 units. |
| `CHIN_BELOW_MOUTH` | 0.12 | Mouth to chin is about 4 to 5 cm. |
| `CHEST_BELOW_SHOULDERS` | 0.45 | Centre of the chest is about 17 cm below the shoulder line. |
| `LOCATION_ZONE_TOLERANCE` | 0.2 | A radius of about 8 cm. The nearest two anchors (forehead and chin) are about 0.42 units apart, so zones do not overlap. |
| `LOCATION_MIN_FRACTION` | 0.3 | A sign dwells at its place for only part of the window (it travels there and away). A third of the visible frames is more than a jitter fluke and less than a whole attempt. |
| `HAND_PLAY_ABOVE_HIPS` | 0.2 | A wrist more than 0.2 units above the hip line is raised to sign. A hand resting at the side or in a lap is below that. |
| `HAND_PLAY_MIN_FRACTION` | 0.3 | Same reasoning as `LOCATION_MIN_FRACTION`: a hand counts as used if it is raised for a third of the visible frames. |
| `HANDSHAPE_TOLERANCE` | 0.3 | Skeleton `DEFAULT_POSE_TOLERANCE`, about 4x jitter. The descriptor is a set of ratios (about 0.3 to 2), so an absolute 0.3 is a clear difference in one finger. |
| `FACE_TOLERANCE` | 0.04 | Face parts move by only a few hundredths of a shoulder width (mouth opening about 0.03 to 0.06), so the skeleton's body tolerance is far too coarse. |
| `FACE_MARGIN` | 0.02 | Half of `FACE_TOLERANCE`; the `uncertain` band of the face check. `UNCERTAIN_MARGIN` (0.1) would swallow every face mistake. |
| `CONFUSION_MAX_DISTANCE` | `DTW_MATCH_THRESHOLD` (0.2) | A cross-sign distance at or below what the Checker accepts as a match means a learner could pass as the other sign (Req 14.2). |
| `CONFUSION_CLOSE_DISTANCE` | `DTW_MATCH_THRESHOLD + UNCERTAIN_MARGIN` (0.3) | Pairs between the two are "close": not yet confusable but within the `uncertain` band. Reported as a warning, not as a Confusion_Pair. |
| `SLOW_MOTION_SPEED` | 0.5 | Half speed is easy to follow and is above `PLAYBACK_SPEED_MIN` (0.25). |
| `MAX_ANSWER_WORDS` | 6 | "I think it was thank you" is 6 words; longer text is more likely chatter than an answer, and gets `uncertain`. |
| `MAX_RECAP_ITEMS` | 6 | Six labels per list keep the recap well under `MAX_RECAP_CHARS` (400). |

Landmark topology (MediaPipe pose indices for nose, mouth corners and hips; hand fingertip indices) is held as named constants in `constants.ts` too (`POSE_NOSE = 0`, `POSE_MOUTH_LEFT = 9`, `POSE_MOUTH_RIGHT = 10`, `POSE_LEFT_HIP = 23`, `POSE_RIGHT_HIP = 24`, `HAND_TIPS = [4, 8, 12, 16, 20]`). Wrists and elbows come from the Skeleton (K0).

### Types (`types.ts`)

```ts
type Zone = 'forehead' | 'chin' | 'chest' | 'neutral';
type SignStatus = 'pending-recording' | 'pending-review' | 'reviewed';
interface SignFeatures {            // reviewed data only; every field optional
  readonly location?: { readonly zone: Zone };
  readonly handshape?: { readonly say?: string };
  readonly movement?: { readonly say?: string };
  readonly face?: { readonly indices: readonly number[]; readonly say: string };
}
interface Take { readonly id: string; readonly frames: readonly NormalisedFrame[] }   // id = file path, the stable sort key
interface SignTarget {
  readonly sign: string; readonly gloss: string; readonly status: SignStatus;
  readonly hands: 'one' | 'two'; readonly touches: boolean;
  readonly features: SignFeatures; readonly takes: readonly Take[];
}
type Orientation = 'right' | 'left' | 'both' | 'none';
```

`targetFor(item, takes)` reads `item.target` through one validator `readTarget` that returns `null` for an invalid shape; `null` gives `uncertain` plus a diagnostic naming the App and item id, never a verdict. For an `ask` Item it resolves `target.sign` against the imported manifest's Sign Item, so features are written once.

### Orientation and mirroring (`orientation.ts`, `mirror.ts`, Req 4.4, 8)

- A hand is **in play** in a frame when its pose wrist is visible (at or above `CONFIDENCE_THRESHOLD`) and its y is more than `HAND_PLAY_ABOVE_HIPS` above the hip midpoint y (image y grows downward, so "above" is a smaller y). This uses only pose landmarks, so hand flags never matter.
- A hand is **used** when it is in play in at least `HAND_PLAY_MIN_FRACTION` of the frames in which its wrist and the hips were visible.
- `orientationOf(frames)`: right used only -> `right`; left used only -> `left`; both used -> `both`; neither -> `none`.
- Result by sign `hands`:
  - `one` + `right` -> judge as recorded. `one` + `left` -> judge `mirrorFrames(frames)` (Req 8.1). `one` + `both` -> mistake `sign.hand` (expected "one hand", actual "both hands"; Req 4.4, 8.2). `one` + `none` -> `uncertain`.
  - `two` + `both` -> judge as recorded. `two` + `right`, `left` or `none` -> if either wrist was visible in fewer than `MIN_FEATURE_VISIBLE_FRAMES` frames, the result is `unseen` (the hand feature's parts are both wrists), not a mistake. If both wrists were visible and one never rose, the mistake is `sign.hand` (expected "both hands", actual "one hand"); if neither rose, `uncertain`.
  - Both-wrist visibility counts per hand: `used` needs at least `MIN_FEATURE_VISIBLE_FRAMES` visible frames, otherwise that hand is "not seen", not "not used".
- `mirrorFrame(frame)`: for body frames, negates x of every pose, hand and face point, swaps pose landmarks across the fixed left/right index pairs (a table, tested against an independent table), swaps `hands.left` and `hands.right`, swaps `poseVisibility` pairs and `handFlags` sides. The body frame's origin is the shoulder midpoint (`tracker/normalise.ts`), so x negation is a true reflection. Face landmarks are only negated, not re-indexed (Decision 11).
- `mirrorFrame` is an involution (applying it twice gives the original), tested as P8.

### Feature specs (`features.ts`, Req 4, 6)

`featureSpecs(target, orientation)` returns `FeatureSpec[]` in the fixed priority order, each with `name`, `bodyPart` and `parts` (parts use Skeleton `PartSpec`):

| Order | `name` | Included when | `bodyPart` | Parts | Kind |
|---|---|---|---|---|---|
| 1 | `hand` | always | "hands" | pose wrists, both sides | pose |
| 2 | `location` | `features.location` set | "hand position" (dominant side) | dominant pose wrist, plus the pose elbow | pose |
| 3 | `handshape` | Sign has a Take with the dominant hand visible (always for a reviewed Sign) | "right hand" or "left hand" | all 21 landmarks of the dominant hand; for `two`, both hands | hand |
| 4 | `movement` | always | "arm" | pose wrists and elbows of every hand the Sign uses | pose |
| 5 | `face` | `features.face` set | "face" | `face` part with `features.face.indices` | face |

The dominant side is the recorded side (`right`). A mirrored attempt is judged after `mirrorFrames`, so the same specs apply. `featureSpecs` is also what `AppRegistration.features(item)` returns, with the unmirrored right-hand specs, so `gradeability` can warn the author and the learner about a Take that cannot be graded (Req 6.8) and the Skeleton's demonstration stays available in every state (Req 6.9).

Specs depend only on the Sign and the orientation, never on the frames, so `featureSpecs` is pure and cheap.

### Frame Checker (`checker.ts`, Req 4 to 8)

`checker: Checker<SignTarget> = { occlusionAware: true, check }`.

`check(frames, target)`:

1. `target.takes.length < MIN_TAKES`, empty `features` for a non-`hand`-only Sign, or a failed `readTarget` -> `{status: 'uncertain'}` (Req 3.4, 5.3). Fewer than three Takes is `pending-recording` for judging; the demonstration still works.
2. `orientation = orientationOf(frames)`; apply the table above. A `none` window is `uncertain`; a hand-count mismatch returns the `sign.hand` mistake.
3. `frames' = orientation === 'left' ? frames.map(mirrorFrame) : frames`.
4. **Closest take (Req 5).** `closestTake(frames', sortedTakes, {parts: movementParts})` (K2), with takes sorted by `Take.id`. If every take gives no distance (too short, missing landmarks) the result is `uncertain`. The chosen take is used for movement, handshape and every hint (Req 5.2, 5.5).
5. `judgeFeatures(frames', specs, judge)` (the Skeleton helper). It makes the `unseen` decision, hands `judge` only visible frames, and returns the first mismatch in spec order, else `correct`, else `uncertain` (Req 4.2, 4.11, 6.2 to 6.4). `judge(visible, spec)`:
   - `hand`: already decided in step 2; returns `match`.
   - `location`: `zoneOf` per visible frame; `expectedFraction = share of frames whose zone is the expected zone` (`neutral` is a zone like the others). `>= LOCATION_MIN_FRACTION` is `match`. Otherwise, if some frame is within `LOCATION_ZONE_TOLERANCE + UNCERTAIN_MARGIN` of the expected anchor, `uncertain` (near the boundary, Req 4.5); otherwise `mismatch` with `actual` the most frequent zone. A `touches` Sign also checks `contactFromPose` between the wrists (two-handed) with `POSE_CONTACT_DISTANCE`; `unknown` is `uncertain`, `apart` for the whole window is `mismatch` with code `sign.location` and expected "hands touching" (Req 6.6).
   - `handshape`: the descriptor (below) of the first and second half of the visible frames of the attempt, against the same halves of the Closest_Take (also taken on its clearly-visible frames). Every component within `HANDSHAPE_TOLERANCE` -> `match`; any beyond `HANDSHAPE_TOLERANCE + UNCERTAIN_MARGIN` -> `mismatch`; otherwise `uncertain`. The mismatch names the finger with the largest difference.
   - `movement`: `compareSequence(visible, take.frames, {parts: movementParts})` with the Skeleton's DTW constants: `match`, `uncertain` or `mismatch` exactly as Req 4.6. A `timing` or `unseen` reason maps to `uncertain`.
   - `face`: mean per-landmark distance of the face part between the attempt's mean and the Closest_Take's mean; `<= FACE_TOLERANCE` match, `<= FACE_TOLERANCE + FACE_MARGIN` uncertain, else mismatch.
6. The Checker never reads `frame.hands` itself; `handshape` reads hand landmarks only from the `visible` array it was handed (P10). That is what the `occlusionAware` declaration promises.

**Handshape descriptor** (`handshape.ts`): for one frame and one hand, five numbers: for each fingertip `i` in `HAND_TIPS`, `|tip_i - wrist| / |middleMcp - wrist|` (using `HAND_WRIST` and `HAND_MIDDLE_MCP`), plus the thumb-tip to index-tip distance over the same length. Ratios do not depend on scale, translation or the body-frame unit. The descriptor of a set of frames is the component-wise mean. The finger name for a hint comes from the component index. No rotation normalisation is applied, because the Skeleton assumes an upright learner.

**Zone anchors** (`location.ts`): per frame, forehead = nose shifted up by `FOREHEAD_ABOVE_NOSE`; chin = mid-mouth shifted down by `CHIN_BELOW_MOUTH`; chest = shoulder midpoint (the origin) shifted down by `CHEST_BELOW_SHOULDERS`. `zoneOf(wrist)` is the nearest anchor within `LOCATION_ZONE_TOLERANCE` (3D distance in the frame's units), else `neutral`. Anchors come from the same frame's pose, so they follow a leaning learner. A frame with the nose or mouth below `CONFIDENCE_THRESHOLD` has no anchors and does not count as visible for `location`.

### Hints (`hints.ts`, Req 4.3)

One table keyed by code, filled from fixed templates plus what the reviewers supplied. Nothing is written about how a sign "should look" beyond the reviewed `say` strings and the Closest_Take comparison.

| Code | `bodyPart` | `expected` | `actual` | `hint` |
|---|---|---|---|---|
| `sign.hand` | "hands" | "one hand" or "both hands" | "both hands" or "one hand" | "Use one hand for this sign." or "Use both hands for this sign." |
| `sign.location` | "right hand" | "at your {zone}" (the neutral zone reads "in front of you") | "at your {zone}" | "Move your hand to your {zone}." |
| `sign.handshape` | the finger with the largest difference, e.g. "index finger" | "more open" or "more curled", from the Closest_Take descriptor | the opposite | "Watch your {finger}: make it {expected}." (or the reviewed `say` when present) |
| `sign.movement` | the part with the largest `compareSequence` contribution | "the path Bones showed" | "a different path" | "Watch the demonstration again, then move your {part} along the same path." |
| `sign.face` | "face" | the reviewed `face.say` | "a different expression" | "Look at Bones's face and copy it." |
| `answer.wrong` | "answer" | the gloss | the heard gloss | "Not this one. Watch again and have another go." |

All hint text is plain, kind and under 100 characters. The Voice_Coach rephrases from the structured event only.

### Answer Checker (`answer.ts`, Req 11)

`transcriptChecker: Checker<AnswerTarget, 'transcript'>` where `AnswerTarget = {sign, answers: Readonly<Record<signId, readonly string[]>>}`. `answers[signId]` is the gloss plus a small fixed synonym list defined once in `answer.ts` (for example `thank-you`: "thank you", "thanks"; `eat`: "eat", "food"; `drink`: "drink", "water"). Synonym lists are reviewed by the signer along with the Sign (needs human).

`matchGloss(text)`: normalise with the Skeleton's `normaliseTranscript`, lower-case, strip punctuation, split on whitespace; more than `MAX_ANSWER_WORDS` tokens or none -> `null`. Find every known phrase (from all 12 `answers`) that appears as whole words. Exactly one signId found -> that id; none, or more than one distinct id -> `null`.

`check`: `null` -> `uncertain`; id equals `target.sign` -> `correct`; another id -> `mistake` `answer.wrong` (the heard gloss in `actual`). The Transcript only enters through `matchGloss`; a spoken and a typed Transcript with the same text give equal results. Signing back uses the frame Checker (the same Sign), so a question is `correct` on either path.

### Release check (`releaseCheck.ts`, Req 3)

`releaseCheck(manifest, takesBySign): ReleaseReport` is pure. For each Sign Item it lists failing rules: missing `citation.source`, `url` or `variant`; fewer than 3 or more than 5 Takes; a Take that does not parse; `status !== 'reviewed'`; a missing `reviewedBy`. `ok` is true only if every one of the 12 Signs has no failures. The script prints the list and exits 1 on failure (`npm run sign:release-check`). A consistency rule, tested, ties the data together: a Sign has the "Not yet reviewed" notice if and only if its `status` is not `reviewed`, and the conversation Level has `unavailable` if and only if no conversation Sign is `reviewed` (Req 3.3, 11.6).

### Confusion check (`confusion.ts`, Req 14)

`confusionReport(signs: readonly {id, takes}[]): ConfusionReport` is pure.

- A Sign with fewer than `MIN_TAKES` Takes is listed as "not enough Takes" and is not compared (Req 14.6).
- For every ordered pair of different Signs and every pair of Takes, `d(a, b)` is the mean of `compareSequence(a, b).distance` and `compareSequence(b, a).distance` over the movement parts (the symmetric form, so the matrix is symmetric by construction, Req 14.8). A pair with no distance is skipped and counted.
- Per pair of Signs, `distance` is the smallest take-to-take value, with the two take ids. `confusable` is `distance <= CONFUSION_MAX_DISTANCE`; `close` is `<= CONFUSION_CLOSE_DISTANCE`.
- Per Sign, `spread` is the largest distance between its own Takes (Req 14.3).
- Pairs are unique (`a < b` by id) and sorted by distance, then ids (Req 14.5). A Sign never pairs with itself.
- The movement-only distance deliberately ignores handshape and face, so it can report a confusion that the full Checker would catch with handshape. The report is advice (Req 14.7), and says so in its output.

The script (`npm run sign:confusion`) reads `apps/sign/recordings/*.json` through the Skeleton's `parseRecording`, prints a table and writes the JSON to stdout. The Author_Mode view (K4) shows the same pairs through the generic `takeDistances` helper using the registration's `confusion: {parts, threshold}`.

### Recap (`recap.ts`, Req 17)

A pure `RecapGenerator`. Input is the Skeleton's `SessionRecap` plus `practiseDetail` (K9). Output `plainText` with no `creativeStyle`:

```
You practised: hello, yes, no.
Keep practising: thank you (your hand was often in the wrong place).
Bones Sign is a practice companion, not a replacement for Deaf teachers.
```

- At most `MAX_RECAP_ITEMS` labels per list, manifest order. The disclaimer is always last and never cut. If the text would pass `MAX_RECAP_CHARS` the lists lose items from the end, the disclaimer stays.
- The most common fault of a practise Sign is the most frequent code in its `codes`, ties broken by the fixed priority order (`hand`, `location`, `handshape`, `movement`, `face`). `answer.wrong` has no fault phrase. Phrases: hand -> "you used the wrong number of hands", location -> "your hand was often in the wrong place", handshape -> "the shape of your hand often differed", movement -> "your movement often differed", face -> "your face often differed".
- The text never contains the words "verified", "reviewed", "certified", "fluent", "sentence" or "correct sign" (P23). With nothing learned it says "Nothing yet. That is fine, signs take practice." in Bones's warm voice.

### Registration (`index.ts`, Req 1.7)

```ts
registerApp('sign', {
  checker: { checker, targetFor: (item, takes) => signTarget(item, takes) },
  transcriptChecker: { checker: answerChecker, targetFor: (item) => answerTarget(item) },
  recap,
  features: (item) => featureSpecs(signTarget(item, []), 'right'),
  confusion: { parts: movementPartsOfRightHand, threshold: CONFUSION_MAX_DISTANCE },
  nonCameraPath: false,
});
```

`checker` declares `occlusionAware: true`. There is no Interpreter and no `onAppEvent`. The question flow uses the dual-slot Item of K5.

### Practice-test mode (Skeleton, Req 16)

Nothing is built in the App. The manifest sets `practiceTest: true`. The Skeleton's gate shows the tally and exports only with `?test=1`, records the six fields per Check_Result including `uncertain` and "could not see" results, and never changes judging. The App adds one test (the manifest sets the flag) and one README section describing the session (Req 16.7, 16.8). **No accuracy number is written in the README until Felina runs a real session.**

### Theme (`theme.css`, Req 18)

Overrides only `--bones-accent-warm` and decoration, as theme.md allows. No colour, radius, font or shadow literal. The mistake outline and label, the success glow with check icon and text, the two panels, the mirrored dimmed preview and the Ghost/Bones characters all come from the shared components.

## Data Models

- **Take file** (`recordings/<sign>-take<N>.json`): a Skeleton `Recording` (`formatVersion 1`, body mode, `frames` with `handFlags`) plus optional `meta: {take, signer}` (K1). `signer` is a role such as "Deaf signer" or "Volunteer", never a name (Req 5.7).
- **Sign Item `target`**: `{kind: 'sign', status, hands, touches, variant, features, reviewedBy?}` (see Manifest).
- **Question Item `target`**: `{kind: 'ask', sign}`.
- **Check_Result**: the Skeleton's `correct`, `mistake` (`{code, bodyPart, expected, actual, hint}`) or `uncertain` (optionally with `unseen`).
- **Mistake codes (closed set)**: `sign.hand`, `sign.location`, `sign.handshape`, `sign.movement`, `sign.face`, `answer.wrong`.
- **ReleaseReport**: `{ok, signs: {id, failures: string[]}[]}`. **ConfusionReport**: `{pairs: {a, b, takeA, takeB, distance, level: 'confusable' | 'close'}[], spreads: Record<id, number>, notEnoughTakes: id[], skipped: number}`.

## Correctness Properties

Each property is one fast-check test with `numRuns >= 100`, set once with `fc.configureGlobal({ numRuns: 100 })` in the Vitest setup (Req 20.1). Tests use in-memory synthetic frames (a helper builds body frames with controllable wrists, elbows, nose, mouth, hips, hand landmarks, visibility and hand flags) and need no camera, microphone, network or AWS credential. All Takes in tests are synthetic and named so (Req 3.6). Properties marked ✱ also use an independent reference (correctness.md).

| # | Property | Generators (summary) | Requirements |
|---|---|---|---|
| P1 | **Closed result set.** For all frames, targets (valid and malformed) and orientations, `check` returns one of the three statuses; a `mistake` has a code from the closed set and non-empty `bodyPart`, `expected`, `actual`, `hint`; a `correct` has no mistake. | random frame streams, random targets | 4.1, 4.2, 4.10, 4.11, 20.2a |
| P2 | **Loss and low confidence.** For frame windows where the required features have no visible frames, or all frames are below `CONFIDENCE_THRESHOLD`, the result is never `correct` and never `mistake`. | frames with random visibility and confidence | 7.1, 7.5, 20.2b |
| P3 | **Mirroring the preview changes nothing.** The Checker has no mirror input; checking the frames and checking the same frames with a harness "preview mirrored" flag give equal results. Anatomical left and right in the frames decide the orientation. | random frames | 7.2, 20.2c |
| P4 ✱ | **Closest take is order-free.** For all permutations of a Sign's takes, `closestTake` and `check` give the same result. The reference is a naive loop over takes sorted by id. | takes (synthetic), permutations | 5.1, 5.4, 15.5, 20.2d |
| P5 | **One take per attempt.** All feature judgements and hint texts of one result come from the same take (a spy records which take each judge used). | takes, frames | 5.2, 5.5 |
| P6 | **Fewer than three takes.** For 0 to 2 takes the result is `uncertain` and never `mistake` or `correct`; for 6 or more takes the manifest validation rejects the item. | takes counts 0..7 | 3.4, 5.3 |
| P7 | **Determinism.** The same frames and target twice give equal results; no `Date` or random call is reachable (source scan). | frames, targets | 7.3, 7.4, 20.2h |
| P8 ✱ | **Mirror is an involution and a reflection.** `mirrorFrame(mirrorFrame(f))` equals `f`; the swapped pairs equal an independent hand-written pair table; a hand-flag side and visibility follow their landmarks. | random body frames | 8.1, 8.3 |
| P9 | **Left-handed signing is accepted.** For a one-handed Sign whose synthetic attempt is the mirror of a Take (left hand raised, right hand down), the verdict equals the verdict of the unmirrored attempt against the same Take; both hands raised in a one-handed sign gives `sign.hand` (never `correct`). Ties in orientation go to the right. | take, mirrored/unmirrored attempts | 8.1 to 8.3, 4.4 |
| P10 | **Occluded frames never decide handshape.** Replacing the hand landmarks of frames flagged `held`, `overlap` or `duplicate-label` (or within `HAND_OVERLAP_SETTLE_MS` of overlap) with arbitrary values never changes the handshape part of the result. A spy on `judge` shows `handshape` received no flagged frame. | frames with random flags and random hand points | 6.1, 6.3, 20.2e |
| P11 | **Pose-derived features ignore hand flags.** `hand`, `location` and `movement` give identical verdicts with and without hand flags and with arbitrary hand landmarks, when the pose is the same. | frames, flags | 6.2, 20.2f |
| P12 | **Never seen gives `uncertain` naming the feature.** When a required feature is visible in fewer than `MIN_FEATURE_VISIBLE_FRAMES` frames, the result is `uncertain` with `unseen` containing that feature's `name` and `bodyPart`, even if every other feature is wrong. | frames with a feature hidden | 6.4, 4.8, 20.2g |
| P13 | **Unseen is not a mistake and has no side effect.** An `uncertain` with `unseen` run through the Lesson_Engine leaves attempts, mistakes, streak, weak status and support unchanged. | result sequences | 6.5, 9.5 |
| P14 ✱ | **Location against a reference.** `zoneOf` equals an independent table of anchor positions and distances; a window with at least `LOCATION_MIN_FRACTION` of frames in the expected zone is `correct` for the location feature; a window with none within `LOCATION_ZONE_TOLERANCE + UNCERTAIN_MARGIN` of the expected anchor is `mistake`; in between is `uncertain`. The mistake's `actual` is the most frequent zone. | wrist paths over zones | 4.5, 4.9 |
| P15 | **Priority order.** When several features are wrong, the mistake code is the first in the order `hand`, `location`, `handshape`, `movement`, `face`. Exactly one Mistake_Event is returned. | frames with several wrong features | 4.2 |
| P16 | **Movement thresholds.** With the movement distance at or below `DTW_MATCH_THRESHOLD` the movement part is a match; above the threshold plus `UNCERTAIN_MARGIN` it is a mismatch; in between uncertain. Checked by scaling a synthetic path away from a take. | scaled paths | 4.6 |
| P17 | **Handshape descriptor invariance.** The descriptor is unchanged by translation and uniform scale of the hand, and differs for a finger moved by more than `HANDSHAPE_TOLERANCE + UNCERTAIN_MARGIN`; the mistake names the moved finger. | synthetic hands | 4.7 |
| P18 | **Contact from pose.** For a touching Sign, `contactFromPose` with wrists within `POSE_CONTACT_DISTANCE` is contact and the same window with garbage hand landmarks and `overlap` flags still is; a wrist below `CONFIDENCE_THRESHOLD` gives `uncertain`, never `mistake`. | wrist pairs, flags, visibility | 6.6, 6.7 |
| P19 | **Self-match.** For each synthetic Sign built with its own features, every one of its Takes fed as the attempt is `correct` against the Sign's other Takes. | synthetic signs | 20.2i |
| P20 ✱ | **Answers.** `matchGloss` equals a table-driven reference over gloss, synonyms, case, punctuation, extra words, and two-sign texts; spoken and typed Transcripts with equal text give equal results; an empty, unparsable, over-long or two-sign Transcript is `uncertain`, never `mistake`; another one of the 12 is `answer.wrong`. | gloss tables, random text, unicode | 11.2, 20.2k, 20.3 |
| P21 | **Conversation uses the same judge.** For an `ask` Item the frame result equals the result for the Sign it names; the Transcript never reaches a frame verdict, and the model's output is not an input to either Checker. | asks, frames | 11.3, 11.5 |
| P22 ✱ | **Confusion report.** For random Take sets: the pair distance is symmetric; no Sign pairs with itself; each pair appears once; pairs sort by distance then ids; Signs with fewer than `MIN_TAKES` are listed as "not enough Takes" and have no distances; spreads equal the independent maximum over own-take distances. | synthetic take sets | 14.1 to 14.8, 20.2j |
| P23 | **Recap.** Identical input gives identical text; the text has no `creativeStyle`, is non-empty, is within `MAX_RECAP_CHARS`, always ends with the disclaimer, lists each passed Sign under "practised" and none under "keep practising", and never contains the words in the recap blacklist. | random recaps, 0 to 30 labels, unicode | 17.1 to 17.6, 13.4, 20.2l |
| P24 | **Release check.** For random manifests and take sets, `releaseCheck.ok` is true exactly when every Sign has a citation with `source`, `url` and `variant`, 3 to 5 parsed Takes, `status: reviewed` and `reviewedBy`; each failure is listed with the missing item; the notice-and-status and Level-`unavailable` consistency rules hold on the shipped manifest. | mutated manifests | 3.1 to 3.3, 3.5, 21.3 |
| P25 | **Constants are explained.** Every `export const` in `apps/sign/constants.ts` has a comment line directly above it; no threshold literal appears in the judging files. | file text | 4.9 |
| P26 | **Manifest.** `lesson.json` parses with the Manifest_Parser and round-trips; 12 Sign Items with the exact ids; each has a `citation` with `source` (and `url` and `variant` once reviewed); no Item id repeats; each Level lists only known ids; Level 2 has only the eight Signs of Req 12.5 in that order; Level 1 has the order of Req 10.1; `recordings` has 0 to 5 paths; each `ask` Item's `recordings` and `citation` equal its Sign's; `practiceTest` is true; `requiresCitation` is true; `featured` is absent. | the file, plus mutated copies that must fail | 1.2 to 1.8, 2.1 to 2.3, 2.7, 10.1, 12.1, 12.2, 12.5, 16.7, 20.4 |
| P27 | **Disclaimers and badge.** The card text (`description`), `lessonNotes` and the recap contain the exact practice-companion sentence; the single-sign sentence is in `lessonNotes`; a Sign that is not `reviewed` has the notice with icon and text; no description or caption in the manifest claims sentence recognition. | the manifest, recap | 3.3, 13.1 to 13.4, 20.5 |
| P28 | **Pending data is empty.** While `status` is `pending-recording`, `features` is `{}`, `recordings` is empty, and no `say` text exists (Kiro writes no sign data); a `reviewed` Sign has `reviewedBy`. | the manifest | 2.4, 2.5, 21.3 |
| P29 | **Boundary.** A scan of `apps/sign/**` finds no `@mediapipe`, `getUserMedia`, `mediaDevices`, `AudioContext`, `WebSocket`, `/server`, `Date`, `Math.random` or deep `skeleton/<internal>` import; a scan of `/skeleton` finds no `sign`-specific name (`ASL`, `Bones Sign`, `handshape`, any of the 12 ids as an app term). The scripts under `/scripts` are scanned for network calls. | file scans with synthetic bad files to prove the scan fires | 1.9, 1.10, 15.3, 20.4 |
| P30 | **Practice-test never changes judging.** Running the same result sequences with the mode off, on, and on with a throwing recorder gives identical Lesson_States, captions and Voice_Events (this reuses the Skeleton's test with this manifest). | sequences | 16.5, 16.6 |
| P31 | **Takes API.** `targetFor(item, takes)` for a manifest with `recordings` passes Takes in manifest order with ids from the paths; a malformed target gives `null` from `readTarget` and the Checker returns `uncertain` with a diagnostic. | items, malformed targets | 5.1, 5.3, 15.4 |

Properties that need a real camera, a signer or real Takes have no test here and are listed under Testing Strategy as human checks (Req 20.6).

## Error Handling

| Situation | Behaviour | Req |
|---|---|---|
| Tracking loss, low confidence, Paused_State | No result; no mistake, no correct; the Skeleton shows the paused card | 7.1, 7.5 |
| Required feature never visible | `uncertain` with `unseen`; the coach says what it could not see; no attempt counted | 6.4, 6.5 |
| Hands overlap or are held | Pose features judged normally; handshape from clear frames only | 6.2, 6.3 |
| No hand raised in the window | `uncertain`; the learner retries | 4.4 |
| One-handed sign with both hands raised | `mistake` `sign.hand` | 4.4, 8.2 |
| Left hand used | Judged mirrored against the same Takes | 8.1 |
| Sign has fewer than 3 Takes, or none | `uncertain`; the demonstration still plays any Take that exists; the lesson shows "Watch Bones and copy" | 3.4, 5.3, 19.7 |
| Take cannot be graded (`partial` or `demo-only`) | The Skeleton's gradeability caption names what cannot be checked; the demonstration stays available | 6.8, 6.9 |
| Take file fails to parse | Diagnostic naming the App and path; that Take is dropped (and the Sign may fall below 3 Takes) | 5.3 |
| Invalid item `target` | `uncertain` plus a diagnostic; no verdict | 4.1 |
| Closest take undecidable (all comparisons `uncertain`) | `uncertain` | 5.1 |
| Unparsable, empty or two-sign spoken answer | `uncertain`; "I did not catch a sign name. Try again" | 11.2 |
| Wrong answer (another of the 12) | `mistake` `answer.wrong`; the coach reveals the Sign from the Item | 11.2, 11.5 |
| Voice or relay unavailable | Captions only; the typed answer and sign-back paths remain | 11.7, 19.1 |
| Camera denied | Demonstration, citation view and typed answers still work; the UI says signing needs the camera | 18.7, 19.6 |
| Conversation Level with no reviewed Sign | `unavailable` text; the Level does not start | 11.6 |
| Release check fails | Script exits 1 and lists each failing Sign; the README states which Signs are reviewed | 3.2, 3.5, 13.3 |
| Confusion check with too few Takes | Sign listed as "not enough Takes", not compared | 14.6 |
| Practice recorder throws, log full, download blocked | Handled by the Skeleton (swallowed, "Log full: download and clear", retry) | 16.5 |
| Skeleton addition missing (K0 to K9) | The App's UI tasks block; no workaround code | 15.2 |

Diagnostics use the Skeleton's existing `diagnostic(scope, name, message)` helper (exported through K0 if not yet public). The App logs no learner text, no landmark and no transcript.

## Testing Strategy

- **Vitest and fast-check** for P1 to P31. The pure modules (`mirror`, `orientation`, `location`, `handshape`, `face`, `features`, `checker`, `answer`, `recap`, `releaseCheck`, `confusion`) run in Node on synthetic frames built by one test helper (`bodyFrame({wrists, elbows, nose, mouth, hips, hands, visibility, flags, confidence})`). Synthetic Takes are generated paths such as "wrist rises to forehead then falls"; they are never described as an ASL sign.
- **Independent references** (correctness.md): the left/right pair table (P8), the zone distance table (P14), the naive closest-take loop (P4), the gloss-and-synonym table (P20), and the independent take-to-take maximum (P22). None reuses the code under test.
- **Spies for the visibility rules**: a wrapper around `judgeFeatures` records the frames each `judge` call received, to prove P10 directly, not through outputs.
- **Skeleton contract tests**: `registerApp('sign', ...)` succeeds; the frame and transcript Checkers register; the Checker is `occlusionAware`; `targetFor(item, takes)` works (skipped with a visible `todo` that names K1b until it exists).
- **Style tests**: `theme.css` has no colour, radius, font family or shadow literal outside `var(--bones-*)`; the `audience` is 1 to 80 characters; the card and notes contain the disclaimer.
- **Skeleton additions** (K0 to K9) have their own tests in `/skeleton`, with fixture manifests and made-up ids, including an order-independence property for `closestTake` and a symmetric matrix property for `takeDistances`. They name no App.
- **Not tested here** (the Skeleton's own tests cover them): the Player, the Practice-test panel and exports, the coach "could not see" template.
- Scripts follow tech.md: `npm test` includes the App's tests; `npm run stats` counts its lines; `sign:release-check` and `sign:confusion` run the two author tools.
- **Human checks (needs human):**
  - Choose the dictionary entry and variant of each Sign and enter `url` and `variant`.
  - Record 3 to 5 Takes per Sign in Author_Mode, with at least one from a Deaf signer where possible.
  - A signer reviews every Take and Citation, writes the reviewed `features` and `reviewedBy`, and reviews the synonym lists.
  - Run `sign:confusion` and `sign:release-check`; choose the final vocabulary.
  - Tune every constant in the table on real recordings and update the comments.
  - Test left-handed signing and left-handed calibration on a real camera.
  - Check hands touching and overlapping on a real camera (`more`, `help`, `friend`), and the mouth-area pair `eat` and `drink`.
  - Run a practice-test session with `?test=1`, then put the real per-Sign numbers in the README.
  - Check the look at 320, 900 and 1280 px, keyboard-only, screen reader, reduced motion, and the disclaimer wording with a Deaf reviewer.

## Decisions made without the user

1. **Ten small Skeleton additions are listed as findings (K0 to K9; K10 already exists).** Requirement 15 names five and the Skeleton source shows more: public exports (K0), takes passed to the Checker (K1b), speed per support level (K6), item notices and lesson notes (K7), an unavailable Level (K8) and recap detail (K9). Each is generic, small and verified against the source first. The requirements file stays as approved.
2. **Takes are delivered to `targetFor` as a second argument.** The shell already loads recordings, so passing them is simpler than having the App load files (which it cannot do without a network or file API).
3. **Location uses pose anchors, not a calibrated map.** Anchors for forehead, chin and chest come from the learner's own nose, mouth and shoulders in the same frame, so the zone follows how they sit. The four zone words are the only claim made; they are the zone names of the brief.
4. **The expected zone, handshape text and face landmarks come from reviewed data only.** Kiro writes no values. Until then the item is pending and judges nothing.
5. **Handshape is a five-number finger descriptor compared in two halves.** It is invariant to scale and position, needs no sign knowledge, and two halves cover signs that change shape. It compares to the Closest_Take, so the hint is built from data rather than from a claim about the sign.
6. **Face uses its own small tolerance, not the body-scale ones.** Face movement is tiny in shoulder units; `UNCERTAIN_MARGIN` would hide every face mistake. Face stays optional per Sign and is only used when a signer says the sign has a cue.
7. **Question Items copy the Sign's `recordings` and `citation`.** The shell loads per Item, so a copy is the simplest; a test keeps the copies equal. The Checker resolves features through `target.sign`, so features are written once.
8. **Orientation is decided from which pose wrist is raised.** It uses only pose, so it works when hands overlap, and it makes left-handed signing a mirror rather than a second Take set. A tie goes to the right hand.
9. **`sign.hand` means the wrong number of hands.** Because every sign may be mirrored (Req 8), "used the other hand" only applies when both hands are used for a one-handed sign, or one hand for a two-handed sign. A learner who signs with the left hand throughout is correct, never wrong.
10. **A window with no raised hand is `uncertain`.** The learner may have started late or the attempt window may have missed the sign, so a mistake would be unfair.
11. **Mirroring does not re-index the face.** Face landmarks are only negated in x. Reviewers should choose face parts that are left-right symmetric; the left-handed face check is untested until a human tries it.
12. **Movement parts are pose wrists and elbows.** They stay visible when hands overlap, which is the whole point of Req 6. Finger movement inside the sign is covered by the handshape halves.
13. **The confusion distance is movement-only and symmetric.** It is cheap, needs no sign data and is symmetric by averaging both directions. It can over-report (two signs that differ only in handshape), which the report says. The author decides.
14. **Confusion bands: `confusable` at the match threshold, `close` up to the `uncertain` band.** Both come from Skeleton constants, so the report agrees with what the Checker accepts.
15. **Release check and consistency tests make the status honest.** A badge or an `unavailable` text exists exactly while its data says it should; a person cannot flip `status` to `reviewed` without also removing the badge, and the test fails otherwise.
16. **The recap words are chosen to avoid claims.** No "verified", "reviewed", "fluent" or "sentence", and the disclaimer is always the last line, so it cannot be cut by the length limit.
17. **Level 3 holds one question per Sign (12).** It is the simplest option and uses the same Takes. It stays unavailable until a Sign is reviewed.
18. **Answer synonyms are a small fixed list in code.** The signer reviews them with the Sign. A fuzzy matcher would risk turning a mis-heard word into a mistake.
19. **Fallbacks if a small addition is refused.** K6: the Lesson_Engine's support level changes the caption only, and the learner uses the speed control (this weakens Req 9.3). K7: the disclaimer and badge go in the Item `label` and the card `description` (weaker visibility). K8: the conversation Items are left out of `lesson.json` until a Sign is reviewed, and the Level is added then. K9: the recap names no fault, only the Signs to practise.
20. **Dual-slot items (K5) are the only large unknown.** If the session controller cannot take a transcript result and a frame result for one Item, the fallback is two Items per question (one voice, one sign-back) that share a pass criterion of one correct. It costs a longer Level, and it is recorded for task planning.
21. **Scripts live in `/scripts`, not in the App.** They read files with Node and need no Skeleton change. The App stays free of file and network access.
22. **Starting values are guesses.** Every constant is named, commented and in one file, and every one is marked untuned in the README until measured on a real camera.
23. **No AWS resource, credential or deployment is part of this design.** The voice path uses the existing relay of skeleton-extensions.
