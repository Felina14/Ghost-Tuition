import { describe, expect, it } from 'vitest';
import '../apps/abacus/index';
import { getAppRegistration } from '../skeleton/shell/appRegistry';

// first-run-fixes 5.6 to 5.8: which apps give the Skeleton a `demonstrate` hook. Abacus needs one (a board cannot be derived from generic fields).

describe('the apps\' demonstrate hooks, through their registrations', () => {
  it('abacus registers one', () => {
    expect(typeof getAppRegistration('abacus')?.demonstrate).toBe('function');
  });
});
