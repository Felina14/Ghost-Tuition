import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LandmarkerName, NormalisationMode, Side } from '../types/frame';
import type { Item, LessonManifest, PassCriteria } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';
import { validateLandmarkerMode } from './validate';

const paths = new Set(['recordings/a.json', 'recordings/b.json']);
const ctx = { recordingPaths: paths };

const validDoc = (): Record<string, unknown> => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: ['pose', 'hands'],
  normalisation: 'body',
  requiredHands: ['left', 'right'],
  requiresCitation: true,
  supportLevels: ['full-demo', 'none'],
  items: [
    { id: 'a', label: 'A', recording: 'recordings/a.json', citation: { source: 'Dict', url: 'https://example.org/a', variant: 'v1' }, attemptWindowMs: 3000, pass: { consecutiveCorrect: 2 }, target: { k: [1, 2] } },
    { id: 'b', label: 'B', recording: 'recordings/b.json', citation: { source: 'Dict' }, pass: { correctOf: { correct: 2, attempts: 3 } } },
  ],
  levels: [{ id: 'L1', items: ['a', 'b'] }],
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
function errorsOf(doc: unknown): { path: string; message: string }[] {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
}
function mutated(f: (d: Record<string, any>) => void): Record<string, unknown> {
  const d = validDoc();
  f(d);
  return d;
}

describe('parseManifest', () => {
  it('parses a valid manifest with every optional part (Req 15.1)', () => {
    const r = parse(validDoc());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.manifest.requiredHands).toEqual(['left', 'right']);
      expect(r.manifest.items[1]?.pass).toEqual({ correctOf: { correct: 2, attempts: 3 } });
      expect(r.manifest.items[0]?.citation?.variant).toBe('v1');
    }
  });

  it('15.2 malformed JSON and schema violations name each failing path', () => {
    const bad = parseManifest('{ not json', ctx);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]).toMatchObject({ path: '' });
    expect(parseManifest('[1]', ctx).ok).toBe(false);
    const errs = errorsOf(mutated((d) => { delete d['title']; d['order'] = 'x'; d['items'][0].pass = {}; d['items'][1].label = ''; d['extra'] = 1; }));
    const paths = errs.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['title', 'order', 'items[0].pass', 'items[1].label', 'extra']));
  });

  it('15.3 unresolved recording names item and path', () => {
    const errs = errorsOf(mutated((d) => { d['items'][1].recording = 'recordings/missing.json'; }));
    expect(errs).toEqual([{ path: 'items[1].recording', message: expect.stringContaining('"b"') }]);
    expect(errs[0]?.message).toContain('recordings/missing.json');
  });

  it('15.4 missing citation when required names the item; fine when not required', () => {
    const errs = errorsOf(mutated((d) => { delete d['items'][0].citation; }));
    expect(errs).toEqual([{ path: 'items[0].citation', message: expect.stringContaining('"a"') }]);
    expect(parse(mutated((d) => { delete d['items'][0].citation; d['requiresCitation'] = false; })).ok).toBe(true);
    expect(parse(mutated((d) => { delete d['items'][0].citation; delete d['requiresCitation']; })).ok).toBe(true);
  });

  it('15.5 level referencing a missing item names level and id', () => {
    const errs = errorsOf(mutated((d) => { d['levels'][0].items.push('ghost'); }));
    expect(errs).toEqual([{ path: 'levels[0].items[2]', message: expect.stringContaining('"L1"') }]);
    expect(errs[0]?.message).toContain('"ghost"');
  });

  it('15.6 duplicate item ids name the identifier', () => {
    const errs = errorsOf(mutated((d) => { d['items'][1].id = 'a'; d['levels'][0].items = ['a']; }));
    expect(errs).toEqual([{ path: 'items[1].id', message: expect.stringContaining('"a"') }]);
  });

  it('15.7 missing or empty landmarkers name the path', () => {
    expect(errorsOf(mutated((d) => { delete d['landmarkers']; })).map((e) => e.path)).toContain('landmarkers');
    expect(errorsOf(mutated((d) => { d['landmarkers'] = []; })).map((e) => e.path)).toContain('landmarkers');
  });

  it('15.8 unknown landmarker names the value and its path', () => {
    const errs = errorsOf(mutated((d) => { d['landmarkers'] = ['pose', 'legs']; }));
    expect(errs).toEqual(expect.arrayContaining([{ path: 'landmarkers[1]', message: expect.stringContaining('"legs"') }]));
  });

  it('15.9 missing or invalid mode names the path and the value', () => {
    expect(errorsOf(mutated((d) => { delete d['normalisation']; }))).toEqual(expect.arrayContaining([{ path: 'normalisation', message: expect.any(String) }]));
    const errs = errorsOf(mutated((d) => { d['normalisation'] = 'foot'; }));
    expect(errs.find((e) => e.path === 'normalisation')?.message).toContain('"foot"');
  });

  it('15.10 hand mode without hands, 15.11 body mode without pose', () => {
    const hand = errorsOf(mutated((d) => { d['normalisation'] = 'hand'; d['landmarkers'] = ['pose']; delete d['requiredHands']; }));
    expect(hand.map((e) => e.message).join()).toContain('requires the `hands` landmarker');
    const body = errorsOf(mutated((d) => { d['landmarkers'] = ['hands', 'face']; }));
    expect(body.map((e) => e.message).join()).toContain('requires the `pose` landmarker');
  });

  it('15.12 requiredHands without hands, or with a bad value, names the path', () => {
    const noHands = errorsOf(mutated((d) => { d['landmarkers'] = ['pose']; }));
    expect(noHands).toEqual([{ path: 'requiredHands', message: expect.stringContaining('`hands`') }]);
    const bad = errorsOf(mutated((d) => { d['requiredHands'] = ['left', 'middle']; }));
    expect(bad).toEqual([{ path: 'requiredHands[1]', message: expect.stringContaining('"middle"') }]);
  });

  it('collects several errors at once, in check order', () => {
    const errs = errorsOf(mutated((d) => { d['landmarkers'] = ['legs']; d['normalisation'] = 'x'; d['items'][1].id = 'a'; d['levels'][0].items.push('ghost'); d['items'][0].recording = 'nope'; delete d['items'][1].citation; }));
    const order = errs.map((e) => e.path.replace(/\[\d+\]/g, '[]'));
    expect(order).toEqual(['landmarkers[]', 'normalisation', 'requiredHands', 'items[].id', 'levels[].items[]', 'levels[].items[]', 'items[].recording', 'items[].citation']);
  });
});

