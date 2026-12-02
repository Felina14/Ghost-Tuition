import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CLEAN_MAX_HITS, START_LIVES } from '../game/constants';
import { attemptOfPayload, MAX_RUN_STARS, starsForRun, starsText } from '../game/stars';
import type { RunAttempt } from '../game/stars';
import { noticeFor } from '../rules';

const attemptArb = fc.record({ reachedGoal: fc.boolean(), hits: fc.integer({ min: 0, max: START_LIVES }), lives: fc.integer({ min: 0, max: START_LIVES }) });

/** Independent reference, written from the task text (3, 2, 1, 0), not from the implementation. */
function reference(a: RunAttempt): number {
  if (a.lives === 0) return 0;
  if (!a.reachedGoal) return 0;
  if (a.hits === 0) return 3;
  if (a.hits <= CLEAN_MAX_HITS) return 2;
  return 1;
}

describe('starsForRun (R15, Req 5.6)', () => {
  it('matches the reference for every attempt', () => {
    fc.assert(fc.property(attemptArb, (a) => { expect(starsForRun(a)).toBe(reference(a)); }));
  });

  it('is always a whole number from 0 to 3', () => {
    fc.assert(
      fc.property(fc.record({ reachedGoal: fc.boolean(), hits: fc.oneof(fc.integer(), fc.double()), lives: fc.oneof(fc.integer(), fc.double()) }), (a) => {
        const s = starsForRun(a);
        expect(Number.isInteger(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(MAX_RUN_STARS);
      }),
    );
  });

  it('never falls as hits fall (fewer hits, same or more stars)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.integer({ min: 1, max: START_LIVES }), fc.integer({ min: 0, max: 10 }), fc.integer({ min: 0, max: 10 }), (goal, lives, a, b) => {
        const [few, many] = a <= b ? [a, b] : [b, a];
        expect(starsForRun({ reachedGoal: goal, hits: few, lives })).toBeGreaterThanOrEqual(starsForRun({ reachedGoal: goal, hits: many, lives }));
      }),
    );
  });

  it('is 0 when the run ended with no lives left, whatever else', () => {
    fc.assert(fc.property(fc.boolean(), fc.integer({ min: 0, max: 10 }), (goal, hits) => { expect(starsForRun({ reachedGoal: goal, hits, lives: 0 })).toBe(0); }));
  });

  it('gives the known values', () => {
    expect(starsForRun({ reachedGoal: true, hits: 0, lives: 3 })).toBe(3);
    expect(starsForRun({ reachedGoal: true, hits: 1, lives: 2 })).toBe(2);
    expect(starsForRun({ reachedGoal: true, hits: 2, lives: 1 })).toBe(1);
    expect(starsForRun({ reachedGoal: false, hits: 3, lives: 0 })).toBe(0);
    expect(starsForRun({ reachedGoal: true, hits: NaN, lives: 3 })).toBe(1);
  });

  it('says the stars in words, so they never depend on a picture', () => {
    expect(starsText(2)).toBe('2 of 3 stars');
    expect(starsText(0)).toBe('0 of 3 stars');
  });

  it('reads a finished run from an event payload, and nothing from a bad one', () => {
    expect(attemptOfPayload({ hits: 1, lives: 2, rows: 12, goal: 12 })).toEqual({ reachedGoal: true, hits: 1, lives: 2 });
    expect(attemptOfPayload({ hits: 3, lives: 0, rows: 5, goal: 12 })).toEqual({ reachedGoal: false, hits: 3, lives: 0 });
    expect(attemptOfPayload({ hits: 1, lives: 2 })).toBeNull();
    expect(attemptOfPayload({ hits: 'x', lives: 2, rows: 1, goal: 1 })).toBeNull();
  });

  it('adds the stars to the coach line at the end of each run', () => {
    expect(noticeFor({ type: 'run_clean', payload: { hits: 0, lives: 3, score: 120, rows: 12, goal: 12 } }, null)).toBe('Clean run! 0 hits and a score of 120. 3 of 3 stars.');
    expect(noticeFor({ type: 'run_clean', payload: { hits: 1, lives: 2, score: 90, rows: 12, goal: 12 } }, null)).toBe('Clean run! 1 hit and a score of 90. 2 of 3 stars.');
    expect(noticeFor({ type: 'run_failed', payload: { hits: 2, lives: 1, score: 70, rows: 12, goal: 12, reason: 'hits' } }, null)).toBe('Your score was 70. 1 of 3 stars.');
    expect(noticeFor({ type: 'run_failed', payload: { hits: 3, lives: 0, score: 40, rows: 6, goal: 12, reason: 'lives' } }, null)).toBe('Your score was 40. 0 of 3 stars.');
  });
});
