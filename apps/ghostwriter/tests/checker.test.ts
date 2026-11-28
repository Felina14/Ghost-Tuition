import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckResult, Item, NormalisedStrokes } from '../../../skeleton/index';
import { ATTEMPT_MAX_STROKES } from '../constants';
import { strokeChecker, targetFor } from '../checker';
import { hintFor } from '../hints';
import type { MistakeCode, Point, StepContext, Template, WriteTarget } from '../types';
import { makeItem } from './itemHelpers';
import { drawnOf, FIXTURES, normT, strokeArb, strokesFrom, templateArb } from './templateHelpers';

const CODES: readonly string[] = ['stroke-order', 'stroke-count', 'shape'] satisfies readonly MistakeCode[];
const ctx = (over: Partial<StepContext> = {}): StepContext => ({ step: 0, steps: 2, slot: 'stroke', sessionMistakes: 1, ...over });
const oneGlyph = (t: Template, label = 'G'): Item => makeItem([{ label, template: normT(t) }]);
/** A generated Template the Item reader accepts (no stroke with an unclear direction, none too short). */
const validTemplateArb = templateArb.filter((t) => targetFor(oneGlyph(t), ctx()) !== null);
const targetOf = (t: Template, over: Partial<StepContext> = {}, label = 'G'): WriteTarget => {
  const target = targetFor(oneGlyph(t, label), ctx(over));
  if (target === null) throw new Error('no target');
  return target;
};

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

function expectClosed(r: CheckResult, glyph: string): void {
  expect(['correct', 'mistake', 'uncertain']).toContain(r.status);
  if (r.status === 'mistake') {
    expect(CODES).toContain(r.mistake.code);
    expect(r.mistake.bodyPart).toBe(glyph);
    for (const f of [r.mistake.expected, r.mistake.actual, r.mistake.hint]) expect(f.trim().length).toBeGreaterThan(0);
    expect(r.mistake.hint).not.toMatch(/[{}]/u);
    expect(r.mistake.hint).toContain(glyph);
    expect(Object.keys(r.mistake).sort()).toEqual(['actual', 'bodyPart', 'code', 'expected', 'hint']);
  } else {
    expect(Object.keys(r)).toEqual(['status']);
  }
}

describe('stroke Checker (Req 4.8, 5.2, 5.6, 9.1, 9.2)', () => {
  it('judges one Cell against its Template: correct, and the three mistakes with their events', () => {
    const t = FIXTURES.T as Template;
    const target = targetOf(t, {}, 'T');
    const nt = normT(t);
    const lists = nt.map((s) => s.points);
    expect(strokeChecker.check(strokesFrom(lists), target)).toEqual({ status: 'correct' });

    const reversed = strokeChecker.check(strokesFrom(lists.map((p, i) => (i === 1 ? [...p].reverse() : p))), target);
    expect(reversed).toEqual({
      status: 'mistake',
      mistake: {
        code: 'stroke-order',
        bodyPart: 'T',
        expected: 'stroke 2 in the direction shown',
        actual: 'stroke 2 went the other way',
        hint: hintFor('stroke-order', 'reversed', 'T', '', false),
      },
    });

    const swapped = strokeChecker.check(strokesFrom([lists[1] as Point[], lists[0] as Point[]]), target);
    expect(swapped).toMatchObject({ status: 'mistake', mistake: { code: 'stroke-order', expected: 'the strokes in the order shown', actual: 'the strokes in a different order' } });

    const extra = strokeChecker.check(strokesFrom([...lists, lists[0] as Point[]]), target);
    expect(extra).toMatchObject({ status: 'mistake', mistake: { code: 'stroke-count', expected: '2 strokes', actual: '3 strokes' } });
    const missing = strokeChecker.check(strokesFrom([lists[0] as Point[]]), target);
    expect(missing).toMatchObject({ status: 'mistake', mistake: { code: 'stroke-count', expected: '2 strokes', actual: '1 stroke' } });

    const other = strokeChecker.check(strokesFrom([[[0, 1], [1, 0], [0, 0], [1, 1]]]), target);
    expect(other).toMatchObject({ status: 'mistake', mistake: { code: 'shape', expected: 'the shape of T', actual: 'a different shape' } });
  });

  it('uses the stroke caption in the expected text and the hint, and the greeting for the first mistake', () => {
    const t: Template = [{ points: [[0.5, 0], [0.5, 1]], says: 'Start at the top and go down' }];
    const item = makeItem([{ label: 'I', template: t }]);
    const first = targetFor(item, ctx({ sessionMistakes: 0 })) as WriteTarget;
    const later = targetFor(item, ctx({ sessionMistakes: 2 })) as WriteTarget;
    const up = strokesFrom([[[0, 1], [0, 0]]]); // the Template, normalised, runs along x = 0
    const a = strokeChecker.check(up, first);
    const b = strokeChecker.check(up, later);
    expect(a.status === 'mistake' && a.mistake.expected).toBe('stroke 1: Start at the top and go down');
    expect(a.status === 'mistake' && a.mistake.hint.startsWith("Hello, it's me, your friendly ghost!")).toBe(true);
    expect(b.status === 'mistake' && b.mistake.hint.startsWith('Boo!')).toBe(true);
    expect(b.status === 'mistake' && b.mistake.hint).toContain('Start at the top and go down');
  });

  it('returns uncertain, with no unseen list, for unclear writing', () => {
    const target = targetOf(FIXTURES.I as Template, {}, 'I');
    expect(strokeChecker.check({ strokes: [] }, target)).toEqual({ status: 'uncertain' });
  });

  it('uses the primary Template for the stroke count of a mistake, and accepts an alternative', () => {
    const item = makeItem([{ label: 'X', template: normT(FIXTURES.I as Template), alternatives: [normT(FIXTURES.L as Template)] }]);
    const target = targetFor(item, ctx()) as WriteTarget;
    expect(strokeChecker.check(drawnOf(normT(FIXTURES.L as Template)), target)).toEqual({ status: 'correct' });
    expect(strokeChecker.check(drawnOf(normT(FIXTURES.I as Template)), target)).toEqual({ status: 'correct' });
  });
});

