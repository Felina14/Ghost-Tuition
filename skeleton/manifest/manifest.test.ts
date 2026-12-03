import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Item, LessonManifest, PassCriteria } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

const validDoc = (): Record<string, unknown> => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  supportLevels: ['full-demo', 'none'],
  items: [
    { id: 'a', label: 'A', attemptWindowMs: 3000, pass: { consecutiveCorrect: 2 }, target: { k: [1, 2] } },
    { id: 'b', label: 'B', pass: { correctOf: { correct: 2, attempts: 3 } } },
  ],
  levels: [{ id: 'L1', items: ['a', 'b'] }],
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc));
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
      expect(r.manifest.items[1]?.pass).toEqual({ correctOf: { correct: 2, attempts: 3 } });
      expect(r.manifest.items[0]?.attemptWindowMs).toBe(3000);
    }
  });

  it('15.2 malformed JSON and schema violations name each failing path', () => {
    const bad = parseManifest('{ not json');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors[0]).toMatchObject({ path: '' });
    expect(parseManifest('[1]').ok).toBe(false);
    const errs = errorsOf(mutated((d) => { delete d['title']; d['order'] = 'x'; d['items'][0].pass = {}; d['items'][1].label = ''; d['extra'] = 1; }));
    const paths = errs.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(['title', 'order', 'items[0].pass', 'items[1].label', 'extra']));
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

  it('collects several errors at once, in check order', () => {
    const errs = errorsOf(mutated((d) => { d['coach'] = 'robot'; d['items'][1].id = 'a'; d['levels'][0].items.push('ghost'); }));
    const order = errs.map((e) => e.path.replace(/\[\d+\]/g, '[]'));
    expect(order).toEqual(['coach', 'items[].id', 'levels[].items[]', 'levels[].items[]']);
  });
});

describe('printManifest', () => {
  it('writes canonical text: fixed key order, 2-space indent, trailing newline', () => {
    const r = parse(validDoc());
    if (!r.ok) throw new Error('invalid');
    const text = printManifest(r.manifest);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.split('\n')[1]).toBe('  "id": "demo",');
    expect(Object.keys(JSON.parse(text))).toEqual(['id', 'title', 'description', 'order', 'supportLevels', 'items', 'levels']);
    expect(Object.keys(JSON.parse(text).items[0])).toEqual(['id', 'label', 'attemptWindowMs', 'pass', 'target']);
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
const jsonObject = fc.dictionary(fc.string({ maxLength: 6 }), fc.jsonValue({ maxDepth: 2 })).map((o) => JSON.parse(JSON.stringify(o)) as Record<string, never>);

const validManifest: fc.Arbitrary<LessonManifest> = fc
  .record({
    ids: fc.uniqueArray(word, { minLength: 0, maxLength: 5 }),
    id: word,
    title: text,
    description: text,
    // JSON text cannot carry -0, so a manifest parsed from text never has it.
    order: fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => (Object.is(x, -0) ? 0 : x)),
    supportLevels: fc.array(word, { minLength: 1, maxLength: 4 }),
    levelPick: fc.array(fc.nat(), { maxLength: 6 }),
  })
  .chain((b) =>
    fc
      .array(fc.record({ label: text, window: fc.option(fc.integer({ min: 1, max: 20000 }), { nil: undefined }), pass, target: fc.option(jsonObject, { nil: undefined }) }), {
        minLength: b.ids.length,
        maxLength: b.ids.length,
      })
      .map((rows): LessonManifest => {
        const items: Item[] = b.ids.map((id, i) => {
          const r = rows[i] as (typeof rows)[number];
          return {
            id,
            label: r.label,
            ...(r.window !== undefined ? { attemptWindowMs: r.window } : {}),
            pass: r.pass,
            ...(r.target ? { target: r.target } : {}),
          };
        });
        const levelItems = b.ids.length === 0 ? [] : b.levelPick.map((n) => b.ids[n % b.ids.length] as string);
        return {
          id: b.id,
          title: b.title,
          description: b.description,
          order: b.order,
          supportLevels: b.supportLevels,
          items,
          levels: [{ id: 'L1', items: levelItems }],
        };
      }),
  );


describe('P15 manifest round trip', () => {
  it('parse(print(m)) equals m', () => {
    fc.assert(
      fc.property(validManifest, (m) => {
        const r = parseManifest(printManifest(m));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.manifest).toEqual(m);
        // print is stable: print(parse(print(m))) = print(m)
        if (r.ok) expect(printManifest(r.manifest)).toBe(printManifest(m));
      }),
    );
  });
});

// P20