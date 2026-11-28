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
/** Above the 0.5 detection default so left/right is not guessed; ambiguous hands are omitted (Req 1.8). */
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
