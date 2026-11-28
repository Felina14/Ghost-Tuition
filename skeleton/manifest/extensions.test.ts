import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { InputKind, LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

const recordings = new Set(['recordings/a.json']);
const ctx = { recordingPaths: recordings };
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);

type Doc = Record<string, any>;
const base = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: [],
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 2 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const withCamera = (d: Doc): Doc => ({ ...d, landmarkers: ['pose', 'hands'], normalisation: 'body', items: [{ ...d['items'][0], recording: 'recordings/a.json' }] });
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

describe('manifest input fields (table of invalid and valid manifests)', () => {
  const valid: [string, Doc][] = [
    ['touch only, no landmarkers, no mode, no recording', { ...base(), inputs: ['touch'] }],
    ['voice only', { ...base(), inputs: ['voice'], speechLanguages: ['en-IN', 'ta-IN'] }],
    ['touch and voice with all four languages', { ...base(), inputs: ['touch', 'voice'], speechLanguages: ['en-IN', 'en-US', 'ta-IN', 'hi-IN'], coach: 'ghost' }],
    ['air with hands and a pen hand', { ...withCamera(base()), inputs: ['air'], penHand: 'left' }],
    ['air with hands and no pen hand (default applied later)', { ...withCamera(base()), inputs: ['air'] }],
    ['touch plus a camera landmarker', { ...withCamera(base()), inputs: ['touch'], coach: 'bones' }],
    ['no inputs at all, camera app, ghost coach', { ...withCamera(base()), coach: 'ghost' }],
  ];
  it.each(valid)('accepts: %s', (_name, doc) => {
    const r = parse(doc);
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
  });

  const invalid: [string, Doc, string, string][] = [
    ['unknown input value', { ...base(), inputs: ['touch', 'gaze'] }, 'inputs[1]', '"gaze"'],
    ['inputs not a list', { ...base(), inputs: 'touch' }, 'inputs', 'list'],
    ['air without hands', { ...withCamera(base()), landmarkers: ['pose'], inputs: ['air'] }, 'inputs', '`hands`'],
    ['voice without speechLanguages', { ...base(), inputs: ['voice'] }, 'speechLanguages', 'speechLanguages'],
    ['voice with empty speechLanguages', { ...base(), inputs: ['voice'], speechLanguages: [] }, 'speechLanguages', 'at least one'],
    ['unsupported language code', { ...base(), inputs: ['voice'], speechLanguages: ['en-IN', 'fr-FR'] }, 'speechLanguages[1]', '"fr-FR"'],
    ['unsupported language code without voice', { ...withCamera(base()), speechLanguages: ['xx-XX'] }, 'speechLanguages[0]', '"xx-XX"'],
    ['unknown coach', { ...withCamera(base()), coach: 'robot' }, 'coach', '"robot"'],
    ['penHand without air', { ...withCamera(base()), penHand: 'left' }, 'penHand', '`air`'],
    ['bad penHand value', { ...withCamera(base()), inputs: ['air'], penHand: 'middle' }, 'penHand', '"middle"'],
    ['empty landmarkers without touch or voice', { ...base() }, 'landmarkers', 'landmarkers'],
    ['empty landmarkers with only air', { ...base(), inputs: ['air'] }, 'landmarkers', 'landmarkers'],
    ['empty landmarkers when touch is combined with air', { ...base(), inputs: ['touch', 'air'] }, 'landmarkers', 'landmarkers'],
    ['camera app with landmarkers but no mode', { ...withCamera(base()), normalisation: undefined, inputs: ['touch'] }, 'normalisation', 'normalisation'],
    ['camera app item without recording', { ...withCamera(base()), items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } }] }, 'items[0].recording', 'demonstration'],
    ['cameraless app with a mode that needs a landmarker', { ...base(), inputs: ['touch'], normalisation: 'body' }, 'normalisation', '`pose`'],
    ['unresolved recording path still rejected', { ...base(), inputs: ['touch'], items: [{ id: 'a', label: 'a', recording: 'recordings/none.json', pass: { consecutiveCorrect: 1 } }] }, 'items[0].recording', 'recordings/none.json'],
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
    expect(r.manifest.penHand).toBeUndefined();
    expect(r.manifest.normalisation).toBeUndefined();
    expect(r.manifest.items[0]?.recording).toBeUndefined();
  });

  it('prints the new fields in a fixed key order', () => {
    const r = parse({ ...withCamera(base()), requiredHands: ['left'], requiresCitation: false, coach: 'ghost', speechLanguages: ['hi-IN'], penHand: 'left', inputs: ['air', 'voice'] });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(Object.keys(JSON.parse(printManifest(r.manifest)))).toEqual([
      'id', 'title', 'description', 'order', 'landmarkers', 'normalisation', 'requiredHands', 'requiresCitation',
      'inputs', 'penHand', 'speechLanguages', 'coach', 'supportLevels', 'items', 'levels',
    ]);
  });
});

