// Named constants. Start values are tuning starting points (design.md, "Named constants")
// and are expected to change after on-camera testing. Relay constants live in server/src/limits.ts.

// Landmark indices fixed by the MediaPipe model definition.
/** Pose landmark index of the anatomical left shoulder. */
export const POSE_LEFT_SHOULDER = 11;
/** Pose landmark index of the anatomical right shoulder. */
export const POSE_RIGHT_SHOULDER = 12;
/** Hand landmark index of the wrist. */
export const HAND_WRIST = 0;
/** Hand landmark index of the middle-finger MCP joint. */
export const HAND_MIDDLE_MCP = 9;

/** Equals MediaPipe's default detection and presence cut-off, so a frame is judged only when the model itself considers the parts present. */
export const CONFIDENCE_THRESHOLD = 0.5;
/** About 6 frames at 20 fps. Rides through single or double dropped detections without pausing, yet pauses before a learner who left the frame could be judged. */
export const LOSS_DEBOUNCE_WINDOW_MS = 300;
/** Long enough to avoid flicker between pause and resume, short enough that the learner does not wait. Shorter than calibration because the learner is already in position. */
export const RESUME_HOLD_DURATION_MS = 500;
/** One second of stable detection shows parts are really visible and the learner has settled. */
export const CALIBRATION_HOLD_DURATION_MS = 1000;
/** In image-width units after aspect correction. Below 5% of the image the learner is too far away or the shoulders are collapsed, so landmark jitter would dominate the unit length and amplify noise 20x. */
export const MIN_SHOULDER_DISTANCE = 0.05;
/** A typical wrist-to-middle-MCP length at normal distance is 0.08 to 0.15 of image width. 0.02 still admits hands pointing toward the camera and rejects degenerate detections. */
export const MIN_WRIST_MCP_DISTANCE = 0.02;
/** Above the 0.5 detection default so left/right is not guessed from the label alone. Since hand-overlap-tracking it only applies when neither the pose wrists nor the previous frame can place a hand; such a hand below this score is omitted (Req 1.8). */
export const HAND_LABEL_MIN_SCORE = 0.7;
/** In normalised units (shoulder widths in body mode, wrist-to-MCP lengths in hand mode). About 4x typical landmark jitter (0.05 to 0.08), so a held pose does not flicker. Apps can set a tolerance per body part. */
export const DEFAULT_POSE_TOLERANCE = 0.3;
/** Added above a tolerance or match threshold. About 1.5 to 2x jitter: results inside it are too close to call, so they return uncertain rather than mistake (correctness.md). */
export const UNCERTAIN_MARGIN = 0.1;
/** Mean per-frame landmark distance after warping. Lower than the per-part tolerance because it averages over time and landmarks, so a single sloppy frame does not decide the result. */
export const DTW_MATCH_THRESHOLD = 0.2;
/** Band width as a fraction of the longer sequence. Wide enough for local timing differences between two people, narrow enough to keep the cost O(n*0.25n) and to forbid wildly misaligned paths. */
export const DTW_BAND_FRACTION = 0.25;
/** Minimum accepted frame-count ratio between learner and target sequences. Taken from Req 14.2, 14.8. */
export const DTW_MIN_TIME_SCALE = 0.5;
/** Maximum accepted frame-count ratio between learner and target sequences. Taken from Req 14.2, 14.8. */
export const DTW_MAX_TIME_SCALE = 2;
/** 0.4 s at 20 Hz. A sequence shorter than this is too short to compare reliably (Req 14.6). */
export const MIN_SEQUENCE_FRAMES = 8;
/** Equals the minimum tracker rate, so the Recorder can always sample at this rate without inventing frames. */
export const RECORDING_FRAME_RATE_HZ = 20;
/** Covers a typical single gesture or pose (1 to 3 s) with a margin for start-up. Items can override it. */
export const DEFAULT_ATTEMPT_WINDOW_MS = 4000;
/** Three mistakes in one session is a pattern, not a slip. */
export const WEAK_ITEM_THRESHOLD = 3;
/** Two mistakes in a row signals the current support is not enough, and acting after two (not one) avoids reacting to a single tracking fluke that slipped through. */
export const LOWER_SUPPORT_TRIGGER = 2;
/** Three correct attempts in a row show the learner no longer needs the current support. Higher than the lower trigger so help is given quickly and withdrawn cautiously. */
export const RAISE_SUPPORT_TRIGGER = 3;
/** A round of items is on the order of 20 attempts; snapshots are small, so memory cost is negligible. */
export const UNDO_DEPTH = 20;
/** About the length of one spoken sentence plus time to retry. Prevents Bones from talking over itself on rapid attempts. */
export const VOICE_EVENT_COOLDOWN_MS = 5000;
/** Longest the learner should wait for a first hint of voice before captions appear locally. A local network round trip is well below this. */
export const FALLBACK_SWITCH_TIME_MS = 2000;
/** Fixed interval (no backoff). Frequent enough to restore voice soon after an outage, rare enough not to hammer the relay. */
export const RECONNECT_INTERVAL_MS = 10000;
/** MediaPipe default, a known-good balance of recall and stability. */
export const MP_MIN_DETECTION_CONFIDENCE = 0.5;
/** MediaPipe default, a known-good balance of recall and stability. */
export const MP_MIN_TRACKING_CONFIDENCE = 0.5;
/** The models resize input internally, so extra pixels cost time without improving accuracy. */
export const CAMERA_WIDTH = 640;
/** See CAMERA_WIDTH. */
export const CAMERA_HEIGHT = 480;
/** 30 fps leaves headroom over the 20 fps requirement. */
export const CAMERA_FPS = 30;
/** Matches the measurement window in Req 1.3. */
export const FPS_WINDOW_MS = 5000;
/** Slightly above 20 so the degrade ladder steps down before the requirement is broken. */
export const FPS_DEGRADE_THRESHOLD = 22;
/** Avoids stepping down on a transient spike (for example during model loading). */
export const FPS_DEGRADE_HOLD_MS = 2000;
/** Fine enough against a 300 ms debounce window (at most 33% error), cheap at 10 Hz. */
export const GATE_WATCHDOG_MS = 100;
/** Slowest playback speed. Taken from Req 10.2. */
export const PLAYBACK_SPEED_MIN = 0.25;
/** Fastest playback speed. Taken from Req 10.2. */
export const PLAYBACK_SPEED_MAX = 2;
/** Long enough to notice, short enough not to linger; a fade, never a flash. */
export const SUCCESS_GLOW_MS = 800;
/** Small shadowBlur radius to hold the render rate (theme.md). */
export const GLOW_BLUR_PX = 8;
/** Strength of the steady success glow under Reduced_Motion (theme.md: "a steady glow plus a check icon, not a pulse"). 0.6 is clearly visible against the dark panel yet below the 1.0 peak of the fade, so it reads as calm, and it never changes over time. */
export const STEADY_GLOW_ALPHA = 0.6;
/** The longest `audience` line ("who it is for") a manifest may give, counted after trimming. A card shows it in one or two lines next to an icon at 320px width; 80 characters fits two lines of a phone card without cutting words. */
export const MAX_AUDIENCE_CHARS = 80;
/** Caps canvas fill cost on high-density displays. */
export const RENDER_MAX_DPR = 1.5;
/** First rung of the frame-rate ladder: 480x360 has about 40% fewer pixels than 640x480, which cuts detection time without changing the models. */
export const DEGRADED_CAMERA_WIDTH = 480;
/** See DEGRADED_CAMERA_WIDTH. */
export const DEGRADED_CAMERA_HEIGHT = 360;
/** Last rung of the ladder: the face landmarker runs on every second frame and its last result is carried forward. */
export const DEGRADED_FACE_FRAME_STRIDE = 2;
/** The sustained frame rate Req 1.3 asks for, used by the benchmark verdict. */
export const TARGET_MIN_FPS = 20;
/** Length of the manual `?bench=1` run (design.md, "Measurement"): long enough to contain many 5-second windows. */
export const BENCH_DURATION_MS = 60000;
/** Pinned @mediapipe/tasks-vision version for the wasm files. A test checks it equals the installed package version. */
export const MEDIAPIPE_VERSION = '1.2.3';
/** Keep-alive interval for the relay socket. Well under the usual 60 s idle timeout of load balancers and App Runner, so an idle lesson keeps its connection. */
export const PING_INTERVAL_MS = 20000;
/** Microphone audio is sent as 16 kHz mono 16-bit PCM, the input format the relay protocol fixes (design.md, "Message schema"). */
export const MIC_SAMPLE_RATE = 16000;
/** Length of one microphone chunk: short enough for low latency, long enough that message overhead stays small (about 4.3 KB of base64). */
export const MIC_CHUNK_MS = 100;
/** The relay's speech output is 24 kHz mono 16-bit PCM (design.md, "Message schema"). */
export const SPEECH_SAMPLE_RATE = 24000;

// Ordered steps of one Item attempt (G1).

