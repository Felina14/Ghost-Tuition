import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_RECAP_CHARS } from '../../../skeleton/index';
import type { SessionRecap } from '../../../skeleton/index';
import { RECAP_LABEL_CHARS, RECAP_LISTED_LABELS } from '../constants';
import { recapGenerator, shownLabel } from '../recap';

const recap = (o: Partial<SessionRecap> = {}): SessionRecap => ({ lessonId: 'abacus', coach: 'bones', learned: [], practise: [], totals: { attempts: 0, mistakes: 0 }, ...o });
const text = (r: SessionRecap): string => recapGenerator(r).plainText;
const len = (s: string): number => Array.from(s).length;

/** Distinct short labels "P01", "P02", ... so each one can be searched for in the text. */
const labels = (prefix: string, n: number): string[] => Array.from({ length: n }, (_, i) => `${prefix}${String(i + 1).padStart(2, '0')}`);

const arbLabel = fc.oneof(fc.string({ maxLength: 12 }), fc.string({ unit: 'binary', maxLength: 80 }), fc.constantFrom('12 + 13', '3 + 4', 'Show 7', 'Tamil தமிழ்', '😀 + 😀', 'line\nbreak', '   '));
const arbTotals = fc.record({ attempts: fc.integer({ min: 0, max: 100000 }), mistakes: fc.integer({ min: 0, max: 100000 }) });
const arbRecap: fc.Arbitrary<SessionRecap> = fc.record({
  lessonId: fc.string({ maxLength: 10 }),
  coach: fc.constantFrom('bones' as const, 'ghost' as const),
  learned: fc.array(arbLabel, { maxLength: 30 }),
  practise: fc.array(arbLabel, { maxLength: 30 }),
  totals: arbTotals,
});

describe('recap generator: examples (Req 16.1, 16.2, 16.4)', () => {
  it('names what was practised, what to try, and the totals', () => {
    expect(text(recap({ learned: ['12 + 13', '3 + 4'], practise: ['8 + 9'], totals: { attempts: 5, mistakes: 2 } }))).toBe(
      'You practised 12 + 13 and 3 + 4 today. Bones says well done! Next time, try: 8 + 9. You made 5 attempts and 2 slips, and slips are how we learn.',
    );
  });

  it('is kind when nothing was learned and still lists what to practise', () => {
    expect(text(recap({ practise: ['8 + 9', '3 + 4'], totals: { attempts: 3, mistakes: 3 } }))).toBe(
      'You gave the abacus a good try today. Next time, try: 8 + 9 and 3 + 4. You made 3 attempts and 3 slips, and slips are how we learn.',
    );
    const empty = text(recap());
    expect(empty).toContain('good try');
    expect(empty).toContain('no attempts');
  });

  it('chooses plurals from the numbers and names the ghost coach', () => {
    expect(text(recap({ learned: ['a'], totals: { attempts: 1, mistakes: 1 } }))).toContain('You made 1 attempt and 1 slip, and');
    expect(text(recap({ learned: ['a'], totals: { attempts: 2, mistakes: 0 } }))).toContain('You made 2 attempts and no slips.');
    expect(text(recap({ coach: 'ghost', learned: ['a'] }))).toContain('The ghost says well done!');
    expect(text(recap({ coach: 'bones', learned: ['a'] }))).toContain('Bones says well done!');
  });

  it('cleans labels: collapses spaces and cuts a long one with an ellipsis', () => {
    expect(shownLabel('  12 \n +   13 ')).toBe('12 + 13');
    const long = 'x'.repeat(100);
    expect(len(shownLabel(long))).toBe(RECAP_LABEL_CHARS);
    expect(shownLabel(long).endsWith('…')).toBe(true);
    expect(shownLabel('😀'.repeat(RECAP_LABEL_CHARS))).toBe('😀'.repeat(RECAP_LABEL_CHARS));
  });

  it('returns only plainText', () => {
    expect(Object.keys(recapGenerator(recap({ learned: ['a'] })))).toEqual(['plainText']);
  });
});

