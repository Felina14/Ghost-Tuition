import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { framesOfRecording } from '../../../skeleton/index';
import type { Item, JsonObject, Recording } from '../../../skeleton/index';
import { answerTarget, answersOf, readTarget, signTarget } from '../target';

type Doc = Record<string, any>;
const lesson = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Doc;
const items = lesson['items'] as Item[];
const byId = (id: string): Item => items.find((i) => i.id === id) as Item;
const withTarget = (item: Item, target: JsonObject | undefined): Item => {
  const { target: _old, ...rest } = item;
  return (target === undefined ? rest : { ...rest, target }) as Item;
};

/** A small synthetic recording (not an ASL sign): `n` pose frames, the first point's x set to `seed` so two recordings differ. */
const recording = (seed: number, n = 3): Recording => ({
  formatVersion: 1,
  frameRate: 20,
  mode: 'body',
  hasGap: false,
  frames: Array.from({ length: n }, (_v, i) => ({ t: i * 50, pose: [{ x: seed, y: i, z: 0 }] })),
});

// The Skeleton's diagnostics go to console.warn by default; the tests read them from there.
let lines: string[] = [];
beforeEach(() => {
  lines = [];
  vi.spyOn(console, 'warn').mockImplementation((m: unknown) => void lines.push(String(m)));
});
afterEach(() => vi.restoreAllMocks());

describe('readTarget (Req 4.1, 5.1, 11.1)', () => {
  it('reads every shipped sign item, with its gloss, pending status, one hand and no features', () => {
    for (const item of items.filter((i) => (i.target as JsonObject)['kind'] === 'sign')) {
      const t = readTarget(item, [], [], items);
      expect(t, item.id).not.toBeNull();
      expect(t).toMatchObject({ sign: item.id, gloss: item.label, status: 'pending-recording', hands: 'one', touches: false, features: {}, takes: [] });
    }
    expect(lines).toEqual([]);
    expect(readTarget(byId('thank-you'), [], [], items)?.gloss).toBe('thank you');
  });

  it('reads a question through the sign it names, with the sign\'s status and gloss and the question\'s own takes', () => {
    const t = readTarget(byId('ask-thank-you'), [recording(1)], ['recordings/a.json'], items);
    expect(t).toMatchObject({ sign: 'thank-you', gloss: 'thank you', status: 'pending-recording', takes: [{ id: 'recordings/a.json' }] });
  });

  it('accepts confirmed features of every kind', () => {
    const target = { kind: 'sign', status: 'reviewed', hands: 'two', touches: true, variant: 'dictionary form', reviewedBy: 'a signer', features: { location: { zone: 'chin' }, handshape: { say: 'a flat hand' }, movement: {}, face: { indices: [1, 2], say: 'eyebrows up' } } };
    expect(readTarget(withTarget(byId('hello'), target as JsonObject), [], [], items)).toMatchObject({ status: 'reviewed', hands: 'two', touches: true, features: target.features });
  });

  const bad: [string, JsonObject | undefined][] = [
    ['no target', undefined],
    ['unknown kind', { kind: 'word' }],
    ['unknown status', { kind: 'sign', status: 'done', hands: 'one', touches: false, variant: '', features: {} }],
    ['hands not one or two', { kind: 'sign', status: 'pending-recording', hands: 'three', touches: false, variant: '', features: {} }],
    ['touches not a boolean', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: 'no', variant: '', features: {} }],
    ['variant not a string', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: 3, features: {} }],
    ['features missing', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '' }],
    ['unknown target key', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: {}, colour: 'red' }],
    ['unknown feature', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: { speed: {} } }],
    ['unknown zone', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: { location: { zone: 'knee' } } }],
    ['empty say text', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: { handshape: { say: ' ' } } }],
    ['face without indices', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: { face: { say: 'x' } } }],
    ['face with a negative index', { kind: 'sign', status: 'pending-recording', hands: 'one', touches: false, variant: '', features: { face: { indices: [-1], say: 'x' } } }],
    ['empty reviewer', { kind: 'sign', status: 'reviewed', hands: 'one', touches: false, variant: '', features: {}, reviewedBy: '' }],
    ['question about nothing', { kind: 'ask', sign: 'nobody' }],
    ['question about a question', { kind: 'ask', sign: 'ask-hello' }],
    ['question with an extra key', { kind: 'ask', sign: 'hello', x: 1 }],
  ];
  it.each(bad)('returns null with one diagnostic naming the App and the item: %s', (_name, target) => {
    expect(readTarget(withTarget(byId('hello'), target), [], [], items)).toBeNull();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"sign"');
    expect(lines[0]).toContain('"hello"');
  });

  it('returns null for no item', () => {
    expect(readTarget(null, [], [], items)).toBeNull();
    expect(readTarget(undefined, [], [], items)).toBeNull();
  });
});