/** Most steps an Item may list. A word of about ten written parts plus one spoken step; a longer list would not fit a child's attention for one attempt. */
export const MAX_ITEM_STEPS = 12;
/** Most strokes in one guide. A written part has 1 to 4 strokes; 8 leaves room for an author without allowing a drawing. */
export const GUIDE_MAX_STROKES = 8;
/** Most points in one guide stroke. A curve reads well with 6 to 12 points; 64 is generous and keeps the manifest small. */
export const GUIDE_MAX_POINTS = 64;
/** Most alternative stroke lists for one step. A part rarely has more than one other common form. */
export const GUIDE_MAX_ALTERNATIVES = 3;
/** Longest `stepNoun`, in characters. A single short word such as "Letter" or "Move". */
export const STEP_NOUN_MAX_CHARS = 20;

// Stroke guide (the guide and demonstration of an Item step, G2).

/** The longer side of the guide fills this fraction of the shorter side of the canvas. A letter that fills 80% leaves a margin all round, so a child's wobble past the line still lands on the canvas. */
export const GUIDE_FILL = 0.8;
/** Milliseconds of the demonstration per unit of stroke length (the Glyph's longer side is 1). 1500 ms for a full-height stroke is slow enough for a 4 to 8 year old to follow with a finger, and still under two seconds. */
export const GUIDE_DEMO_MS_PER_UNIT = 1500;
/** The shortest a demonstrated stroke takes. A tiny tick would otherwise flash past; 600 ms is well over the 333 ms of three changes a second. */
export const GUIDE_DEMO_MIN_STROKE_MS = 600;
/** The longest a demonstrated stroke takes. A long curve at the pace above would drag; 2500 ms keeps a child's attention. */
export const GUIDE_DEMO_MAX_STROKE_MS = 2500;
/** The pause between two demonstrated strokes, so the learner sees where one ends and the next begins. */
export const GUIDE_DEMO_GAP_MS = 500;
/** A guide stroke shorter than this (in guide units, the longer side being 1) is a dot: its caption says "make a small dot" and it has no arrow. About the size of a fingertip mark on a letter. */
export const GUIDE_DOT_LENGTH = 0.06;


// Beat under the recap (G3).

/** The slowest beat a recap may ask for, in beats per minute. 40 is a slow lullaby pulse, one beat every 1.5 seconds; below it the beat stops feeling like a rhythm. */
export const BEAT_MIN_BPM = 40;
/** The fastest beat a recap may ask for. At 160 beats per minute the visual marker changes 2.7 times a second, which stays under the limit of three changes a second, and a child can still chant along. */
export const BEAT_MAX_BPM = 160;
/** Markers in the visual beat row, and beats in a bar. Four is the usual count of a chant and fits a phone screen. */
export const BEAT_MARKERS = 4;
/** The beat fades in over this many milliseconds, so it never starts suddenly at full volume. Two seconds is clearly gradual and still short enough that the learner hears the beat before the chant is over. */
export const BEAT_FADE_IN_MS = 2000;
/** The most any beat tone is amplified, on a scale where 1 is full scale. 0.2 keeps the beat well under the voice (the coach's voice is played at full scale), so the words stay clear. */
export const BEAT_MAX_GAIN = 0.2;
/** How strong the off-beat tick is next to the low pulse, as a fraction. The tick is lighter (0.4), so the pulse carries the beat and the tick only fills it. */
export const BEAT_TICK_GAIN_FRAC = 0.4;
/** Pitch of the low pulse, in hertz: a soft drum-like thump that sits below the human voice. */
export const BEAT_PULSE_HZ = 110;
/** Pitch of the light off-beat tick, in hertz: high and short, like a rim click. */
export const BEAT_TICK_HZ = 880;
/** Length of the low pulse, in milliseconds. Long enough to be felt as a thump, short enough to end before the off-beat. */
export const BEAT_PULSE_MS = 140;
/** Length of the off-beat tick, in milliseconds: a click, not a note. */
export const BEAT_TICK_MS = 50;
/** The longest the beat plays, in milliseconds. A 400-character chant is read aloud in about 30 seconds; 45 seconds covers a slow reading and ends a beat whose reader never finishes. */
export const BEAT_MAX_MS = 45_000;
/** How long a chant with no voice is given, per character of text, in milliseconds. 70 ms a character is about 14 characters a second, a child reading aloud at an easy pace. */
export const BEAT_TEXT_MS_PER_CHAR = 70;
/** How far ahead of now the beat player schedules tones, in milliseconds. A second is far longer than a timer can be late on a busy phone, so no beat is missed, and short enough that stopping is prompt. */
export const BEAT_LOOKAHEAD_MS = 1000;
/** How often the beat player wakes to schedule tones and move the visual marker, in milliseconds. 100 ms is finer than the shortest beat (375 ms at 160 per minute), so the marker is never more than a tenth of a second late. */
export const BEAT_TICK_INTERVAL_MS = 100;

// Hands that overlap or drop out, and occlusion-aware checking (hand-overlap-tracking design.md, "New named constants").
// Start values reasoned from the MediaPipe docs and landmark geometry, not measured: tune on a real webcam (tasks 8.6 to 8.8).

/** About 5 frames at the 20 fps minimum, long enough for the tracker to re-acquire after palm detection re-runs (one to three frames at 20 to 30 fps) and for a short occlusion. Short enough that a stale hand is never shown or judged for long. It adds to LOSS_DEBOUNCE_WINDOW_MS, so a really lost hand pauses after about 550 ms. */
export const HAND_HOLD_MS = 250;
/** In image-width units after aspect correction. A hand's wrist and the pose wrist are normally within 0.05; 0.15 is the upper end of a wrist-to-MCP length (0.08 to 0.15), so a hand more than a hand-length from every pose wrist is not matched by pose. */
export const HAND_POSE_WRIST_MAX_DIST = 0.15;
/** The previous-frame reference for a hand is trusted for one second only; after that the hand may be anywhere. */
export const HAND_CONTINUITY_MAX_AGE_MS = 1000;
/** In image-width units. The largest horizontal wrist move since the last live frame that still counts as the same hand within HAND_CONTINUITY_MAX_AGE_MS; a quarter of the image in one second is a fast arm swing. */
export const HAND_CONTINUITY_MAX_DX = 0.25;
/** In image-width units, about 2x wrist landmark jitter (0.01). When the best and second-best side assignments differ by less, the pair is too close to call and both hands are flagged as overlapping. */
export const HAND_ASSIGN_MARGIN = 0.02;
/** Intersection over union of the two aspect-corrected hand bounding boxes. Hands side by side in a neutral pose share a thin border (under 0.05); at a sixth of their area the fingers occlude each other and landmarks are often swapped or distorted. A start value to tune on camera. */
export const HAND_OVERLAP_IOU = 0.15;
/** Two frames at 20 fps. After the boxes separate the tracker needs a frame or two to recover clean landmarks, and just before contact the IoU is under the threshold while fingers already hide each other, so hand frames near an overlap are not clear. */
export const HAND_OVERLAP_SETTLE_MS = 100;
/** A learner has two hands. More would only add ghost detections that label resolution would have to reject. */
export const HAND_NUM_HANDS = 2;
/** MediaPipe's default (0.5) for palm detection. Lowering it admits false palms (faces, fists on a table) that then compete in label resolution, so it stays. */
export const HAND_MIN_DETECTION_CONFIDENCE = 0.5;
/** Slightly under the 0.5 default. A lower presence threshold keeps the cheap tracker alive through partial occlusion by the other hand, so palm detection re-runs less often. Not much lower, because a very low value keeps tracking a distorted hand. */
export const HAND_MIN_PRESENCE_CONFIDENCE = 0.4;
/** MediaPipe defines it as the frame-to-frame bounding-box IoU needed to keep tracking. When hands meet the boxes jump and merge, and 0.5 declares tracking failed; 0.3 tolerates faster motion and partial overlap. The distortion risk is covered by the overlap flag. */
export const HAND_MIN_TRACKING_CONFIDENCE = 0.3;
/** At the 20 Hz sampling rate this is 150 ms of visibility. It rules out a one-frame glitch deciding a result, yet a fast sign of 0.5 s still has room to show every feature. */
export const MIN_FEATURE_VISIBLE_FRAMES = 3;
/** In shoulder widths (normalised units). With hands touching, the two pose wrists are typically 0.1 to 0.3 apart because the wrist landmark sits at the wrist, not at the touching fingers. Between this value and + UNCERTAIN_MARGIN the result is uncertain, as elsewhere. A start value to tune on camera. */
export const POSE_CONTACT_DISTANCE = 0.3;
/** A sign or exercise has a handful of features (hand shapes, location, contact, movement); more than 8 unseen entries is a checker bug, not data, and would make a notice too long to read. The relay's MAX_NOT_VISIBLE_PARTS is the same number. */
export const MAX_UNSEEN_FEATURES = 8;
/** Pose landmark index of the anatomical left elbow. Fixed by the MediaPipe pose model. */
export const POSE_LEFT_ELBOW = 13;
/** Pose landmark index of the anatomical right elbow. Fixed by the MediaPipe pose model. */
export const POSE_RIGHT_ELBOW = 14;
/** Pose landmark index of the anatomical left wrist. Fixed by the MediaPipe pose model. */
export const POSE_LEFT_WRIST = 15;
/** Pose landmark index of the anatomical right wrist. Fixed by the MediaPipe pose model. */
export const POSE_RIGHT_WRIST = 16;

// Counter board (the counter-board addition, tasks.md task 15). The board is a square, in width units.

