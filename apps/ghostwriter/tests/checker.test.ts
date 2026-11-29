import fc from 'fast-check';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckResult, Item, NormalisedStrokes } from '../../../skeleton/index';
import { ATTEMPT_MAX_STROKES } from '../constants';
import { strokeChecker, targetFor } from '../checker';
import { hintFor } from '../hints';
import type { MistakeCode, Point, StepContext, Template, WriteTarget } from '../types';
import { normaliseStrokes } from '../../../skeleton/index';
import { glyphTemplates } from './lessonHelpers';
import { makeItem } from './itemHelpers';
import { drawnOf, FIXTURES, normT, seeded, strokeArb, strokesFrom, templateArb } from './templateHelpers';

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

});

describe('P6 on the authored Templates of lesson.json, with hand-written tables (task 9.4, Req 4.3, 18.7)', () => {
  // The tables are typed by hand, not computed from the matcher. Each pair is tried both ways: the first drawn against the second's Template and back.
  const glyphs = glyphTemplates();
  const targetFor = (glyph: string): WriteTarget => ({ glyph, templates: [glyphs.get(glyph) as Template], says: [], firstMistake: false });
  const draw = (glyph: string) => strokesFrom((glyphs.get(glyph) as Template).map((s) => s.points));
  const judge = (drawn: string, against: string) => strokeChecker.check(draw(drawn), targetFor(against));

  /** Different letters: a clear shape mistake either way. */
  const different: readonly (readonly [string, string])[] = [
    ['A', 'C'], ['A', 'B'], ['B', 'C'], ['A', 'a'], ['a', 'm'], ['m', 'p'], ['a', 'p'], ['A', 'm'],
    ['அ', 'ப்'], ['அ', 'ம்'], ['ம்', 'ப்'], ['மா', 'பா'], ['அ', 'மா'], ['ஆ', 'ப்'], ['A', 'அ'], ['C', 'ம்'],
  ];
  /** Letters that share a part of each other (one is the other with a stroke missing): a mistake of the shape or of the stroke count, never correct. */
  const sharing: readonly (readonly [string, string])[] = [['B', 'p'], ['C', 'a']];
  /** Close pairs: the same letter with and without its sign or dot: a mistake or uncertain, never correct. */
  const close: readonly (readonly [string, string])[] = [['அ', 'ஆ'], ['ம்', 'மா'], ['ப்', 'பா']];

  it.each(different)('%s and %s are shape mistakes both ways', (x, y) => {
    expect(judge(x, y)).toMatchObject({ status: 'mistake', mistake: { code: 'shape' } });
    expect(judge(y, x)).toMatchObject({ status: 'mistake', mistake: { code: 'shape' } });
  });

  it.each(sharing)('%s and %s are never taken for each other', (x, y) => {
    for (const r of [judge(x, y), judge(y, x)]) {
      expect(r.status).toBe('mistake');
      expect(r.status === 'mistake' && ['shape', 'stroke-count']).toContain(r.status === 'mistake' ? r.mistake.code : '');
    }
  });

  it.each(close)('%s and %s are never taken for each other', (x, y) => {
    for (const r of [judge(x, y), judge(y, x)]) expect(['mistake', 'uncertain']).toContain(r.status);
  });

  it('no Glyph is taken for any other Glyph: of all 132 ordered pairs, none is `correct` or `uncertain`', () => {
    for (const a of glyphs.keys()) for (const b of glyphs.keys()) if (a !== b) expect(judge(a, b).status, `${a} drawn for ${b}`).toBe('mistake');
  });

  it('every Glyph is correct against itself with the seeded wobble of a young hand (3% of the Glyph), and a dot is a good pulli', () => {
    for (const [glyph, nt] of glyphs) {
      for (let seed = 1; seed <= 5; seed++) {
        const rnd = seeded(seed * 17);
        const wobbled = nt.map((st) => st.points.map(([x, y]): Point => { const a = rnd() * 2 * Math.PI; return [x + 0.03 * Math.cos(a), y + 0.03 * Math.sin(a)]; }));
        // Keep the wobbled writing inside the unit square the Skeleton would normalise it into: the matcher works on normalised strokes.
        const raw = wobbled.map((points) => ({ source: 'touch' as const, points: points.map(([x, y], i) => ({ x, y, t: i * 10 })) }));
        const normalised = normaliseStrokes(raw);
        expect(normalised, glyph).not.toBeNull();
        expect(strokeChecker.check(normalised as NormalisedStrokes, targetFor(glyph)), `${glyph} seed ${seed}`).toEqual({ status: 'correct' });
      }
    }
    for (const glyph of ['ம்', 'ப்']) {
      const nt = glyphs.get(glyph) as Template;
      const tick = nt.at(-1) as Template[number];
      const centre = tick.points[Math.floor(tick.points.length / 2)] as Point;
      const lists = nt.map((st, i) => (i === nt.length - 1 ? ([centre, centre] as Point[]) : st.points));
      expect(strokeChecker.check(strokesFrom(lists), targetFor(glyph)), `${glyph} with a dot`).toEqual({ status: 'correct' });
    }
  });
});
