// Public entry of the Skeleton. Apps import only from here (skeleton-boundary.md).
// It exposes types, the App registration, the judging helpers and readable constants.
// It exposes no camera stream, MediaPipe object, audio context or WebSocket.

export { registerApp } from './shell/appRegistry';
export type { AppRegistration } from './shell/appRegistry';
// Input slots (skeleton-extensions). Apps get strokes and transcripts only as Interpreter inputs or as the
// normalised strokes and Transcript a Checker receives. The pure helpers are exported so an App's own tests
// can build the same input the Skeleton delivers. No pointer handler, canvas, microphone or socket is exposed.
export { normaliseTranscript } from './transcript/normalise';
// The manifest parser and printer, so an App's own tests and tools can check its lesson.json with the same rules the Skeleton uses.
export { parseManifest } from './manifest/parse';
export { printManifest } from './manifest/print';
// Reports a problem in an App-supplied module through the Skeleton's diagnostic sink.
export { diagnostic, setDiagnosticSink } from './diagnostic';
// Constants Apps may read.
export {
  MIN_STROKE_EXTENT,
  MAX_RECAP_CHARS,
  // The shared sizes of a Look bar screen, so an App's own layout (`StageArt.layout`) lines up with the Skeleton's bar, Bones and bubble.
  LEAN_BUBBLE_MIN_PX,
  LEAN_PAD_PX,
  LEAN_PHONE_TEACHER_PX,
  LOOK_BANNER_MS,
  LOOK_BAR_PX,
  LOOK_LABEL_STRIP_PX,
  LOOK_MARGIN_PX,
  LOOK_READOUT_STRIP_PX,
  LOOK_TEACHER_PX,
  STAGE_WIDE_MIN_PX,
  // The Look bar brief in numbers (theme.md, "Look bar"), so an App's layout and its tests check the same rules.
  LOOK_CHECK_PX,
  LOOK_PHONE_H_PX,
  LOOK_PHONE_W_PX,
  LOOK_WORK_MIN_FRACTION,
} from './constants';
// Small building blocks for an App's own work view (true-skeleton task 4): plain element makers, the Skeleton's icons and its ghost, a seeded random
// source for decoration, and the bubble fit the lesson uses. None of them holds a device, a canvas context or any state.
export { h, svgEl } from './ui/dom';
export { iconSvg } from './ui/icons';
export { ghostSvg } from './ui/characters/ghost';
export { seeded } from './ambient/sprites';
export { bubbleFit } from './ui/components/bubbleFit';
export type { Rect } from './stage/rect';
// WCAG contrast maths over the token table, so an App's own colours are checked by the same rule (theme.md).
export { contrast, parseTokens } from './ui/contrast';
export type * from './types';
// The icon ids an App may name in its manifest (`icon`). The drawings stay inside the Skeleton.
export type { IconId } from './ui/icons';
// The picture an App may ask for on its Hub door (`doorArt`). The drawings stay inside the Skeleton.
export type { DoorArt } from './types/lesson';
// The demonstration model: what the "Bones shows you" panel shows for an item (first-run-fixes).
export { demonstrationFor } from './demo/model';
export type { DemoStep } from './demo/model';
// Stage art (immersive-ui): the optional drawing hooks an App may register. Types only; the drawing surface holds no canvas, camera or state handle.
export type { StageArt, StageChrome, StageLayout, StageLayoutInput, StageSlots, StageTrayRow, WorkHost, WorkState, WorkView } from './stage/art';
// Short sound cues made with Web Audio, each with a caption (Req 4.7 and 4.9 of the game spec), and the page's reduced-motion setting (Req 4.8).
export { createSoundOutput } from './sound/output';
export { cueCaption } from './sound/cues';
export type { SoundCueName } from './sound/cues';
export type { SoundOutput, AudioContextLike } from './sound/output';
export { isMotionReduced } from './sound/motion';