/** Height of the beam, as a fraction of the board height. The upper deck gets 0.3 of the height and the four lower counters get 0.4 plus slack, so the top deck is smaller than the bottom one, as on a counting frame. */
export const BOARD_BEAM_Y = 0.3;
/** Height of one counter, as a fraction of the board height: one tenth, so four counters plus gaps fill the lower deck and a finger-sized touch target remains (about 36 px on a 360 px board, over the 24 px minimum). */
export const BOARD_COUNTER_H = 0.1;
/** Most columns a board draws. Eight columns of at least 36 px fit a 320 px wide screen; a manifest needs at most a few, so the cap only stops a bad shape from drawing hundreds of elements. */
export const BOARD_MAX_COLUMNS = 8;
/** Longest column label, in characters. A label such as "Column 2, hundreds" is 19; 40 leaves room for another language and still fits under a column on a phone when it wraps. */
export const BOARD_LABEL_MAX_CHARS = 40;
/** How long counters take to slide when the board shows a described move. Long enough to follow with the eye (more than a third of a second), short enough not to hold the learner up; a jump under Reduced_Motion. */
export const BOARD_MOVE_MS = 600;

// Zone guide (the zone-guide addition, tasks.md task 17).

/** Most bands a manifest can declare over the camera preview. Eight bands are still 35 px wide on a 320 px screen, enough for a short label to wrap inside; a manifest needs a handful, so the cap only stops a bad shape from drawing a wall of text. */
export const ZONE_MAX_BANDS = 8;
/** Longest band or line label, in characters. "Hundreds" is 8; 24 leaves room for another language and still wraps inside a band on a phone. */
export const ZONE_LABEL_MAX_CHARS = 24;

// Prompt tokens (the prompt-token addition, tasks.md task 16).

/** Longest prompt text a token shows, in characters. A short sum such as "12 + 13" is 7; 40 fits a longer phrase on one line next to the ghost on a 320 px screen and stops a bad shape from filling the panel. */
export const PROMPT_MAX_CHARS = 40;
/** How long the ghost takes to fade up and away when its Problem is solved, in milliseconds. A single fade, not a flash: long enough for a child to see it go (nearly a second), short enough not to hold up the next Problem, and far slower than the 3 changes a second the steering allows. */
export const BANISH_MS = 900;
/** Width and height of the little ghost on a prompt token, in CSS pixels. Big enough to read its friendly face, small enough to sit beside the text on a 320 px screen. */
export const PROMPT_GHOST_PX = 56;

// Practice-test mode (the practice-test spec, design.md, "Practice-test mode").

/** Most Attempt_Records the practice log keeps. A long test session at about 10 attempts a minute for 1.5 hours is about 900 rows, and 1000 rows is under 100 KB as CSV, so memory and download size stay small. When the log is full it stops adding and says so; it never drops an earlier row. */
export const MAX_PRACTICE_RECORDS = 1000;
/** The hidden toggle that turns practice-test mode on, together with the manifest flag. A fixed, unlisted value, so a visitor never meets it by accident. It is not a secret and not security: it only hides a testing aid. */
export const PRACTICE_QUERY = 'test=1';
/** The six columns of a practice record and of its CSV header, in one place so the writer, the parser and the tests agree. */
export const PRACTICE_CSV_COLUMNS = ['itemId', 'verdict', 'mistakeCode', 'trackingLossCount', 'durationMs', 'timestamp'] as const;

// Input slots, coach skin and recap (skeleton-extensions design.md, "Named constants").
// Stroke distances are in width units: touch CSS pixels divided by the canvas CSS width, air-pen image-width units.

/** In width units. 0.4% of the width is about 1.4 px on a 360 px phone canvas and 2.6 px at 640 px. It drops the repeated points of a held finger and sub-pixel jitter while keeping curve shape. Air fingertip jitter of 0.005 to 0.01 is still sampled, which normalisation and the App's checker tolerate. */
export const MIN_STROKE_POINT_DISTANCE = 0.004;
/** Ten seconds of pointer events at about 60 per second, or twenty seconds of air-pen at 30 fps. A letter takes one to three seconds; the cap only stops a stuck pen-down from growing memory. */
export const MAX_STROKE_POINTS = 600;
/** Longer bounding-box side of a stroke attempt, in width units. 3% of the width is a tap or a hand tremor, not a letter, and about 3 to 6 times air fingertip jitter (0.005 to 0.01), so jitter alone never forms a shape. Below this the attempt is not normalisable and the Checker is not called. */
export const MIN_STROKE_EXTENT = 0.03;
/** Hand landmark index of the index fingertip. Fixed by the MediaPipe hand model, like HAND_WRIST. */
export const HAND_INDEX_TIP = 8;
/** A word or short phrase for a child (ages 4 to 8) in any of the four languages takes 1 to 4 seconds. 8 s leaves time to think after pressing, and bounds audio cost and the Transcribe session. */
export const MAX_PUSH_TO_TALK_MS = 8000;
/** Same value as the relay's TRANSCRIPTION_TIMEOUT_MS: the learner should not wait longer than this for text after letting go. */
export const TRANSCRIPT_WAIT_MS = 10000;
/** A spoken or typed answer here is a word or a short phrase. 200 code points covers a phrase in Tamil or Hindi (multi-code-point graphemes) and stays under the relay's MAX_FIELD_CHARS of 500. */
export const MAX_TRANSCRIPT_CHARS = 200;
/** A four-line rhyme or three short sentences is about 150 to 300 characters. 400 code points leaves room for Tamil and Hindi and keeps the panel readable on a phone without scrolling. The relay uses the same value. */
export const MAX_RECAP_CHARS = 400;
/** A short Bedrock Converse call returns in about 1 to 4 seconds. The Plain_Recap is already on screen, so waiting costs nothing, but swapping the text after many seconds would disturb a child who is reading, so late replies are dropped. */
export const RECAP_TIMEOUT_MS = 8000;
/** A lesson has at most a few dozen items; 20 labels per list bounds the request size (20 x 40 chars is far under the relay's MAX_MESSAGE_BYTES of 16 KB). Extra labels are dropped from the request; the Plain_Recap still lists all of them. */
export const RECAP_MAX_LABELS = 20;
/** An item label is a word or short phrase. */
export const RECAP_LABEL_MAX_CHARS = 40;
/** Nearly opaque bone-white so the sheet reads against the dark background at WCAG AA contrast, with a slight translucence that keeps the ghost look. */
export const GHOST_FILL_ALPHA = 0.9;
/** A small bob that is noticeable but never distracting or hiding landmarks. Zero under Reduced_Motion. */
export const GHOST_BOB_PX = 3;
/** One slow cycle every three seconds: calm, and far below any flashing rate. */
export const GHOST_BOB_PERIOD_MS = 3000;
/** Pen-down key for the air pen. A letter that does not clash with the letter keys an App is likely to declare (F, D, S, J, K, L, R, H). Ignored while a text field has focus. */
export const PEN_KEY = 'p';
/** Push-to-talk key for spoken answers. Does not clash with those declared-key letters or PEN_KEY. Ignored while a text field has focus. */
export const TALK_KEY = 't';

// Idle motion of the bones skin (skeleton-extensions task 12.3). The ghost's bob uses GHOST_BOB_PX and GHOST_BOB_PERIOD_MS.

/** A tiny sideways sway of Bones while he waits. Two pixels is felt more than seen, never hides a landmark, and is zero under Reduced_Motion. */
export const BONES_SWAY_PX = 2;
/** One slow sway every four seconds: calm and far below any flashing rate. */
export const BONES_SWAY_PERIOD_MS = 4000;

// Several recordings per item, and manifest notes (the several-takes additions, K1 and K5 to K9).

/** Most reference recordings (takes) one item may list. Two or three takes already show that people differ; five is enough to cover different signers and still small to record and bundle (about 1 MB each as JSON at 20 Hz for a few seconds). More would slow the closest-take search without adding variety. */
export const MAX_TAKES_PER_ITEM = 5;
/** Longest signer label on a recording, in characters. A role such as "Volunteer" or "Teacher" is under 20; 40 leaves room for another language and stops a name or a sentence from being stored in a file. */
export const SIGNER_LABEL_MAX_CHARS = 40;
/** Most lines a manifest may show as lesson notes. Two short notes (what the App is, and what it checks) are enough; four leaves a little room and stops the lesson screen from filling with text. */
export const MAX_LESSON_NOTES = 4;
/** Longest lesson note, notice or item prompt, in characters. One clear sentence is about 100 to 120 characters; 160 fits two lines on a 320 px screen and stops a bad shape from filling the panel. */
export const NOTE_MAX_CHARS = 160;
/** Most notices one item may carry. One or two short notices (for example "not yet reviewed") are enough, and each is shown with an icon and text. */
export const MAX_ITEM_NOTICES = 3;
/** Most mistake codes a recap keeps per item to practise. A lesson item is passed or set aside after a handful of attempts, so ten covers a normal session and bounds the size of the recap. */
export const RECAP_MAX_CODES_PER_ITEM = 10;

// Declared keys, the on-screen pad and the lost-hand notice (the declared-keys, pad and lost-hand additions).

