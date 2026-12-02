import { describe, expect, it } from 'vitest';
import { poseFor, type PoseEvent } from './pose';

describe('poseFor (screens-look)', () => {
  it('nods on correct, tilts on a mistake, and does nothing on uncertain or a tracking loss', () => {
    const table: Record<PoseEvent, string> = { correct: 'nod', mistake: 'tilt', uncertain: 'none', 'tracking-loss': 'none' };
    for (const e of Object.keys(table) as PoseEvent[]) expect(poseFor(e), e).toBe(table[e]);
  });
});
