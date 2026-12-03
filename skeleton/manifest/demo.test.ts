import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_DEMO_STEPS, NOTE_MAX_CHARS } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// first-run-fixes tasks 1.1 and 3.4: an item's `demo` text and the root `noDemoText`. lean-skeleton task 3.3 removed item `requiredHands` and recordings.

type Doc = Record<string, unknown>;

const withDemo = (item: Doc = {}): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 2 }, demo: ['The board is empty', 'Push one counter up'], ...item }],
  levels: [{ id: 'L1', items: ['a'] }],
});

describe('item demo text (defects 1.1 to 1.3)', () => {
  // Reproduction of first-run-fixes 1.1, 1.3, flipped to a normal test by task 3.5.
  it('an item with demo and no recording parses, and prints back the same text', () => {
    const r = parseManifest(JSON.stringify(withDemo()));
    expect(r.ok, JSON.stringify(r.ok ? [] : r.errors)).toBe(true);
    if (!r.ok) return;
    expect((r.manifest.items[0] as unknown as { demo?: string[] }).demo).toEqual(['The board is empty', 'Push one counter up']);
    const printed = printManifest(r.manifest);
    expect(JSON.parse(printed).items[0].demo).toEqual(['The board is empty', 'Push one counter up']);
    const again = parseManifest(printed);
    expect(again.ok && again.manifest).toEqual(r.manifest);
  });

  it('an item with no demo still loads (no recording is needed any more)', () => {
    const doc = withDemo();
    delete (doc['items'] as Doc[])[0]?.['demo'];
    const r = parseManifest(JSON.stringify(doc));
    expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
  });
});

// ---- Properties (task 3.4) ----
const stepArb = fc.string({ minLength: 1, maxLength: NOTE_MAX_CHARS }).filter((x) => x.trim().length > 0 && Array.from(x.trim()).length <= NOTE_MAX_CHARS).map((x) => x.trim());
const demoArb = fc.array(stepArb, { minLength: 1, maxLength: MAX_DEMO_STEPS });
const textArb = stepArb;

/** A manifest document with the optional fields, always valid. */
const docArb: fc.Arbitrary<Doc> = fc
  .record({
    demo: fc.option(demoArb, { nil: undefined }),
    noDemoText: fc.option(textArb, { nil: undefined }),
    second: fc.boolean(),
  })
  .map((r) => {
    const doc = withDemo();
    const first = (doc['items'] as Doc[])[0] as Doc;
    if (r.demo) first['demo'] = r.demo;
    else delete first['demo'];
    if (r.noDemoText !== undefined) doc['noDemoText'] = r.noDemoText;
    if (r.second) {
      (doc['items'] as Doc[]).push({ id: 'b', label: 'b', pass: { consecutiveCorrect: 1 }, demo: ['One step'] });
      ((doc['levels'] as Doc[])[0] as Doc)['items'] = ['a', 'b'];
    }
    return doc;
  });

describe('P-F2: demo and noDemoText round-trip', () => {
  it('parse then print then parse gives an equal manifest, and printing twice gives the same text', () => {
    fc.assert(
      fc.property(docArb, (doc) => {
        const first = parseManifest(JSON.stringify(doc));
        expect(first.ok, first.ok ? '' : JSON.stringify(first.errors)).toBe(true);
        if (!first.ok) return;
        const text = printManifest(first.manifest);
        const second = parseManifest(text);
        expect(second.ok && second.manifest).toEqual(first.manifest);
        expect(second.ok && printManifest(second.manifest)).toBe(text);
        const item = first.manifest.items[0];
        expect(item?.demo).toEqual((doc['items'] as Doc[])[0]?.['demo']);
        expect(first.manifest.noDemoText).toEqual(doc['noDemoText']);
      }),
    );
  });

  it('prints the fields in their fixed places: demo after target, noDemoText after lessonNotes', () => {
    const doc = withDemo({ attemptWindowMs: 2000, target: { n: 1 } });
    doc['lessonNotes'] = ['A note'];
    doc['noDemoText'] = 'Nothing to show yet';
    const r = parseManifest(JSON.stringify(doc));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const printed = JSON.parse(printManifest(r.manifest)) as Doc;
    const item = (printed['items'] as Doc[])[0] as Doc;
    const keys = Object.keys(item);
    expect(keys.indexOf('demo')).toBe(keys.indexOf('target') + 1);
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
        expect(() => (r = parseManifest(JSON.stringify(doc)))).not.toThrow();
        expect(r?.ok).toBe(false);
        if (r && !r.ok) expect(r.errors.map((e) => e.path)).toContain(path);
      }),
    );
  });

  it('rejects a blank or over-long noDemoText at noDemoText', () => {
    for (const value of ['', '  ', 'x'.repeat(NOTE_MAX_CHARS + 1), 5]) {
      const r = parseManifest(JSON.stringify({ ...withDemo(), noDemoText: value }));
      expect(r.ok, String(value)).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('noDemoText');
    }
  });
});

describe('lean-skeleton 3.3: recording, recordings and item requiredHands are gone', () => {
  it('an item that still names one of them is rejected at that field', () => {
    fc.assert(
      fc.property(fc.constantFrom('recording', 'recordings', 'requiredHands'), (field) => {
        const value = field === 'recording' ? 'recordings/a.json' : field === 'recordings' ? ['recordings/a.json'] : ['right'];
        const r = parseManifest(JSON.stringify(withDemo({ [field]: value })));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.map((e) => e.path)).toContain(`items[0].${field}`);
      }),
    );
  });
});
