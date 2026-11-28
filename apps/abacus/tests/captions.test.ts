import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { InterpreterInput } from '../../../skeleton/index';
import { CAPTIONS, demoCaption, describeState, supportCaption } from '../captions';
import { initialState, interpreter } from '../interpreter';
import { valueOf } from '../soroban';
import type { AbacusState, BeadState, ContextInput, SupportLevel } from '../types';

const arbRod = fc.record({ upper: fc.constantFrom(0 as const, 1 as const), lower: fc.constantFrom(0 as const, 1 as const, 2 as const, 3 as const, 4 as const) });
const arbBeads: fc.Arbitrary<BeadState> = fc.tuple(arbRod, arbRod, arbRod);
const arbRods = fc.constantFrom<1 | 2 | 3>(1, 2, 3);

const withState = (beads: BeadState, rods: 1 | 2 | 3, support: SupportLevel = 'visible'): AbacusState => ({ ...initialState(), beads, start: beads, rods, support });

describe('describeState (Req 18.8)', () => {
  it('reads "Rod 0, ones: 3. Rod 1, tens: 1. Total 13." for the rods in use', () => {
    const beads: BeadState = [{ upper: 0, lower: 3 }, { upper: 0, lower: 1 }, { upper: 0, lower: 0 }];
    expect(describeState({ beads, rods: 2 })).toBe('Rod 0, ones: 3. Rod 1, tens: 1. Total 13.');
    expect(describeState({ beads, rods: 3 })).toBe('Rod 0, ones: 3. Rod 1, tens: 1. Rod 2, hundreds: 0. Total 13.');
    expect(describeState({ beads, rods: 1 })).toBe('Rod 0, ones: 3. Total 13.');
    expect(describeState({ beads: [{ upper: 1, lower: 4 }, { upper: 1, lower: 0 }, { upper: 1, lower: 2 }], rods: 3 })).toBe('Rod 0, ones: 9. Rod 1, tens: 5. Rod 2, hundreds: 7. Total 759.');
  });

  it('names each rod in use once, in order, with its own value and the total', () => {
    fc.assert(
      fc.property(arbBeads, arbRods, (beads, rods) => {
        const text = describeState({ beads, rods });
        expect(text).toMatch(/^(Rod [0-2], (ones|tens|hundreds): [0-9]\. )+Total [0-9]+\.$/);
        const names = ['ones', 'tens', 'hundreds'];
        const parts = [...text.matchAll(/Rod (\d), (\w+): (\d)\./g)];
        expect(parts).toHaveLength(rods);
        parts.forEach((m, i) => {
          expect(m[1]).toBe(String(i));
          expect(m[2]).toBe(names[i]);
          expect(Number(m[3])).toBe(5 * (beads[i]?.upper ?? 0) + (beads[i]?.lower ?? 0));
        });
        expect(text.endsWith(`Total ${valueOf(beads)}.`)).toBe(true);
      }),
    );
  });
});

describe('committed live-region text (Req 18.8, 14.1)', () => {
  const step = (s: AbacusState, i: InterpreterInput | ContextInput) => interpreter.step(s, i as InterpreterInput);
  const live = (s: AbacusState): string => ((interpreter.committed(s) as { live: { text: string } }).live.text);
  const ctx = (supportLevel: SupportLevel): ContextInput => ({ kind: 'context', t: 0, itemId: 'p', target: { kind: 'show', operands: [], start: 0, answer: 5, rods: 2 }, supportLevel, reason: 'start' });

  it('describes the beads after each move in visible, faded and outline modes', () => {
    for (const support of ['visible', 'faded', 'outline'] as const) {
      let s = step(initialState(), ctx(support)).state;
      s = step(s, { kind: 'key', t: 1, key: 'ArrowUp' }).state;
      s = step(s, { kind: 'key', t: 2, key: 'b' }).state;
      expect(live(s)).toBe('Rod 0, ones: 6. Rod 1, tens: 0. Total 6.');
    }
  });

  it('is empty in invisible mode, so the imagined abacus is never described', () => {
    const s = step(initialState(), ctx('invisible')).state;
    expect(live(s)).toBe('');
  });

  it('always matches describeState outside invisible mode', () => {
    fc.assert(fc.property(arbBeads, arbRods, fc.constantFrom<SupportLevel>('visible', 'faded', 'outline'), (beads, rods, support) => {
      const s = withState(beads, rods, support);
      expect(live(s)).toBe(describeState(s));
    }));
  });
});

describe('captions (Req 7.1, 13.4, 14.4, 8.6, 8.7)', () => {
  it('has the exact texts', () => {
    expect(CAPTIONS.outOfRange).toBe('That bead is already there');
    expect(CAPTIONS.ambiguous).toBe('I could not tell which finger moved');
    expect(CAPTIONS.noNumber).toBe('I did not catch a number. Try again');
    expect(supportCaption('faded')).toBe('Now the abacus is fainter');
    expect(supportCaption('outline')).toBe('Now the abacus is just an outline');
    expect(supportCaption('visible')).toBe('The abacus is fully back');
    expect(supportCaption('invisible')).toBe('Now the abacus is gone. Picture it in your head, then say or type the answer');
    expect(demoCaption('Push 1 ten up with your thumb', 1, 3)).toBe('Step 2 of 3: Push 1 ten up with your thumb');
  });

  it('gives every support level a different, non-empty caption', () => {
    const levels: SupportLevel[] = ['visible', 'faded', 'outline', 'invisible'];
    const texts = levels.map(supportCaption);
    expect(new Set(texts).size).toBe(4);
    for (const t of texts) expect(t.length).toBeGreaterThan(0);
  });

  it('numbers demo steps from 1 and keeps the step text unchanged', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), fc.integer({ min: 0, max: 8 }), fc.integer({ min: 1, max: 9 }), (step, i, n) => {
        const c = demoCaption(step, i, Math.max(n, i + 1));
        expect(c.startsWith(`Step ${i + 1} of `)).toBe(true);
        expect(c.endsWith(`: ${step}`)).toBe(true);
      }),
    );
  });
});
