// Free practice from text (the free-input registration). Types only, readonly, serialisable, no `any`. Generic: no App names.
// An App may let the learner start a one-off practice item from what they type or say. The App turns the text into an Item; the Skeleton runs a
// free-practice pass for it that never touches Lesson_State, progress, stars, the recap or the practice log.
import type { Item } from './lesson';

/** What the learner gave: the text, where it came from, and whether it came from the free-input field itself. */
export interface FreeInputRequest {
  readonly text: string;
  readonly source: 'typed' | 'speech';
  /**
   * True when the text came from the free-input field, so every problem with it is shown to the learner. False for a final Transcript that may
   * just be an answer to the lesson; an App returns `ignore` for text it does not recognise, and the Transcript goes on to the lesson as before.
   */
  readonly explicit: boolean;
}

/** What the App's `resolve` returns: an Item to practise once, a message to show (nothing else changes), or `ignore` (not for the free input). */
export type FreeInputResult = { readonly kind: 'item'; readonly item: Item } | { readonly kind: 'message'; readonly message: string } | { readonly kind: 'ignore' };

/** The optional free-input part of an App's registration. `resolve` is pure and output only: it never decides whether an answer is correct. */
export interface FreeInput {
  /** The visible label of the free-input field, for example the name of what the learner can ask. */
  readonly label: string;
  /** The visible help text under the field: an example of what to type. */
  readonly hint: string;
  resolve(req: FreeInputRequest): FreeInputResult;
}

/** Where a free-practice pass is. `practising`: the learner works on the item. `solved`: a correct result was given; the pass waits for the learner to leave. */
export type FreePracticePhase = 'practising' | 'solved';

/** What the screen shows of a free-practice pass. Text and numbers only. */
export interface FreePracticeView {
  readonly item: Item;
  readonly phase: FreePracticePhase;
  /** The status of the last result in this pass, or null before the first. A result here never reaches the lesson. */
  readonly lastStatus: 'correct' | 'mistake' | 'uncertain' | null;
  /** The text for the last result (the App's notice or the mistake hint), or null. Output only. */
  readonly lastText: string | null;
}

/** A message from the free input, for the speech bubble and the live region. `seq` changes each time there is a new one. */
export interface FreeInputMessage {
  readonly text: string;
  readonly seq: number;
}

/** What asking from the free-input field did. `gate`: not now (the lesson has not begun, or tracking is lost or paused). */
export type FreeAskOutcome = 'started' | 'message' | 'ignored' | 'unavailable' | 'gate';
