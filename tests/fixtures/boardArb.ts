// A fast-check generator of boards for tests (screens-look). Not part of the product.
import fc from 'fast-check';
import type { BoardColumn, BoardState } from '../../apps/abacus/board/types';

const columnArb: fc.Arbitrary<BoardColumn> = fc.record({
  upper: fc.constantFrom(0 as const, 1 as const),
  lower: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const),
  value: fc.integer({ min: 0, max: 9999 }),
  label: fc.constantFrom('1s', '10s', '100s', ''),
});

/** A board with `min` to `max` columns and a random number in use. */
export function boardArb(min: number, max: number): fc.Arbitrary<BoardState> {
  return fc.array(columnArb, { minLength: min, maxLength: max }).chain((columns) =>
    fc.integer({ min: 1, max: columns.length }).map((inUse) => ({ columns, inUse, selected: null, highlight: null })),
  );
}
