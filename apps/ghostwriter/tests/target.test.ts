import { describe, expect, it } from 'vitest';
import type { Item } from '../../../skeleton/index';
import { MAX_TEMPLATE_STROKES } from '../constants';
import { readCells, readSay, readStrokeStep } from '../target';
import { directionClass } from '../templates';
import type { Point, Template } from '../types';
import { makeItem, withField } from './itemHelpers';
import { FIXTURES, normT, tpl } from './templateHelpers';

const L = FIXTURES.L as Template;
const T = FIXTURES.T as Template;
const word = (): Item => makeItem([{ label: 'L', template: L }, { label: 'T', template: T }], { language: 'en-IN', forms: ['lot'] });
const mutateStep = (item: Item, index: number, patch: Record<string, unknown>): Item => {
  const steps = ((item as unknown as { steps: Record<string, unknown>[] }).steps).map((s, i) => (i === index ? { ...s, ...patch } : s));
  return withField(item, 'steps', steps);
};

describe('readCells (Req 3.3, 3.4, 3.5, 3.9)', () => {
  it('reads a valid word Item: glyphs, normalised Templates and the Say_Target', () => {
    const cells = readCells(word());
    expect(cells?.glyphs).toEqual(['L', 'T']);
    expect(cells?.steps.map((s) => s.label)).toEqual(['L', 'T']);
    expect(cells?.steps[0]?.templates[0]).toEqual(normT(L));
    expect(cells?.say).toEqual({ language: 'en-IN', forms: ['lot'] });
  });

  it('reads alternatives after the primary', () => {
    const item = makeItem([{ label: 'L', template: L, alternatives: [T] }]);
    const step = readCells(item)?.steps[0];
    expect(step?.templates).toEqual([normT(L), normT(T)]);
  });

  it('keeps stroke captions', () => {
    const item = makeItem([{ label: 'I', template: [{ points: [[0.5, 0], [0.5, 1]], says: 'Go down' }] }]);
    expect(readCells(item)?.steps[0]?.templates[0]?.[0]?.says).toBe('Go down');
  });

  it('rejects an Item with no steps, a missing transcript step, two transcript steps, or a transcript step first', () => {
    const base = word();
    const steps = (base as unknown as { steps: unknown[] }).steps;
    expect(readCells(withField(base, 'steps', undefined))).toBeNull();
    expect(readCells(withField(base, 'steps', []))).toBeNull();
    expect(readCells(withField(base, 'steps', steps.slice(0, -1)))).toBeNull();
    expect(readCells(withField(base, 'steps', [...steps, steps[steps.length - 1]]))).toBeNull();
    expect(readCells(withField(base, 'steps', [steps[2], steps[0], steps[1]]))).toBeNull();
    expect(readCells(withField(base, 'steps', 'nope'))).toBeNull();
  });

  it('rejects glyphs that differ from the stroke-step labels', () => {
    const base = word();
    expect(readCells(withField(base, 'target', { ...(base.target as object), glyphs: ['L'] }))).toBeNull();
    expect(readCells(withField(base, 'target', { ...(base.target as object), glyphs: ['L', 'X'] }))).toBeNull();
    expect(readCells(withField(base, 'target', { ...(base.target as object), glyphs: undefined }))).toBeNull();
  });

  it('rejects a bad label, guide, point, coordinate or caption', () => {
    const base = word();
    const good = { strokes: [{ points: [[0, 0], [1, 1]] }] };
    expect(readCells(mutateStep(base, 0, { label: '' }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { label: 5 }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: undefined }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0]] }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0], [1.5, 1]] }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0], [-0.1, 1]] }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0], [Number.NaN, 1]] }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0], [1]] }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: { strokes: [{ points: [[0, 0], [1, 1]], says: 4 }] } }))).toBeNull();
    expect(readCells(mutateStep(base, 0, { guide: good, label: 'L' }))).not.toBeNull(); // sanity: a plain diagonal is a valid Template
  });

  it('rejects more strokes than MAX_TEMPLATE_STROKES', () => {
    const many = Array.from({ length: MAX_TEMPLATE_STROKES + 1 }, (_, i): { points: Point[] } => ({ points: [[0, i / 10], [1, i / 10]] }));
    expect(readCells(mutateStep(word(), 0, { guide: { strokes: many } }))).toBeNull();
    const ok = many.slice(0, MAX_TEMPLATE_STROKES);
    expect(readCells(mutateStep(word(), 0, { guide: { strokes: ok } }))).not.toBeNull();
  });

  it('rejects a Template that cannot be normalised, has a stroke that is too short, or has a weak stroke', () => {
    expect(readCells(mutateStep(word(), 0, { guide: { strokes: [{ points: [[0.5, 0.5], [0.5, 0.51]] }] } }))).toBeNull();
    // A stroke that goes out and comes back by a nearby but different path: its direction is neither clear nor symmetric.
    const weakPoints: Point[] = [[0, 0], [1, 0], [0.2, 0.2]];
    expect(directionClass(weakPoints)).toBe('weak');
    const weak = { strokes: [{ points: weakPoints }] };
    expect(readCells(mutateStep(word(), 0, { guide: weak }))).toBeNull();
    // Another stroke 0.01 long beside a long one is too short to count as a stroke.
    const short = { strokes: [{ points: [[0, 0], [1, 0]] }, { points: [[0.5, 0.5], [0.5, 0.51]] }] };
    expect(readCells(mutateStep(word(), 0, { guide: short }))).toBeNull();
  });

  it('rejects an invalid alternative', () => {
    expect(readCells(mutateStep(word(), 0, { alternatives: 'x' }))).toBeNull();
    expect(readCells(mutateStep(word(), 0, { alternatives: [[{ points: [[0, 0]] }]] }))).toBeNull();
  });

  it('never throws for odd input', () => {
    for (const v of [null, undefined, 0, 'x', [], {}, [null], [{}], { slot: 'stroke' }]) {
      expect(() => readCells(withField(word(), 'steps', v))).not.toThrow();
      expect(() => readCells(withField(word(), 'target', v))).not.toThrow();
    }
  });
});

