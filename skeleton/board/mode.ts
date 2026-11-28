// The four modes of the counter board (task 15.4). Pure.
import type { BoardMode } from './types';

const MODES: readonly BoardMode[] = ['visible', 'faded', 'outline', 'invisible'];

/** The mode for a support level name: the name itself when it is one of the four, `visible` for any other name or none. */
export function boardMode(level: string | undefined): BoardMode {
  return MODES.find((m) => m === level) ?? 'visible';
}

export interface ModeStyle {
  /** Anything of the board is drawn. */
  readonly drawn: boolean;
  /** How strong the shapes are drawn, 0 to 1. Text and numbers are always drawn at full strength. */
  readonly strength: number;
  /** The counters are filled. False: only an outline. */
  readonly filled: boolean;
  /** Each column's value is printed as a number. */
  readonly numbers: boolean;
  /** The live text is announced. */
  readonly announce: boolean;
}

/** What each mode draws. `faded` keeps the board at half strength and writes the numbers, `outline` draws only outlines and writes the numbers, `invisible` draws and says nothing. */
export function modeStyle(mode: BoardMode): ModeStyle {
  switch (mode) {
    case 'visible':
      return { drawn: true, strength: 1, filled: true, numbers: false, announce: true };
    case 'faded':
      return { drawn: true, strength: 0.5, filled: true, numbers: true, announce: true };
    case 'outline':
      return { drawn: true, strength: 1, filled: false, numbers: true, announce: true };
    case 'invisible':
      return { drawn: false, strength: 0, filled: false, numbers: false, announce: false };
  }
}
