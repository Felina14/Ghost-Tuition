// The generated demonstration of an Air Braille item (first-run-fixes 5.7): the six-dot cell with the item's dots raised, then which finger presses each dot. Built from
// the item's `target.dots` and the App's own tables, with no recording. Pure and output only: the Checker, not this, decides whether a letter was right.
import type { DemoStep, Item } from '../../skeleton/index';
import { fromMask, toMask, type Dot } from './patterns';
import { fingerLine, letterDotsLine } from './wording';

/** The dots an item teaches, from its `target.dots`, or null when they are missing or not a valid cell. */
function dotsOf(item: Item): Dot[] | null {
  const raw = item.target?.['dots'];
  if (!Array.isArray(raw)) return null;
  const mask = toMask(raw);
  return mask === null || mask === 0 ? null : fromMask(mask);
}

/** Two steps: the cell with the dots named, then the fingers. `null` when the item has no valid pattern (the Skeleton then falls back to the item's own data). */
export function demonstrate(item: Item): readonly DemoStep[] | null {
  const dots = dotsOf(item);
  if (dots === null) return null;
  return [
    { caption: letterDotsLine(item.label, dots), visual: { kind: 'dots', on: dots } },
    { caption: fingerLine(dots), visual: { kind: 'dots', on: dots } },
  ];
}
