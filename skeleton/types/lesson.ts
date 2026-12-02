import type { HandFlags, LandmarkerName, NormalisationMode, NormalisedFrame, Side } from './frame';
import type { CoachSkinId } from './coach';
import type { AnyIconId, IconId } from '../ui/icons';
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

export interface Citation {
  readonly source: string;
  readonly url?: string;
  readonly variant?: string;
}

export type PassCriteria =
  | { readonly consecutiveCorrect: number }
  | { readonly correctOf: { readonly correct: number; readonly attempts: number } };

/** How much of a step's guide is drawn: the whole guide with start points and arrows, a dotted outline with the start points, or nothing. */
export type GuideMode = 'full' | 'dotted' | 'none';

/**
 * What a step of an Item waits for: a written attempt (`stroke`, judged at Done), a spoken or typed answer (`transcript`), or a result the
 * App's Interpreter turns from an App_Event (`event`, for example a completed gesture).
 */
export type StepSlot = 'stroke' | 'transcript' | 'event';

/** One guide stroke: points in the unit square (x, y), the Glyph's longer side being 1, and an optional caption for the stroke. */
export interface GuideStroke {
  readonly points: readonly (readonly [number, number])[];
  readonly says?: string;
}

/** The strokes the guide draws and the demonstration plays for one step. */
export interface StepGuide {
  readonly strokes: readonly GuideStroke[];
}

/** One step of an Item that is done in order (ordered steps). */
export interface ItemStep {
  readonly slot: StepSlot;
  /** Short text for the progress line, for example the Glyph being written or what to say. */
  readonly label: string;
  /** Said and captioned by the coach when the step starts. */
  readonly prompt?: string;
  /** For a `transcript` step: the speech language the talk control starts on. The learner may still change it. */
  readonly language?: SpeechLanguage;
  /** For a `stroke` step: what the guide draws. */
  readonly guide?: StepGuide;
  /** For a `stroke` step: other accepted stroke lists, for the App's Checker to read. */
  readonly alternatives?: readonly (readonly GuideStroke[])[];
  /** Further slots this step also accepts a result from, besides its own `slot` (for example a spoken-answer step that also takes an `event`). */
  readonly accepts?: readonly StepSlot[];
  /**
   * When true, a `correct` on this step is also sent on to the Lesson_Engine and the observers as a Check_Result, and the Item then moves to
   * its next step (on the last step it starts again from step 0, as before). Absent or false: a `correct` on a step that is not the last is held back.
   */
  readonly commit?: boolean;
}

/**
 * What the Skeleton tells an App's stroke or transcript Checker about the step being judged, as the optional second argument of
 * `targetFor`. `sessionMistakes` is the number of mistakes in the Lesson_State before this attempt, read only.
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
  /** Path of the recording file, relative to the app folder. Absent for Apps that declare no landmarker, since they have nothing to demonstrate. */
  readonly recording?: string;
  /**
   * Paths of several reference recordings (takes) of the same item, 0 to MAX_TAKES_PER_ITEM, relative to the app folder. An item lists
   * `recording` or `recordings`, never both. An empty list says the item has no take yet.
   */
  readonly recordings?: readonly string[];
  /** Text the coach says, with its caption, when the item starts (for example a question). */
  readonly prompt?: string;
  /** Short notes shown with the item, each with an icon and text (never colour alone). */
  readonly notices?: readonly ItemNotice[];
  readonly citation?: Citation;
  readonly attemptWindowMs?: number;
  readonly pass: PassCriteria;
  readonly target?: JsonObject;
  /**
   * Ordered steps of one attempt. A `correct` on a step that is not the last moves to the next step and is not a Check_Result for the
   * Lesson_Engine. An Item without `steps` is judged as one input, as before.
   */
  readonly steps?: readonly ItemStep[];
  /** A small picture for the Demo_Panel, drawn from data. Optional. */
  readonly illustration?: ItemIllustration;
  /**
   * Steps that describe how to do this item, in order, in plain words (1 to MAX_DEMO_STEPS). They are the text of a generated demonstration, and they count as a
   * demonstration for an App that declares a landmarker, so the item needs no recording.
   */
  readonly demo?: readonly string[];
  /** The hands this item needs. It replaces the manifest's `requiredHands` for this item; absent: the manifest's list. */
  readonly requiredHands?: readonly Side[];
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

