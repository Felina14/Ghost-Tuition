import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_AUDIENCE_CHARS } from '../constants';
import type { IconId } from '../index';
import type { LessonManifest } from '../types/lesson';
import { ICON_IDS } from '../ui/icons';
import { parseManifest } from './parse';
import { printManifest } from './print';

const recordings = new Set(['recordings/a.json']);
const ctx = { recordingPaths: recordings };
type Doc = Record<string, unknown>;

const base = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: ['pose'],
  normalisation: 'body',
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', recording: 'recordings/a.json', pass: { consecutiveCorrect: 2 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

const audienceArb = fc.string({ minLength: 1, maxLength: MAX_AUDIENCE_CHARS }).filter((s) => s.trim().length > 0 && s.trim().length <= MAX_AUDIENCE_CHARS);
const iconArb = fc.constantFrom<IconId>(...ICON_IDS);
const manifestArb: fc.Arbitrary<LessonManifest> = fc
  .record({ icon: fc.option(iconArb, { nil: undefined }), audience: fc.option(audienceArb, { nil: undefined }), title: fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim().length > 0) })
  .map((r) => {
    const m = parseManifest(JSON.stringify({ ...base(), title: r.title }), ctx);
    if (!m.ok) throw new Error(JSON.stringify(m.errors));
    return { ...m.manifest, ...(r.icon !== undefined ? { icon: r.icon } : {}), ...(r.audience !== undefined ? { audience: r.audience } : {}) };
  });

describe('P8 manifest icon and audience', () => {
  it('parse(print(m)) equals m, with and without the fields', () => {
    fc.assert(
      fc.property(manifestArb, (m) => {
        const r = parseManifest(printManifest(m), ctx);
        expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
        if (r.ok) expect(r.manifest).toEqual(m);
      }),
    );
  });

  it('prints icon and audience right after description, and only when present', () => {
    const r = parse({ ...base(), icon: 'hands', audience: 'For anyone' });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    const keys = Object.keys(JSON.parse(printManifest(r.manifest)));
    expect(keys.slice(0, 5)).toEqual(['id', 'title', 'description', 'icon', 'audience']);
    const plain = parse(base());
    if (!plain.ok) throw new Error('base should parse');
    const plainKeys = Object.keys(JSON.parse(printManifest(plain.manifest)));
    expect(plainKeys).not.toContain('icon');
    expect(plainKeys).not.toContain('audience');
  });

  it('accepts every icon id and rejects any other value with the field path', () => {
    for (const id of ICON_IDS) expect(parse({ ...base(), icon: id }).ok, id).toBe(true);
    fc.assert(
      fc.property(
        fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null), fc.constant(['hands'])).filter((v) => !(typeof v === 'string' && (ICON_IDS as readonly string[]).includes(v))),
        (bad) => {
          const e = errorsOf({ ...base(), icon: bad });
          expect(e).toHaveLength(1);
          expect(e[0]?.path).toBe('icon');
          expect(e[0]?.message).toContain('Invalid icon');
        },
      ),
    );
  });

  it('rejects a non-string, empty, blank or over-long audience with the field path', () => {
    for (const bad of ['', '   ', 5, null, true, ['x'], 'x'.repeat(MAX_AUDIENCE_CHARS + 1)]) {
      const e = errorsOf({ ...base(), audience: bad });
      expect(e.map((x) => x.path), JSON.stringify(bad)).toEqual(['audience']);
    }
    fc.assert(
      fc.property(fc.integer({ min: MAX_AUDIENCE_CHARS + 1, max: 400 }), (n) => {
        expect(errorsOf({ ...base(), audience: 'a'.repeat(n) }).map((x) => x.path)).toEqual(['audience']);
      }),
    );
  });

  it('counts the audience after trimming: exactly the maximum is fine, padding does not count', () => {
    expect(parse({ ...base(), audience: 'a'.repeat(MAX_AUDIENCE_CHARS) }).ok).toBe(true);
    expect(parse({ ...base(), audience: `  ${'a'.repeat(MAX_AUDIENCE_CHARS)}  ` }).ok).toBe(true);
    expect(parse({ ...base(), audience: 'a'.repeat(MAX_AUDIENCE_CHARS + 1) }).ok).toBe(false);
  });

  it('existing manifests without the fields still parse and have neither field', () => {
    const r = parse(base());
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.manifest.icon).toBeUndefined();
    expect(r.manifest.audience).toBeUndefined();
  });

  it('other unknown fields are still rejected', () => {
    expect(errorsOf({ ...base(), iconn: 'hands' }).map((e) => e.path)).toEqual(['iconn']);
  });

  it('IconId is exported from the Public_API and is the same set as the icon ids', () => {
    const ok: IconId = 'beads';
    // @ts-expect-error not an icon id
    const bad: IconId = 'abacus';
    expect([ok, bad]).toHaveLength(2);
    expect(ICON_IDS).toContain(ok);
  });
});
