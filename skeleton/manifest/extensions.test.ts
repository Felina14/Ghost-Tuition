import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

// The manifest input fields `inputs` and `coach` (skeleton-extensions P43). Since lean-skeleton there is no camera and no voice: `air`, `voice`,
// `speechLanguages`, landmarkers, a normalisation mode, a pen hand and recordings are gone, and the only input is touch.

const parse = (doc: unknown) => parseManifest(JSON.stringify(doc));

type Doc = Record<string, any>;
const base = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 2 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

describe('manifest input fields (table of invalid and valid manifests)', () => {
  const valid: [string, Doc][] = [
    ['touch only', { ...base(), inputs: ['touch'] }],
    ['touch with the ghost coach', { ...base(), inputs: ['touch'], coach: 'ghost' }],
    ['no inputs at all, ghost coach', { ...base(), coach: 'ghost' }],
  ];
  it.each(valid)('accepts: %s', (_name, doc) => {
    const r = parse(doc);
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
  });

  const invalid: [string, Doc, string, string][] = [
    ['unknown input value', { ...base(), inputs: ['touch', 'gaze'] }, 'inputs[1]', '"gaze"'],
    ['the removed air input', { ...base(), inputs: ['touch', 'air'] }, 'inputs[1]', '"air"'],
    ['the removed voice input', { ...base(), inputs: ['voice'] }, 'inputs[0]', '"voice"'],
    ['the removed speechLanguages field', { ...base(), speechLanguages: ['en-US'] }, 'speechLanguages', 'Unknown field'],
    ['inputs not a list', { ...base(), inputs: 'touch' }, 'inputs', 'list'],
    ['unknown coach', { ...base(), coach: 'robot' }, 'coach', '"robot"'],
    ['the removed landmarkers field', { ...base(), landmarkers: ['hands'] }, 'landmarkers', 'Unknown field'],
    ['the removed penHand field', { ...base(), penHand: 'left' }, 'penHand', 'Unknown field'],
    ['the removed item recording field', { ...base(), items: [{ id: 'a', label: 'a', recording: 'recordings/a.json', pass: { consecutiveCorrect: 1 } }] }, 'items[0].recording', 'Unknown field'],
  ];
  it.each(invalid)('rejects: %s', (_name, doc, path, fragment) => {
    const errs = errorsOf(doc);
    const hit = errs.find((e) => e.path === path);
    expect(hit, JSON.stringify(errs)).toBeDefined();
    expect(hit?.message).toContain(fragment);
  });

  it('keeps absent optional fields absent so the round trip is exact', () => {
    const r = parse({ ...base(), inputs: ['touch'] });
    if (!r.ok) throw new Error('invalid');
    expect(r.manifest.coach).toBeUndefined();
    expect('speechLanguages' in r.manifest).toBe(false);
  });

  it('prints the input fields in a fixed key order', () => {
    const r = parse({ ...base(), coach: 'ghost', inputs: ['touch'] });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(Object.keys(JSON.parse(printManifest(r.manifest)))).toEqual(['id', 'title', 'description', 'order', 'inputs', 'coach', 'supportLevels', 'items', 'levels']);
  });
});

// Generators.
const word = fc.string({ minLength: 1, maxLength: 8, unit: 'grapheme-ascii' }).filter((s) => s.trim().length > 0);

/** A valid manifest with random input fields, in every combination the rules allow. */
const validWithInputs: fc.Arbitrary<LessonManifest> = fc
  .record({ touch: fc.boolean(), coach: fc.option(fc.constantFrom('bones', 'ghost' as const), { nil: undefined }), idWord: word })
  .map((r): LessonManifest => ({
    id: 'x',
    title: 't',
    description: 'd',
    order: 0,
    ...(r.touch ? { inputs: ['touch'] } : {}),
    ...(r.coach !== undefined ? { coach: r.coach } : {}),
    supportLevels: ['s'],
    items: [{ id: r.idWord, label: r.idWord, pass: { consecutiveCorrect: 1 } }],
    levels: [{ id: 'L1', items: [r.idWord] }],
  }));

describe('P43 manifest input fields: rejection and round trip', () => {
  it('parse(print(m)) equals m for valid manifests with input fields', () => {
    fc.assert(
      fc.property(validWithInputs, (m) => {
        const r = parseManifest(printManifest(m));
        expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
        if (r.ok) {
          expect(r.manifest).toEqual(m);
          expect(printManifest(r.manifest)).toBe(printManifest(m));
        }
      }),
    );
  });

  // One injected violation per generated manifest, each with the path it must be reported at.
  const violation = fc.constantFrom('unknown-input', 'voice-input', 'speech-languages', 'unknown-coach');

  it('rejects every injected violation and names its field path', () => {
    fc.assert(
      fc.property(validWithInputs, violation, word.filter((w) => !['touch', 'bones', 'ghost'].includes(w)), fc.nat(), (m, kind, junk, at) => {
        const doc: Doc = JSON.parse(printManifest(m));
        let path: string;
        switch (kind) {
          case 'unknown-input':
          case 'voice-input': {
            const list: unknown[] = [...(doc['inputs'] ?? [])];
            const i = at % (list.length + 1);
            list.splice(i, 0, kind === 'voice-input' ? 'voice' : junk);
            doc['inputs'] = list;
            path = `inputs[${i}]`;
            break;
          }
          case 'speech-languages':
            doc['speechLanguages'] = ['en-US'];
            path = 'speechLanguages';
            break;
          default:
            doc['coach'] = junk;
            path = 'coach';
        }
        const r = parseManifest(JSON.stringify(doc));
        return !r.ok && r.errors.some((e) => e.path === path);
      }),
    );
  });
});
