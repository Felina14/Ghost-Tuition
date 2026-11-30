import { describe, expect, it } from 'vitest';
import { MIN_STROKE_EXTENT, parseManifest, printManifest } from '../../../skeleton/index';
import type { Item, ItemStep, LessonManifest } from '../../../skeleton/index';
import { MAX_TEMPLATE_STROKES, TEMPLATE_MIN_POINTS } from '../constants';
import { readCells, readSay } from '../target';
import { directionClass, normaliseTemplate, pathLength } from '../templates';
import type { Point, Template } from '../types';
import { glyphTemplates, itemById, LESSON_TEXT, loadManifest } from './lessonHelpers';

// P15: lesson.json (app-ghostwriter tasks 9.1 to 9.3). The checks are written from the requirements, not from the file.

const m: LessonManifest = loadManifest();
const TAMIL = /[\u0B80-\u0BFF]/u;
const stepsOf = (item: Item): readonly ItemStep[] => item.steps ?? [];
const strokeSteps = (item: Item): readonly ItemStep[] => stepsOf(item).filter((s) => s.slot === 'stroke');
const target = (item: Item): Record<string, unknown> => (item.target ?? {}) as Record<string, unknown>;

describe('P15 the manifest (Req 1.2 to 1.9)', () => {
  it('parses and prints through the Skeleton, and the file is the canonical text', () => {
    const r = parseManifest(LESSON_TEXT, { recordingPaths: new Set() });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(printManifest(r.manifest)).toBe(LESSON_TEXT);
    const again = parseManifest(printManifest(r.manifest), { recordingPaths: new Set() });
    expect(again.ok && again.manifest).toEqual(r.manifest);
  });

  it('has the identity, inputs, languages and support levels of the requirements', () => {
    expect(m.id).toBe('ghostwriter');
    expect(m.title).toBe('Ghost Writer');
    expect(m.icon).toBe('pencil');
    expect(m.coach).toBe('ghost');
    expect(m.practiceTest).toBe(true);
    expect(m.landmarkers).toEqual(['hands']);
    expect(m.normalisation).toBe('hand');
    expect(m.requiredHands).toEqual(['right']);
    expect(m.inputs).toEqual(['touch', 'air', 'voice']);
    expect(m.penHand).toBe('right');
    expect(m.speechLanguages).toEqual(['en-IN', 'ta-IN']);
    expect(m.supportLevels).toEqual(['traced', 'dotted', 'free']);
    expect(m.guideModes).toEqual({ traced: 'full', dotted: 'dotted', free: 'none' });
    expect(m.requiresCitation).toBeUndefined();
    expect(m.featured).toBeUndefined();
  });

  it('has an audience of 1 to 40 characters naming children aged 4 to 8, and the practice-companion note once, as the first lesson note and not in the description', () => {
    expect((m.audience ?? '').length).toBeGreaterThanOrEqual(1);
    expect((m.audience ?? '').length).toBeLessThanOrEqual(40);
    expect(m.audience).toMatch(/aged 4 to 8/u);
    expect(m.description).not.toMatch(/practice companion/iu);
    expect(m.lessonNotes?.[0]).toBe('A practice companion, not a replacement for teachers.');
  });
});

