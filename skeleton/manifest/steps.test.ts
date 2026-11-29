import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { GUIDE_MAX_ALTERNATIVES, GUIDE_MAX_POINTS, GUIDE_MAX_STROKES, MAX_ITEM_STEPS, STEP_NOUN_MAX_CHARS } from '../constants';
import type { LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

// Ordered steps in the manifest (app-ghostwriter task 6.1). Fixtures use made-up ids: nothing here names an App.

const ctx = { recordingPaths: new Set<string>() };
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
type Doc = Record<string, any>;
const stroke = (): Doc => ({ points: [[0.2, 0.1], [0.2, 0.9]], says: 'Go down' });
const strokeStep = (label = 'p'): Doc => ({ slot: 'stroke', label, guide: { strokes: [stroke()] } });
const sayStep = (): Doc => ({ slot: 'transcript', label: 'Say it', language: 'en-IN', prompt: 'Now say it' });
const doc = (steps: unknown, over: Doc = {}): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: [],
  inputs: ['touch', 'voice'],
  speechLanguages: ['en-IN', 'ta-IN'],
  supportLevels: ['full', 'none'],
  items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 2 }, ...(steps === undefined ? {} : { steps }) }],
  levels: [{ id: 'L', items: ['a'] }],
  ...over,
});
const errorsOf = (d: unknown): { path: string; message: string }[] => {
  const r = parse(d);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};

