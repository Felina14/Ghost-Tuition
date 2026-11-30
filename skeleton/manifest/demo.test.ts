import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_DEMO_STEPS, NOTE_MAX_CHARS } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// first-run-fixes tasks 1.1 and 3.4: an item's `demo` text, item `requiredHands` and the root `noDemoText`.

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
  // Reproduction of first-run-fixes 1.1, 1.3, flipped to a normal test by task 3.5.
  it('an item with demo and no recording parses, and prints back the same text', () => {
    const r = parseManifest(JSON.stringify(withDemo()), ctx);
    expect(r.ok, JSON.stringify(r.ok ? [] : r.errors)).toBe(true);
    if (!r.ok) return;
    expect((r.manifest.items[0] as unknown as { demo?: string[] }).demo).toEqual(['The board is empty', 'Push one bead up']);
    const printed = printManifest(r.manifest);
    expect(JSON.parse(printed).items[0].demo).toEqual(['The board is empty', 'Push one bead up']);
    const again = parseManifest(printed, ctx);
    expect(again.ok && again.manifest).toEqual(r.manifest);
  });

  // Reproduction of first-run-fixes 1.2, flipped by task 3.5: once `demo` is read, it must also count as the demonstration, so a landmarker app
  // with no recording still loads. Today the same input fails already at the unknown field, hidden behind which the demonstration check never runs.
  it('an app that declares hands needs no recording for an item that has demo', () => {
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

// ---- Properties (task 3.4) ----
const stepArb = fc.string({ minLength: 1, maxLength: NOTE_MAX_CHARS }).filter((x) => x.trim().length > 0 && Array.from(x.trim()).length <= NOTE_MAX_CHARS).map((x) => x.trim());
const demoArb = fc.array(stepArb, { minLength: 1, maxLength: MAX_DEMO_STEPS });
const handsArb = fc.subarray(['left', 'right'] as const, { minLength: 1 });
const textArb = stepArb;

/** A manifest document with the optional new fields, always valid: the app declares hands, so item `requiredHands` is allowed. */
const docArb: fc.Arbitrary<Doc> = fc
  .record({
    demo: fc.option(demoArb, { nil: undefined }),
    hands: fc.option(handsArb, { nil: undefined }),
    noDemoText: fc.option(textArb, { nil: undefined }),
    second: fc.boolean(),
  })
  .map((r) => {
    const doc = withDemo();
    const first = (doc['items'] as Doc[])[0] as Doc;
    if (r.demo) first['demo'] = r.demo;
    else delete first['demo'];
    if (r.demo === undefined) first['steps'] = [{ slot: 'event', label: 'Do it' }];
    if (r.hands) first['requiredHands'] = r.hands;
    if (r.noDemoText !== undefined) doc['noDemoText'] = r.noDemoText;
    if (r.second) {
      (doc['items'] as Doc[]).push({ id: 'b', label: 'b', pass: { consecutiveCorrect: 1 }, demo: ['One step'], requiredHands: ['left', 'right'] });
      ((doc['levels'] as Doc[])[0] as Doc)['items'] = ['a', 'b'];
    }
    return doc;
  });

describe('P-F2: demo, item requiredHands and noDemoText round-trip', () => {
  it('parse then print then parse gives an equal manifest, and printing twice gives the same text', () => {
    fc.assert(
      fc.property(docArb, (doc) => {
        const first = parseManifest(JSON.stringify(doc), ctx);
        expect(first.ok, first.ok ? '' : JSON.stringify(first.errors)).toBe(true);
        if (!first.ok) return;
        const text = printManifest(first.manifest);
        const second = parseManifest(text, ctx);
        expect(second.ok && second.manifest).toEqual(first.manifest);
        expect(second.ok && printManifest(second.manifest)).toBe(text);
        const item = first.manifest.items[0];
        expect(item?.demo).toEqual((doc['items'] as Doc[])[0]?.['demo']);
        expect(item?.requiredHands).toEqual((doc['items'] as Doc[])[0]?.['requiredHands']);
        expect(first.manifest.noDemoText).toEqual(doc['noDemoText']);
      }),
    );
  });

  it('prints the new fields in their fixed places: requiredHands after attemptWindowMs, demo after steps, noDemoText after lessonNotes', () => {
    const doc = withDemo({ attemptWindowMs: 2000, requiredHands: ['right'], steps: [{ slot: 'event', label: 'Do it' }] });
    doc['lessonNotes'] = ['A note'];
    doc['noDemoText'] = 'Nothing to show yet';
    const r = parseManifest(JSON.stringify(doc), ctx);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const printed = JSON.parse(printManifest(r.manifest)) as Doc;
    const item = (printed['items'] as Doc[])[0] as Doc;
    const keys = Object.keys(item);
    expect(keys.indexOf('requiredHands')).toBe(keys.indexOf('attemptWindowMs') + 1);
    expect(keys.indexOf('demo')).toBe(keys.indexOf('steps') + 1);
    const root = Object.keys(printed);
    expect(root.indexOf('noDemoText')).toBe(root.indexOf('lessonNotes') + 1);
  });
});

describe('P-F3: a bad demo is rejected at the right path and never throws', () => {
  const longStep = 'x'.repeat(NOTE_MAX_CHARS + 1);
  const bad: fc.Arbitrary<{ value: unknown; path: string }> = fc.oneof(
    fc.constantFrom<unknown>(42, 'text', null, true, {}).map((value) => ({ value, path: 'items[0].demo' })),
    fc.constant({ value: [] as unknown, path: 'items[0].demo' }),
    fc.integer({ min: MAX_DEMO_STEPS + 1, max: MAX_DEMO_STEPS + 5 }).map((n) => ({ value: Array.from({ length: n }, () => 'a step') as unknown, path: 'items[0].demo' })),
    fc.tuple(demoArb, fc.nat(), fc.constantFrom<unknown>('', '   ', 7, null, longStep)).map(([steps, at, entry]) => {
      const i = at % steps.length;
      const copy: unknown[] = [...steps];
      copy[i] = entry;
      return { value: copy as unknown, path: `items[0].demo[${i}]` };
    }),
  );
  it('reports an error at items[n].demo or items[n].demo[i]', () => {
    fc.assert(
      fc.property(bad, ({ value, path }) => {
        const doc = withDemo({ demo: value });
        let r: ReturnType<typeof parseManifest> | undefined;
        expect(() => (r = parseManifest(JSON.stringify(doc), ctx))).not.toThrow();
        expect(r?.ok).toBe(false);
        if (r && !r.ok) expect(r.errors.map((e) => e.path)).toContain(path);
      }),
    );
  });

  it('rejects an item requiredHands that is empty, repeated, unknown or not a list, and one in an app without the hands landmarker', () => {
    for (const value of [[], ['left', 'left'], ['both'], 'left', [1]]) {
      const r = parseManifest(JSON.stringify(withDemo({ requiredHands: value })), ctx);
      expect(r.ok, JSON.stringify(value)).toBe(false);
      if (!r.ok) expect(r.errors.some((e) => e.path.startsWith('items[0].requiredHands')), JSON.stringify(value)).toBe(true);
    }
    const noHands = { ...withDemo({ requiredHands: ['right'] }), landmarkers: ['pose'], normalisation: 'body' };
    const r = parseManifest(JSON.stringify(noHands), ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('items[0].requiredHands');
  });

  it('rejects a blank or over-long noDemoText at noDemoText', () => {
    for (const value of ['', '  ', 'x'.repeat(NOTE_MAX_CHARS + 1), 5]) {
      const r = parseManifest(JSON.stringify({ ...withDemo(), noDemoText: value }), ctx);
      expect(r.ok, String(value)).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('noDemoText');
    }
  });
});

describe('P-F4: demo counts as a demonstration, nothing else does by accident', () => {
  const sources = fc.record({ demo: fc.boolean(), steps: fc.boolean(), recording: fc.boolean(), recordings: fc.boolean() }).filter((s) => !(s.recording && s.recordings));
  it('an item with demo, steps, recording or recordings loads; one with none gives the "needs a demonstration" error', () => {
    fc.assert(
      fc.property(sources, (s) => {
        const item: Doc = { id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } };
        if (s.demo) item['demo'] = ['Do it'];
        if (s.steps) item['steps'] = [{ slot: 'event', label: 'Do it' }];
        if (s.recording) item['recording'] = 'recordings/a.json';
        if (s.recordings) item['recordings'] = ['recordings/a.json'];
        const doc = { ...withDemo(), items: [item] };
        const r = parseManifest(JSON.stringify(doc), { recordingPaths: new Set(['recordings/a.json']) });
        if (s.demo || s.steps || s.recording || s.recordings) expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
        else {
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('items[0].recording');
        }
      }),
    );
  });
});