describe('P31: targetFor passes the takes with ids from their paths', () => {
  const paths = ['recordings/hello-take1.json', 'recordings/hello-take2.json', 'recordings/hello-take3.json', 'recordings/hello-take4.json', 'recordings/hello-take5.json'];
  const listArb = fc.integer({ min: 0, max: 5 }).chain((n) => fc.shuffledSubarray(paths, { minLength: n, maxLength: n }));
  const frames = (seed: number) => framesOfRecording(recording(seed));

  it('P31: each take gets its manifest path as id and its own frames, sorted by id, whatever the order of the list', () => {
    fc.assert(
      fc.property(listArb, fc.nat(1000), (list, seed) => {
        const recs = list.map((p) => recording(paths.indexOf(p) + 1));
        const t = signTarget(items)(byId('hello'), recs, list);
        expect(t).not.toBeNull();
        const ids = (t?.takes ?? []).map((x) => x.id);
        expect(ids).toEqual([...list].sort());
        for (const take of t?.takes ?? []) expect(take.frames).toEqual(frames(paths.indexOf(take.id) + 1));
        // The same takes in another order give the same target.
        const k = list.length === 0 ? 0 : seed % list.length;
        const rotated = [...list.slice(k), ...list.slice(0, k)];
        const t2 = signTarget(items)(byId('hello'), rotated.map((p) => recording(paths.indexOf(p) + 1)), rotated);
        expect(t2).toEqual(t);
      }),
    );
  });

  it('P31: without a path for each take, positions name them in a fixed order', () => {
    const t = signTarget(items)(byId('hello'), [recording(1), recording(2)], []);
    expect(t?.takes.map((x) => x.id)).toEqual(['hello#00', 'hello#01']);
  });

  it('P31: any malformed target gives null and a diagnostic, never a target', () => {
    const mutate: ((t: Doc) => void)[] = [
      (t) => (t['kind'] = 'x'),
      (t) => delete t['status'],
      (t) => (t['hands'] = 1),
      (t) => (t['touches'] = null),
      (t) => (t['features'] = []),
      (t) => (t['features'] = { location: { zone: 'foot' } }),
      (t) => (t['extra'] = true),
    ];
    fc.assert(
      fc.property(fc.integer({ min: 0, max: mutate.length - 1 }), fc.integer({ min: 0, max: 11 }), (which, n) => {
        const item = items[n] as Item;
        const t = JSON.parse(JSON.stringify(item.target)) as Doc;
        mutate[which]!(t);
        lines.length = 0;
        expect(signTarget(items)(withTarget(item, t as JsonObject), [], [])).toBeNull();
        expect(lines).toHaveLength(1);
      }),
    );
  });
});

describe('answerTarget and answersOf (Req 11.1, 11.2)', () => {
  it('names every sign of the vocabulary with its gloss and its fixed synonyms', () => {
    const a = answersOf(items);
    expect(Object.keys(a).sort()).toEqual(['drink', 'eat', 'friend', 'good', 'hello', 'help', 'more', 'no', 'please', 'sorry', 'thank-you', 'yes']);
    expect(a['thank-you']).toEqual(['thank you', 'thanks']);
    expect(a['drink']).toEqual(['drink', 'water']);
    expect(a['hello']).toEqual(['hello']);
  });

  it('a question names its sign, a sign item answers for itself, anything else is null with a diagnostic', () => {
    const f = answerTarget(items);
    expect(f(byId('ask-eat'))?.sign).toBe('eat');
    expect(f(byId('good'))?.sign).toBe('good');
    expect(lines).toEqual([]);
    expect(f(withTarget(byId('ask-eat'), { kind: 'ask', sign: 'nobody' }))).toBeNull();
    expect(f(withTarget(byId('ask-eat'), undefined))).toBeNull();
    expect(lines).toHaveLength(2);
  });
});
