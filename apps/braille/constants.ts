// Air Braille constants (design.md "Named constants"). Every value is a starting value and a tuning point: the tap values are first guesses from
// hand proportions and must be tuned on real hands and cameras (needs human). Depth and reach are in the Skeleton's hand-normalised unit
// (wrist to middle-finger knuckle distance is 1), so they do not change with translation or uniform scale. The recap length limit is the
// Skeleton's `MAX_RECAP_CHARS`, which this App reads and does not redefine. Each constant has a rationale comment directly above it.

/** Typical straight-finger distance from the knuckle (MCP) to the fingertip, per finger, in palm units: index about 6.5 to 7.5 cm, middle 7.5 to 8.5 cm, ring 7 to 8 cm against a palm of about 9 to 10 cm. Turns a measured reach into a tap depth. A first estimate from hand proportions, not measured on this camera. */
export const FINGER_REST_REACH = { index: 0.75, middle: 0.85, ring: 0.8 } as const;
/** A finger is down when its reach has fallen to 75 percent of rest. A tap is a knuckle bend of roughly 45 degrees or more, which shortens the 2D reach by about that much. It is well above the 0.05 to 0.08 landmark jitter, so noise alone does not tap. */
export const TAP_DOWN_DEPTH = 0.25;
/** A finger is up when its reach is back above 88 percent of rest. It is smaller than TAP_DOWN_DEPTH by 0.13 (about twice the jitter), so a hovering finger does not flicker between up and down. */
export const TAP_UP_DEPTH = 0.12;
/** A change of finger state needs at least two agreeing frames spanning this long. At 20 to 30 frames per second that is two to three frames: enough to ignore one noisy frame, short enough to catch a quick tap. */
export const TAP_DEBOUNCE_MS = 40;
/** After all air fingers are up, wait this long (by frame timestamps) before the chord completes, so a finger that lifts or lands a moment late still joins. About two frames at 20 fps. Applies to air only; a key release completes at once. */
export const CHORD_RELEASE_MS = 100;
/** A chord open longer than this is a hand resting down, not an answer, and is discarded. It is longer than a slow chord (about 2 seconds) and than a learner who pauses to think, and short enough to recover from a finger that looks stuck down. */
export const CHORD_MAX_MS = 6000;
/** A gap between two delivered frames longer than this, inside an open chord, means frames were dropped (a flagged or held hand, or a tracker stall), so the chord is marked flagged. About three frames at 20 fps. */
export const GAP_FLAG_MS = 150;
/** A hand with fewer landmarks than this is treated as not visible for that frame. The MediaPipe hand model has 21 landmarks. */
export const MIN_HAND_LANDMARKS = 21;
/** Landmark indices of the knuckle (MCP) and the fingertip for each finger used, fixed by the MediaPipe hand model like the Skeleton's HAND_WRIST: index 5 and 8, middle 9 and 12, ring 13 and 16. */
export const FINGER_JOINTS = { index: { mcp: 5, tip: 8 }, middle: { mcp: 9, tip: 12 }, ring: { mcp: 13, tip: 16 } } as const;
/** Pause between dots, in milliseconds, when Bones says the dots slowly, one by one, after repeated mistakes. About half a second lets each dot be heard on its own. Passed as a pause marker in the wording, not a timer in the App. */
export const REPEAT_SLOW_PAUSE_MS = 600;
/** Mistakes on an Item in this session after which the hint adds the slow dots line. Two is the first sign that the first hint was not enough. */
export const REPEAT_MISTAKES_FOR_SLOW = 2;
