// The one hook an App uses to add parts of its own to a lesson screen (a tray row, a small input beside the primary action, an observer of the lesson).
// Generic: the host below names nothing of any App's work. The Skeleton calls `extras` once per lesson screen and calls the function it returns when the screen closes.
import type { Clock } from '../clock';
import type { SessionController } from '../session/controller';
import type { ToolsTray } from '../ui/components/toolsTray';
import type { LessonManifest } from '../types/lesson';

/**
 * The part of the session controller an App's extras may use: the lesson's view and changes, the delivery of an answer (`onTranscript`), asking for a one-off
 * item (`oneOffState`, `startOneOff`, `endOneOff`, `onOneOff`, `retry`), the lines and results shown on the stage (`say`, `showResult`, `clearResult`) and the
 * attempt observers (`addObserver`). Nothing here can change the lesson except through the App's own checker or rule.
 */
export type ExtrasSession = Pick<
  SessionController,
  'view' | 'subscribe' | 'retry' | 'onTranscript' | 'oneOffState' | 'startOneOff' | 'endOneOff' | 'onOneOff' | 'say' | 'showResult' | 'clearResult' | 'addObserver'
>;

/** What a screen with the Look bar chrome gives extras: a place for the words and cards of a small input, and a way to say a line in Bones's speech bubble. */
export interface ExtrasLook {
  readonly detail: HTMLElement;
  say(text: string): void;
}

/** The small host a lesson screen hands to an App's `extras`. */
export interface LessonExtrasHost {
  readonly doc: Document;
  /** The page's window (its location and its Blob and URL, for a download). */
  readonly win: Window & typeof globalThis;
  readonly clock: Clock;
  /** Wall-clock epoch milliseconds, for a time stamp the learner reads (a file name, a record). Never used to judge. */
  epoch(): number;
  readonly appId: string;
  readonly manifest: LessonManifest;
  /** A prefix that is unique to this lesson screen, for the ids of the elements an App makes. */
  readonly idPrefix: string;
  readonly session: ExtrasSession;
  /** The Tools tray: `tray.add(id, element)` puts a row in it, after the rows the Skeleton has already added. */
  readonly tray: Pick<ToolsTray, 'add'>;
  /** The small input slot of the screen, beside the primary action. */
  readonly slot: HTMLElement;
  /** On a Look bar screen only: where the words and cards of the slot go, and how to say a line in the speech bubble. Otherwise null. */
  readonly look: ExtrasLook | null;
  /** True while a demonstration is playing. */
  demoPlaying(): boolean;
  /** Calls `listener` whenever the demonstration player changes. Returns how to stop. */
  onDemoChange(listener: () => void): () => void;
}

/** An App's extras: adds its parts to the screen and returns how to take them away. */
export type LessonExtras = (host: LessonExtrasHost) => () => void;