/** Smallest hit area of a pad button, in CSS pixels, both ways. 64 px is well above the 44 px minimum of the theme and fits a thumb on a phone, so a learner who cannot look at the screen still lands on the right dot. */
export const PAD_MIN_HIT_PX = 64;
/** Most keys a manifest may declare for delivery to an App. The largest need is eight keys (six that are pressed together, plus two help keys); 12 leaves room without letting an App claim the whole keyboard, which would take keys from the learner's screen reader and browser. */
export const MAX_DECLARED_KEYS = 12;
/** How long a hand must stay flagged as overlapping or duplicate-labelled before the coach speaks a hint to move the hands apart, in milliseconds. One second is longer than HAND_OVERLAP_SETTLE_MS and HAND_HOLD_MS, so hands that cross for a moment are not nagged, and short enough to help a learner who is stuck. */
export const HAND_NOTICE_MS = 1000;
/** Longest line an App's `promptFor` or `noticeFor` may return, in characters. The longest line an App is expected to write is a hand-position guide of about 350 characters; 600 leaves room and still bounds what is spoken and captioned at once. A longer value is refused, not cut, so a line is never read half-way. */
export const APP_TEXT_MAX_CHARS = 600;

// First-run fixes: the demonstration steps of a lesson item.

/** Most `demo` steps one item may list. Real items need two to four steps; twelve leaves room for a long sum or a longer movement and keeps a replay under a minute at the normal step time. A longer list is an authoring mistake. */
export const MAX_DEMO_STEPS = 12;
/** How long a generated demonstration step stays on screen at normal speed, in milliseconds. A child reads a short line of 6 to 10 words in about 2 s, and the step list is short (2 to 4 steps for the real items). The support level's demonstration speed divides it (0.5 gives 4 s). A start value to check with a child and an older adult. */
export const DEMO_STEP_MS = 2000;
/** Slowest speed of a generated demonstration. The same range as the recording Player, so the same speed control works for both. */
export const DEMO_SPEED_MIN = PLAYBACK_SPEED_MIN;
/** Fastest speed of a generated demonstration (see `DEMO_SPEED_MIN`). */
export const DEMO_SPEED_MAX = PLAYBACK_SPEED_MAX;
/** How fast the ghost draws a stroke in a generated demonstration, in units of the guide box (its longer side is 1) per second. A letter of one or two strokes then takes about 2 to 3 s, in step with `DEMO_STEP_MS`, and a child can follow the pen. A start value to check on a screen. The name keeps "PX" from the tasks file; the unit is the guide box, not pixels. */
export const DEMO_STROKE_PX_PER_S = 0.6;
/** How much larger the instruction bubble in the demonstration panel is than body text. 1.25 times the 16 px body minimum is 20 px: clearly a prominent line, still wrapping at 320 px. The token `--bones-font-size-bubble` in tokens.css is this value in rem. */
export const BUBBLE_FONT_SCALE = 1.25;

// First-run fixes: the tracking-loss banner.

/** Largest share of the "You" panel the tracking-loss banner may take, as a ratio of its height. "About one fifth" (bugfix 2.10): the banner has one line of title and one of reason, so it normally takes less, and the cap keeps it from covering the learner's head and hands if a long line wraps on a narrow phone. A start value to check on a real screen. */
export const PAUSE_BANNER_MAX_HEIGHT_RATIO = 0.2;

// First-run fixes: compact home cards with one disclaimer.

/** Longest `audience` line, in characters, that fits one line on a home card at the four-across width (about 280 px of body text at 15 px). A test over the real manifests checks it; the parser keeps `MAX_AUDIENCE_CHARS` (80), so other apps are not newly refused. CSS truncates a longer line to one line as a safety net. A start value to check on a screen. */
export const CARD_AUDIENCE_MAX_CHARS = 40;
/** Longest `description`, in characters, that fits the two lines a home card allows (about 55 characters a line at 16 px on a 280 px card). A test over the real manifests checks it. A start value to check on a screen. */
export const CARD_DESCRIPTION_MAX_CHARS = 110;
/** Most lines of the description a home card shows; CSS clamps it. Two lines keep the cards about half as tall as before and are enough for one sentence. */
export const CARD_DESCRIPTION_MAX_LINES = 2;
/** Most `lessonNotes` a home card shows: one, the practice-companion line. The other notes (what the App checks, which keys to press) stay on the lesson screen, where they help while practising. */
export const CARD_NOTES_MAX = 1;

// Immersive UI (.kiro/specs/immersive-ui, design.md "Named constants"). Starting values to tune on real devices.

// Routing.

/** Every document title starts with this, so a learner and a screen reader always know which product they are in (Req 1.8). */
export const ROUTE_TITLE_PREFIX = 'Ghost Tuition';
/** The one polite line the Hub shows when the hash names no known route (Req 1.6). Friendly and blame-free: the learner did nothing wrong. */
export const UNKNOWN_ROUTE_MESSAGE = 'That door is locked. Pick another one.';
/** Reserved route id of Author Mode. An App may not use it. */
export const AUTHOR_ROUTE_ID = 'author';
/** Reserved route id of the styleguide. An App may not use it. */
export const STYLEGUIDE_ROUTE_ID = 'styleguide';
/** What a manifest `route` may look like: lower case letters, digits and hyphens, starting with a letter. 24 characters is long enough for any app name and short enough for a tidy URL. */
export const ROUTE_ID_PATTERN = /^[a-z][a-z0-9-]{0,23}$/;
/** Longest `infoSheet` text, in characters. About 600 characters is four or five short sentences: enough for the limits, the variant and the disclaimer, short enough to read in a dialog on a phone without scrolling much. */
export const MAX_INFO_CHARS = 600;

// Ambient motion.

/** Ghosts on the Hub. Req 4.1 allows 2 to 4; the Hub is a scene, so it gets the middle value. */
export const AMBIENT_HUB_GHOSTS = 3;
/** Ghosts on the lesson stage. The stage has little free space, so it gets the lowest allowed count to stay calm. */
export const AMBIENT_STAGE_GHOSTS = 2;
/** Hard cap on ambient sprites at once: 4 ghosts, 1 bat and 1 spare. A small budget keeps the camera loop at its target rate. */
export const AMBIENT_MAX_SPRITES = 6;
/** Ghost drift speed in px per second. Slow enough to read as floating and never feel sudden: a 1280 px stage takes about 70 s to cross. */
export const AMBIENT_GHOST_SPEED_PX_S = 18;
/** Bat speed in px per second. A flit is quick, but a crossing still takes several seconds, so it is never a jump scare. */
export const AMBIENT_BAT_SPEED_PX_S = 140;
/** Hard cap on any sprite speed in px per second. A test asserts no sprite exceeds it (child-friendly, Req 4.6). */
export const AMBIENT_MAX_SPEED_PX_S = 160;
/** Shortest time between two bats, in ms. 20 s makes a bat a small treat and not a pattern (Req 4.2). */
export const AMBIENT_BAT_MIN_GAP_MS = 20_000;
/** Most bats on screen at once (Req 4.2). */
export const AMBIENT_BAT_MAX_CONCURRENT = 1;
/** Ghost bob period in ms. Over 3 s, as theme.md requires for character motion; a slow sine looks calm. */
export const AMBIENT_BOB_PERIOD_MS = 4000;
/** Candle and pumpkin glow period in ms: 0.31 Hz, far below the 3 flashes per second limit (Req 7.7). */
export const AMBIENT_GLOW_PERIOD_MS = 3200;
/** Fog drift period in ms. One slow crossing a minute, a CSS transform only. */
export const AMBIENT_FOG_PERIOD_MS = 60_000;
/** Smallest ambient sprite side in px. Small and cute, and it bounds the keep-out maths (a sprite is a square of this size or more). */
export const AMBIENT_SPRITE_MIN_PX = 40;
/** Largest ambient sprite side in px (see `AMBIENT_SPRITE_MIN_PX`). */
export const AMBIENT_SPRITE_MAX_PX = 56;
/** Margin in px added around every keep-out rectangle before a sprite is clamped, so a ghost's glow and bob never touch the work. About one third of a sprite. */
export const AMBIENT_KEEP_OUT_MARGIN_PX = 16;
/** Shortest time between two ambient updates, in ms. 33 ms is about 30 updates a second, which is smooth for slow decoration and leaves the rest of the frame to the camera loop. */
export const AMBIENT_FRAME_MS = 33;
/** Width in px of the free band along each stage side where sprites may drift when the work fills the middle. About two sprites wide. */
export const AMBIENT_EDGE_BAND_PX = 96;

// FPS governor (ambient decoration only; the camera-resolution degrade logic keeps FPS_DEGRADE_*).

/** Target camera-loop rate in frames per second (tech.md: at least 20). Ambient motion turns itself off when the loop stays below it. */
export const AMBIENT_FPS_TARGET = 20;
/** A gap between frames longer than this is "slow": one frame at the target rate is 1000 / 20 = 50 ms. */
export const GOVERNOR_SLOW_GAP_MS = 1000 / AMBIENT_FPS_TARGET;
/** A gap longer than this is a pause (hidden tab, model load, camera restart), not slowness. It resets both streaks and counts as neither. */
export const GOVERNOR_IGNORE_GAP_MS = 1000;
/** Consecutive slow frames that turn ambient motion off: about 1.5 s at 20 fps. One hitch, such as a garbage collection, must not flip the state. */
export const GOVERNOR_OFF_STREAK = 30;
/** Consecutive fast frames that turn ambient motion back on: about 5 s at 30 fps. Longer than the off streak on purpose, so the state does not flicker (hysteresis). */
export const GOVERNOR_ON_STREAK = 150;
/** The governor makes no decision until this much time has passed since the first frame, so model loading never switches motion. The same 5 s window the camera FPS meter uses. */
export const GOVERNOR_START_GRACE_MS = FPS_WINDOW_MS;

