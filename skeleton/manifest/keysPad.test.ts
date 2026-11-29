import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_DECLARED_KEYS, NOTE_MAX_CHARS } from '../constants';
import { parseManifest } from './parse';
import { printManifest } from './print';

// Keys, pad, readout, illustration and the event, accepts and commit step fields (declared keys and pad). Fixtures use made-up ids and made-up keys.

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
  inputs: ['voice'],
  speechLanguages: ['en-US'],
  keys: ['a', 'b', 'c', 'x'],
  pad: { title: 'Pad', columns: 2, buttons: [{ key: 'a', label: '1', name: 'Button 1' }, { key: 'b', label: '2', name: 'Button 2' }] },
  readout: { title: 'Fingers', rows: [{ id: 'r1', label: 'One', part: 'first part' }, { id: 'r2', label: 'Two', part: 'second part' }] },
  supportLevels: ['full', 'none'],
  items: [
    {
      id: 'i1',
      label: 'i1',
      pass: { consecutiveCorrect: 2 },
      illustration: { caption: 'A picture', shapes: [shape('s1', true), shape('s2')] },
      steps: [
        { slot: 'event', label: 'Do it', commit: true, prompt: 'Do the thing' },
        { slot: 'transcript', label: 'Say it', language: 'en-US', accepts: ['event'], commit: true },
      ],
    },
  ],
  levels: [{ id: 'L', items: ['i1'] }],
});
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};
const set = (mutate: (d: Doc) => void): Doc => {
  const d = baseDoc();
  mutate(d);
  return d;
};

