// S16: the `sources` manifest field: round trip and rejection (task 9.4, the sources manifest field). Generic: no App is named. numRuns comes from the global setup (100).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_SOURCE_FIELD_CHARS, MAX_SOURCES } from '../constants';
import type { LessonManifest, SourceEntry } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

type Doc = Record<string, unknown>;
const ctx = { recordingPaths: new Set<string>() };
const base = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: [],
  inputs: ['touch'],
  supportLevels: ['full'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
const ok = (doc: Doc): LessonManifest => {
  const r = parse(doc);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.manifest;
};
const paths = (doc: Doc): string[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return r.errors.map((e) => e.path);
};

// Text that is valid in a field: non-empty after trimming, at most the limit.
const text = fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0);
// A host the URL parser accepts. A label starting with "xn--" is Punycode (an IDNA A-label) and must decode, so `xn--.net` is not an address at all;
// those are left out here and checked as a rejection below.
const host = fc.stringMatching(/^[a-z][a-z0-9-]{0,10}\.(org|com|net)$/).filter((h) => !h.startsWith('xn--'));
const url = fc.tuple(host, fc.stringMatching(/^[a-z0-9/_-]{0,20}$/)).map(([h, p]) => `https://${h}/${p}`);
const entry: fc.Arbitrary<SourceEntry> = fc.record({ title: text, author: text, publisher: text, year: text, url, note: text }, { requiredKeys: ['title'] });

describe('sources: parse and print (S16, Req 7.1 to 7.4)', () => {
  it('parses the four-field kinds of entry it is given, and keeps the text exactly', () => {
    const m = ok({
      ...base(),
      sources: [
        { title: 'A book', author: 'An author', publisher: 'A press', year: '1954', url: 'https://archive.org/details/x' },
        { title: 'A second book', author: 'Two authors' },
        { title: 'An encyclopaedia entry' },
        { title: '  Padded title  ', year: 'n.d.', note: 'to confirm' },
      ],
    });
    expect(m.sources).toEqual([
      { title: 'A book', author: 'An author', publisher: 'A press', year: '1954', url: 'https://archive.org/details/x' },
      { title: 'A second book', author: 'Two authors' },
      { title: 'An encyclopaedia entry' },
      { title: '  Padded title  ', year: 'n.d.', note: 'to confirm' },
    ]);
  });

  it('leaves the field out when the manifest has none, and the printer writes none', () => {
    const m = ok(base());
    expect(m.sources).toBeUndefined();
    expect(Object.keys(JSON.parse(printManifest(m)))).not.toContain('sources');
  });

  it('prints sources after lessonNotes, with each entry in the fixed key order', () => {
    const m = ok({ ...base(), lessonNotes: ['A note'], sources: [{ note: 'n', url: 'https://a.org/', year: '2017', publisher: 'p', author: 'a', title: 't' }] });
    const printed = JSON.parse(printManifest(m)) as Doc;
    const keys = Object.keys(printed);
    expect(keys.indexOf('sources')).toBe(keys.indexOf('lessonNotes') + 1);
    expect(Object.keys((printed['sources'] as Doc[])[0] as Doc)).toEqual(['title', 'author', 'publisher', 'year', 'url', 'note']);
  });

  it('rejects a url whose host is not valid Punycode, such as https://xn--.net/', () => {
    expect(paths({ ...base(), sources: [{ title: 't', url: 'https://xn--.net/' }] })).toEqual(['sources[0].url']);
  });

  it('round trips: printing then parsing a valid manifest with sources gives an equal manifest, in the same order', () => {
    fc.assert(
      fc.property(fc.array(entry, { maxLength: MAX_SOURCES }), (sources) => {
        const m = ok({ ...base(), sources });
        const again = parseManifest(printManifest(m), ctx);
        expect(again.ok).toBe(true);
        if (!again.ok) return;
        expect(again.manifest).toEqual(m);
        expect(again.manifest.sources?.map((s) => s.title)).toEqual(sources.map((s) => s.title));
      }),
    );
  });
});

describe('sources: rejection (S16, Req 7.2, 7.3, 7.10)', () => {
  // The reference: a hand-written table of invalid values, each with the path the error must name.
  const long = 'x'.repeat(MAX_SOURCE_FIELD_CHARS + 1);
  const table: [string, unknown, string][] = [
    ['not a list', { title: 'x' }, 'sources'],
    ['a string', 'Kojima 1954', 'sources'],
    ['entry is a string', ['A book'], 'sources[0]'],
    ['entry is null', [null], 'sources[0]'],
    ['entry is a list', [['A book']], 'sources[0]'],
    ['no title', [{ author: 'a' }], 'sources[0].title'],
    ['empty title', [{ title: '' }], 'sources[0].title'],
    ['blank title', [{ title: '   ' }], 'sources[0].title'],
    ['title is a number', [{ title: 1954 }], 'sources[0].title'],
    ['year is a number', [{ title: 't', year: 1954 }], 'sources[0].year'],
    ['author is a list', [{ title: 't', author: ['a', 'b'] }], 'sources[0].author'],
    ['empty author', [{ title: 't', author: ' ' }], 'sources[0].author'],
    ['field too long', [{ title: long }], 'sources[0].title'],
    ['http url', [{ title: 't', url: 'http://archive.org/x' }], 'sources[0].url'],
    ['javascript url', [{ title: 't', url: 'javascript:alert(1)' }], 'sources[0].url'],
    ['data url', [{ title: 't', url: 'data:text/html,hi' }], 'sources[0].url'],
    ['malformed url', [{ title: 't', url: 'https//archive.org' }], 'sources[0].url'],
    ['relative url', [{ title: 't', url: '/details/x' }], 'sources[0].url'],
    ['unknown key', [{ title: 't', isbn: '123' }], 'sources[0].isbn'],
    ['second entry bad', [{ title: 'ok' }, { title: 't', url: 'ftp://x.org' }], 'sources[1].url'],
    ['too many', Array.from({ length: MAX_SOURCES + 1 }, (_v, i) => ({ title: `t${i}` })), 'sources'],
  ];
  for (const [name, value, path] of table) {
    it(`rejects ${name}, naming ${path}`, () => {
      expect(paths({ ...base(), sources: value })).toContain(path);
    });
  }

  it('rejects every manifest with an invalid sources value (property)', () => {
    const bad: fc.Arbitrary<unknown> = fc.oneof(
      fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.dictionary(fc.string(), fc.string())),
      fc.array(fc.oneof(fc.string(), fc.integer(), fc.constant(null)), { minLength: 1, maxLength: 4 }),
      fc.array(entry, { maxLength: 3 }).chain((ok) =>
        fc.oneof(
          fc.constant([...ok, { author: 'no title' }]),
          fc.constant([...ok, { title: 't', url: 'http://x.org/' }]),
          fc.constant([...ok, { title: 't', extra: 'x' }]),
          fc.constant([...ok, { title: 't', year: 2017 }]),
        ),
      ),
    );
    fc.assert(
      fc.property(bad, (sources) => {
        const r = parse({ ...base(), sources });
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.every((e) => e.path.startsWith('sources'))).toBe(true);
      }),
    );
  });
});
