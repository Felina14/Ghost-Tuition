// @vitest-environment jsdom
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { UNCERTAIN_MARGIN } from '../constants';
import { serializeRecording } from '../recorder/serialize';
import type { LessonManifest, Recording } from '../types/lesson';
import { confusionView, SEVERITY_TEXT, type ConfusionConfig } from './confusionView';
import { renderConfusionPanel, rowText } from './confusionPanel';

// K4: the pure view behind Author_Mode's list of items that look too alike. Generic fixtures with made-up item ids.
const line = (x: number): Recording => ({ formatVersion: 1, frameRate: 20, mode: 'body', hasGap: false, frames: Array.from({ length: 10 }, (_v, i) => ({ t: i * 50, pose: [{ x: x + i * 0.001, y: 0, z: 0 }] })) });
const cfg: ConfusionConfig = { parts: [{ name: 'p', source: 'pose', indices: [0] }], threshold: 0.1 };
const PATH = '/apps/demo/lesson.json';

function build(sets: Record<string, number[]>, single: Record<string, number> = {}): { manifest: LessonManifest; texts: Record<string, string> } {
  const texts: Record<string, string> = {};
  const items = [
    ...Object.entries(sets).map(([id, xs]) => {
      xs.forEach((x, i) => (texts[`/apps/demo/recordings/${id}-${i + 1}.json`] = serializeRecording(line(x))));
      return { id, label: id, recordings: xs.map((_x, i) => `recordings/${id}-${i + 1}.json`), pass: { consecutiveCorrect: 1 } };
    }),
    ...Object.entries(single).map(([id, x]) => {
      texts[`/apps/demo/recordings/${id}.json`] = serializeRecording(line(x));
      return { id, label: id, recording: `recordings/${id}.json`, pass: { consecutiveCorrect: 1 } };
    }),
    { id: 'plain', label: 'plain', pass: { consecutiveCorrect: 1 } },
  ];
  return { manifest: { id: 'demo', title: 't', description: 'd', order: 1, landmarkers: ['pose'], normalisation: 'body', supportLevels: ['s'], items, levels: [{ id: 'L', items: items.map((i) => i.id) }] }, texts };
}

describe('confusionView', () => {
  it('lists a pair at or below the threshold as too alike, one inside the margin above it as close, and leaves out the rest', () => {
    const { manifest, texts } = build({ a: [0, 0.01], b: [0.02, 0.03], c: [0.15], d: [5] });
    const v = confusionView('demo', PATH, manifest, texts, cfg);
    const rows = v.rows.map((r) => [r.a, r.b, r.severity]);
    expect(rows).toContainEqual(['a', 'b', 'too-alike']);
    expect(rows).toContainEqual(['a', 'c', 'close']);
    expect(rows.some(([x, y]) => x === 'd' || y === 'd')).toBe(false);
    expect(v.compared).toBe(6);
    expect(v.notEnoughTakes).toEqual([]);
  });

  it('K4 property: pairs are unique, `a` before `b`, sorted by distance, never over threshold + margin, and independent of the order of the items', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0, max: 0.4, noNaN: true }), { minLength: 2, maxLength: 5 }), (xs) => {
        const sets = Object.fromEntries(xs.map((x, i) => [`i${i}`, [x, x + 0.002]]));
        const { manifest, texts } = build(sets);
        const v = confusionView('demo', PATH, manifest, texts, cfg);
        expect(new Set(v.rows.map((r) => `${r.a}|${r.b}`)).size).toBe(v.rows.length);
        for (const r of v.rows) {
          expect(r.a < r.b).toBe(true);
          expect(r.distance).toBeLessThanOrEqual(cfg.threshold + UNCERTAIN_MARGIN);
          expect(r.severity).toBe(r.distance <= cfg.threshold ? 'too-alike' : 'close');
        }
        for (let i = 1; i < v.rows.length; i++) expect(v.rows[i - 1]!.distance).toBeLessThanOrEqual(v.rows[i]!.distance);
        const reversed = build(Object.fromEntries(Object.entries(sets).reverse()));
        expect(confusionView('demo', PATH, reversed.manifest, reversed.texts, cfg).rows).toEqual(v.rows);
        const n = xs.length;
        expect(v.compared).toBe((n * (n - 1)) / 2);
      }),
    );
  });

  it('counts an item with a single `recording`, and leaves out items with no takes; items under minTakes are listed and not compared', () => {
    const { manifest, texts } = build({ a: [0, 0.01], b: [0.5] }, { s: 0.02 });
    const all = confusionView('demo', PATH, manifest, texts, cfg);
    expect(all.rows.map((r) => `${r.a}/${r.b}`)).toEqual(['a/s']);
    expect(all.compared).toBe(3);
    const strict = confusionView('demo', PATH, manifest, texts, { ...cfg, minTakes: 2 });
    expect(strict.notEnoughTakes).toEqual(['b', 's']);
    expect(strict.compared).toBe(0);
    expect(strict.rows).toEqual([]);
  });

  it('is empty with nothing recorded', () => {
    const { manifest } = build({ a: [] });
    expect(confusionView('demo', PATH, manifest, {}, cfg)).toEqual({ rows: [], notEnoughTakes: ['a'], compared: 0 });
  });
});

describe('the confusion panel', () => {
  it('names each row with its severity in words and shows an icon, and ends with the advice', () => {
    const { manifest, texts } = build({ a: [0, 0.01], b: [0.02, 0.03] });
    const v = confusionView('demo', PATH, manifest, texts, cfg);
    const root = document.implementation.createHTMLDocument('t').body;
    renderConfusionPanel(root.ownerDocument, root, v);
    const row = root.querySelector('.bones-confusion-row') as HTMLElement;
    expect(row.textContent).toBe(rowText(v.rows[0]!));
    expect(row.textContent?.startsWith(SEVERITY_TEXT['too-alike'])).toBe(true);
    expect(row.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(root.textContent).toContain('This is advice, not a verdict');
  });
});
