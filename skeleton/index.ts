// Public entry of the Skeleton. Apps import only from here (skeleton-boundary.md).
// It exposes types, the App registration, the judging helpers, the Player and readable constants.
// It exposes no camera stream, MediaPipe object, audio context or WebSocket.

export { registerApp } from './shell/appRegistry';
export type { AppRegistration } from './shell/appRegistry';
export { registerChecker } from './checker/registry';
export { registerInterpreter } from './interpreter/registry';
export { comparePose } from './checker/pose';
export type { PartComparison, PartMismatch, PartVerdict, PoseComparison, PoseConfig } from './checker/pose';
export { compareSequence } from './checker/sequence';
export type { PartContribution, SequenceComparison, SequenceConfig, SequenceStatus } from './checker/sequence';
export type { LandmarkSource, PartSpec } from './checker/landmarks';
export { contactFromPose, featureKind, gradeability, isFeatureVisible, judgeFeatures, visibleFrames } from './checker/features';
export type { ContactState, FeatureKind, FeatureSpec, FeatureVerdict, Gradeability } from './checker/features';
export { closestTake, symmetricDistance, takeDistances } from './checker/takes';
export type { ClosestTakeResult, CrossDistance, TakeDistance, TakeDistanceMatrix, TakeGroup, TakeInput, WithinDistance } from './checker/takes';
export { createPlayer } from './player/player';
export type { Player, PlayerOptions, PlayerState } from './player/player';
export type { Clock } from './clock';
export type { ConfusionConfig } from './author/confusionView';
// Input slots (skeleton-extensions). Apps get strokes and transcripts only as Interpreter inputs or as the
// normalised strokes and Transcript a Checker receives. The pure helpers are exported so an App's own tests
// can build the same input the Skeleton delivers. No pointer handler, canvas, microphone or socket is exposed.
export { normaliseStrokes } from './strokes/normalise';
export { normaliseTranscript } from './transcript/normalise';
// Practice-test mode (practice-test Req 21): the record types and the pure writers and readers of its files. No DOM, Blob or storage handle.
export { tallyOf } from './practice/tally';
export { attemptsToCsv, parseAttemptsCsv } from './practice/csv';
export { attemptsToJson, parseAttemptsJson } from './practice/json';
export type { AttemptRecord, ParseOutcome, PracticeFile, PracticeTally, Verdict } from './practice/types';
// Counter board (task 15): the pure layout an App's touch hit test shares with the drawing, and the types of the board it commits.
export { columnAtX, columnCenterX, columnWidth, counterAt, counterPositions, lowerCounterY, upperCounterY } from './board/layout';
export type { BoardColumn, BoardMode, BoardState, CounterColumn, CounterKind, CounterPos, CounterRef } from './board/types';
// The manifest parser and printer, so an App's own tests and tools can check its lesson.json with the same rules the Skeleton uses.
export { parseManifest } from './manifest/parse';
export type { ManifestContext, ParseManifestResult } from './manifest/parse';
export { printManifest } from './manifest/print';
export type { ManifestError } from './manifest/validate';
// Recordings: the parser an App's tools and tests use to read a take file, and the frames of a Recording as the Checker sees them.
export { parseRecording } from './recorder/parse';
export type { ParseRecordingResult, RecordingError } from './recorder/parse';
export { framesOfRecording } from './recorder/frames';
// Reports a problem in an App-supplied module through the Skeleton's diagnostic sink.
export { diagnostic } from './diagnostic';
// Constants Apps may read. Camera, tracker and relay settings are deliberately not exported.
export {
  POSE_LEFT_SHOULDER,
  POSE_RIGHT_SHOULDER,
  POSE_LEFT_ELBOW,
  POSE_RIGHT_ELBOW,
  POSE_LEFT_WRIST,
  POSE_RIGHT_WRIST,
  POSE_CONTACT_DISTANCE,
  MIN_FEATURE_VISIBLE_FRAMES,
  HAND_OVERLAP_SETTLE_MS,
  MAX_TAKES_PER_ITEM,
  SIGNER_LABEL_MAX_CHARS,
  HAND_WRIST,
  HAND_MIDDLE_MCP,
  CONFIDENCE_THRESHOLD,
  DEFAULT_POSE_TOLERANCE,
  UNCERTAIN_MARGIN,
  DTW_MATCH_THRESHOLD,
  DTW_BAND_FRACTION,
  DTW_MIN_TIME_SCALE,
  DTW_MAX_TIME_SCALE,
  MIN_SEQUENCE_FRAMES,
  RECORDING_FRAME_RATE_HZ,
  DEFAULT_ATTEMPT_WINDOW_MS,
  WEAK_ITEM_THRESHOLD,
  LOWER_SUPPORT_TRIGGER,
  RAISE_SUPPORT_TRIGGER,
  PLAYBACK_SPEED_MIN,
  PLAYBACK_SPEED_MAX,
  MIN_STROKE_EXTENT,
  MAX_TRANSCRIPT_CHARS,
  MAX_RECAP_CHARS,
  BEAT_MIN_BPM,
  BEAT_MAX_BPM,
  MAX_PUSH_TO_TALK_MS,
  BOARD_BEAM_Y,
  BOARD_COUNTER_H,
  PROMPT_MAX_CHARS,
  SIDE_BORDER_TOLERANCE,
} from './constants';
export type * from './types';
// The icon ids an App may name in its manifest (`icon`). The drawings stay inside the Skeleton.
export type { IconId } from './ui/icons';
// The picture an App may ask for on its Hub door (`doorArt`). The drawings stay inside the Skeleton.
export type { DoorArt } from './types/lesson';
// The one coordinate convention for the camera: which side, zone and place a raw x belongs to (camera-mirror-fix). Pure.
export { displayBand, displayIsMirrored, frameRect, rawXToBoxX, sideOfDisplayX, sideOfRawX, toDisplayX, zoneAt, zoneIndexAtRawX } from './tracker/convention';
export type { FrameRect, ZoneRange } from './tracker/convention';
// The demonstration model: what the "Bones shows you" panel shows for an item (first-run-fixes).
export { demonstrationFor } from './demo/model';
export type { DemoStep, DemoVisual, Demonstration, DemonstrationInput } from './demo/model';
// Stage art (immersive-ui): the optional drawing hooks an App may register. Types only; the drawing surface holds no canvas, camera or state handle.
export type { DemoSurface, StageArt, UnitRect, WorkHost, WorkState, WorkView } from './stage/art';
// Tap-to-cut on a still image (photo-run Req 1): a white-outlined sticker, with a rounded crop when a cut fails. Runs in the browser; nothing is uploaded.
export { cutSticker, closeCutter } from './cutout/sticker';
export { maskVerdict, maskCoverage } from './cutout/verdict';
export { cleanBits, cleanMask, maskToBits } from './cutout/clean';
export type { Bits, CleanOptions } from './cutout/clean';
export type { CutRecord, FallbackReason, MaskShape, MaskStats, MaskVerdict, StickerResult, TapPoint } from './cutout/types';
export { maskShape } from './cutout/geometry';
// Choosing a still picture (photo-run Req 2): a plain file input, kept in memory, never uploaded, never the tracking camera. `showBitmap` shows a bitmap as an element without handing out a drawing context.
export { pickStillImage, stillImageButtons, showBitmap, bitmapFromMarkup, STILL_IMAGE_ERROR_TEXT } from './stillImage/pick';
export type { StillImageChoice, StillImageSource, StillImageButtons } from './stillImage/pick';
// A generic playing surface (photo-run Req 4.1 to 4.4): one focusable stage with key and tap hooks, a frame loop and an output-only drawing surface. No judging, no device handle.
export { createPlayfield } from './stage/playfield';
export type { DrawSurface, Playfield, PlayfieldHooks, PlayfieldKey, PlayfieldOptions, PlayfieldTap } from './stage/playfield';
// Short sound cues made with Web Audio, each with a caption (photo-run Req 4.7, 4.9), and the page's reduced-motion setting (Req 4.8).
export { createSoundOutput } from './sound/output';
export { cueCaption } from './sound/cues';
export type { SoundCueName } from './sound/cues';
export type { SoundOutput, SoundOutputDeps, AudioContextLike } from './sound/output';
export { isMotionReduced } from './sound/motion';
