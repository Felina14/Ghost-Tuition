import { describe, expect, it } from 'vitest';
import { parseManifest } from './parse';
import { printManifest } from './print';

// first-run-fixes task 1.1: an item's `demo` text. These are expected failures until task 3 (the parser and printer accept `demo`).

type Doc = Record<string, unknown>;
const ctx = { recordingPaths: new Set<string>() };

const withDemo = (item: Doc = {}): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: ['hands'],
  normalisation: 'hand',
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 2 }, demo: ['The board is empty', 'Push one bead up'], ...item }],
  levels: [{ id: 'L1', items: ['a'] }],
});

describe('item demo text (defects 1.1 to 1.3)', () => {
  // repro of first-run-fixes 1.1, 1.3 (flipped by task 3.5)
  it.fails('an item with demo and no recording parses, and prints back the same text', () => {
    const r = parseManifest(JSON.stringify(withDemo()), ctx);
    expect(r.ok, JSON.stringify(r.ok ? [] : r.errors)).toBe(true);
    if (!r.ok) return;
    expect((r.manifest.items[0] as unknown as { demo?: string[] }).demo).toEqual(['The board is empty', 'Push one bead up']);
    const printed = printManifest(r.manifest);
    expect(JSON.parse(printed).items[0].demo).toEqual(['The board is empty', 'Push one bead up']);
    const again = parseManifest(printed, ctx);
    expect(again.ok && again.manifest).toEqual(r.manifest);
  });

  // repro of first-run-fixes 1.2 (flipped by task 3.5): once `demo` is read, it must also count as the demonstration, so a landmarker app
  // with no recording still loads. Today the same input fails already at the unknown field, hidden behind which the demonstration check never runs.
  it.fails('an app that declares hands needs no recording for an item that has demo', () => {
    const r = parseManifest(JSON.stringify(withDemo()), ctx);
    const errors = r.ok ? [] : r.errors.map((e) => `${e.path}: ${e.message}`);
    expect(errors).toEqual([]);
    expect(r.ok).toBe(true);
  });

  // Guard (passes today and after): an item with neither demo, steps nor recording is still an error in an app that declares a landmarker.
  it('an item with no recording, steps or demo still needs a demonstration', () => {
    const doc = withDemo();
    delete (doc['items'] as Doc[])[0]?.['demo'];
    const r = parseManifest(JSON.stringify(doc), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('items[0].recording');
  });
});