/**
 * Labelled vertical bands over the camera preview, and one optional horizontal line, so the learner sees where each zone is.
 * Bands have equal widths and are listed in camera-image order, the image's left first (so the learner's right first for a front camera).
 */
export interface ZoneGuideSpec {
  readonly bands: readonly string[];
  /** A line across the preview, `at` of the way down from the top of the camera image (greater than 0, less than 1), with its label. */
  readonly line?: { readonly at: number; readonly label: string };
  /**
   * The part of the camera frame height the bands cover, as fractions from the top (`from` below `to`, at least ZONE_RANGE_MIN_HEIGHT apart).
   * Absent: the whole height. A hand outside this range picks no zone, so what is drawn is what is judged (camera-mirror-fix). Keeps the guide off the face.
   */
  readonly from?: number;
  readonly to?: number;
}

/** One button of the on-screen pad. Press and release are delivered to the Interpreter as key-down and key-up of `key`. */
export interface PadButtonSpec {
  /** A key from the manifest `keys` list. */
  readonly key: string;
  /** The visible text on the button. */
  readonly label: string;
  /** The accessible name. */
  readonly name: string;
}

/** An on-screen pad of large buttons, laid out row by row in `columns` columns. */
export interface PadSpec {
  readonly title: string;
  readonly columns: number;
  readonly buttons: readonly PadButtonSpec[];
}

/** One row of the live readout: a named on or off indicator fed by the Interpreter's `indicators`. */
export interface ReadoutRow {
  readonly id: string;
  readonly label: string;
  /** Matched exactly (ignoring case) against a Mistake_Event's `bodyPart` to outline and label this row. */
  readonly part: string;
}

export interface ReadoutSpec {
  readonly title: string;
  readonly rows: readonly ReadoutRow[];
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
  /** True shows the "Practise without the camera" switch on the App's intro. Absent: it follows whether the App registered a non-camera path. */
  readonly cameraFreePath?: boolean;
  /** True keeps the App off the home hub. Its route, registry entry and tests still work (for development). Absent: shown. */
  readonly hidden?: boolean;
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
  /**
   * The camera is an optional extra for this App: its page opens with touch and keys working and the camera off, and a switch labelled "Air mode (beta)" turns the
   * camera path on and off in place (camera-mirror-fix). Needs a declared landmarker. Absent or false: the camera-first flow.
   */
  readonly airOptIn?: boolean;
  /** Short lines shown as visible text under the board, saying which keys do what ("Up: move a counter up"). For an App whose keys are not a `keys` list. */
  readonly keyHints?: readonly string[];
  /** Which guide mode each support level shows. Keys are declared `supportLevels`. Absent: every level shows the full guide. */
  readonly guideModes?: Readonly<Record<string, GuideMode>>;
  /** The noun of the step progress line, "Step" by default ("Letter 2 of 4"). */
  readonly stepNoun?: string;
  /** Ordered from most support to least support. */
  readonly supportLevels: readonly string[];
  /** The support level a lesson starts at, one of `supportLevels`. Absent: the first (the most support). Mistakes move the lesson towards the first level, and a streak of correct answers away from it. */
  readonly initialSupport?: string;
  /** Demonstration speed for a support level, within the Player's range. A level that is not listed plays at normal speed. */
  readonly demoSpeeds?: Readonly<Record<string, number>>;
  /** The single-character keys the Skeleton delivers to the App's Interpreter (key-down, key-up, repeat flag). Absent: no key is delivered by this list. */
  readonly keys?: readonly string[];
  /** An on-screen pad whose buttons act as the declared keys. */
  readonly pad?: PadSpec;
  /** Named on or off indicators shown in the "You" panel, fed by the Interpreter. */
  readonly readout?: ReadoutSpec;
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
   * panel, the "No camera needed here" box, the Start, Retry, Undo and Redo controls, the Ask control, and the bottom primary action except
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
