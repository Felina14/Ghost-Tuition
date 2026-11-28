import type { HandFlags, LandmarkerName, NormalisationMode, NormalisedFrame, Side } from './frame';
import type { CoachSkinId } from './coach';
import type { IconId } from '../ui/icons';
import type { SpeechLanguage } from './transcript';
import type { CheckResult, JsonObject } from './judging';

export type ItemId = string;

/** The values of the manifest `inputs` list. */
export type InputKind = 'touch' | 'air' | 'voice';

export interface RecordingFrame {
  /** Milliseconds relative to the start of the recording. */
  readonly t: number;
  readonly pose?: Extract<NormalisedFrame, { mode: 'body' }>['pose'];
  readonly hands?: NormalisedFrame['hands'];
  readonly face?: Extract<NormalisedFrame, { mode: 'body' }>['face'];
  /**
   * Hands that were held, overlapping or had a duplicate label while this frame was recorded. Absent when every hand was clear, and in
   * recordings made before the field existed. Lets the Skeleton tell which features of the recording can be graded.
   */
  readonly handFlags?: HandFlags;
}

export interface Recording {
  readonly formatVersion: 1;
  readonly frameRate: number;
  readonly mode: NormalisationMode;
  /** True when frames were discarded while paused. */
  readonly hasGap: boolean;
  readonly frames: readonly RecordingFrame[];
}

export interface Citation {
  readonly source: string;
  readonly url?: string;
  readonly variant?: string;
}

export type PassCriteria =
  | { readonly consecutiveCorrect: number }
  | { readonly correctOf: { readonly correct: number; readonly attempts: number } };

export interface Item {
  readonly id: ItemId;
  readonly label: string;
  /** Path of the recording file, relative to the app folder. Absent for Apps that declare no landmarker, since they have nothing to demonstrate. */
  readonly recording?: string;
  readonly citation?: Citation;
  readonly attemptWindowMs?: number;
  readonly pass: PassCriteria;
  readonly target?: JsonObject;
}

export interface Level {
  readonly id: string;
  readonly items: readonly ItemId[];
}

/**
 * Labelled vertical bands over the camera preview, and one optional horizontal line, so the learner sees where each zone is.
 * Bands have equal widths and are listed in camera-image order, the image's left first (so the learner's right first for a front camera).
 */
export interface ZoneGuideSpec {
  readonly bands: readonly string[];
  /** A line across the preview, `at` of the way down from the top of the camera image (greater than 0, less than 1), with its label. */
  readonly line?: { readonly at: number; readonly label: string };
}

export interface LessonManifest {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The icon on the App's home card, from the Skeleton's fixed set. Defaults to the default icon. */
  readonly icon?: IconId;
  /** Who the App is for, one short line on its home card (at most MAX_AUDIENCE_CHARS characters). Absent: no line. */
  readonly audience?: string;
  readonly order: number;
  /** Makes this App the first card and the hero action of the home screen. Defaults to false. If several Apps set it, the first by `(order, id)` is the featured one. */
  readonly featured?: boolean;
  readonly landmarkers: readonly LandmarkerName[];
  /** Absent only for Apps with no landmarker (touch or voice only), which have nothing to normalise. */
  readonly normalisation?: NormalisationMode;
  readonly requiredHands?: readonly Side[];
  readonly requiresCitation?: boolean;
  /** Input slots the App uses beyond landmark frames: touch strokes, air-pen strokes, spoken or typed transcripts. */
  readonly inputs?: readonly InputKind[];
  /** Which hand holds the air pen. Only with the `air` input. Defaults to `right`. */
  readonly penHand?: Side;
  /** Labelled bands and a line drawn over the camera preview. Only for an App that declares a landmarker. */
  readonly zones?: ZoneGuideSpec;
  /** Languages the learner may speak in. Required with the `voice` input. */
  readonly speechLanguages?: readonly SpeechLanguage[];
  /** The coach character. Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  /** Allows practice-test mode for this App. It still needs the hidden `?test=1` query to turn on (practice-test mode, Req 21). */
  readonly practiceTest?: boolean;
  /** Ordered from most support to least support. */
  readonly supportLevels: readonly string[];
  readonly items: readonly Item[];
  readonly levels: readonly Level[];
}

export interface ItemProgress {
  readonly attempts: number;
  readonly mistakes: number;
  readonly streak: number;
  readonly runCorrect: number;
  readonly runMistake: number;
  readonly passed: boolean;
  readonly mistakeCodes: readonly string[];
  readonly abandoned: boolean;
  /** Outcomes of the most recent attempts, oldest first, bounded by the item's pass window. Used by `correctOf`. */
  readonly recent: readonly boolean[];
}

export interface LessonState {
  readonly items: Readonly<Record<ItemId, ItemProgress>>;
  readonly currentItem: ItemId | null;
  /** Index into the manifest's supportLevels. */
  readonly supportLevel: number;
  readonly complete: boolean;
}

export type Action =
  | { readonly type: 'result'; readonly item: ItemId; readonly result: CheckResult }
  | { readonly type: 'abandon'; readonly item: ItemId }
  | { readonly type: 'select-next' }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' };