describe('P15 the Items and Levels (Req 3.1, 3.2, 3.3, 3.7)', () => {
  const ids = ['a', 'b', 'c', 'ta-a', 'ta-aa', 'amma', 'ta-amma', 'appa', 'ta-appa'];

  it('has the nine Items with their labels, and each id once', () => {
    expect(m.items.map((i) => i.id)).toEqual(ids);
    expect(m.items.map((i) => i.label)).toEqual(['A', 'B', 'C', 'அ', 'ஆ', 'amma', 'அம்மா', 'appa', 'அப்பா']);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(?:-[a-z]+)*$/u);
  });

  it('has the three Levels in order, each Item in exactly one', () => {
    expect(m.levels.map((l) => l.items)).toEqual([['a', 'b', 'c'], ['ta-a', 'ta-aa'], ['amma', 'ta-amma', 'appa', 'ta-appa']]);
    const all = m.levels.flatMap((l) => l.items);
    expect([...all].sort()).toEqual([...ids].sort());
    for (const id of ids) expect(all.filter((x) => x === id)).toHaveLength(1);
  });

  it('asks for two correct attempts in a row for every Item', () => {
    for (const i of m.items) expect(i.pass).toEqual({ consecutiveCorrect: 2 });
  });

  it('gives a letter Item one stroke step and one transcript step, and a word Item one stroke step per Glyph then one transcript step', () => {
    const glyphs: Record<string, readonly string[]> = {
      a: ['A'], b: ['B'], c: ['C'], 'ta-a': ['அ'], 'ta-aa': ['ஆ'],
      amma: ['a', 'm', 'm', 'a'], appa: ['a', 'p', 'p', 'a'], 'ta-amma': ['அ', 'ம்', 'மா'], 'ta-appa': ['அ', 'ப்', 'பா'],
    };
    for (const item of m.items) {
      const steps = stepsOf(item);
      const want = glyphs[item.id] as readonly string[];
      expect(steps.map((s) => s.slot), item.id).toEqual([...want.map(() => 'stroke'), 'transcript']);
      expect(strokeSteps(item).map((s) => s.label), item.id).toEqual(want);
      expect(target(item)['glyphs'], item.id).toEqual(want);
      expect(steps.filter((s) => s.slot === 'transcript')).toHaveLength(1);
      expect(steps.at(-1)?.slot).toBe('transcript');
    }
  });
});