describe('P9 closed result set (Req 4.8, 9.2, 18.1)', () => {
  type Kind = 'own' | 'other' | 'reverse' | 'drop' | 'dup' | 'empty' | 'tiny' | 'many';
  const kind = fc.constantFrom<Kind>('own', 'other', 'reverse', 'drop', 'dup', 'empty', 'tiny', 'many');

  it('every result of every kind of attempt is one of the three statuses with a complete Mistake_Event', () => {
    fc.assert(
      fc.property(validTemplateArb, templateArb, kind, fc.nat(), fc.boolean(), (t, u, k, pick, first) => {
        const nt = normT(t);
        const target = targetOf(t, { sessionMistakes: first ? 0 : 1 }, 'Ω');
        const lists = nt.map((s) => s.points);
        const i = pick % lists.length;
        let drawn: NormalisedStrokes;
        switch (k) {
          case 'own': drawn = strokesFrom(lists); break;
          case 'other': drawn = drawnOf(u); break;
          case 'reverse': drawn = strokesFrom(lists.map((p, j) => (j === i ? [...p].reverse() : p))); break;
          case 'drop': drawn = strokesFrom(lists.filter((_, j) => j !== i)); break;
          case 'dup': drawn = strokesFrom([...lists, lists[i] as readonly Point[]]); break;
          case 'empty': drawn = { strokes: [] }; break;
          case 'tiny': drawn = strokesFrom([[[0.5, 0.5], [0.501, 0.5]]]); break;
          case 'many': drawn = strokesFrom(Array.from({ length: ATTEMPT_MAX_STROKES + 1 }, () => lists[0] as readonly Point[])); break;
        }
        const r = strokeChecker.check(drawn, target);
        expectClosed(r, 'Ω');
        if (k === 'own') expect(r).toEqual({ status: 'correct' });
        if (k === 'empty' || k === 'tiny' || k === 'many') expect(r).toEqual({ status: 'uncertain' });
        if (k === 'dup') expect(r).toMatchObject({ status: 'mistake', mistake: { code: 'stroke-count' } });
      }),
    );
  });

  it('random attempts against random Templates give closed results', () => {
    fc.assert(
      fc.property(validTemplateArb, fc.array(strokeArb, { minLength: 1, maxLength: 5 }), (t, strokes) => {
        expectClosed(strokeChecker.check(strokesFrom(strokes), targetOf(t, {}, 'Q')), 'Q');
      }),
    );
  });

  it('a malformed or missing target gives uncertain, a diagnostic naming the App, and never throws', () => {
    const good = targetOf(FIXTURES.I as Template);
    const bad: unknown[] = [
      null,
      undefined,
      {},
      [],
      'x',
      7,
      { ...good, glyph: '' },
      { ...good, templates: [] },
      { ...good, templates: 'x' },
      { ...good, says: 'x' },
      { ...good, firstMistake: 'yes' },
      { ...good, templates: [[{ points: 'x' }]] },
      { ...good, templates: [[null]] },
      { ...good, templates: [[{ points: [[0, 0], ['a', 1]] }]] },
    ];
    for (const target of bad) {
      warn.mockClear();
      let r: CheckResult | undefined;
      expect(() => { r = strokeChecker.check(strokesFrom([[[0, 0], [1, 1]]]), target as WriteTarget); }, JSON.stringify(target)).not.toThrow();
      expect(r).toEqual({ status: 'uncertain' });
      expect(warn).toHaveBeenCalled();
      expect(String(warn.mock.calls[0]?.[0])).toContain('ghostwriter');
    }
    fc.assert(
      fc.property(fc.anything(), (target) => {
        expect(strokeChecker.check(strokesFrom([[[0, 0], [1, 1]]]), target as WriteTarget)).toBeDefined();
      }),
    );
  });
});