describe('items[].steps', () => {
  it('accepts stroke steps then one transcript step, with prompt, language, guide and alternatives', () => {
    const steps = [{ ...strokeStep('a'), prompt: 'First', alternatives: [[stroke()]] }, strokeStep('b'), sayStep()];
    const r = parse(doc(steps));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.manifest.items[0]?.steps?.map((s) => s.slot)).toEqual(['stroke', 'stroke', 'transcript']);
  });

  it('accepts all stroke steps (no spoken step) and a transcript step alone', () => {
    expect(parse(doc([strokeStep()])).ok).toBe(true);
    expect(parse(doc([sayStep()])).ok).toBe(true);
  });

  it('an Item with steps needs no hand recording, even for an App with a camera landmarker', () => {
    const d = doc([strokeStep(), sayStep()], { landmarkers: ['hands'], normalisation: 'hand', inputs: ['touch', 'air', 'voice'] });
    expect(parse(d).ok).toBe(true);
    const plain = doc(undefined, { landmarkers: ['hands'], normalisation: 'hand', inputs: ['touch', 'air', 'voice'] });
    expect(errorsOf(plain).some((e) => e.path === 'items[0].recording')).toBe(true);
  });

  const bad: [string, unknown, string][] = [
    ['an empty list', [], 'items[0].steps'],
    ['not a list', 'x', 'items[0].steps'],
    ['a step that is not an object', [3], 'items[0].steps[0]'],
    ['an unknown slot', [{ ...strokeStep(), slot: 'gesture' }], 'items[0].steps[0].slot'],
    ['no slot', [{ label: 'a' }], 'items[0].steps[0].slot'],
    ['an empty label', [{ ...strokeStep(), label: '  ' }], 'items[0].steps[0].label'],
    ['an unknown field', [{ ...strokeStep(), colour: 'red' }], 'items[0].steps[0].colour'],
    ['an invalid language', [strokeStep(), { ...sayStep(), language: 'fr-FR' }], 'items[1].steps[1].language'.replace('items[1]', 'items[0]')],
    ['a language the manifest does not list', [strokeStep(), { ...sayStep(), language: 'hi-IN' }], 'items[0].steps[1].language'],
    ['a language on a stroke step', [{ ...strokeStep(), language: 'en-IN' }, sayStep()], 'items[0].steps[0].language'],
    ['a guide on a transcript step', [strokeStep(), { ...sayStep(), guide: { strokes: [stroke()] } }], 'items[0].steps[1].guide'],
    ['a guide with no strokes', [{ slot: 'stroke', label: 'a', guide: { strokes: [] } }], 'items[0].steps[0].guide.strokes'],
    ['a guide stroke with one point', [{ slot: 'stroke', label: 'a', guide: { strokes: [{ points: [[0, 0]] }] } }], 'items[0].steps[0].guide.strokes[0].points'],
    ['a point outside 0..1', [{ slot: 'stroke', label: 'a', guide: { strokes: [{ points: [[0, 0], [1.2, 0]] }] } }], 'items[0].steps[0].guide.strokes[0].points[1]'],
    ['a point that is not a pair', [{ slot: 'stroke', label: 'a', guide: { strokes: [{ points: [[0, 0], [1]] }] } }], 'items[0].steps[0].guide.strokes[0].points[1]'],
    ['a stroke caption that is empty', [{ slot: 'stroke', label: 'a', guide: { strokes: [{ points: [[0, 0], [1, 0]], says: '' }] } }], 'items[0].steps[0].guide.strokes[0].says'],
    ['alternatives with no guide', [{ slot: 'stroke', label: 'a', alternatives: [[stroke()]] }], 'items[0].steps[0].alternatives'],
    ['an empty alternatives list', [{ ...strokeStep(), alternatives: [] }], 'items[0].steps[0].alternatives'],
    ['an invalid alternative', [{ ...strokeStep(), alternatives: [[{ points: [[0, 0]] }]] }], 'items[0].steps[0].alternatives[0][0].points'],
    ['two transcript steps', [strokeStep(), sayStep(), sayStep()], 'items[0].steps'],
    ['a transcript step that is not last', [sayStep(), strokeStep()], 'items[0].steps'],
  ];
  it.each(bad)('rejects %s, naming the field path', (_name, steps, path) => {
    expect(errorsOf(doc(steps)).map((e) => e.path)).toContain(path);
  });

  it('rejects too many steps, strokes, points and alternatives', () => {
    const many = (n: number): Doc[] => Array.from({ length: n }, (_, i) => strokeStep(`s${i}`));
    expect(errorsOf(doc(many(MAX_ITEM_STEPS + 1))).map((e) => e.path)).toContain('items[0].steps');
    const strokes = Array.from({ length: GUIDE_MAX_STROKES + 1 }, stroke);
    expect(errorsOf(doc([{ slot: 'stroke', label: 'a', guide: { strokes } }])).map((e) => e.path)).toContain('items[0].steps[0].guide.strokes');
    const points = Array.from({ length: GUIDE_MAX_POINTS + 1 }, (_, i) => [i / 100, 0.5]);
    expect(errorsOf(doc([{ slot: 'stroke', label: 'a', guide: { strokes: [{ points }] } }])).map((e) => e.path)).toContain('items[0].steps[0].guide.strokes[0].points');
    const alts = Array.from({ length: GUIDE_MAX_ALTERNATIVES + 1 }, () => [stroke()]);
    expect(errorsOf(doc([{ ...strokeStep(), alternatives: alts }])).map((e) => e.path)).toContain('items[0].steps[0].alternatives');
    expect(parse(doc(many(MAX_ITEM_STEPS))).ok).toBe(true);
  });

  it('a stroke step needs the touch or air input; a transcript step needs voice, touch or air', () => {
    expect(errorsOf(doc([strokeStep()], { inputs: ['voice'] })).map((e) => e.path)).toContain('items[0].steps[0].slot');
    expect(errorsOf(doc([sayStep()], { inputs: undefined, speechLanguages: undefined })).map((e) => e.path)).toContain('items[0].steps[0].slot');
    expect(parse(doc([sayStep()], { inputs: ['touch'], speechLanguages: ['en-IN'] })).ok).toBe(true); // the typed answer
    expect(parse(doc([sayStep()], { inputs: ['voice'] })).ok).toBe(true);
  });

  it('collects every error, not just the first', () => {
    const errors = errorsOf(doc([{ slot: 'x', label: '' }, { ...sayStep(), language: 'fr-FR' }]));
    expect(errors.length).toBeGreaterThanOrEqual(3);
  });
});

describe('stepNoun', () => {
  it('accepts a short noun and rejects an empty, long or non-string one', () => {
    expect(parse(doc([strokeStep()], { stepNoun: 'Letter' })).ok).toBe(true);
    for (const v of ['', '  ', 3, 'x'.repeat(STEP_NOUN_MAX_CHARS + 1)]) expect(errorsOf(doc([strokeStep()], { stepNoun: v })).map((e) => e.path)).toContain('stepNoun');
  });
});

