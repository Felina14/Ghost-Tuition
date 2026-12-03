// The checker of rib-xylophone: the three statuses and the bounds of the value. fast-check runs each property 100 times (the shared setup).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item } from '../../../skeleton/index';
import { interpreter, MAX_VALUE, MIN_VALUE, onAppEvent } from '../checker';

const item = (target?: Record<string, unknown>): Item => ({ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 }, ...(target ? { target: target as never } : {}) });
const answered = (value: unknown) => ({ type: 'answered', payload: { value } as never });

describe('the checker', () => {
  it('is correct for the answer and a mistake for any other value', () => {
    fc.assert(fc.property(fc.integer({ min: MIN_VALUE, max: MAX_VALUE }), fc.integer({ min: MIN_VALUE, max: MAX_VALUE }), (answer, value) => {
      expect(onAppEvent(answered(value), item({ answer }))?.status).toBe(value === answer ? 'correct' : 'mistake');
    }));
  });

  it('is uncertain, never a mistake, when the item has no readable answer', () => {
    fc.assert(fc.property(fc.oneof(fc.constant(undefined), fc.string(), fc.double()), fc.integer(), (answer, value) => {
      fc.pre(!(typeof answer === 'number' && Number.isInteger(answer)));
      expect(onAppEvent(answered(value), item(answer === undefined ? undefined : { answer }))).toEqual({ status: 'uncertain' });
    }));
  });

  it('keeps the value between its bounds for any keys', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom('ArrowUp', 'ArrowDown', 'Enter', 'x')), (keys) => {
      let s = interpreter.initial();
      for (const key of keys) s = interpreter.step(s, { kind: 'key', t: 0, key }).state;
      expect(s.value).toBeGreaterThanOrEqual(MIN_VALUE);
      expect(s.value).toBeLessThanOrEqual(MAX_VALUE);
    }));
  });
});