// Generators.
const word = fc.string({ minLength: 1, maxLength: 8, unit: 'grapheme-ascii' }).filter((s) => s.trim().length > 0);
const langs = fc.subarray(['en-IN', 'en-US', 'ta-IN', 'hi-IN'] as const, { minLength: 1 });
const kindsList = fc.subarray<InputKind>(['touch', 'air', 'voice']);

/** A valid manifest with random input fields, in every combination the rules allow, including cameraless ones. */
const validWithInputs: fc.Arbitrary<LessonManifest> = fc
  .record({ kinds: kindsList, languages: langs, coach: fc.option(fc.constantFrom('bones', 'ghost' as const), { nil: undefined }), pen: fc.constantFrom('left', 'right' as const), idWord: word, extraCamera: fc.boolean(), listInputs: fc.boolean() })
  .map((r): LessonManifest => {
    // `penHand` and the voice rules only apply to inputs that are listed, so use the listed kinds.
    const kinds = r.listInputs ? r.kinds : [];
    const air = kinds.includes('air');
    const voice = kinds.includes('voice');
    const cameraless = !air && !r.extraCamera && kinds.length > 0;
    const itemBase = { id: r.idWord, label: r.idWord, pass: { consecutiveCorrect: 1 } };
    return {
      id: 'x',
      title: 't',
      description: 'd',
      order: 0,
      landmarkers: cameraless ? [] : air ? ['hands', 'pose'] : ['pose'],
      ...(cameraless ? {} : { normalisation: 'body' as const }),
      ...(kinds.length > 0 ? { inputs: kinds } : {}),
      ...(air ? { penHand: r.pen } : {}),
      ...(voice ? { speechLanguages: r.languages } : {}),
      ...(r.coach !== undefined ? { coach: r.coach } : {}),
      supportLevels: ['s'],
      items: [cameraless ? itemBase : { ...itemBase, recording: 'recordings/a.json' }],
      levels: [{ id: 'L1', items: [r.idWord] }],
    };
  })
  // Keep only manifests the rules accept: a cameraless one needs touch or voice listed in `inputs`.
  .filter((m) => m.landmarkers.length > 0 || (m.inputs?.some((k) => k === 'touch' || k === 'voice') ?? false));

const ctxFor = (m: LessonManifest) => ({ recordingPaths: new Set(m.items.flatMap((i) => (i.recording === undefined ? [] : [i.recording]))) });

describe('P43 manifest input fields: rejection and round trip', () => {
  it('parse(print(m)) equals m for valid manifests with input fields, including cameraless ones', () => {
    fc.assert(
      fc.property(validWithInputs, (m) => {
        const r = parseManifest(printManifest(m), ctxFor(m));
        expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
        if (r.ok) {
          expect(r.manifest).toEqual(m);
          expect(printManifest(r.manifest)).toBe(printManifest(m));
        }
      }),
    );
  });

  // One injected violation per generated manifest, each with the path it must be reported at.
  const violation = fc.constantFrom(
    'unknown-input', 'air-without-hands', 'voice-without-languages', 'voice-empty-languages', 'bad-language', 'unknown-coach', 'penhand-without-air',
  );

  it('rejects every injected violation and names its field path', () => {
    fc.assert(
      fc.property(validWithInputs, violation, word.filter((w) => !['touch', 'air', 'voice', 'bones', 'ghost', 'left', 'right'].includes(w)), fc.nat(), (m, kind, junk, at) => {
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
          case 'air-without-hands':
            doc['landmarkers'] = ['pose'];
            doc['normalisation'] = 'body';
            doc['inputs'] = [...new Set<string>([...(doc['inputs'] ?? []), 'air'])];
            doc['penHand'] = 'left';
            for (const it of doc['items']) it.recording = 'recordings/a.json';
            path = 'inputs';
            break;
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
          case 'unknown-coach':
            doc['coach'] = junk;
            path = 'coach';
            break;
          default:
            // penHand without `air`: remove air from inputs, keep a camera so the manifest is otherwise valid.
            doc['inputs'] = (doc['inputs'] ?? []).filter((k: string) => k !== 'air');
            if (doc['inputs'].length === 0) delete doc['inputs'];
            doc['landmarkers'] = doc['landmarkers'].length === 0 ? ['pose'] : doc['landmarkers'];
            doc['normalisation'] = 'body';
            for (const it of doc['items']) it.recording = 'recordings/a.json';
            doc['penHand'] = 'left';
            path = 'penHand';
        }
        const r = parseManifest(JSON.stringify(doc), { recordingPaths: new Set(['recordings/a.json']) });
        return !r.ok && r.errors.some((e) => e.path === path);
      }),
    );
  });
});
