import type { HandFlags, NormalisationMode, NormalisedFrame } from './frame';
import type { CoachSkinId } from './coach';
import type { AnyIconId, IconId } from '../ui/icons';
import type { SpeechLanguage } from './transcript';
import type { CheckResult, JsonObject } from './judging';

export type ItemId = string;

/** The values of the manifest `inputs` list. */
export type InputKind = 'touch' | 'voice';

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

/** Optional facts about a take. A parser that does not know them ignores them. */
export interface RecordingMeta {
  /** The take number, 1 to MAX_TAKES_PER_ITEM. */
  readonly take?: number;
  /** A role such as "Volunteer" or "Teacher", never a personal name. */
  readonly signer?: string;
}

export interface Recording {
  readonly formatVersion: 1;
  readonly frameRate: number;
  readonly mode: NormalisationMode;
  /** True when frames were discarded while paused. */
  readonly hasGap: boolean;
  readonly frames: readonly RecordingFrame[];
  readonly meta?: RecordingMeta;
}

export type PassCriteria =
  | { readonly consecutiveCorrect: number }
  | { readonly correctOf: { readonly correct: number; readonly attempts: number } };

/** A help-level name an App may map its support levels to (`guideModes`): full help, part help, or none. Read by the App, not drawn by the Skeleton. */
export type GuideMode = 'full' | 'dotted' | 'none';

/** The kind of input an Item is judged from: a written attempt (`stroke`), a spoken or typed answer (`transcript`), or a result made from an App_Event (`event`). */
export type StepSlot = 'stroke' | 'transcript' | 'event';

/**
 * What the Skeleton tells an App's line hooks (`promptFor`) about the item: an item is one step (`step` 0 of `steps` 1). `sessionMistakes` is the number of
 * mistakes in the Lesson_State so far, read only.
 */
export interface StepContext {
  /** 0-based index of the current step. */
  readonly step: number;
  /** Number of steps of the Item. */
  readonly steps: number;
  readonly slot: StepSlot;
  readonly sessionMistakes: number;
  /** The current Support_Level, read only, so an App can word its prompt for it. Set by the Skeleton when it builds the context. */
  readonly support?: string;
}

/** One shape of an Item illustration: a labelled dot at a point of the unit square, filled when `on`. `part` names what the shape stands for. */
export interface IllustrationShape {
  readonly id: string;
  readonly kind: 'dot';
  /** 0..1, left to right. */
  readonly x: number;
  /** 0..1, top to bottom. */
  readonly y: number;
  /** Always shown as text, so the state is never colour alone. */
  readonly label: string;
  /** Matched exactly (ignoring case) against a Mistake_Event's `bodyPart` to outline and label this shape. */
  readonly part: string;
  readonly on: boolean;
}

/** A small declarative picture the Demo_Panel draws for an Item. */
export interface ItemIllustration {
  /** Text alternative of the picture. */
  readonly caption: string;
  readonly shapes: readonly IllustrationShape[];
}

export interface Item {
  readonly id: ItemId;
  readonly label: string;
  /** Text the coach says, with its caption, when the item starts (for example a question). */
  readonly prompt?: string;
  /** Short notes shown with the item, each with an icon and text (never colour alone). */
  readonly notices?: readonly ItemNotice[];
  readonly attemptWindowMs?: number;
  readonly pass: PassCriteria;
  readonly target?: JsonObject;
  /** A small picture for the Demo_Panel, drawn from data. Optional. */
  readonly illustration?: ItemIllustration;
  /** Steps that describe how to do this item, in order, in plain words (1 to MAX_DEMO_STEPS). They are the text of a generated demonstration. */
  readonly demo?: readonly string[];
}

/** A short note about an item, shown with an icon from the Skeleton's fixed set (any shell icon, for example a warning) and its text. */
export interface ItemNotice {
  readonly icon: AnyIconId;
  readonly text: string;
}

export interface Level {
  readonly id: string;
  readonly items: readonly ItemId[];
  /** A reason the level cannot start yet. The shell shows this text and does not start the level. */
  readonly unavailable?: string;
}

