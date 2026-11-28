import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_HINT_CHARS } from '../constants';
import { fit, HINTS, MISTAKE_CODES, movementPartOf } from '../hints';
import type { Direction } from '../handshape';
import { COMPONENTS } from '../handshape';
import { ZONES } from '../types';
import type { HandUse, Zone } from '../types';

const text = fc.string({ minLength: 1, maxLength: 400 }).filter((s) => s.trim().length > 0);
const zone = fc.constantFrom<Zone>(...ZONES);
const hands = fc.constantFrom<HandUse>('one', 'two');
const direction = fc.constantFrom<Direction>('open', 'curled', 'apart', 'together');
const cp = (s: string): number => Array.from(s).length;

describe('hint table (Req 4.3, 5.5)', () => {
  it('has exactly the closed set of codes, each entry building an event with its own code', () => {
    expect([...MISTAKE_CODES]).toEqual(['sign.hand', 'sign.location', 'sign.handshape', 'sign.movement', 'sign.face', 'answer.wrong']);
    expect(Object.keys(HINTS)).toEqual([...MISTAKE_CODES]);
  });

  it('writes the texts of the design for each code', () => {
    expect(HINTS['sign.hand']({ expected: 'one', actual: 'two' })).toEqual({ code: 'sign.hand', bodyPart: 'hands', expected: 'one hand', actual: 'both hands', hint: 'Use one hand for this sign.' });
    expect(HINTS['sign.hand']({ expected: 'two', actual: 'one' })).toMatchObject({ expected: 'both hands', actual: 'one hand', hint: 'Use both hands for this sign.' });
    expect(HINTS['sign.location']({ kind: 'zone', expected: 'chin', actual: 'chest' })).toEqual({ code: 'sign.location', bodyPart: 'right hand', expected: 'at your chin', actual: 'at your chest', hint: 'Move your hand to your chin.' });
    expect(HINTS['sign.location']({ kind: 'zone', expected: 'neutral', actual: 'forehead' })).toMatchObject({ expected: 'in front of you', actual: 'at your forehead', hint: 'Move your hand out in front of you.' });
    expect(HINTS['sign.location']({ kind: 'contact' })).toEqual({ code: 'sign.location', bodyPart: 'hands', expected: 'hands touching', actual: 'hands apart', hint: 'Bring your hands together.' });
    expect(HINTS['sign.handshape']({ finger: 'index finger', direction: 'open' })).toEqual({ code: 'sign.handshape', bodyPart: 'index finger', expected: 'more open', actual: 'more curled', hint: 'Watch your index finger: make it more open.' });
    expect(HINTS['sign.handshape']({ finger: 'thumb and index finger', direction: 'together' })).toMatchObject({ expected: 'closer together', actual: 'further apart', hint: 'Watch your thumb and index finger: make them closer together.' });
    expect(HINTS['sign.movement']({ part: 'right hand' })).toEqual({ code: 'sign.movement', bodyPart: 'right hand', expected: 'the path Bones showed', actual: 'a different path', hint: 'Watch the demonstration again, then move your right hand along the same path.' });
    expect(HINTS['sign.face']({ say: 'eyebrows up' })).toEqual({ code: 'sign.face', bodyPart: 'face', expected: 'eyebrows up', actual: 'a different expression', hint: "Look at Bones's face and copy it." });
    expect(HINTS['answer.wrong']({ gloss: 'hello', heard: 'yes' })).toEqual({ code: 'answer.wrong', bodyPart: 'answer', expected: 'hello', actual: 'yes', hint: 'Not this one. Watch again and have another go.' });
  });

  it('uses a reviewed `say` text in the handshape and movement hints only when it is present', () => {
    expect(HINTS['sign.handshape']({ finger: 'index finger', direction: 'open', say: 'a flat hand' }).hint).toBe('Look at your hand shape: a flat hand');
    expect(HINTS['sign.movement']({ part: 'right hand', say: 'Move in a small circle.' }).hint).toBe('Watch the demonstration again. Move in a small circle.');
    expect(HINTS['sign.handshape']({ finger: 'index finger', direction: 'open' }).hint).not.toContain('Look at your hand shape');
  });

  it('every code, for any detail, gives a complete event: its own code, non-empty fields, and a hint of at most MAX_HINT_CHARS characters', () => {
    const all = fc.oneof(
      fc.record({ k: fc.constant('sign.hand' as const), d: fc.record({ expected: hands, actual: hands }) }),
      fc.record({ k: fc.constant('sign.location' as const), d: fc.oneof(fc.record({ kind: fc.constant('zone' as const), expected: zone, actual: zone }), fc.constant({ kind: 'contact' as const })) }),
      fc.record({ k: fc.constant('sign.handshape' as const), d: fc.record({ finger: fc.constantFrom(...COMPONENTS), direction, say: fc.option(text, { nil: undefined }) }, { requiredKeys: ['finger', 'direction'] }) }),
      fc.record({ k: fc.constant('sign.movement' as const), d: fc.record({ part: text, say: fc.option(text, { nil: undefined }) }, { requiredKeys: ['part'] }) }),
      fc.record({ k: fc.constant('sign.face' as const), d: fc.record({ say: text }) }),
      fc.record({ k: fc.constant('answer.wrong' as const), d: fc.record({ gloss: text, heard: text }) }),
    );
    fc.assert(
      fc.property(all, ({ k, d }) => {
        const e = (HINTS[k] as (x: unknown) => ReturnType<(typeof HINTS)['sign.hand']>)(d);
        expect(e.code).toBe(k);
        for (const f of [e.bodyPart, e.expected, e.actual, e.hint]) {
          expect(f.trim().length).toBeGreaterThan(0);
          expect(cp(f)).toBeLessThanOrEqual(MAX_HINT_CHARS);
        }
        expect(Object.keys(e).sort()).toEqual(['actual', 'bodyPart', 'code', 'expected', 'hint']);
      }),
    );
  });

  it('every handshape direction has a word and its opposite, and the two differ', () => {
    fc.assert(
      fc.property(direction, (dir) => {
        const e = HINTS['sign.handshape']({ finger: 'thumb', direction: dir });
        expect(e.expected).not.toBe(e.actual);
      }),
    );
  });
});

describe('fit and movementPartOf', () => {
  it('fit never returns more than the limit, leaves a short text as it is, and ends a cut text with an ellipsis', () => {
    fc.assert(
      fc.property(text, fc.integer({ min: 4, max: 120 }), (s, max) => {
        const out = fit(s, max);
        expect(cp(out)).toBeLessThanOrEqual(max);
        if (cp(s.trim()) <= max) expect(out).toBe(s.trim());
        else expect(out.endsWith('…')).toBe(true);
      }),
    );
  });

  it('fit cuts at a word end when there is one in the second half', () => {
    expect(fit('one two three four five six seven', 20)).toBe('one two three four…');
  });

  it('movementPartOf picks the largest contribution, the first on a tie, and "arm" when there is none', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ part: fc.string({ minLength: 1, maxLength: 6 }), contribution: fc.integer({ min: 0, max: 5 }) }), { minLength: 1, maxLength: 6 }), (list) => {
        const max = Math.max(...list.map((c) => c.contribution));
        expect(movementPartOf(list)).toBe(list.find((c) => c.contribution === max)?.part);
      }),
    );
    expect(movementPartOf([])).toBe('arm');
  });
});
