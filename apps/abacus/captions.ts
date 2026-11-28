// Words the App gives the Skeleton: the live-region text for the beads and the captions of design.md "Technique and rules" and
// Req 7.1, 13.4, 14.4, 18.2, 18.8. Pure and static: the same input always gives the same text.
import { ROD_NAMES, UNCERTAIN_CAPTIONS } from './hints';
import { valueOf } from './soroban';
import type { AbacusState, SupportLevel } from './types';

/**
 * The state of the abacus as text for the live region, for the rods in use: "Rod 0, ones: 3. Rod 1, tens: 1. Total 13." (Req 18.8).
 * Each rod's number is its value (5 for the upper bead plus the lower beads at the beam).
 */
export function describeState(s: Pick<AbacusState, 'beads' | 'rods'>): string {
  const rods = s.beads.slice(0, s.rods).map((r, i) => `Rod ${i}, ${ROD_NAMES[i] ?? ''}: ${5 * r.upper + r.lower}`);
  return `${rods.join('. ')}. Total ${valueOf(s.beads)}.`;
}

/** One step of a demonstration as a caption: "Step 2 of 3: Push 1 ten up with your thumb" (Req 7.1). */
export function demoCaption(step: string, index: number, total: number): string {
  return `Step ${index + 1} of ${total}: ${step}`;
}

/** What Bones says when the support level changes (Req 13.4). The Problem does not change. */
export function supportCaption(level: SupportLevel): string {
  switch (level) {
    case 'visible':
      return 'The abacus is fully back';
    case 'faded':
      return 'Now the abacus is fainter';
    case 'outline':
      return 'Now the abacus is just an outline';
    case 'invisible':
      return 'Now the abacus is gone. Picture it in your head, then say or type the answer';
  }
}

/** Captions for results that are uncertain, never a mistake (Req 8.6, 8.7, 14.4). */
export const CAPTIONS = {
  outOfRange: UNCERTAIN_CAPTIONS['out-of-range'],
  ambiguous: UNCERTAIN_CAPTIONS.ambiguous,
  noNumber: UNCERTAIN_CAPTIONS['no-number'],
} as const;