describe('keys, pad, readout, illustration and step fields (table of valid and invalid manifests)', () => {
  it('accepts the base manifest and keeps absent fields absent', () => {
    const r = parse(baseDoc());
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
    const plain = baseDoc();
    delete plain['keys'];
    delete plain['pad'];
    delete plain['readout'];
    delete plain['items'][0].steps;
    delete plain['items'][0].illustration;
    const p = parse(plain);
    if (!p.ok) throw new Error(JSON.stringify(p.errors));
    expect(p.manifest.keys).toBeUndefined();
    expect(p.manifest.pad).toBeUndefined();
    expect(p.manifest.readout).toBeUndefined();
    expect(p.manifest.items[0]?.illustration).toBeUndefined();
  });

  it('accepts an event step when a landmarker is declared and no keys are', () => {
    const d = set((x) => {
      x['landmarkers'] = ['hands'];
      x['normalisation'] = 'hand';
      delete x['keys'];
      delete x['pad'];
    });
    const r = parse(d);
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
  });

  const invalid: [string, Doc, string, string][] = [
    ['keys not a list', set((d) => (d['keys'] = 'abc')), 'keys', 'list'],
    ['empty keys', set((d) => { d['keys'] = []; delete d['pad']; }), 'keys', 'at least one'],
    ['a key of two characters', set((d) => (d['keys'][1] = 'ab')), 'keys[1]', '"ab"'],
    ['a key that is a space', set((d) => (d['keys'][1] = ' ')), 'keys[1]', '" "'],
    ['a key that is not a string', set((d) => (d['keys'][1] = 5)), 'keys[1]', '5'],
    ['an upper case key', set((d) => (d['keys'][1] = 'B')), 'keys[1]', 'lower case'],
    ['a duplicate key', set((d) => (d['keys'][1] = 'a')), 'keys[1]', 'Duplicate'],
    ['too many keys', set((d) => { d['keys'] = 'abcdefghijklm'.split(''); delete d['pad']; }), 'keys', `at most ${MAX_DECLARED_KEYS}`],
    ['the talk key with voice', set((d) => (d['keys'][1] = 't')), 'keys[1]', 'talk key'],
    ['the pen key with air', set((d) => { d['landmarkers'] = ['hands']; d['normalisation'] = 'hand'; d['inputs'] = ['air']; d['keys'][1] = 'p'; delete d['items'][0].steps; d['items'][0].recording = 'recordings/a.json'; }), 'keys[1]', 'air-pen key'],
    ['pad not an object', set((d) => (d['pad'] = [])), 'pad', 'object'],
    ['pad without keys', set((d) => delete d['keys']), 'pad', '`keys`'],
    ['pad with an unknown field', set((d) => (d['pad']['colour'] = 'red')), 'pad.colour', 'Unknown'],
    ['pad title empty', set((d) => (d['pad']['title'] = ' ')), 'pad.title', 'non-empty'],
    ['pad columns zero', set((d) => (d['pad']['columns'] = 0)), 'pad.columns', 'at least 1'],
    ['pad columns not whole', set((d) => (d['pad']['columns'] = 1.5)), 'pad.columns', '1.5'],
    ['pad columns above buttons', set((d) => (d['pad']['columns'] = 3)), 'pad.columns', 'exceed'],
    ['pad without buttons', set((d) => (d['pad']['buttons'] = [])), 'pad.buttons', 'non-empty'],
    ['pad button key not declared', set((d) => (d['pad']['buttons'][1].key = 'z')), 'pad.buttons[1].key', 'not in the manifest keys'],
    ['pad button key duplicated', set((d) => (d['pad']['buttons'][1].key = 'a')), 'pad.buttons[1].key', 'Duplicate'],
    ['pad button name missing', set((d) => delete d['pad']['buttons'][0].name), 'pad.buttons[0].name', 'non-empty'],
    ['pad button label too long', set((d) => (d['pad']['buttons'][0].label = 'x'.repeat(NOTE_MAX_CHARS + 1))), 'pad.buttons[0].label', 'at most'],
    ['readout not an object', set((d) => (d['readout'] = 'rows')), 'readout', 'object'],
    ['readout without rows', set((d) => (d['readout']['rows'] = [])), 'readout.rows', 'non-empty'],
    ['readout duplicate row id', set((d) => (d['readout']['rows'][1].id = 'r1')), 'readout.rows[1].id', 'Duplicate'],
    ['readout row without part', set((d) => delete d['readout']['rows'][0].part), 'readout.rows[0].part', 'non-empty'],
    ['illustration not an object', set((d) => (d['items'][0].illustration = 'pic')), 'items[0].illustration', 'object'],
    ['illustration without shapes', set((d) => (d['items'][0].illustration.shapes = [])), 'items[0].illustration.shapes', 'non-empty'],
    ['illustration shape x out of range', set((d) => (d['items'][0].illustration.shapes[0].x = 1.5)), 'items[0].illustration.shapes[0].x', '1.5'],
    ['illustration shape y negative', set((d) => (d['items'][0].illustration.shapes[1].y = -0.1)), 'items[0].illustration.shapes[1].y', '-0.1'],
    ['illustration shape kind unknown', set((d) => (d['items'][0].illustration.shapes[0].kind = 'star')), 'items[0].illustration.shapes[0].kind', '"star"'],
    ['illustration shape on not boolean', set((d) => (d['items'][0].illustration.shapes[0].on = 'yes')), 'items[0].illustration.shapes[0].on', '"yes"'],
    ['illustration duplicate shape id', set((d) => (d['items'][0].illustration.shapes[1].id = 's1')), 'items[0].illustration.shapes[1].id', 'Duplicate'],
    ['illustration shape label empty', set((d) => (d['items'][0].illustration.shapes[0].label = '')), 'items[0].illustration.shapes[0].label', 'non-empty'],
    ['illustration caption empty', set((d) => (d['items'][0].illustration.caption = '')), 'items[0].illustration.caption', 'non-empty'],
    ['illustration unknown field', set((d) => (d['items'][0].illustration.extra = 1)), 'items[0].illustration.extra', 'Unknown'],
    ['step accepts an unknown slot', set((d) => (d['items'][0].steps[1].accepts = ['gaze'])), 'items[0].steps[1].accepts[0]', '"gaze"'],
    ['step accepts its own slot', set((d) => (d['items'][0].steps[1].accepts = ['transcript'])), 'items[0].steps[1].accepts[0]', 'other slots'],
    ['step accepts a duplicate', set((d) => (d['items'][0].steps[1].accepts = ['event', 'event'])), 'items[0].steps[1].accepts[1]', 'Duplicate'],
    ['step accepts empty list', set((d) => (d['items'][0].steps[1].accepts = [])), 'items[0].steps[1].accepts', 'non-empty'],
    ['step accepts a stroke slot without a stroke input', set((d) => (d['items'][0].steps[1].accepts = ['stroke'])), 'items[0].steps[1].accepts[0]', 'touch or air'],
    ['step commit not boolean', set((d) => (d['items'][0].steps[0].commit = 'yes')), 'items[0].steps[0].commit', '"yes"'],
    ['event step without keys or landmarkers', set((d) => { delete d['keys']; delete d['pad']; }), 'items[0].steps[0].slot', 'Interpreter'],
    ['unknown step slot', set((d) => (d['items'][0].steps[0].slot = 'gaze')), 'items[0].steps[0].slot', '"gaze"'],
  ];
  it.each(invalid)('rejects: %s', (_name, doc, path, fragment) => {
    const errs = errorsOf(doc);
    const hit = errs.find((e) => e.path === path);
    expect(hit, JSON.stringify(errs)).toBeDefined();
    expect(hit?.message).toContain(fragment);
  });

  it('prints the new fields in a fixed key order', () => {
    const r = parse(baseDoc());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const printed = JSON.parse(printManifest(r.manifest)) as Record<string, any>;
    const keys = Object.keys(printed);
    expect(keys.indexOf('keys')).toBeGreaterThan(keys.indexOf('speechLanguages'));
    expect(keys.indexOf('pad')).toBe(keys.indexOf('keys') + 1);
    expect(keys.indexOf('readout')).toBe(keys.indexOf('pad') + 1);
    expect(Object.keys(printed['items'][0]).slice(-2)).toEqual(['steps', 'illustration']);
    expect(Object.keys(printed['items'][0].steps[1])).toEqual(['slot', 'label', 'language', 'accepts', 'commit']);
    expect(Object.keys(printed['pad'])).toEqual(['title', 'columns', 'buttons']);
  });
});