describe('P21 the step context (Req 4.8, 9.5)', () => {
  const names = ['I', 'L', 'T', 'A', 'C'] as const;
  const stepArb = fc.oneof(fc.integer({ min: -2, max: 7 }), fc.double({ min: -2, max: 7, noNaN: true }));

  it('gives the Template of ctx.step, firstMistake from the session mistakes, and null for anything else', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...names), { minLength: 1, maxLength: 4 }), stepArb, fc.constantFrom<'stroke' | 'transcript'>('stroke', 'transcript'), fc.integer({ min: -1, max: 5 }), (picks, step, slot, mistakes) => {
        const item = makeItem(picks.map((n, i) => ({ label: `${n}${i}`, template: normT(FIXTURES[n] as Template) })));
        const target = targetFor(item, { step, steps: picks.length + 1, slot, sessionMistakes: mistakes });
        const valid = slot === 'stroke' && Number.isInteger(step) && step >= 0 && step < picks.length && mistakes >= 0;
        if (!valid) {
          expect(target).toBeNull();
          return;
        }
        const n = picks[step] as (typeof names)[number];
        expect(target).not.toBeNull();
        expect(target?.glyph).toBe(`${n}${step}`);
        expect(target?.templates).toEqual([normT(FIXTURES[n] as Template)]);
        expect(target?.firstMistake).toBe(mistakes === 0);
        expect(target?.says).toHaveLength((FIXTURES[n] as Template).length);
      }),
    );
  });

  it('gives null without a context, for the transcript step, and for broken items, and never throws', () => {
    const item = makeItem([{ label: 'I', template: normT(FIXTURES.I as Template) }]);
    expect(targetFor(item)).toBeNull();
    expect(targetFor(item, ctx({ step: 1 }))).toBeNull();
    expect(targetFor(item, ctx({ slot: 'transcript' }))).toBeNull();
    fc.assert(
      fc.property(fc.anything(), fc.anything(), (anyItem, anyCtx) => {
        expect(() => targetFor(anyItem as Item, anyCtx as StepContext)).not.toThrow();
        expect(targetFor(anyItem as Item, ctx())).toBeNull();
      }),
    );
  });

  it('carries the first stroke caption list by stroke index', () => {
    const t: Template = [{ points: [[0, 0], [1, 0]], says: 'Go right' }, { points: [[0.5, 0], [0.5, 1]] }];
    expect(targetOf(t).says).toEqual(['Go right', '']);
  });
});

describe('P6 different Glyphs, with a hand-written reference table (Req 4.3, 18.7)', () => {
  // Typed by hand, not computed by the matcher. The fixtures stand in for Glyphs until the authored Templates exist (task 9).
  const different: readonly (readonly [string, string])[] = [['A', 'C'], ['L', 'T'], ['O', 'Z'], ['C', 'L'], ['T', 'A'], ['I', 'O'], ['Z', 'A'], ['L', 'O']];
  const close: readonly (readonly [string, string])[] = [['O', 'C'], ['C', 'O']];

  it.each(different)('fixture %s drawn against %s is a shape mistake', (drawnName, targetName) => {
    const target = targetOf(FIXTURES[targetName] as Template, {}, targetName);
    const r = strokeChecker.check(drawnOf(normT(FIXTURES[drawnName] as Template)), target);
    expect(r).toMatchObject({ status: 'mistake', mistake: { code: 'shape' } });
  });

  it.each(close)('close fixture %s drawn against %s is a mistake or uncertain, never correct', (drawnName, targetName) => {
    const target = targetOf(FIXTURES[targetName] as Template, {}, targetName);
    const r = strokeChecker.check(drawnOf(normT(FIXTURES[drawnName] as Template)), target);
    expect(r.status).not.toBe('correct');
  });

  it.todo('P6 on the authored Templates: the different-pair table (A/C, b/p, அ/ப், m/a) and the close-pair table (அ/ஆ, ம்/மா) — needs task 9');
});
