import { describe, expect, it } from 'vitest';
import { HOME_ARRIVAL_STORAGE_KEY } from '../constants';
import { ARRIVAL_STEPS, arrivalEndMs, arrivalSteps, shouldArrive, type ArrivalStorage } from './arrival';

function memory(): ArrivalStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

describe('arrival once per visit (P23)', () => {
  it('runs on the first load, then never again in the same visit, including after going back', () => {
    const storage = memory();
    expect(shouldArrive(storage, true)).toBe(true);
    expect(storage.data.has(HOME_ARRIVAL_STORAGE_KEY)).toBe(true);
    // Back from an app: the Hub is built again against the same sessionStorage.
    expect(shouldArrive(storage, true)).toBe(false);
    expect(shouldArrive(storage, true)).toBe(false);
  });

  it('a new visit (empty storage) runs it again', () => {
    expect(shouldArrive(memory(), true)).toBe(true);
  });

  it('without motion it does not run, but the visit is marked so a late motion-on does not play it', () => {
    const storage = memory();
    expect(shouldArrive(storage, false)).toBe(false);
    expect(storage.data.has(HOME_ARRIVAL_STORAGE_KEY)).toBe(true);
    expect(shouldArrive(storage, true)).toBe(false);
  });

  it('storage that throws counts as already arrived', () => {
    const boom = (): never => {
      throw new Error('blocked');
    };
    expect(shouldArrive({ getItem: boom, setItem: () => undefined }, true)).toBe(false);
    expect(shouldArrive({ getItem: () => null, setItem: boom }, true)).toBe(false);
  });
});

describe('arrival steps (P24)', () => {
  /** Brief and Req 6.2, as literals: about 1.5 s, between 1.2 s and 1.8 s; "Ghost Tuition" has 12 letters. */
  it('has a step per letter of "Ghost Tuition", Bones rising and two lanterns, ending between 1200 and 1800 ms', () => {
    expect(ARRIVAL_STEPS.filter((s) => s.what === 'letter')).toHaveLength(12);
    expect(ARRIVAL_STEPS.filter((s) => s.what === 'bones')).toHaveLength(1);
    expect(ARRIVAL_STEPS.filter((s) => s.what === 'lanterns')).toHaveLength(2);
    const end = arrivalEndMs(ARRIVAL_STEPS);
    expect(end).toBeGreaterThanOrEqual(1200);
    expect(end).toBeLessThanOrEqual(1800);
    expect(end).toBe(1500);
  });

  it('letters drop one by one in order, and lanterns light after Bones has risen', () => {
    const letters = ARRIVAL_STEPS.filter((s) => s.what === 'letter');
    letters.forEach((s, i) => {
      expect(s.index).toBe(i);
      if (i > 0) expect(s.at).toBeGreaterThan((letters[i - 1] as { at: number }).at);
    });
    const bones = ARRIVAL_STEPS.find((s) => s.what === 'bones');
    for (const l of ARRIVAL_STEPS.filter((s) => s.what === 'lanterns')) expect(l.at).toBeGreaterThanOrEqual((bones?.at ?? 0) + (bones?.ms ?? 0));
  });

  it('counts only non-space characters', () => {
    expect(arrivalSteps('A B  C').filter((s) => s.what === 'letter')).toHaveLength(3);
  });
});