// ---- property test ------------------------------------------------------------------------------------------------

const LETTERS = 'abcdefghijklmnoqrsuvwxyz'.split(''); // no p, no t: the Skeleton's pen and talk keys
const word = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,19}$/).map((s) => s.trim() || 'x');
const arbKeys = fc.uniqueArray(fc.constantFrom(...LETTERS), { minLength: 1, maxLength: MAX_DECLARED_KEYS });
const arbDoc = arbKeys.chain((keys) =>
  fc.record({
    padCount: fc.integer({ min: 1, max: keys.length }),
    columns: fc.integer({ min: 1, max: 6 }),
    usePad: fc.boolean(),
    useReadout: fc.boolean(),
    rows: fc.uniqueArray(word, { minLength: 1, maxLength: 6 }),
    shapes: fc.uniqueArray(fc.record({ id: word, x: fc.double({ min: 0, max: 1, noNaN: true }), y: fc.double({ min: 0, max: 1, noNaN: true }), on: fc.boolean() }), { minLength: 1, maxLength: 6, selector: (s) => s.id }),
    commit: fc.boolean(),
    accepts: fc.boolean(),
    title: word,
  }).map((p): Doc => {
    const d = baseDoc();
    d['keys'] = keys;
    const buttons = keys.slice(0, p.padCount).map((k, i) => ({ key: k, label: String(i + 1), name: `Button ${i + 1}` }));
    if (p.usePad) d['pad'] = { title: p.title, columns: Math.min(p.columns, buttons.length), buttons };
    else delete d['pad'];
    if (p.useReadout) d['readout'] = { title: p.title, rows: p.rows.map((r) => ({ id: r, label: r, part: `${r} part` })) };
    else delete d['readout'];
    d['items'][0].illustration = { caption: p.title, shapes: p.shapes.map((s) => ({ id: s.id, kind: 'dot', x: s.x, y: s.y, label: s.id, part: `${s.id} part`, on: s.on })) };
    d['items'][0].steps = [
      { slot: 'event', label: 'Do it', ...(p.commit ? { commit: true } : {}) },
      { slot: 'transcript', label: 'Say it', language: 'en-US', ...(p.accepts ? { accepts: ['event'] } : {}), ...(p.commit ? { commit: true } : {}) },
    ];
    return d;
  }),
);