describe('readSay (Req 3.5, 8.3)', () => {
  it('reads language and forms', () => {
    expect(readSay(makeItem([{ label: 'L', template: L }], { language: 'ta-IN', forms: ['அம்மா', 'amma'] }))).toEqual({ language: 'ta-IN', forms: ['அம்மா', 'amma'] });
  });

  it('rejects a missing, empty or malformed Say_Target and an unknown language', () => {
    const base = word();
    const say = (v: unknown): Item => withField(base, 'target', { ...(base.target as object), say: v });
    expect(readSay(withField(base, 'target', undefined))).toBeNull();
    expect(readSay(say(undefined))).toBeNull();
    expect(readSay(say({ language: 'en-IN', forms: [] }))).toBeNull();
    expect(readSay(say({ language: 'en-IN', forms: [''] }))).toBeNull();
    expect(readSay(say({ language: 'en-IN', forms: [3] }))).toBeNull();
    expect(readSay(say({ language: 'fr-FR', forms: ['a'] }))).toBeNull();
    expect(readSay(say({ forms: ['a'] }))).toBeNull();
    expect(readSay(say('apple'))).toBeNull();
  });
});

describe('readStrokeStep', () => {
  it('reads one stroke step by index and refuses the transcript step, out-of-range and non-integer indexes', () => {
    const item = word();
    expect(readStrokeStep(item, 1)?.label).toBe('T');
    expect(readStrokeStep(item, 2)).toBeNull(); // the transcript step
    expect(readStrokeStep(item, 3)).toBeNull();
    expect(readStrokeStep(item, -1)).toBeNull();
    expect(readStrokeStep(item, 0.5)).toBeNull();
    expect(readStrokeStep(item, Number.NaN)).toBeNull();
  });

  it('judges only the asked step: another step may be broken', () => {
    const broken = mutateStep(word(), 1, { guide: { strokes: [] } });
    expect(readStrokeStep(broken, 0)?.label).toBe('L');
    expect(readStrokeStep(broken, 1)).toBeNull();
    expect(readCells(broken)).toBeNull();
  });
});

describe('fixtures as Items', () => {
  it('every fixture, once normalised, is a valid Template for readCells', () => {
    for (const [name, t] of Object.entries(FIXTURES)) {
      const item = makeItem([{ label: name, template: normT(t) }]);
      expect(readCells(item), name).not.toBeNull();
    }
    expect(tpl([[0, 0], [1, 1]])).toHaveLength(1);
  });
});