describe('A12: recap (Req 16.1 to 16.5, 20.13)', () => {
  it('gives the same text for the same recap, and never asks for a creative style', () => {
    fc.assert(
      fc.property(arbRecap, (r) => {
        const a = recapGenerator(r);
        const b = recapGenerator(structuredClone(r));
        expect(b).toEqual(a);
        expect(Object.keys(a)).toEqual(['plainText']);
        expect('creativeStyle' in a).toBe(false);
      }),
    );
  });

  it('stays within MAX_RECAP_CHARS for any labels, including 0 to 30 unicode labels and very long ones', () => {
    fc.assert(
      fc.property(arbRecap, (r) => {
        const t = text(r);
        expect(len(t)).toBeLessThanOrEqual(MAX_RECAP_CHARS);
        expect(t.trim().length).toBeGreaterThan(0);
      }),
    );
    const huge = recap({ learned: Array.from({ length: 30 }, () => 'é'.repeat(500)), practise: Array.from({ length: 30 }, () => '漢'.repeat(500)), totals: { attempts: 1e15, mistakes: 1e15 } });
    expect(len(text(huge))).toBeLessThanOrEqual(MAX_RECAP_CHARS);
  });

  it('names labels in manifest order, never skipping one, with learned before practise', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), arbTotals, (nl, np, totals) => {
        const learned = labels('L', nl);
        const practise = labels('P', np);
        const t = text(recap({ learned, practise, totals }));
        const found = (list: readonly string[]): number[] => list.map((l) => t.indexOf(l)).filter((i) => i >= 0);
        for (const list of [learned, practise]) {
          const pos = found(list);
          // The ones named are a prefix of the list, in order, each once.
          expect(pos).toEqual([...pos].sort((a, b) => a - b));
          expect(pos.length).toBe(Math.min(list.length, RECAP_LISTED_LABELS));
          for (const l of list.slice(0, pos.length)) expect(t.split(l).length - 1).toBe(1);
          if (list.length > RECAP_LISTED_LABELS) expect(t).toContain('and more');
        }
        if (nl > 0 && np > 0) expect(t.indexOf('L01')).toBeLessThan(t.indexOf('P01'));
      }),
    );
  });

  it('does not say "and more" when every label is named', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: RECAP_LISTED_LABELS }), fc.integer({ min: 0, max: RECAP_LISTED_LABELS }), (nl, np) => {
      expect(text(recap({ learned: labels('L', nl), practise: labels('P', np) }))).not.toContain('and more');
    }));
  });

  it('is kind and lists the practice Problems when nothing was learned, and says well done only when something was', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 12 }), fc.integer({ min: 0, max: 12 }), arbTotals, fc.constantFrom('bones' as const, 'ghost' as const), (nl, np, totals, coach) => {
        const t = text(recap({ coach, learned: labels('L', nl), practise: labels('P', np), totals }));
        if (nl === 0) {
          expect(t).toContain('good try');
          expect(t).not.toContain('well done');
        } else expect(t).toContain('well done');
        if (np > 0) expect(t).toContain('P01');
      }),
    );
  });

  it('puts the totals in plain words with the right plural', () => {
    fc.assert(
      fc.property(arbTotals, (totals) => {
        const t = text(recap({ learned: ['a'], totals }));
        const a = totals.attempts;
        const m = totals.mistakes;
        expect(t).toContain(a === 0 ? 'no attempts' : a === 1 ? '1 attempt ' : `${a} attempts`);
        expect(t).toContain(m === 0 ? 'no slips' : m === 1 ? '1 slip,' : `${m} slips`);
        expect(t).not.toMatch(/\b1 attempts/);
        expect(t).not.toMatch(/\b1 slips/);
      }),
    );
  });

  it('reads nothing but the Session_Recap fields: the lesson id never changes the text', () => {
    fc.assert(fc.property(arbRecap, fc.string({ maxLength: 20 }), (r, id) => text({ ...r, lessonId: id }) === text(r)));
  });
});
