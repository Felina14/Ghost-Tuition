import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

describe('scaffold smoke', () => {
  it('runs a unit test', () => {
    expect(1 + 1).toBe(2);
  });

  it('runs a property test with at least 100 cases', () => {
    let runs = 0;
    fc.assert(
      fc.property(fc.integer(), fc.integer(), (a, b) => {
        runs++;
        return a + b === b + a;
      }),
    );
    expect(runs).toBeGreaterThanOrEqual(100);
  });
});
