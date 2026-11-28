import type { LandmarkerName, NormalisationMode, NormalisedFrame, Side } from './frame';
import type { CheckResult, JsonObject } from './judging';

export type ItemId = string;

export interface RecordingFrame {
  /** Milliseconds relative to the start of the recording. */
  readonly t: number;
  readonly pose?: Extract<NormalisedFrame, { mode: 'body' }>['pose'];
  readonly hands?: NormalisedFrame['hands'];
  readonly face?: Extract<NormalisedFrame, { mode: 'body' }>['face'];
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
  /** Path of the recording file, relative to the app folder. */
  readonly recording: string;
  readonly citation?: Citation;
  readonly attemptWindowMs?: number;
  readonly pass: PassCriteria;
  readonly target?: JsonObject;
}

export interface Level {
  readonly id: string;
  readonly items: readonly ItemId[];
}

export interface LessonManifest {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly order: number;
  readonly landmarkers: readonly LandmarkerName[];
  readonly normalisation: NormalisationMode;
  readonly requiredHands?: readonly Side[];
  readonly requiresCitation?: boolean;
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
