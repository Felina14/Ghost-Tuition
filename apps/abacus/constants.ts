// Phantom Abacus constants (design.md "Named constants"). The board geometry (the beam height and the counter height) is the Skeleton's:
// BOARD_BEAM_Y and BOARD_COUNTER_H, so the drawing and the touch hit test have one source. Every value is a starting value and a tuning point:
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
/** Raw y where the Air_Zones start, the same value as `zones.from` in lesson.json (a test checks they agree). The bands begin below the learner's face and a little above the beam, so the upper bead still has room. A start value to tune with a real learner (camera-mirror-fix). */
export const AIR_ZONE_FROM = 0.35;
/** Raw y where the Air_Zones end, the same value as `zones.to` in lesson.json. A hand below this is out of the zones: no rod, no event, never a mistake. */
export const AIR_ZONE_TO = 0.95;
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
/** Rods the solver works on. Fixed by the board (ones, tens, hundreds) and by the scope 0 to 999. */
export const SOLVER_RODS = 3;
/** Longest Sum_Text, in code units, that the parser reads. The longest valid text, "999 minus 999 = ?", is 17 characters. 40 allows generous white space and a trailing "?" or ".", and cuts off pasted paragraphs before any pattern runs. */
export const MAX_SUM_TEXT_CHARS = 40;
/** Upper bound on the Moves of one sum: at most 3 Digit_Steps, each touching at most 3 rods (itself plus a cascade of carries), each rod needing at most 2 Moves (upper and lower). 3 x 3 x 2 = 18. The exhaustive test asserts it and records the real maximum. */
export const MAX_SOLVER_MOVES = 18;
/** Most board states kept in the Attempt_Trail. Repeating a three-digit sum commits about 10 to 30 states; 200 leaves room for fumbling and retries and bounds memory. The oldest are dropped, which only affects the choice between the two correct notes. */
export const MAX_TRAIL_LENGTH = 200;
/** Prefix of the id of a free-practice item, so it can never be mistaken for a lesson item id. */
export const ASK_ITEM_ID_PREFIX = 'ask-';
/** The `target.tags` value that tells the demonstration and the rules that an item is an asked sum. */
export const ASK_TAG = 'ask';
/** The four method labels of the brief, as the exact strings used in captions and in the method note. */
export const METHOD_NAMES: readonly ['direct', 'five-complement', 'ten-complement', 'combined'] = ['direct', 'five-complement', 'ten-complement', 'combined'];