describe('validateLandmarkerMode (shared with Author Mode)', () => {
  it('returns no errors for valid combinations and errors otherwise', () => {
    expect(validateLandmarkerMode(['pose'], 'body')).toEqual([]);
    expect(validateLandmarkerMode(['hands'], 'hand')).toEqual([]);
    expect(validateLandmarkerMode(['face'], 'body')).toHaveLength(1);
    expect(validateLandmarkerMode(undefined, undefined).map((e) => e.path)).toEqual(['landmarkers', 'normalisation']);
  });
});

describe('printManifest', () => {
  it('writes canonical text: fixed key order, 2-space indent, trailing newline', () => {
    const r = parse(validDoc());
    if (!r.ok) throw new Error('invalid');
    const text = printManifest(r.manifest);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.split('\n')[1]).toBe('  "id": "demo",');
    expect(Object.keys(JSON.parse(text))).toEqual(['id', 'title', 'description', 'order', 'landmarkers', 'normalisation', 'requiredHands', 'requiresCitation', 'supportLevels', 'items', 'levels']);
    expect(Object.keys(JSON.parse(text).items[0])).toEqual(['id', 'label', 'recording', 'citation', 'attemptWindowMs', 'pass', 'target']);
    expect(printManifest(r.manifest)).toBe(text);
  });
});

// Generators for valid manifests.
const word = fc.string({ minLength: 1, maxLength: 8, unit: 'grapheme-ascii' }).filter((s) => s.trim().length > 0);
const text = fc.string({ minLength: 1, maxLength: 12, unit: 'binary' }).filter((s) => s.trim().length > 0);
const posInt = fc.integer({ min: 1, max: 9 });
const pass: fc.Arbitrary<PassCriteria> = fc.oneof(
  posInt.map((n) => ({ consecutiveCorrect: n })),
  fc.tuple(posInt, posInt).map(([a, b]) => ({ correctOf: { correct: Math.min(a, b), attempts: Math.max(a, b) } })),
);
const citation = fc.record({ source: text }, { requiredKeys: ['source'] }).chain((base) =>
  fc.record({ url: fc.option(text, { nil: undefined }), variant: fc.option(text, { nil: undefined }) }).map((x) => ({
    ...base,
    ...(x.url !== undefined ? { url: x.url } : {}),
    ...(x.variant !== undefined ? { variant: x.variant } : {}),
  })),
);
const jsonObject = fc.dictionary(fc.string({ maxLength: 6 }), fc.jsonValue({ maxDepth: 2 })).map((o) => JSON.parse(JSON.stringify(o)) as Record<string, never>);

