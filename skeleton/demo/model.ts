// STUB created by first-run-fixes task 1.5. The types are final (design.md, "Demonstration model"); `demonstrationFor` throws until task 5.2
// replaces this file. The reproduction tests call it, so they fail with "not implemented" and not with a missing import.
import type { BoardState } from '../board/types';
import type { GuideStroke, Item, ItemIllustration, LessonManifest } from '../types/lesson';

/** One thing the demonstration panel can draw for a step. */
export type DemoVisual =
  | { readonly kind: 'board'; readonly board: BoardState }
  | { readonly kind: 'strokes'; readonly strokes: readonly GuideStroke[]; readonly drawn: number }
  | { readonly kind: 'dots'; readonly on: readonly (1 | 2 | 3 | 4 | 5 | 6)[] }
  | { readonly kind: 'illustration'; readonly illustration: ItemIllustration };

/** One step of a generated demonstration: a plain caption and, optionally, one visual. */
export interface DemoStep {
  readonly caption: string;
  readonly visual?: DemoVisual;
}

/** What the "Bones shows you" panel shows for an item. */
export type Demonstration =
  | { readonly kind: 'recording' }
  | { readonly kind: 'generated'; readonly steps: readonly DemoStep[] }
  | { readonly kind: 'placeholder'; readonly text: string };

export interface DemonstrationInput {
  readonly item: Item;
  readonly manifest: LessonManifest;
  /** The coach's display name ("Bones", "ghost"). */
  readonly coachName: string;
  /** True when a recording of the item loaded. */
  readonly recordingLoaded: boolean;
  /** The App's optional hook that builds steps from lesson data. */
  readonly hook?: (item: Item) => readonly DemoStep[] | null;
}

export function demonstrationFor(_input: DemonstrationInput): Demonstration {
  throw new Error('not implemented: demonstrationFor (first-run-fixes task 5.2)');
}