describe('P15 the Templates (Req 3.4, 3.8, 3.9)', () => {
  const glyphs = ['A', 'B', 'C', 'அ', 'ஆ', 'a', 'm', 'p', 'ம்', 'மா', 'ப்', 'பா'];

  it('every Item passes readCells', () => {
    for (const item of m.items) expect(readCells(item), item.id).not.toBeNull();
  });

  it('has the twelve Glyphs, each of 1 to 4 strokes of 6 to 12 points in the unit square, with a caption on every stroke', () => {
    const seen = new Set<string>();
    for (const item of m.items) {
      for (const step of strokeSteps(item)) {
        seen.add(step.label);
        const strokes = step.guide?.strokes ?? [];
        expect(strokes.length, `${item.id} ${step.label}`).toBeGreaterThanOrEqual(1);
        expect(strokes.length, `${item.id} ${step.label}`).toBeLessThanOrEqual(MAX_TEMPLATE_STROKES);
        for (const s of strokes) {
          expect(s.points.length).toBeGreaterThanOrEqual(Math.max(6, TEMPLATE_MIN_POINTS));
          expect(s.points.length).toBeLessThanOrEqual(12);
          for (const [x, y] of s.points) for (const v of [x, y]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
          expect((s.says ?? '').trim().length, `${step.label} caption`).toBeGreaterThan(0);
        }
      }
    }
    expect([...seen].sort()).toEqual([...glyphs].sort());
  });

  it('every stroke has an extent of at least MIN_STROKE_EXTENT after normalisation and a direction that is clear or not judged', () => {
    for (const [glyph, t] of glyphTemplates()) {
      for (const s of t) {
        expect(pathLength(s.points), glyph).toBeGreaterThanOrEqual(MIN_STROKE_EXTENT);
        expect(['symmetric', 'directional'], glyph).toContain(directionClass(s.points));
      }
    }
  });

  it('gives the same Glyph the same Template in every Item, and no two Glyphs the same Template', () => {
    const byGlyph = new Map<string, string>();
    for (const item of m.items) {
      for (const step of strokeSteps(item)) {
        const json = JSON.stringify([step.guide, step.alternatives ?? null]);
        expect(byGlyph.get(step.label) ?? json, `${item.id} ${step.label}`).toBe(json);
        byGlyph.set(step.label, json);
      }
    }
    expect(byGlyph.size).toBe(12);
    expect(new Set(byGlyph.values()).size).toBe(12);
  });

  it('the Tamil dot (pulli) is a short tick, and the signs are longer strokes', () => {
    const t = glyphTemplates();
    for (const g of ['ம்', 'ப்']) {
      const last = (t.get(g) as Template).at(-1) as Template[number];
      expect(directionClass(last.points)).toBe('symmetric');
      expect(pathLength(last.points)).toBeLessThan(0.15);
      expect(last.says).toContain('dot');
    }
  });

  it('records the convention, the author and the review state for every Template, and does not claim the order is the only right one', () => {
    for (const item of m.items) {
      const tg = target(item);
      expect(String(tg['templateSource'])).toMatch(/one common school convention/u);
      expect(String(tg['templateSource'])).toMatch(/other conventions exist/u);
      expect(String(tg['templateSource'])).toMatch(/Authored for this App/u);
      expect(String(tg['templateSource'])).toMatch(/Review by a teacher of the script: pending/u);
      const notes = tg['templateNotes'] as Record<string, string>;
      expect(Object.keys(notes).sort()).toEqual([...new Set(strokeSteps(item).map((s) => s.label))].sort());
      for (const text of Object.values(notes)) expect(text.length).toBeGreaterThan(20);
      expect(JSON.stringify(item)).not.toMatch(/\bonly (?:right|correct)\b/iu);
    }
  });

  it('lists an alternative Template only where it is valid, and matches either (none are authored yet)', () => {
    for (const item of m.items) for (const s of strokeSteps(item)) expect(s.alternatives).toBeUndefined();
    // The mechanism is there: an alternative added to a step is read by readCells.
    const item = itemById(m, 'a');
    const steps = [...stepsOf(item)];
    const first = steps[0] as ItemStep;
    const other = itemById(m, 'b').steps?.[0]?.guide?.strokes ?? [];
    steps[0] = { ...first, alternatives: [other] };
    expect(readCells({ ...item, steps })?.steps[0]?.templates).toHaveLength(2);
  });
});

describe('P15 the say-back targets and the languages (Req 3.5, 3.6, 8)', () => {
  it('has the example word for each letter and the word itself for each word', () => {
    const forms = (id: string): readonly string[] => readSay(itemById(m, id))?.forms ?? [];
    expect(forms('a')).toEqual(['apple']);
    expect(forms('b')).toEqual(['ball']);
    expect(forms('c')).toEqual(['cat']);
    expect(forms('ta-a')).toEqual(['அணில்']);
    expect(forms('ta-aa')).toEqual(['ஆடு']);
    expect(forms('amma')).toEqual(['amma']);
    expect(forms('appa')).toEqual(['appa']);
    expect(forms('ta-amma')).toContain('அம்மா');
    expect(forms('ta-appa')).toContain('அப்பா');
  });

  it('gives every Item at least one form and a speech language the manifest lists', () => {
    for (const item of m.items) {
      const say = readSay(item);
      expect(say, item.id).not.toBeNull();
      expect(say?.forms.length).toBeGreaterThanOrEqual(1);
      expect(m.speechLanguages).toContain(say?.language);
      const spoken = stepsOf(item).at(-1);
      expect(spoken?.language).toBe(say?.language);
    }
  });

  it('carries the language ta for every Item with Tamil text, and en for the others; Tamil labels and forms are Tamil script', () => {
    for (const item of m.items) {
      const tamil = TAMIL.test(item.label);
      const tg = target(item);
      expect(tg['language'], item.id).toBe(tamil ? 'ta' : 'en');
      expect(readSay(item)?.language, item.id).toBe(tamil ? 'ta-IN' : 'en-IN');
      if (tamil) {
        expect(readSay(item)?.forms.some((f) => TAMIL.test(f)), item.id).toBe(true);
        for (const s of strokeSteps(item)) expect(TAMIL.test(s.label), `${item.id} ${s.label}`).toBe(true);
      } else {
        for (const f of readSay(item)?.forms ?? []) expect(TAMIL.test(f)).toBe(false);
        expect(TAMIL.test(item.label)).toBe(false);
      }
    }
  });

  it('every text the child sees or hears is short and plain: prompts, labels and captions are non-empty and at most 160 characters', () => {
    for (const item of m.items) {
      for (const text of [item.prompt, ...stepsOf(item).flatMap((s) => [s.label, s.prompt, ...(s.guide?.strokes.map((x) => x.says) ?? [])])]) {
        if (text === undefined) continue;
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text.length).toBeLessThanOrEqual(160);
      }
    }
  });
});

describe('the authored Templates are stable under the Skeleton\'s own normalisation (an independent look)', () => {
  it('normalising twice gives the same Template', () => {
    for (const [glyph, t] of glyphTemplates()) {
      const again = normaliseTemplate(t) as Template;
      expect(again, glyph).toHaveLength(t.length);
      again.forEach((s, i) => s.points.forEach((p, k) => { expect(p[0]).toBeCloseTo((t[i]?.points[k] as Point)[0], 9); expect(p[1]).toBeCloseTo((t[i]?.points[k] as Point)[1], 9); }));
    }
    expect(glyphTemplates().size).toBe(12);
  });
});