const validManifest: fc.Arbitrary<LessonManifest> = fc
  .record({
    modeAndLm: fc.constantFrom<NormalisationMode>('body', 'hand').chain((mode) =>
      fc.subarray<LandmarkerName>(['pose', 'hands', 'face']).map((s) => {
        const set = new Set<LandmarkerName>(s);
        set.add(mode === 'body' ? 'pose' : 'hands');
        return { mode, landmarkers: [...set] };
      }),
    ),
    ids: fc.uniqueArray(word, { minLength: 0, maxLength: 5 }),
    requiresCitation: fc.option(fc.boolean(), { nil: undefined }),
    id: word,
    title: text,
    description: text,
    // JSON text cannot carry -0, so a manifest parsed from text never has it.
    order: fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => (Object.is(x, -0) ? 0 : x)),
    supportLevels: fc.array(word, { minLength: 1, maxLength: 4 }),
    sides: fc.option(fc.subarray<Side>(['left', 'right']), { nil: undefined }),
    levelPick: fc.array(fc.nat(), { maxLength: 6 }),
  })
  .chain((b) =>
    fc
      .array(fc.record({ label: text, window: fc.option(fc.integer({ min: 1, max: 20000 }), { nil: undefined }), pass, cit: fc.option(citation, { nil: undefined }), target: fc.option(jsonObject, { nil: undefined }) }), {
        minLength: b.ids.length,
        maxLength: b.ids.length,
      })
      .map((rows): LessonManifest => {
        const items: Item[] = b.ids.map((id, i) => {
          const r = rows[i] as (typeof rows)[number];
          const cit = b.requiresCitation === true ? (r.cit ?? { source: 'S' }) : r.cit;
          return {
            id,
            label: r.label,
            recording: `recordings/${id}.json`,
            ...(cit ? { citation: cit } : {}),
            ...(r.window !== undefined ? { attemptWindowMs: r.window } : {}),
            pass: r.pass,
            ...(r.target ? { target: r.target } : {}),
          };
        });
        const levelItems = b.ids.length === 0 ? [] : b.levelPick.map((n) => b.ids[n % b.ids.length] as string);
        const hasHands = b.modeAndLm.landmarkers.includes('hands');
        return {
          id: b.id,
          title: b.title,
          description: b.description,
          order: b.order,
          landmarkers: b.modeAndLm.landmarkers,
          normalisation: b.modeAndLm.mode,
          ...(hasHands && b.sides ? { requiredHands: b.sides } : {}),
          ...(b.requiresCitation !== undefined ? { requiresCitation: b.requiresCitation } : {}),
          supportLevels: b.supportLevels,
          items,
          levels: [{ id: 'L1', items: levelItems }],
        };
      }),
  );

const ctxFor = (m: LessonManifest) => ({ recordingPaths: new Set(m.items.flatMap((i) => (i.recording === undefined ? [] : [i.recording]))) });

describe('P15 manifest round trip', () => {
  it('parse(print(m)) equals m', () => {
    fc.assert(
      fc.property(validManifest, (m) => {
        const r = parseManifest(printManifest(m), ctxFor(m));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.manifest).toEqual(m);
        // print is stable: print(parse(print(m))) = print(m)
        if (r.ok) expect(printManifest(r.manifest)).toBe(printManifest(m));
      }),
    );
  });
});

// P20
describe('P20 invalid landmarker and mode combinations are rejected', () => {
  const asDoc = (m: LessonManifest): Record<string, any> => JSON.parse(printManifest(m));
  const reject = (m: LessonManifest, doc: unknown) => parseManifest(JSON.stringify(doc), ctxFor(m));

  it('an unknown landmarker name is rejected, naming the value and path', () => {
    fc.assert(
      fc.property(validManifest, word.filter((w) => !['pose', 'hands', 'face'].includes(w)), fc.nat(), (m, bad, at) => {
        const doc = asDoc(m);
        const i = at % (doc['landmarkers'].length + 1);
        doc['landmarkers'].splice(i, 0, bad);
        const r = reject(m, doc);
        return !r.ok && r.errors.some((e) => e.path === `landmarkers[${i}]` && e.message.includes(JSON.stringify(bad)));
      }),
    );
  });

  it('hand mode without hands is rejected', () => {
    fc.assert(
      fc.property(validManifest, (m) => {
        const doc = asDoc(m);
        doc['normalisation'] = 'hand';
        doc['landmarkers'] = doc['landmarkers'].filter((l: string) => l !== 'hands');
        if (doc['landmarkers'].length === 0) doc['landmarkers'] = ['face'];
        delete doc['requiredHands'];
        const r = reject(m, doc);
        return !r.ok && r.errors.some((e) => e.path === 'normalisation' && e.message.includes('`hands`'));
      }),
    );
  });

  it('body mode without pose is rejected', () => {
    fc.assert(
      fc.property(validManifest, (m) => {
        const doc = asDoc(m);
        doc['normalisation'] = 'body';
        doc['landmarkers'] = doc['landmarkers'].filter((l: string) => l !== 'pose');
        if (doc['landmarkers'].length === 0) doc['landmarkers'] = ['face'];
        const r = reject(m, doc);
        return !r.ok && r.errors.some((e) => e.path === 'normalisation' && e.message.includes('`pose`'));
      }),
    );
  });
});
