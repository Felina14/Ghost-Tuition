// Phantom Abacus constants (design.md "Named constants"). Every value is a starting value and a tuning point:
// the air-detection ones must be checked on a real camera. Each has a rationale comment directly above it.
import { MIN_STROKE_EXTENT } from '../../skeleton/index';

/** Hand-normalised units (wrist-relative, scale-invariant, about one palm length). A resting fingertip jitters by about 0.01 to 0.03 here. 0.08 is about 3 times that, so a gesture opens only when a finger really moves. */
export const GESTURE_START_MOVE = 0.08;
/** Peak fingertip displacement a finger needs to count as the moving finger. A deliberate bead push or pull flexes a finger by about 0.3 to 0.6 palm lengths. 0.25 is about the low end of that range and well above jitter. */
export const FINGER_MOVE_MIN = 0.25;
/** The winning finger must beat the next one by this much. A thumb push moves the other fingers a little through the hand, usually under half of the thumb's travel, so 0.12 (about half of FINGER_MOVE_MIN) separates them. Closer than this is ambiguous (uncertain). */
export const FINGER_DOMINANCE_MARGIN = 0.12;
/** Per-frame fingertip movement in the normalised frame below which a finger counts as still. Same size as resting jitter. */
export const REST_STEP_EPS = 0.02;
/** Time with every finger at rest before a gesture ends. About 3 frames at 20 fps, so one slow frame does not end it, but a bead move does not feel laggy. */
export const GESTURE_SETTLE_MS = 150;
/** A bead move takes under a second even for a child. After 1.5 s of input time without a clear finger the gesture is dropped as ambiguous. */
export const GESTURE_TIMEOUT_MS = 1500;
/** Fingertip travel below which no direction is claimed (Raw_Frame y in image-height units for air, board-width units for touch). About 4% of the image or board: above hand tremor (0.005 to 0.01) and about half a bead pitch. */
export const DIRECTION_MIN_TRAVEL = 0.04;
/** Raw y travel that stands for one lower bead. A 4-bead push then spans 0.24 of the image height, which fits an arm's comfortable reach at about 50 cm from a laptop camera. */
export const BEAD_PITCH_AIR = 0.06;
/** Raw y of the beam in the camera image, the vertical middle, so no calibration is needed. Smaller y (higher up) is the upper region. The zone guide draws this line. */
export const BEAM_Y_AIR = 0.5;
/** Beam height on the board (board is square, in width units). The upper deck gets 0.3 of the height and the four lower beads get 0.4 plus slack, like a real soroban. */
export const BEAM_Y = 0.3;
/** One tenth of the board height: four beads plus gaps fill the lower deck, and a finger-sized touch target remains (about 36 px on a 360 px board, over the 24 px minimum). */
export const BEAD_H = 0.1;
/** A stroke shorter than the Skeleton's "not a shape" extent is a tap. Reusing the Skeleton constant keeps tap and stroke consistent. */
export const TAP_MAX_EXTENT = MIN_STROKE_EXTENT;
/** A deliberate "I am done" hold. Longer than the pauses between moves while thinking (about 0.5 to 1 s), shorter than losing interest. It counts only after at least one move in the attempt. */
export const ATTEMPT_HOLD_MS = 1500;
/** Raw x or y movement per frame below which the hand counts as held still. Equal to the top of hand tremor (0.01). */
export const HOLD_STILL_EPS = 0.01;
/** Largest number the soroban can show: three rods, 999. */
export const MAX_ANSWER = 999;
/** "nine hundred and ninety nine" is 5 to 6 tokens. The cap stops a long phrase from being parsed as an answer. */
export const MAX_ANSWER_WORDS = 6;
/** MediaPipe hand model landmark index of the thumb tip. Fixed by the model, like HAND_WRIST. */
export const TIP_THUMB = 4;
/** MediaPipe hand model landmark index of the index fingertip. Fixed by the model, like HAND_WRIST. */
export const TIP_INDEX = 8;
/** MediaPipe hand model landmark indices of the middle, ring and pinky tips, grouped as one "other" candidate because the technique only separates thumb and index. Fixed by the model. */
export const TIP_OTHERS: readonly [number, number, number] = [12, 16, 20];
/** Most labels the recap names in each list before it says "and more". Six short Problems read well in one sentence and keep the text far below MAX_RECAP_CHARS for ordinary labels. */
export const RECAP_LISTED_LABELS = 6;
/** Longest label, in characters, the recap prints before cutting it with an ellipsis. Item labels here are short ("12 + 13"); the cut only guards the length limit against a strange manifest. */
export const RECAP_LABEL_CHARS = 40;