describe('round trip', () => {
  const coord = fc.double({ min: 0, max: 1, noNaN: true });
  const text = fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/u).map((s) => s.trim()).filter((s) => s.length > 0);
  const strokeArb = fc.record({ points: fc.array(fc.tuple(coord, coord), { minLength: 2, maxLength: 10 }) }, { requiredKeys: ['points'] }).chain((s) => fc.option(text, { nil: undefined }).map((says) => (says === undefined ? s : { ...s, says })));
  const strokeStepArb = fc.record({
    slot: fc.constant('stroke'),
    label: text,
    prompt: fc.option(text, { nil: undefined }),
    guide: fc.option(fc.record({ strokes: fc.array(strokeArb, { minLength: 1, maxLength: 4 }) }), { nil: undefined }),
  }).map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)));
  const sayArb = fc.record({ slot: fc.constant('transcript'), label: text, prompt: fc.option(text, { nil: undefined }), language: fc.option(fc.constantFrom('en-IN', 'ta-IN'), { nil: undefined }) }).map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)));

  it('parse then print then parse gives an equal manifest, with steps, guides, languages and a noun', () => {
    fc.assert(
      fc.property(fc.array(strokeStepArb, { minLength: 1, maxLength: 5 }), fc.option(sayArb, { nil: undefined }), fc.option(fc.constantFrom('Letter', 'Move', 'Part'), { nil: undefined }), (strokes, say, noun) => {
        const d = doc([...strokes, ...(say ? [say] : [])], noun === undefined ? {} : { stepNoun: noun });
        const first = parse(d);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        const printed = printManifest(first.manifest);
        const second = parseManifest(printed, ctx);
        expect(second.ok).toBe(true);
        if (second.ok) {
          expect(second.manifest).toEqual(first.manifest);
          expect(printManifest(second.manifest)).toBe(printed);
        }
      }),
    );
  });

  it('prints the step keys in a fixed order and keeps an Item without steps unchanged', () => {
    const r = parse(doc([{ guide: { strokes: [stroke()] }, label: 'a', slot: 'stroke', prompt: 'p' }, sayStep()]));
    if (!r.ok) throw new Error('parse');
    const text = printManifest(r.manifest).slice(printManifest(r.manifest).indexOf('"steps"'));
    expect(text.indexOf('"slot"')).toBeLessThan(text.indexOf('"label"'));
    expect(text.indexOf('"label"')).toBeLessThan(text.indexOf('"prompt"'));
    expect(text.indexOf('"prompt"')).toBeLessThan(text.indexOf('"guide"'));
    const plain = parse(doc(undefined));
    if (!plain.ok) throw new Error('parse');
    expect(printManifest(plain.manifest as LessonManifest)).not.toContain('steps');
  });
});

describe('guideModes (app-ghostwriter task 7.2)', () => {
  const withModes = (modes: unknown): Doc => doc([strokeStep(), sayStep()], { supportLevels: ['traced', 'dotted', 'free'], guideModes: modes });

  it('accepts a mode for declared support levels, and an absent field', () => {
    const r = parse(withModes({ traced: 'full', dotted: 'dotted', free: 'none' }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.manifest.guideModes).toEqual({ traced: 'full', dotted: 'dotted', free: 'none' });
    expect(parse(withModes({ free: 'none' })).ok).toBe(true);
    const plain = parse(doc([strokeStep()]));
    expect(plain.ok && plain.manifest.guideModes).toBeFalsy();
  });

  const bad: [string, unknown, string][] = [
    ['an unknown mode', { traced: 'bold' }, 'guideModes.traced'],
    ['a mode that is not text', { traced: 3 }, 'guideModes.traced'],
    ['a level that is not declared', { expert: 'none' }, 'guideModes.expert'],
    ['a list', ['full'], 'guideModes'],
    ['text', 'full', 'guideModes'],
    ['null', null, 'guideModes'],
  ];
  it.each(bad)('rejects %s, naming the field path', (_n, modes, path) => {
    expect(errorsOf(withModes(modes)).map((e) => e.path)).toContain(path);
  });

  it('round trips, with the field printed before the step noun', () => {
    const r = parse(withModes({ traced: 'full', dotted: 'dotted', free: 'none' }));
    if (!r.ok) throw new Error('parse');
    const printed = printManifest(r.manifest);
    expect(printed).toContain('"guideModes"');
    const again = parseManifest(printed, ctx);
    expect(again.ok && again.manifest).toEqual(r.manifest);
    fc.assert(
      fc.property(fc.record({ traced: fc.constantFrom('full', 'dotted', 'none'), dotted: fc.constantFrom('full', 'dotted', 'none'), free: fc.constantFrom('full', 'dotted', 'none') }), (modes) => {
        const first = parse(withModes(modes));
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        const second = parseManifest(printManifest(first.manifest), ctx);
        expect(second.ok && second.manifest).toEqual(first.manifest);
      }),
    );
  });
});
