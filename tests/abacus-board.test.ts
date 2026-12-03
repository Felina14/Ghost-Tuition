// What Phantom Abacus commits is exactly what the Skeleton's counter board reads (tasks.md 15.9). The test lives in the host `tests/`
// folder because it reads a Skeleton internal (`readBoard`) that an App may not import.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { initialState, interpreter } from '../apps/abacus/interpreter';
import { stateOf, valueOf } from '../apps/abacus/soroban';
import type { AbacusState, SupportLevel } from '../apps/abacus/types';
import { readBoard, readCommitted } from '../apps/abacus/board/read';
import { BOARD_LABEL_MAX_CHARS } from '../apps/abacus/board/constants';

const withState = (n: number, rods: 1 | 2 | 3, support: SupportLevel, selected: 0 | 1 | 2, highlight: 0 | 1 | 2 | null): AbacusState => ({ ...initialState(), beads: stateOf(n), start: stateOf(n), rods, support, selected: Math.min(selected, rods - 1) as 0 | 1 | 2, highlight });

describe('the board the App commits is a valid Skeleton board', () => {
  it('is read by the Skeleton for every state, in every mode, and says what the App means', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 999 }),
        fc.constantFrom<1 | 2 | 3>(1, 2, 3),
        fc.constantFrom<SupportLevel>('visible', 'faded', 'outline', 'invisible'),
        fc.constantFrom<0 | 1 | 2>(0, 1, 2),
        fc.constantFrom<0 | 1 | 2 | null>(0, 1, 2, null),
        (n, rods, support, selected, highlight) => {
          const s = withState(n, rods, support, selected, highlight);
          const view = readCommitted(interpreter.committed(s));
          expect(view.hasBoard).toBe(true);
          const board = view.board;
          expect(board).not.toBeNull();
          if (board === null) return;
          expect(board.columns).toHaveLength(3);
          expect(board.inUse).toBe(rods);
          expect(board.selected).toBe(s.selected);
          expect(board.highlight).toBe(highlight);
          // Each column stands for its rod: the number it shows and its name, in rod order, with rod 0 first.
          board.columns.forEach((c, i) => {
            const rod = stateOf(n)[i]!;
            expect([c.upper, c.lower, c.value]).toEqual([rod.upper, rod.lower, 5 * rod.upper + rod.lower]);
            expect(c.label).toBe(['Rod 0: ones', 'Rod 1: tens', 'Rod 2: hundreds'][i]);
            expect(Array.from(c.label).length).toBeLessThanOrEqual(BOARD_LABEL_MAX_CHARS);
          });
          expect(board.columns.reduce((sum, c, i) => sum + c.value * 10 ** i, 0)).toBe(valueOf(stateOf(n)));
          // The live text: empty when the abacus is imagined, otherwise the description of the rods in use.
          expect(view.liveText).toBe(support === 'invisible' ? '' : `${board.columns.slice(0, rods).map((c, i) => `Rod ${i}, ${['ones', 'tens', 'hundreds'][i]}: ${c.value}`).join('. ')}. Total ${n}.`);
        },
      ),
    );
  });

  it('keeps its other keys for its own tests and has no rods key in the board', () => {
    const c = interpreter.committed(initialState()) as Record<string, unknown>;
    expect(Object.keys(c).sort()).toEqual(['beads', 'board', 'live', 'prompt', 'value']);
    // `total` (screens-look review): the number the board shows, since its columns give digits.
    expect(Object.keys(c['board'] as object).sort()).toEqual(['columns', 'highlight', 'inUse', 'selected', 'total']);
    expect((c['board'] as { total: number }).total).toBe(c['value']);
    expect(readBoard(c['board'])).not.toBeNull();
  });
});