// Lesson stage layout.

/** Stage width in px from which the teacher stands beside the work (Req 5.2). Below it the teacher shrinks into a corner. 900 is the breakpoint in theme.md. */
export const STAGE_WIDE_MIN_PX = 900;
/** Widest the stage grows, in px (theme.md: about 1280). */
export const STAGE_MAX_WIDTH_PX = 1280;
/** Share of the stage width taken by the teacher column at wide widths. About a fifth leaves the work the rest. */
export const TEACHER_WIDE_FRACTION = 0.22;
/** Side in px of the teacher in the stage corner below `STAGE_WIDE_MIN_PX`. Small enough never to cover the work at 320 px wide. */
export const TEACHER_NARROW_SIZE_PX = 88;
/** Smallest font size of the coach bubble, in px (Req 5.8). */
export const BUBBLE_MIN_FONT_PX = 20;

// Lean screen (lean-ui spec).

/** Height in px of the top bar on a lean screen. 44 px hit area (accessibility.md) plus 6 px above and below. */
export const LEAN_BAR_PX = 56;
/** Height in px of the bottom row that holds the one primary action. The primary button is 56 px tall (theme.md) plus 8 px above and below; it is also the tallest the phone corner camera can be. */
export const LEAN_ACTION_ROW_PX = 72;
/** Gap in px between lean screen slots. Equals the `--bones-space-3` token (16 px); a test keeps the two in step. */
export const LEAN_PAD_PX = 16;
/** Phone: height in px of the row that holds Bones and his bubble. A 20 px bubble font gives about four lines (about 100 px) plus padding. */
export const LEAN_TEACHER_ROW_PX = 136;
/** Smallest side in px of the work area at 320x480, the smallest viewport the layout tests cover. A board or runner smaller than this is not usable. */
export const LEAN_WORK_MIN_PX = 160;
/** Smallest bubble height in px on a wide screen at the two canonical viewports: three lines of 20 px text. */
export const LEAN_BUBBLE_MIN_PX = 96;
/** Largest share of the viewport width and of its height the corner camera may take. One quarter keeps the preview small enough that the work stays the centre (Req 4.2). */
export const LEAN_CAMERA_MAX_FRACTION = 0.25;
/** Width over height of the corner camera window. 4:3 is the picture most webcams give; CSS `object-fit: cover` crops the rest. */
export const LEAN_CAMERA_ASPECT = 4 / 3;
/** Wide screens: the camera takes at most this share of the teacher column height, so the bubble keeps room. */
export const LEAN_WIDE_CAMERA_COLUMN_FRACTION = 0.3;
/** Wide screens: Bones takes at most this share of the column height left after the camera, so the bubble gets the rest. */
export const LEAN_WIDE_TEACHER_FRACTION = 0.4;
/** Largest Bones square in px on a wide screen. A bigger Bones adds nothing and costs bubble space. */
export const LEAN_TEACHER_MAX_PX = 160;
/** Phone: side in px of Bones. Reuses the existing corner size, which is known not to cover the work at 320 px wide. */
export const LEAN_PHONE_TEACHER_PX = TEACHER_NARROW_SIZE_PX;
/** Vertical bob amplitude in px of a drifting ghost. The keep-out check adds it to the sprite rectangle, so the drawn ghost is always inside what was checked. */
export const AMBIENT_BOB_PX = 6;
/** Most ghosts on one lean screen (Req 5.8). Lower than `AMBIENT_MAX_SPRITES`, which also budgets a bat that the lean screens do not use. */
export const AMBIENT_GHOST_MAX = 4;
/** Ghost side in px. The smallest allowed sprite, so a ghost plus its bob (52 px) fits the 56 px top bar strip. */
export const AMBIENT_GHOST_SIZE_PX = AMBIENT_SPRITE_MIN_PX;
/** `localStorage` key of the Motion on/off choice, `on` or `off`. One non-sensitive preference. */
export const LEAN_MOTION_STORAGE_KEY = 'bones.motion';
// Counter board drawing (lean-ui): how big the counters are drawn and how far they keep from the beam.

/** Share of a counter slot's width that the drawn counter fills. 70% leaves a visible gap between neighbouring columns. */
export const BOARD_COUNTER_WIDTH_SHARE = 0.7;
/** Share of a counter slot's height that the drawn counter fills. 90% leaves a small gap between counters in one column. */
export const BOARD_COUNTER_HEIGHT_SHARE = 0.9;
/** Clear space, as a fraction of the board height, between the beam and the nearest drawn counter above it and below it. One third of a counter slot (0.033, about 12 px on a 360 px board): enough that the beam reads as a line between two sections at the smallest board size, small enough that the lower deck still holds four counters. A test checks it in all 1000 states of a three-column board. */
export const BOARD_BEAM_GAP = BOARD_COUNTER_H / 3;
/** Share of the bubble slot, from its bottom, that holds the result feedback ("Correct!") and the ask control. The lower half: the prompt keeps the upper half (three lines of 20 px text at the smallest wide bubble), and the control keeps at least a 44 px hit area. */
export const LEAN_FEEDBACK_FRACTION = 0.5;
/** Height in px of the ask control at the bottom of the feedback area: the 44 px minimum hit area (accessibility.md). */
export const LEAN_ASK_PX = 44;

// Reward and feedback.

/** Longest a Reward animation runs, in ms (Req 7.1). Two seconds is a celebration, not an interruption. */
export const REWARD_MAX_MS = 2000;
/** Ghosts in the Reward swirl. A small group; they are temporary and outside the ambient budget. */
export const REWARD_GHOSTS = 3;
/** Gap in px between the Work_Area and the ring the Reward ghosts orbit on, so they stay outside the work. */
export const REWARD_RING_GAP_PX = 12;
/** Frequencies in Hz of the two Reward chime notes: E5 then A5, a soft rising "ding-ding". */
export const REWARD_CHIME_HZ: readonly [number, number] = [659, 880];
/** Chime gain, 0 to 1. Quiet, so it never startles a child. */
export const REWARD_CHIME_GAIN = 0.06;
/** Length of the chime in ms. Short: a pat on the back. */
export const REWARD_CHIME_MS = 350;
/** Width in px of the `--bones-danger` outline on the part to fix. Same as the focus ring, so it reads on the dark background. */
export const POINTER_OUTLINE_PX = 3;

// Stars (spell book).

/** Most stars one item earns. */
export const MAX_STARS_PER_ITEM = 3;
/** Stars for an item passed with no mistakes. */
export const STARS_FOR_CLEAN_PASS = 3;
/** Most mistakes an item may have and still earn 2 stars. Two slips is generous for children. */
export const STARS_FOR_SMALL_SLIP_MAX_MISTAKES = 2;
/** Stars for a pass after more mistakes than `STARS_FOR_SMALL_SLIP_MAX_MISTAKES`. Passing always earns at least one. */
export const STARS_FOR_PASS_AFTER_MANY = 1;

// Progress row.

/** Smallest side in px of a candle or pumpkin icon, so the lit and plain shapes can be told apart. */
export const PROGRESS_ICON_MIN_PX = 28;

/** The polite line the Hub shows when a route's view threw while it was being built (immersive-ui task 2.2). Friendly and blame-free. */
export const ROUTE_ERROR_MESSAGE = 'Something went wrong opening that door.';
/** Title suffix of the author route: "Ghost Tuition: Make your own lesson". */
export const AUTHOR_ROUTE_TITLE = 'Make your own lesson';
/** Title suffix of the styleguide route. */
export const STYLEGUIDE_ROUTE_TITLE = 'Styleguide';
/** The plain line shown when an App's free-input `resolve` or its demonstration fails. Friendly and blame-free; the details go to a diagnostic. */
export const FREE_INPUT_FAILED_TEXT = 'Bones could not read that. Please try again.';
/** Most entries in an App's `sources` list. A lesson cites a handful of sources; 20 bounds the info sheet line and the parser. */
export const MAX_SOURCES = 20;
/** Longest text, in characters, of any one field of a source entry. A long title with an author line is about 150 characters; 300 allows a note without letting a manifest fill the info sheet. */
export const MAX_SOURCE_FIELD_CHARS = 300;

// Camera mirror fix: one coordinate convention (skeleton/tracker/convention.ts).

