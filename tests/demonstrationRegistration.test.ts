import { describe, expect, it } from 'vitest';
import '../apps/abacus/index';
import '../apps/braille/index';
import '../apps/ghostwriter/index';
import '../apps/sign/index';
import { getAppRegistration } from '../skeleton/shell/appRegistry';

// first-run-fixes 5.6 to 5.8: which apps give the Skeleton a `demonstrate` hook. Abacus and Braille need one (a board and a dot cell cannot be derived from generic
// fields); Ghost Writer uses the strokes of its own guides and Bones Sign has nothing to generate (no sign is invented, sign-accuracy.md).

describe('the apps\' demonstrate hooks, through their registrations', () => {
  it('abacus and braille register one, ghostwriter and sign do not', () => {
    expect(typeof getAppRegistration('abacus')?.demonstrate).toBe('function');
    expect(typeof getAppRegistration('braille')?.demonstrate).toBe('function');
    expect(getAppRegistration('ghostwriter')?.demonstrate).toBeUndefined();
    expect(getAppRegistration('sign')?.demonstrate).toBeUndefined();
  });
});
