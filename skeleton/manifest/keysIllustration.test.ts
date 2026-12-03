import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_DECLARED_KEYS } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// Declared keys and the Item illustration (kept when the pad, the readout and ordered steps were removed, lean-skeleton task 2.2). Fixtures use made-up ids and keys.

const ctx = { recordingPaths: new Set<string>() };
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
type Doc = Record<string, any>;

const shape = (id: string, on = false): Doc => ({ id, kind: 'dot', x: 0.25, y: 0.5, label: id, part: `part ${id}`, on });
const baseDoc = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: [],
  inputs: ['touch'],
  keys: ['a', 'b', 'c', 'x'],
  supportLevels: ['full', 'none'],
  items: [{ id: 'i1', label: 'i1', pass: { consecutiveCorrect: 2 }, illustration: { caption: 'A picture', shapes: [shape('s1', true), shape('s2')] } }],
  levels: [{ id: 'L', items: ['i1'] }],
});
const set = (mutate: (d: Doc) => void): Doc => {
  const d = baseDoc();
  mutate(d);
  return d;
};
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

describe('keys and illustration (table of valid and invalid manifests)', () => {
  it('accepts the base manifest and keeps absent fields absent', () => {
    const r = parse(baseDoc());
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
    const plain = baseDoc();
    delete plain['keys'];
    delete plain['items'][0].illustration;
    const p = parse(plain);
    if (!p.ok) throw new Error(JSON.stringify(p.errors));
    expect(p.manifest.keys).toBeUndefined();
    expect(p.manifest.items[0]?.illustration).toBeUndefined();
  });

  it('rejects the removed pad, readout, steps, stepNoun and citation fields as unknown fields', () => {
    for (const [mutate, path] of [
      [(d: Doc) => (d['pad'] = { title: 'P', columns: 1, buttons: [] }), 'pad'],
      [(d: Doc) => (d['readout'] = { title: 'R', rows: [] }), 'readout'],
      [(d: Doc) => (d['stepNoun'] = 'Letter'), 'stepNoun'],
      [(d: Doc) => (d['requiresCitation'] = true), 'requiresCitation'],
      [(d: Doc) => (d['items'][0].steps = [{ slot: 'event', label: 'Do' }]), 'items[0].steps'],
      [(d: Doc) => (d['items'][0].citation = { source: 'S' }), 'items[0].citation'],
    ] as const) {
      expect(errorsOf(set(mutate)).find((e) => e.path === path)?.message).toContain('Unknown field');
    }
  });

  const invalid: [string, Doc, string, string][] = [
    ['keys not a list', set((d) => (d['keys'] = 'abc')), 'keys', 'list'],
    ['empty keys', set((d) => (d['keys'] = [])), 'keys', 'at least one'],
    ['a key of two characters', set((d) => (d['keys'][1] = 'ab')), 'keys[1]', '"ab"'],
    ['a key that is a space', set((d) => (d['keys'][1] = ' ')), 'keys[1]', '" "'],
    ['a key that is not a string', set((d) => (d['keys'][1] = 5)), 'keys[1]', '5'],
    ['an upper case key', set((d) => (d['keys'][1] = 'B')), 'keys[1]', 'lower case'],
    ['a duplicate key', set((d) => (d['keys'][1] = 'a')), 'keys[1]', 'Duplicate'],
    ['too many keys', set((d) => (d['keys'] = 'abcdefghijklm'.split(''))), 'keys', `at most ${MAX_DECLARED_KEYS}`],
    ['illustration not an object', set((d) => (d['items'][0].illustration = 'pic')), 'items[0].illustration', 'object'],
    ['illustration without shapes', set((d) => (d['items'][0].illustration.shapes = [])), 'items[0].illustration.shapes', 'non-empty'],
    ['illustration shape x out of range', set((d) => (d['items'][0].illustration.shapes[0].x = 1.5)), 'items[0].illustration.shapes[0].x', '1.5'],
    ['illustration shape kind unknown', set((d) => (d['items'][0].illustration.shapes[0].kind = 'star')), 'items[0].illustration.shapes[0].kind', '"star"'],
    ['illustration shape on not boolean', set((d) => (d['items'][0].illustration.shapes[0].on = 'yes')), 'items[0].illustration.shapes[0].on', '"yes"'],
    ['illustration duplicate shape id', set((d) => (d['items'][0].illustration.shapes[1].id = 's1')), 'items[0].illustration.shapes[1].id', 'Duplicate'],
    ['illustration caption empty', set((d) => (d['items'][0].illustration.caption = '')), 'items[0].illustration.caption', 'non-empty'],
    ['illustration unknown field', set((d) => (d['items'][0].illustration.extra = 1)), 'items[0].illustration.extra', 'Unknown'],
  ];
  it.each(invalid)('rejects: %s', (_name, doc, path, fragment) => {
    const errs = errorsOf(doc);
    const hit = errs.find((e) => e.path === path);
    expect(hit, JSON.stringify(errs)).toBeDefined();
    expect(hit?.message).toContain(fragment);
  });
});

const LETTERS = 'abcdefghijklmnoqrsuvwxyz'.split(''); // no p, no t: the Skeleton's pen and talk keys
const word = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,19}$/).map((s) => s.trim() || 'x');
const arbDoc = fc
  .record({
    keys: fc.option(fc.uniqueArray(fc.constantFrom(...LETTERS), { minLength: 1, maxLength: MAX_DECLARED_KEYS }), { nil: undefined }),
    shapes: fc.uniqueArray(fc.record({ id: word, x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }), on: fc.boolean() }), { minLength: 1, maxLength: 6, selector: (s) => s.id }),
    title: word,
  })
  .map((p): Doc => {
    const d = baseDoc();
    if (p.keys) d['keys'] = p.keys;
    else delete d['keys'];
    d['items'][0].illustration = { caption: p.title, shapes: p.shapes.map((s) => ({ id: s.id, kind: 'dot', x: s.x, y: s.y, label: s.id, part: `${s.id} part`, on: s.on })) };
    return d;
  });

describe('P: keys and illustration round trip', () => {
  it('parse(print(m)) equals m, and printing is stable, for random valid manifests', () => {
    fc.assert(
      fc.property(arbDoc, (doc) => {
        const first = parse(doc);
        if (!first.ok) throw new Error(JSON.stringify(first.errors));
        const text = printManifest(first.manifest);
        const second = parse(JSON.parse(text));
        if (!second.ok) throw new Error(JSON.stringify(second.errors));
        expect(second.manifest).toEqual(first.manifest);
        expect(printManifest(second.manifest)).toBe(text);
      }),
    );
  });
});