/** Whether the camera preview the learner sees is mirrored, like a mirror. True because a mirrored preview is what learners expect when they watch their own hands, and the CSS mirror on the video, the overlay, the zone bands and the zone order all read this one value (camera-mirror-fix design, "The convention"). */
export const MIRRORED_PREVIEW = true;
/** Whether MediaPipe's Left and Right hand label is the opposite of the learner's own side for the un-mirrored video this app feeds the tracker. False: the label already names the subject's own hand, as the MediaPipe documentation reads literally, and Felina's first real camera test (30 Nov 2026) showed a real right hand arriving as the left hand while the code swapped. Needs a real-camera recheck; this is the one line to flip if a retest disagrees. */
export const HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT = false;
/** How close a point may be to a side or zone edge, as a fraction of the frame width, before it is undecided. Wrist jitter at 20 to 30 frames a second is about 0.005 to 0.01 of the frame width, so twice the upper figure keeps a steady hand from flickering between two zones. A start value to tune with a camera. */
export const SIDE_BORDER_TOLERANCE = 0.02;
/** Smallest height of a zone band range (`zones.from` to `zones.to`), as a fraction of the frame height. A band shorter than a fifth of the frame is too small to hold a hand, so the parser refuses it. */
export const ZONE_RANGE_MIN_HEIGHT = 0.2;
/** Fraction of the frame height, counted from the top, that the zone guide and the status messages never cover. A learner sitting at a desk has the head and face down to about this line, and the guide must not draw over them. A start value to tune with a real face. */
export const ZONE_FACE_SAFE_TOP = 0.3;
/** How far from the edge of the learner view a hand overlay is anchored, in wrist-to-knuckle units. A spread hand is about 3.2 units wide, so half of it keeps the whole hand inside the box when the wrist is at the edge of the frame. */
export const HAND_ANCHOR_MARGIN_UNITS = 1.6;
/** Widest a playfield is when its caller sets no `maxWidth`, in CSS pixels. 960 is the value the playfield always had, so existing callers do not change size. */
export const PLAYFIELD_DEFAULT_MAX_WIDTH_PX = 960;
/** Aspect ratio (width over height) the preview box assumes until the video reports its size. 4:3 is the most common webcam shape, and a box that is a little wrong for a moment is better than one that jumps. */
export const STREAM_ASPECT_FALLBACK = 4 / 3;
/** Narrowest camera frame the preview box follows (width over height). A portrait phone camera is about 0.56, so 0.5 includes it without letting a bad report make the box absurdly tall. */
export const STREAM_ASPECT_MIN = 0.5;
/** Widest camera frame the preview box follows (width over height). An ultra-wide webcam is about 2.4, so 2.5 includes it and stops a bad report from making a sliver. */
export const STREAM_ASPECT_MAX = 2.5;
/** Largest share of the stage height a status card may take, as a ratio. "About 15%" (camera-mirror-fix 2.13): the card holds one or two lines of 16 px text, so it normally takes less and never hides the work above it. */
export const STATUS_CARD_MAX_HEIGHT_RATIO = 0.15;
/** Smallest share of the stage width the board takes in the touch-first layout at 900 px and wider. Two thirds (camera-mirror-fix 2.15) makes the board the largest and clearly tappable element on the page. */
export const BOARD_MIN_WIDTH_RATIO = 2 / 3;
/** Most keyboard hint lines (`keyHints`) a manifest can list under the board. A key map of four to six lines fits beside a board without scrolling on a phone; a longer list is a manual and belongs in the app's own help. */
export const MAX_KEY_HINTS = 6;

// Tap-to-cut (photo-run Req 1). Starting values from design.md; the coverage and pixel thresholds are fixed after the dev-only check page is judged by eye.

/** A mask pixel counts as foreground when its confidence is at least this. One half is the natural boundary of a binary choice; raise it if masks look fat on the check page. */
export const MASK_PIXEL_THRESHOLD = 0.5;
/** A mask covering less than this share of the photo is a speck. 1% of a 512 px cut is about 2,600 pixels, a patch near 50 by 50 px, too small to be recognisable as a character. */
export const MASK_MIN_COVERAGE = 0.01;
/** A mask covering more than this share means the model took the background or the whole scene, so a sticker would just be the photo. 85% still allows a close-up subject that fills much of the frame. */
export const MASK_MAX_COVERAGE = 0.85;
/** Mask clean-up (photo-run-polish Req 9): radius of the smoothing step, in mask pixels: a (2r+1) square opened then closed. 1 (a 3 by 3 square) removes hairs and specks of 1 to 2 px without eating a 20 px object, and the mask grid is the segmenter's own (about 512 px), so 1 px is a small share. */
export const MASK_SMOOTH_RADIUS_PX = 1;
/** Largest hole that is filled, in mask pixels: an enclosed gap of fewer pixels than this becomes part of the cut-out. 24 is about a 5 by 5 gap (a button or a highlight on a toy), far smaller than a real gap such as the space inside a handle. */
export const MASK_HOLE_FILL_MAX_PX = 24;
/** Most clean-up passes before giving up. Masks settle in 1 or 2 passes; 4 bounds the work and turns a mask that keeps changing into a clear failure (a rounded crop) instead of a loop. */
export const MASK_CLEAN_MAX_PASSES = 4;
/** Stricter fallback (photo-run-polish Req 10.2): a cleaned mask whose bounding box covers more than this share of the photo is a scene, not one thing, so a rounded crop is used. From the brief (about 40%). Tuned on synthetic masks only (after clean-up, on a 128 grid): the 90 by 80 "house" block (44%) falls back; the ragged blob (38%) and the disc, ghost and pumpkin pile (9% to 17%) do not. */
export const MASK_MAX_BBOX_COVERAGE = 0.4;
/** Stricter fallback (photo-run-polish Req 10.1): a cleaned mask whose perimeter squared over area is above this is too ragged to be one clean thing. A disc scores 4*pi (about 12.6), a square pi^2 (about 9.9); after clean-up the synthetic disc scores 12.0, the ghost 15.4 and the pumpkin pile 16.3, and the synthetic ragged blob (a spider-like body with teeth and legs) 100.2. 40 sits well between. Tuned on synthetic masks only; real photos are checked by a person on the dev check page. */
export const MASK_MAX_RAGGED_RATIO = 40;
/** Longest side, in pixels, of the image the segmenter sees. Not far above the model's own input size (the magic-touch model works near 512 px), and small enough for a low-end phone to cut in about a second. */
export const CUT_MAX_SIDE_PX = 512;
/** Longest side, in pixels, of a finished sticker without its outline. A sticker is drawn at most about 200 px tall on the near end of the road, so 256 stays sharp and keeps three bitmaps small. */
export const STICKER_MAX_SIDE_PX = 256;
/** Transparent margin, in pixels, around a sticker so the outline is never clipped by the sticker's edge. It must be at least the outline width. */
export const STICKER_PAD_PX = 8;
/** Width of the white outline in pixels. 4 px stays visible when a sticker is drawn at about a third of its size, and white on a dark photo is well above 3:1 contrast. */
export const OUTLINE_PX = 4;
/** Number of offsets in the outline ring. Sixteen offsets around a 4 px radius leave no gaps in the outline of a solid shape. */
export const OUTLINE_STEPS = 16;
/** Side of the rounded crop as a share of the photo's shorter side. 28% is big enough to hold a typical subject held at arm's length and small enough to stay a single thing. */
export const CROP_FRACTION = 0.28;
/** Corner radius of the rounded crop as a share of its side. A quarter of the side is clearly rounded and friendly, with no sharp corners. */
export const CROP_RADIUS_FRACTION = 0.25;

// Still image picker (photo-run Req 2).

/** Longest side, in pixels, of a chosen photo. 1280 is sharp enough for a backdrop on a 1280 px stage, and it bounds memory for a 12-megapixel phone photo. */
export const PHOTO_MAX_SIDE_PX = 1280;

// Sound cues (photo-run Req 4.7).

/** Loudness of every sound cue, from 0 to 1. 0.15 keeps the beeps soft and never harsh, which matters for children and for headphones. */
export const CUE_GAIN = 0.15;

// Look bar screens (screens-look spec). The first group is Felina's brief word for word; the rest are starting values to confirm by eye (needs human).