/** The small live picture on an App's Hub door: a counter board with ticking counters, or a road with a running sticker. The drawings stay inside the Skeleton. */
export const DOOR_ART_IDS = ['board', 'road'] as const;
export type DoorArt = (typeof DOOR_ART_IDS)[number];

export interface LessonManifest {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** The icon on the App's home card, from the Skeleton's fixed set. Defaults to the default icon. */
  readonly icon?: IconId;
  /** The picture on the App's Hub door (`board` or `road`). Absent: the plain icon. */
  readonly doorArt?: DoorArt;
  /** Who the App is for, one short line on its home card (at most MAX_AUDIENCE_CHARS characters). Absent: no line. */
  readonly audience?: string;
  /** The route id of the App: it opens at `#/<route>`. Lower case letters, digits and hyphens; not `author` or `styleguide`. Absent: the App's folder name. */
  readonly route?: string;
  /** Extra text for the App's info sheet: its limits and variants (at most MAX_INFO_CHARS characters). Absent: the Skeleton's generic text. */
  readonly infoSheet?: string;
  /** True keeps the App off the home hub. Its route, registry entry and tests still work (for development). Absent: shown. */
  readonly hidden?: boolean;
  readonly order: number;
  /** Makes this App the first card and the hero action of the home screen. Defaults to false. If several Apps set it, the first by `(order, id)` is the featured one. */
  readonly featured?: boolean;
  /** Input slots the App uses: touch strokes, spoken or typed transcripts. */
  readonly inputs?: readonly InputKind[];
  /** Languages the learner may speak in. Required with the `voice` input. */
  readonly speechLanguages?: readonly SpeechLanguage[];
  /** The coach character. Defaults to `bones`. */
  readonly coach?: CoachSkinId;
  /** Allows practice-test mode for this App. It still needs the hidden `?test=1` query to turn on (practice-test mode, Req 21). */
  readonly practiceTest?: boolean;
  /** Short lines shown as visible text under the board, saying which keys do what ("Up: move a counter up"). For an App whose keys are not a `keys` list. */
  readonly keyHints?: readonly string[];
  /** Which help mode each support level names. Keys are declared `supportLevels`. Read by the App; the Skeleton only checks it. */
  readonly guideModes?: Readonly<Record<string, GuideMode>>;
  /** Ordered from most support to least support. */
  readonly supportLevels: readonly string[];
  /** The support level a lesson starts at, one of `supportLevels`. Absent: the first (the most support). Mistakes move the lesson towards the first level, and a streak of correct answers away from it. */
  readonly initialSupport?: string;
  /** Demonstration speed for a support level, within the Player's range. A level that is not listed plays at normal speed. */
  readonly demoSpeeds?: Readonly<Record<string, number>>;
  /** The single-character keys the Skeleton delivers to the App's Interpreter (key-down, key-up, repeat flag). Absent: no key is delivered by this list. */
  readonly keys?: readonly string[];
  /** Short notes shown on the lesson screen, for example what the App is and what it checks. */
  readonly lessonNotes?: readonly string[];
  /**
   * Optional. Where the lesson's method comes from, in the order the App gives them. The Skeleton shows them as one "How <coach> knows this" line. Each entry has a
   * title and, only where known, its author, publisher, year, `https:` address and a note. Absent: no line.
   */
  readonly sources?: readonly SourceEntry[];
  /** What the coach panel says when an item has no demonstration at all. Absent: a generic line that names the coach. */
  readonly noDemoText?: string;
  /**
   * True: the App's own work area is the whole lesson, so the generic lesson parts it does not use are not drawn: the no-demonstration
   * panel, the Start, Retry, Undo and Redo controls, the Ask control, and the bottom primary action except
   * for the recap at the end. The top bar, the Tools tray, the Settings and info sheets, Motion, voice and pause stay. Absent or false: the
   * full lesson screen.
   */
  readonly minimalChrome?: boolean;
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

/** One source the lesson's method comes from. Only `title` is required; every other field is given only where it is known. */
export interface SourceEntry {
  readonly title: string;
  readonly author?: string;
  readonly publisher?: string;
  /** Text, not a number, so a value such as "1954" or "n.d." is kept exactly as written. */
  readonly year?: string;
  /** An `https:` address only. */
  readonly url?: string;
  readonly note?: string;
}
