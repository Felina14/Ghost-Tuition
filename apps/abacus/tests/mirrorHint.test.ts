import { describe, expect, it } from 'vitest';
import { wrongRodHint } from '../hints';

// camera-mirror-fix, task 1.4 (bug 3, defect 1.8): the "wrong rod" hint is built from the expected rod only, so it tells the learner to move to the rod her
// hand is already over. Expected failure until task 4.5: `wrongRodHint(expected, actual, mirrored)` returns null when the rods match.

describe('camera-mirror-fix: the wrong-rod hint', () => {
  // repro of camera-mirror-fix 1.8 (P-M11). The cast is because the new signature does not exist yet.
  it.fails('is not given when the hand is already over the expected rod', () => {
    const hint = (wrongRodHint as unknown as (expected: number, actual: number, mirrored: boolean) => string | null)(0, 0, true);
    expect(hint).toBeNull();
  });
});