/** Height in px of the top bar on a Look bar screen. The brief says 56 px; it is the lean bar, so the two screens share one bar. */
export const LOOK_BAR_PX = LEAN_BAR_PX;
/** Side in px of a top-bar icon button's hit area: the 44 px minimum (accessibility.md), which leaves 6 px above and below in the bar. */
export const LOOK_BAR_ICON_PX = 44;
/** Share of the viewport width the counter board frame takes on a wide screen. The brief: about 60% of the width. */
export const LOOK_BOARD_WIDTH_FRACTION = 0.6;
/** Share of the viewport height the counter board frame takes on a wide screen. The brief: about 70% of the height (504 px at 720). */
export const LOOK_BOARD_HEIGHT_FRACTION = 0.7;
/** Frame height in px at 1280x720. Every pixel size of the board scales by `frameHeight / LOOK_REF_FRAME_H_PX`, so the brief's numbers are exact at that size. */
export const LOOK_REF_FRAME_H_PX = 504;
/** Thickness in px of the wooden frame at the reference size. The brief: 14 px. */
export const LOOK_FRAME_THICK_PX = 14;
/** Corner radius in px of the wooden frame at the reference size. The brief: 18 px. */
export const LOOK_FRAME_RADIUS_PX = 18;
/** Thickness in px of the beam at the reference size. The brief asks for a thick bone-white bar; 16 px (a little thicker than the 14 px frame) reads clearly as a solid bar, and review of the first drawing found 14 px too thin on screen. */
export const LOOK_BEAM_THICK_PX = 16;
/** Diameter in px of the dark dot on the beam at the ones column, at the reference size. The review asked for about 6 px, but 6 px was hard to see in the first look at the screen, so 8 px; a dark dot on the light beam is then easy to see. */
export const LOOK_BEAM_DOT_PX = 8;
/** Width in px of a column line (a thin brass line) at the reference size. */
export const LOOK_ROD_PX = 3;
/** Counter width in px at the reference size. The brief: about 64 by 40. */
export const LOOK_BEAD_W_PX = 64;
/** Counter height in px at the reference size. The brief: about 64 by 40. */
export const LOOK_BEAD_H_PX = 40;
/** How far in from the left and right, as a share of the counter width, the top and bottom edges of the lozenge start. A quarter makes a flattened hexagon with a clear flat top and bottom. */
export const LOOK_LOZENGE_INSET = 0.25;
/** Clear gap in px between the counters of neighbouring columns, at the reference size. Review asked for 8 to 12 px so the counters nearly fill the space like a real counter board; 10 is the middle. Column spacing is the counter width plus this. */
export const LOOK_COLUMN_GAP_PX = 10;
/** Clear gap in px between a counter and the beam (and between a resting counter and the frame edge), at the reference size. The brief: always a clear 6 px. */
export const LOOK_BEAD_BEAM_GAP_PX = 6;
/** Brightness of a resting counter compared with an active one. The brief: about 55%. Applied to each colour channel, so the hue stays and the counter is never grey. */
export const LOOK_REST_BRIGHTNESS = 0.55;
/** How long a counter takes to slide, in ms. The brief: 150 ms. (`BOARD_MOVE_MS` stays for demonstration pacing.) */
export const LOOK_BEAD_SLIDE_MS = 150;
/** Longest a touch may wait for its visible and audible response, in ms (Look bar). The visible part is set in the same event turn. */
export const LOOK_RESPONSE_MS = 100;
/** How long the "Correct!" banner shows, in ms. The brief: 1.2 s. */
export const LOOK_BANNER_MS = 1200;
/** Sparks around a correct answer. The brief says "a few"; six is visible and cheap. */
export const LOOK_SPARK_COUNT = 6;
/** Length in ms of the one shake of a wrong column line. Long enough to read, short enough to be one beat, and well under three flashes a second (theme.md). */
export const LOOK_SHAKE_MS = 400;
/** Height in px of Bones beside the board. The brief: about 220 px. */
export const LOOK_TEACHER_PX = 220;
/** Height in px of Bones on the Home screen. The brief: about 260 px. */
export const LOOK_HOME_TEACHER_PX = 260;
/** Font size in px of the speech bubble. The brief: 22 px. */
export const LOOK_BUBBLE_FONT_PX = 22;
/** Most lines the speech bubble shows. The brief: at most two. */
export const LOOK_BUBBLE_LINES = 2;
/** Height in px of the bubble on a wide screen: two lines of 22 px at line-height 1.4 (about 62 px) plus 16 px padding above and below, rounded up to the lean minimum. */
export const LOOK_BUBBLE_H_PX = LEAN_BUBBLE_MIN_PX;
/** Height in px of the Check button. The brief: 64 px, above the 56 px minimum for a primary button. */
export const LOOK_CHECK_PX = 64;
/** Height in px of the bottom row: the Check button plus 12 px above and below. */
export const LOOK_ACTION_ROW_PX = 88;
/** Height in px of the strip above the frame that holds the value. */
export const LOOK_READOUT_STRIP_PX = 40;
/** Width in px of the value readout box, right-aligned above the frame. Room for a five-digit number at 56 px. */
export const LOOK_READOUT_W_PX = 240;
/** Height in px of the strip under the frame that holds the column line labels: 16 px text plus padding. */
export const LOOK_LABEL_STRIP_PX = 24;
/** Margin in px at the left and right of a wide Look bar screen: three lean gaps (48 px). */
export const LOOK_MARGIN_PX = LEAN_PAD_PX * 3;
/** Smallest share of the work zone the frame fills on a narrow screen of 600 px height or more (Look bar: at least 55%). On a wide 16:9 screen the brief's 60% by 70% gives about 52% of the middle strip, so only the brief's numbers are tested there. */
export const LOOK_WORK_MIN_FRACTION = 0.55;
/** Most words a screen shows at rest outside the speech bubble (Look bar). */
export const LOOK_WORD_LIMIT = 25;
/** Width in px of a Home door. The brief: about 360. */
export const LOOK_DOOR_W_PX = 360;
/** Height in px of a Home door. The brief: about 300. */
export const LOOK_DOOR_H_PX = 300;
/** Gap in px between the two doors. Two doors and the gap are 768 px, which fits under 1280 with room for the scene. */
export const LOOK_DOOR_GAP_PX = 48;
/** Ghosts on the Home screen. The brief: two or three; the top of that range, equal to `AMBIENT_HUB_GHOSTS`. */
export const LOOK_HOME_GHOSTS = AMBIENT_HUB_GHOSTS;
/** Width in px of the phone viewport the look tests use. A common small phone. */
export const LOOK_PHONE_W_PX = 360;
/** Height in px of the phone viewport the look tests use. A common small phone. */
export const LOOK_PHONE_H_PX = 640;
/** Most device pixels per CSS pixel the board canvas uses. Two is sharp on a phone and keeps a 768 by 504 board cheap enough for 20 fps. */
export const LOOK_DPR_MAX = 2;
/** How strongly a spare column (one that only fills the frame, not part of the board) is drawn on the Look bar board (0 to 1). Clearly dimmer than the board's own columns, but still seen as part of the wooden board. */
export const LOOK_OFF_ALPHA = 0.3;
/** Smallest height in px of a touch target on the board. 44 px is the accessibility minimum; the drawn counter is 40 px, so the target is a little taller. */
export const LOOK_HIT_MIN_PX = 44;
/** Smallest height in px of the corner camera on a wide Look bar screen. Under this the window is too small to show a hand, so there is no camera (Air mode is then not offered). */
export const LOOK_CAMERA_MIN_PX = 96;
/** Smallest height in px kept for the status dock under the corner camera on a wide Look bar screen: one line of the tracking banner with its ghost. */
export const LOOK_DOCK_MIN_PX = 64;
/** Longest short column name (`short`) on the Look bar board, in characters. Six fits under a 64 px counter at 16 px (for example a place value such as `1000s`). */
export const BOARD_SHORT_MAX_CHARS = 6;
/** Gap in px between two counters on one column that rest against each other, at the reference size. Felina's review: counters touch or leave 2 px, never overlap; 2 px keeps each lozenge readable. */
export const LOOK_BEAD_STACK_GAP_PX = 2;
/** Line width in px of the one outline around the board's own columns on the Look bar board, at the reference size. It marks the live columns among the spare ones (screens-look review, option a). */
export const LOOK_GROUP_OUTLINE_PX = 2;
/** Largest sideways swing in px of a wrong column's one shake, at the reference size. Big enough to see, small enough to stay on its own column. */
export const LOOK_SHAKE_PX = 8;
/** How long Bones holds a nod or a head tilt after a result, in ms. One gentle movement, slower than three a second (theme.md). */
export const LOOK_POSE_MS = 600;
/** How opaque the bone hand of the demonstration is (0 to 1). The brief: a translucent bone hand, so the counter under it stays visible. */
export const LOOK_HAND_ALPHA = 0.45;
/** Blur in px of the glow round a counter at the beam on the Look bar board, at the reference size. Below the 6 px beam gap, so the glow never reaches the beam and a counter never looks as if it touched it (Felina's review). */
export const LOOK_GLOW_BLUR_PX = 4;
/** The font sizes the speech bubble may use, largest first: the brief's 22 px, then smaller steps, never under the 16 px body minimum (theme.md). A long caption takes the largest that fits. */
export const LOOK_BUBBLE_FONTS_PX: readonly number[] = [22, 20, 18, 16];
/** Average width of one character as a share of the font size, for the bubble's fit. On the wide side for Noto Sans (about 0.5), so a caption never overflows. */
export const LOOK_CHAR_EM = 0.56;
/** Line height of the bubble text, as a share of the font size. */
export const LOOK_BUBBLE_LINE_HEIGHT = 1.35;
/** What the bubble adds round its text, in px: 16 px padding above and below and a 2 px border. */
export const LOOK_BUBBLE_CHROME_PX = 36;
/** What the bubble takes off the width for its text, in px: padding (16 left, 60 right for the replay button) and the border. */
export const LOOK_BUBBLE_SIDE_PX = 80;
/** Smallest Bones in px when a long caption makes the bubble tall. Bones gives way to the words, never the other way round. */
export const LOOK_TEACHER_MIN_PX = 96;
/** Height in px of the Hub title "Ghost Tuition" in the display font. The brief: large. */
export const HUB_TITLE_PX = 64;
/** Height in px of the one line under the title. */
export const HUB_LINE_PX = 32;
/** Width in px of Bones on the Home screen (his 260 px height, LOOK_HOME_TEACHER_PX, at the drawing's aspect). */
export const HUB_TEACHER_W_PX = 220;
/** Height in px of the strip at the bottom that holds the small About link. */
export const HUB_FOOT_PX = 64;
/** Width in px of the About link in the corner. */
export const HUB_ABOUT_W_PX = 112;
/** How long the counter board on its door takes for one tick sequence, in ms. Three seconds or longer (theme.md: slow loops only). */
export const HUB_DOOR_TICK_MS = 3000;
/** How long the sticker takes to run once along the road on its door, in ms. */
export const HUB_DOOR_RUN_MS = 4000;
/** Width in px of the crooked schoolhouse on the Home screen. Big enough to read as a building with a bell tower, small enough to sit beside Bones. */
export const HUB_SCHOOL_W_PX = 120;
/** Height in px of the schoolhouse (its bell tower included). */
export const HUB_SCHOOL_H_PX = 130;

