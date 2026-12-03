import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { InputKind, LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

// The manifest input fields `inputs`, `speechLanguages` and `coach` (skeleton-extensions P43). Since lean-skeleton there is no camera: `air`, landmarkers,
// a normalisation mode, a pen hand and recordings are gone, and the only inputs are touch and voice.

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
    ['voice only', { ...base(), inputs: ['voice'], speechLanguages: ['en-IN', 'ta-IN'] }],
    ['touch and voice with all four languages', { ...base(), inputs: ['touch', 'voice'], speechLanguages: ['en-IN', 'en-US', 'ta-IN', 'hi-IN'], coach: 'ghost' }],
    ['no inputs at all, ghost coach', { ...base(), coach: 'ghost' }],
  ];
  it.each(valid)('accepts: %s', (_name, doc) => {
    const r = parse(doc);
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
  });

  const invalid: [string, Doc, string, string][] = [
    ['unknown input value', { ...base(), inputs: ['touch', 'gaze'] }, 'inputs[1]', '"gaze"'],
    ['the removed air input', { ...base(), inputs: ['touch', 'air'] }, 'inputs[1]', '"air"'],
    ['inputs not a list', { ...base(), inputs: 'touch' }, 'inputs', 'list'],
    ['voice without speechLanguages', { ...base(), inputs: ['voice'] }, 'speechLanguages', 'speechLanguages'],
    ['voice with empty speechLanguages', { ...base(), inputs: ['voice'], speechLanguages: [] }, 'speechLanguages', 'at least one'],
    ['unsupported language code', { ...base(), inputs: ['voice'], speechLanguages: ['en-IN', 'fr-FR'] }, 'speechLanguages[1]', '"fr-FR"'],
    ['unsupported language code without voice', { ...base(), speechLanguages: ['xx-XX'] }, 'speechLanguages[0]', '"xx-XX"'],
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
    expect(r.manifest.speechLanguages).toBeUndefined();
  });

  it('prints the input fields in a fixed key order', () => {
    const r = parse({ ...base(), coach: 'ghost', speechLanguages: ['hi-IN'], inputs: ['touch', 'voice'] });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(Object.keys(JSON.parse(printManifest(r.manifest)))).toEqual(['id', 'title', 'description', 'order', 'inputs', 'speechLanguages', 'coach', 'supportLevels', 'items', 'levels']);
  });
});

// Generators.
const word = fc.string({ minLength: 1, maxLength: 8, unit: 'grapheme-ascii' }).filter((s) => s.trim().length > 0);
const langs = fc.subarray(['en-IN', 'en-US', 'ta-IN', 'hi-IN'] as const, { minLength: 1 });
const kindsList = fc.subarray<InputKind>(['touch', 'voice']);

/** A valid manifest with random input fields, in every combination the rules allow. */
const validWithInputs: fc.Arbitrary<LessonManifest> = fc
  .record({ kinds: kindsList, languages: langs, coach: fc.option(fc.constantFrom('bones', 'ghost' as const), { nil: undefined }), idWord: word })
  .map((r): LessonManifest => ({
    id: 'x',
    title: 't',
    description: 'd',
    order: 0,
    ...(r.kinds.length > 0 ? { inputs: r.kinds } : {}),
    ...(r.kinds.includes('voice') ? { speechLanguages: r.languages } : {}),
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
  const violation = fc.constantFrom('unknown-input', 'voice-without-languages', 'voice-empty-languages', 'bad-language', 'unknown-coach');

  it('rejects every injected violation and names its field path', () => {
    fc.assert(
      fc.property(validWithInputs, violation, word.filter((w) => !['touch', 'voice', 'bones', 'ghost'].includes(w)), fc.nat(), (m, kind, junk, at) => {
        const doc: Doc = JSON.parse(printManifest(m));
        let path: string;
        switch (kind) {
          case 'unknown-input': {
            const list: unknown[] = [...(doc['inputs'] ?? [])];
            const i = at % (list.length + 1);
            list.splice(i, 0, junk);
            doc['inputs'] = list;
            path = `inputs[${i}]`;
            break;
          }
          case 'voice-without-languages':
            doc['inputs'] = [...new Set<string>([...(doc['inputs'] ?? []), 'voice'])];
            delete doc['speechLanguages'];
            path = 'speechLanguages';
            break;
          case 'voice-empty-languages':
            doc['inputs'] = [...new Set<string>([...(doc['inputs'] ?? []), 'voice'])];
            doc['speechLanguages'] = [];
            path = 'speechLanguages';
            break;
          case 'bad-language': {
            const list: unknown[] = [...(doc['speechLanguages'] ?? ['en-IN'])];
            const i = at % (list.length + 1);
            list.splice(i, 0, junk);
            doc['inputs'] = [...new Set<string>([...(doc['inputs'] ?? []), 'voice'])];
            doc['speechLanguages'] = list;
            path = `speechLanguages[${i}]`;
            break;
          }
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
