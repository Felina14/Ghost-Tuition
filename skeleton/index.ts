// Public entry of the Skeleton. Apps import only from here (skeleton-boundary.md).
// It exposes types, the App registration, the judging helpers and readable constants.
// It exposes no camera stream, MediaPipe object, audio context or WebSocket.

export { registerApp } from './shell/appRegistry';
export type { AppRegistration } from './shell/appRegistry';
// Input slots (skeleton-extensions). Apps get strokes and transcripts only as Interpreter inputs or as the
// normalised strokes and Transcript a Checker receives. The pure helpers are exported so an App's own tests
// can build the same input the Skeleton delivers. No pointer handler, canvas, microphone or socket is exposed.
export { normaliseTranscript } from './transcript/normalise';
// Counter board (task 15): the pure layout an App's touch hit test shares with the drawing, and the types of the board it commits.
export { columnAtX, columnCenterX, counterAt, lowerCounterY, upperCounterY } from './board/layout';
export type { BoardColumn, BoardState } from './board/types';
// The manifest parser and printer, so an App's own tests and tools can check its lesson.json with the same rules the Skeleton uses.
export { parseManifest } from './manifest/parse';
export { printManifest } from './manifest/print';
// Reports a problem in an App-supplied module through the Skeleton's diagnostic sink.
export { diagnostic, setDiagnosticSink } from './diagnostic';
// Constants Apps may read.
export {
  MIN_STROKE_EXTENT,
  MAX_RECAP_CHARS,
  BOARD_BEAM_Y,
  BOARD_COUNTER_H,
  PROMPT_MAX_CHARS,
} from './constants';
export type * from './types';
// The icon ids an App may name in its manifest (`icon`). The drawings stay inside the Skeleton.
export type { IconId } from './ui/icons';
// The picture an App may ask for on its Hub door (`doorArt`). The drawings stay inside the Skeleton.
export type { DoorArt } from './types/lesson';
// The demonstration model: what the "Bones shows you" panel shows for an item (first-run-fixes).
export { demonstrationFor } from './demo/model';
export type { DemoStep, DemoVisual } from './demo/model';
// Stage art (immersive-ui): the optional drawing hooks an App may register. Types only; the drawing surface holds no canvas, camera or state handle.
export type { DemoSurface, StageArt, UnitRect, WorkHost, WorkState, WorkView } from './stage/art';
// The one MediaPipe call an App may use: a loader that returns an interactive segmenter (tap-to-cut).
export { createInteractiveSegmenter } from './mediapipe/segmenter';
export type { InteractiveSegmenterLike, MaskLike } from './mediapipe/segmenter';
// A pure sizing helper for decoded photos.
export { fitSize } from './stillImage/fit';
// Choosing a still picture (photo-run Req 2): a plain file input, kept in memory, never uploaded. `showBitmap` shows a bitmap as an element without handing out a drawing context.
export { pickStillImage, stillImageButtons, showBitmap, bitmapFromMarkup, STILL_IMAGE_ERROR_TEXT } from './stillImage/pick';
export type { StillImageChoice, StillImageSource, StillImageButtons } from './stillImage/pick';
// A generic playing surface (photo-run Req 4.1 to 4.4): one focusable stage with key and tap hooks, a frame loop and an output-only drawing surface. No judging, no device handle.
export { createPlayfield } from './stage/playfield';
export type { DrawSurface, Playfield, PlayfieldHooks, PlayfieldKey, PlayfieldOptions, PlayfieldTap } from './stage/playfield';
// Short sound cues made with Web Audio, each with a caption (photo-run Req 4.7, 4.9), and the page's reduced-motion setting (Req 4.8).
export { createSoundOutput } from './sound/output';
export { cueCaption } from './sound/cues';
export type { SoundCueName } from './sound/cues';
export type { SoundOutput, AudioContextLike } from './sound/output';
export { isMotionReduced } from './sound/motion';