// Home alive (home-alive spec, design.md "Named constants"). Values are Felina's brief or the requirements; the rest are starting guesses to confirm by eye in a browser.
/** Largest shift in px of any parallax layer on either axis. The brief: at most 24 px. */
export const HOME_PARALLAX_MAX_PX = 24;
/** Number of parallax layers: stars, moon, far hills, schoolhouse and tree, near ground and fog. The brief: five. */
export const HOME_LAYER_COUNT = 5;
/** Share of the maximum shift each layer takes, far to near. Increasing with nearness and at most 1, so the 24 px cap holds for every layer. */
export const HOME_LAYER_DEPTHS: readonly number[] = [0.15, 0.35, 0.55, 0.8, 1];
/** Most stars on the Home sky (theme.md: at most 60). */
export const HOME_STAR_MAX = 60;
/** Highest star opacity (theme.md: at most 0.5). */
export const HOME_STAR_MAX_OPACITY = 0.5;
/** Star twinkle period in ms. Three seconds or longer (theme.md: slow loops only). */
export const HOME_STAR_TWINKLE_MS = 3200;
/** Gap between shooting stars in ms. The brief says "now and then"; the same spacing as the bat keeps the sky calm. */
export const HOME_SHOOTING_STAR_GAP_MS = 20_000;
/** Fog drift period in ms. The brief: slow fog. Equals the ambient fog period. */
export const HOME_FOG_PERIOD_MS = AMBIENT_FOG_PERIOD_MS;
/** Fireflies on the Home. The brief: a few. */
export const HOME_FIREFLIES = 5;
/** Most fireflies at once, from Req 1.5: more would crowd the ground and cost frames. */
export const HOME_FIREFLIES_MAX = 6;
/** Gap between bats crossing the moon, in ms. The brief: every 20 seconds or so. Reuses the existing bat gap. */
export const HOME_BAT_GAP_MS = AMBIENT_BAT_MIN_GAP_MS;
/** Schoolhouse window flicker period in ms. Req 2.3: no faster than 3 per second; 700 ms is under 2 per second. */
export const HOME_WINDOW_FLICKER_MS = 700;
/** Glowing pumpkins on the ground. The brief: three or four. */
export const HOME_PUMPKINS = 4;
/** Gravestones on the ground. The brief says exactly two, so the test counts two. */
export const HOME_GRAVESTONES = 2;
/** Distance in px within which Bones waves at the pointer (Req 3.3). A round value about the size of Bones. */
export const HOME_WAVE_RANGE_PX = 160;
/** Largest head turn of Bones in degrees (Req 3.2). Enough to read, small enough to look like a neck. */
export const HOME_HEAD_TURN_MAX_DEG = 15;
/** Pointer distance in px at which Bones' head reaches its largest turn and his eyes their largest shift. Half a laptop screen width, so the head moves over the whole screen. */
export const HOME_HEAD_TURN_REACH_PX = 400;
/** Largest pupil offset in px inside the eye socket at reference size. Stays inside the socket. */
export const HOME_EYE_SHIFT_PX = 4;
/** Length of one trick in ms. Req 3.6: at most 2.5 s; the 100 ms margin absorbs timer jitter. */
export const HOME_TRICK_MS = 2400;
/** Most words in a trick's speech line (Req 3.4). */
export const HOME_TRICK_LINE_MAX_WORDS = 8;
/** Distance in px within which a ghost drifts away from the pointer (Req 4.2). */
export const HOME_GHOST_FLEE_RANGE_PX = 120;
/** Speed in px per second of a fleeing ghost. Faster than the ambient drift (18) so the flee reads, slower than the ambient maximum (160). */
export const HOME_GHOST_FLEE_SPEED_PX_S = 90;
/** Fewest ghosts at rest (Req 4.4; theme.md). */
export const HOME_GHOSTS_MIN = 2;
/** Most ghosts at rest (Req 4.4; theme.md): four is still calm and keeps room for the doors. */
export const HOME_GHOSTS_MAX = 4;
/** Length of the pop puff in ms. Short, one beat, no flashing. */
export const HOME_GHOST_POP_MS = 400;
/** Length of the new ghost's fade-in in ms. Gentle, nothing sudden (theme.md). */
export const HOME_GHOST_FADE_IN_MS = 600;
/** Tries for a free spot when a ghost respawns, before falling back to a free corner. Bounded so the pop never loops. */
export const HOME_GHOST_RESPAWN_TRIES = 20;
/** The text shown and announced when a ghost pops (Req 4.3). */
export const HOME_BOO_TEXT = 'boo';
/** Length of one bell ring in ms: one swing and settle. */
export const HOME_BELL_RING_MS = 1200;
/** How long the "Ding" text shows when motion is off, in ms (Req 8.5). */
export const HOME_DING_TEXT_MS = 1000;
/** The text shown instead of the swing when motion is off (Req 8.5). */
export const HOME_DING_TEXT = 'Ding';
/** Angle in degrees a door opens to on hover or focus (Req 5.3). */
export const HOME_DOOR_OPEN_DEG = 30;
/** Allowed difference in degrees from the open angle (Req 5.3). */
export const HOME_DOOR_OPEN_TOLERANCE_DEG = 5;
/** Time in ms for a door to swing open. A creak, not a snap. Instant under reduced motion. */
export const HOME_DOOR_OPEN_MS = 350;
/** Time in ms of the zoom into the doorway before the app opens. Req 5.8: at most 600 ms; 500 leaves a margin. */
export const HOME_WALK_IN_MS = 500;
/** Scale of the zoom into the doorway. Larger than the door so the opening fills the view. */
export const HOME_WALK_IN_SCALE = 2.2;
/** Length of the arrival in ms. The brief: about 1.5 seconds. */
export const HOME_ARRIVAL_MS = 1500;
/** Shortest arrival in ms (Req 6.2): under this the letters would drop too fast to read. */
export const HOME_ARRIVAL_MIN_MS = 1200;
/** Longest arrival in ms (Req 6.2): over this a returning visitor waits too long to poke. */
export const HOME_ARRIVAL_MAX_MS = 1800;
/** The sessionStorage key that marks the arrival as seen, so it runs once per visit. */
export const HOME_ARRIVAL_STORAGE_KEY = 'ghost-tuition.arrived';
/** Master gain of the Home sounds. Req 7.5: at most 0.25; 0.2 leaves room for layered tones. */
export const HOME_SOUND_MASTER_GAIN = 0.2;
/** The highest master gain the Home sounds may have (Req 7.5). */
export const HOME_SOUND_MASTER_GAIN_MAX = 0.25;
/** Low-pass cut-off in Hz of the night ambience noise: soft wind, not hiss. */
export const HOME_AMBIENCE_FILTER_HZ = 400;
/** Frame rate under which the Home turns its ambient motion off (Req 11.5). Equals the ambient target. */
export const HOME_FPS_FLOOR = AMBIENT_FPS_TARGET;
/** How long in ms the frame rate must stay under the floor before motion goes off (Req 11.5). */
export const HOME_FPS_WINDOW_MS = 2000;
/** Largest glow blur in px (theme.md; Req 11.4). */
export const HOME_GLOW_BLUR_MAX_PX = 12;
/** Most bats at once (Req 11.4): one bat crossing the moon at a time keeps the sky calm. */
export const HOME_BAT_MAX = 1;
/** Smallest hit area in px of a Home control (accessibility.md; theme.md). */
export const HOME_HIT_MIN_PX = 44;
/** Width in px of the laptop viewport the tests use. A common laptop. */
export const HOME_REF_W_PX = 1280;
/** Height in px of the laptop viewport the tests use. */
export const HOME_REF_H_PX = 720;
/** Width in px of the phone viewport the tests use. Equals the Look bar phone. */
export const HOME_PHONE_W_PX = LOOK_PHONE_W_PX;
/** Height in px of the phone viewport the tests use. Equals the Look bar phone. */
export const HOME_PHONE_H_PX = LOOK_PHONE_H_PX;
/** Smallest share of the screen height the two doors fill together (Req 12.4; Look bar: at least 55%). */
export const HOME_DOOR_AREA_MIN_FRACTION = 0.55;
/** Time constant in ms with which a layer eases toward its parallax target, so the scene follows the pointer smoothly instead of jumping. Short enough to feel direct. */
export const HOME_PARALLAX_EASE_MS = 120;
/** Height in px of the lantern zone above a door on a wide screen: a chain, a cap and the lantern itself. With the 300 px door the group is 400 px, 55.6% of 720, so it clears `HOME_DOOR_AREA_MIN_FRACTION` with a margin. */
export const HOME_LANTERN_PX = 100;