type Violation = { readonly name: string; readonly apply: (d: Doc) => void; readonly path: (d: Doc) => string };
const violations: Violation[] = [
  { name: 'duplicate key', apply: (d) => { d['keys'] = [d['keys'][0], d['keys'][0]]; delete d['pad']; }, path: () => 'keys[1]' },
  { name: 'two-character key', apply: (d) => (d['keys'][0] = 'zz'), path: () => 'keys[0]' },
  { name: 'upper-case key', apply: (d) => (d['keys'][0] = d['keys'][0].toUpperCase()), path: () => 'keys[0]' },
  { name: 'talk key declared', apply: (d) => { d['keys'].push('t'); }, path: (d) => `keys[${d['keys'].length - 1}]` },
  { name: 'pad key not declared', apply: (d) => { d['pad'] = { title: 'P', columns: 1, buttons: [{ key: '9', label: '1', name: 'One' }] }; }, path: () => 'pad.buttons[0].key' },
  { name: 'pad columns zero', apply: (d) => { d['pad'] = { title: 'P', columns: 0, buttons: [{ key: d['keys'][0], label: '1', name: 'One' }] }; }, path: () => 'pad.columns' },
  { name: 'readout duplicate row', apply: (d) => { d['readout'] = { title: 'R', rows: [{ id: 'a', label: 'a', part: 'a' }, { id: 'a', label: 'b', part: 'b' }] }; }, path: () => 'readout.rows[1].id' },
  { name: 'shape out of the unit square', apply: (d) => (d['items'][0].illustration.shapes[0].x = 1.01), path: () => 'items[0].illustration.shapes[0].x' },
  { name: 'shape kind unknown', apply: (d) => (d['items'][0].illustration.shapes[0].kind = 'ring'), path: () => 'items[0].illustration.shapes[0].kind' },
  { name: 'step accepts unknown slot', apply: (d) => (d['items'][0].steps[1].accepts = ['gaze']), path: () => 'items[0].steps[1].accepts[0]' },
  { name: 'step commit not boolean', apply: (d) => (d['items'][0].steps[0].commit = 1), path: () => 'items[0].steps[0].commit' },
  { name: 'event step with no keys and no landmarker', apply: (d) => { delete d['keys']; delete d['pad']; }, path: () => 'items[0].steps[0].slot' },
];

describe('P: manifest rejection and round trip (task 2.3)', () => {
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

  it('rejects every injected violation and names its path', () => {
    fc.assert(
      fc.property(arbDoc, fc.constantFrom(...violations), (doc, v) => {
        v.apply(doc);
        const errs = errorsOf(doc);
        expect(errs.map((e) => e.path), `${v.name}: ${JSON.stringify(errs)}`).toContain(v.path(doc));
      }),
    );
  });

  it('keeps manifests without the new fields parsing and printing as before', () => {
    fc.assert(
      fc.property(fc.boolean(), (withKeysOnly) => {
        const d = baseDoc();
        delete d['pad'];
        delete d['readout'];
        delete d['items'][0].illustration;
        delete d['items'][0].steps;
        if (!withKeysOnly) delete d['keys'];
        const r = parse(d);
        if (!r.ok) throw new Error(JSON.stringify(r.errors));
        const printed = JSON.parse(printManifest(r.manifest)) as Doc;
        expect('pad' in printed || 'readout' in printed).toBe(false);
        expect('keys' in printed).toBe(withKeysOnly);
        const again = parse(printed);
        expect(again.ok && again.manifest).toEqual(r.manifest);
      }),
    );
  });
});
