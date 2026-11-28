// Bones Sign constants (design.md "Named constants"). Every value is a starting value and a tuning point: each one that depends on how real
// people sign in front of a real camera is UNTUNED until it is measured (needs human, tasks.md 11.5). Skeleton values are read through the public
// entry, never copied. Each constant has a rationale comment directly above it.
import { DEFAULT_POSE_TOLERANCE, DTW_MATCH_THRESHOLD, MAX_TAKES_PER_ITEM, UNCERTAIN_MARGIN } from '../../skeleton/index';

/** Fewest takes a sign needs before it can be judged. Three takes already show that people differ, and fewer would let one signer's style decide (Req 2.2, 5.3). */
export const MIN_TAKES = 3;
/** Most takes a sign may list: the Skeleton's limit for one item, so the manifest and the App agree (Req 5.3). */
export const MAX_TAKES = MAX_TAKES_PER_ITEM;

/** Forehead anchor, in shoulder widths above the nose (the body frame's unit is the shoulder width, about 38 cm). Nose to forehead is about 7 to 8 cm, so about 0.2 units. UNTUNED. */
export const FOREHEAD_ABOVE_NOSE = 0.2;
/** Chin anchor, in shoulder widths below the middle of the mouth. Mouth to chin is about 4 to 5 cm, so about 0.12 units. UNTUNED. */
export const CHIN_BELOW_MOUTH = 0.12;
/** Chest anchor, in shoulder widths below the shoulder midpoint (the origin of the body frame). The middle of the chest is about 17 cm below the shoulder line, so about 0.45 units. UNTUNED. */
export const CHEST_BELOW_SHOULDERS = 0.45;
/** Radius of a location zone, in shoulder widths: about 8 cm. The nearest two anchors (forehead and chin) are about 0.42 units apart, so two zones never overlap. UNTUNED. */
export const LOCATION_ZONE_TOLERANCE = 0.2;
/** Share of the visible frames that must lie in the expected zone. A sign dwells at its place for only part of the window, because the hand travels there and away; a third is more than a jitter fluke and less than a whole attempt. UNTUNED. */
export const LOCATION_MIN_FRACTION = 0.3;

/** A wrist counts as raised to sign when it is this far above the middle of the hips, in shoulder widths. A hand resting at the side or in a lap is below that; 0.2 is about 8 cm of clearance. UNTUNED. */
export const HAND_PLAY_ABOVE_HIPS = 0.2;
/** Share of the frames in which a wrist was seen that it must be raised for the hand to count as used. The same reasoning as LOCATION_MIN_FRACTION: a third of the window. UNTUNED. */
export const HAND_PLAY_MIN_FRACTION = 0.3;

/** Largest accepted difference in any component of the finger descriptor. The Skeleton's body tolerance, about four times landmark jitter; the descriptor is a set of ratios of about 0.3 to 2, so 0.3 is a clear change in one finger. UNTUNED. */
export const HANDSHAPE_TOLERANCE = DEFAULT_POSE_TOLERANCE;
/** Largest accepted mean distance of the chosen face landmarks, in shoulder widths. Face parts move only a few hundredths of a shoulder width (a mouth opening is about 0.03 to 0.06), so the body tolerance is far too coarse. UNTUNED. */
export const FACE_TOLERANCE = 0.04;
/** Width of the `uncertain` band above FACE_TOLERANCE. Half of the tolerance; the Skeleton's UNCERTAIN_MARGIN (0.1) would hide every face mistake. UNTUNED. */
export const FACE_MARGIN = 0.02;

/** A cross-sign distance at or below this is something the Checker would accept as the other sign, so the pair is confusable. Equal to the Skeleton's DTW match threshold (Req 14.2). UNTUNED. */
export const CONFUSION_MAX_DISTANCE = DTW_MATCH_THRESHOLD;
/** A pair at or below this (the match threshold plus the `uncertain` margin) is "close": not yet confusable, but inside the band the Checker calls too near to decide. Reported as a warning. UNTUNED. */
export const CONFUSION_CLOSE_DISTANCE = DTW_MATCH_THRESHOLD + UNCERTAIN_MARGIN;

/** Demonstration speed at the `slow-motion` support level. Half speed is easy to follow, and it is above the Skeleton's slowest playback speed (0.25). */
export const SLOW_MOTION_SPEED = 0.5;
/** Most words an answer to "What did I say?" may have. "I think it was thank you" is 6 words; longer text is more likely chatter than an answer and is `uncertain`. */
export const MAX_ANSWER_WORDS = 6;
/** Most signs the recap names in each list. Six short glosses keep the text well under the recap length limit, so the disclaimer is never cut. */
export const MAX_RECAP_ITEMS = 6;

/** MediaPipe pose landmark index of the nose (checked against the Pose Landmarker model table). Fixed by the model, like the Skeleton's shoulder indices. */
export const POSE_NOSE = 0;
/** MediaPipe pose landmark index of the left corner of the mouth. Fixed by the model. */
export const POSE_MOUTH_LEFT = 9;
/** MediaPipe pose landmark index of the right corner of the mouth. Fixed by the model. */
export const POSE_MOUTH_RIGHT = 10;
/** MediaPipe pose landmark index of the left hip. Fixed by the model. */
export const POSE_LEFT_HIP = 23;
/** MediaPipe pose landmark index of the right hip. Fixed by the model. */
export const POSE_RIGHT_HIP = 24;
/** MediaPipe hand landmark indices of the five fingertips: thumb, index, middle, ring, pinky. Fixed by the hand model, like HAND_WRIST. */
export const HAND_TIPS: readonly [number, number, number, number, number] = [4, 8, 12, 16, 20];
/** The left and right landmarks of the MediaPipe pose model, as index pairs (eyes, ears, mouth, shoulders, elbows, wrists, pinkies, index fingers, thumbs, hips, knees, ankles, heels, feet). Mirroring swaps each pair. The nose (0) is on the middle line and has no partner. Fixed by the model (checked against the Pose Landmarker table). */
export const POSE_MIRROR_PAIRS: readonly (readonly [number, number])[] = [
  [1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32],
];
/** Number of landmarks the hand model gives for one hand (the wrist, then four joints for each of five fingers). Fixed by the model; a handshape part lists them all. */
export const HAND_LANDMARKS = 21;
/** Longest text of a hint, in characters. A sentence of about 12 words is easy to read at a glance and to hear once; the coach bubble stays short on a 320 px screen. */
export const MAX_HINT_CHARS = 100;
/** The text of the badge on every sign that no signer has reviewed yet (Req 3.3). One string in one place, so the manifest, the release check and the tests agree. */
export const NOT_REVIEWED_TEXT = 'Not yet reviewed by a signer';
/** The id of the Level that asks "What did I say?" (Req 11). The release check ties its `unavailable` text to whether any sign it asks about has been reviewed. */
export const CONVERSATION_LEVEL = 'conversation';
/** The sentence that says what Bones Sign is and is not (Req 13.1). It is the last line of every recap and appears word for word on the card and the lesson screen. */
export const PRACTICE_COMPANION_TEXT = 'Bones Sign is a practice companion, not a replacement for Deaf teachers.';
/** Longest sign name the recap prints, in characters. A gloss is a word or two; 24 leaves room for "thank you question" and still lets six names and their notes fit in the recap's 400 characters. */
export const RECAP_LABEL_CHARS = 24;
