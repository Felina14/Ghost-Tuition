import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_LESSON_NOTES, MAX_ITEM_NOTICES, MAX_TAKES_PER_ITEM, NOTE_MAX_CHARS, PLAYBACK_SPEED_MAX, PLAYBACK_SPEED_MIN, SIGNER_LABEL_MAX_CHARS } from '../constants';
import { parseRecording } from '../recorder/parse';
import { serializeRecording } from '../recorder/serialize';
import type { Recording } from '../types/lesson';
import { ICON_IDS, UI_ICON_IDS } from '../ui/icons';
import { parseManifest } from './parse';
import { printManifest } from './print';

type Doc = Record<string, any>;
const paths = Array.from({ length: 7 }, (_v, i) => `recordings/take-${i}.json`);
const ctx = { recordingPaths: new Set(paths) };
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), ctx);
const errorsOf = (doc: unknown): { path: string; message: string }[] => {
  const r = parse(doc);
  if (r.ok) throw new Error('expected errors');
  return [...r.errors];
};
const base = (): Doc => ({
  id: 'demo',
  title: 'Demo',
  description: 'A demo',
  order: 1,
  landmarkers: ['pose', 'hands'],
  normalisation: 'body',
  supportLevels: ['slow', 'normal'],
  items: [{ id: 'a', label: 'a', recordings: [paths[0], paths[1], paths[2]], pass: { consecutiveCorrect: 2 } }],
  levels: [{ id: 'L1', items: ['a'] }],
});
const withItem = (extra: Doc): Doc => ({ ...base(), items: [{ ...base()['items'][0], ...extra }] });

describe('several recordings per item (table, K1)', () => {
  it('accepts 0 to 5 takes, an empty list for a landmarker app, and a single `recording` as before', () => {
    for (const n of [0, 1, 3, MAX_TAKES_PER_ITEM]) {
      const r = parse(withItem({ recordings: paths.slice(0, n) }));
      expect(r.ok, String(n)).toBe(true);
    }
    expect(parse({ ...base(), items: [{ id: 'a', label: 'a', recording: paths[0], pass: { consecutiveCorrect: 1 } }] }).ok).toBe(true);
  });

  const invalid: [string, Doc, string, string][] = [
    ['six takes', withItem({ recordings: paths.slice(0, 6) }), 'items[0].recordings', 'at most 5'],
    ['recording and recordings together', withItem({ recording: paths[0] }), 'items[0].recordings', 'not both'],
    ['not a list', withItem({ recordings: paths[0] }), 'items[0].recordings', 'list'],
    ['non-string path', withItem({ recordings: [paths[0], 3] }), 'items[0].recordings[1]', 'non-empty string'],
    ['duplicate path', withItem({ recordings: [paths[0], paths[0]] }), 'items[0].recordings[1]', 'Duplicate'],
    ['path not in the build', withItem({ recordings: ['recordings/missing.json'] }), 'items[0].recordings[0]', 'not included'],
    ['landmarker app with neither field', { ...base(), items: [{ id: 'a', label: 'a', pass: { consecutiveCorrect: 1 } }] }, 'items[0].recording', 'demonstration'],
  ];
  it.each(invalid)('rejects: %s', (_name, doc, path, text) => {
    const errors = errorsOf(doc);
    expect(errors.some((e) => e.path === path && e.message.includes(text)), JSON.stringify(errors)).toBe(true);
  });
});

describe('prompt, notices, level.unavailable, demoSpeeds and lessonNotes (table, K5 to K8)', () => {
  it('accepts valid values', () => {
    const doc = {
      ...withItem({ prompt: 'What did I say?', notices: [{ icon: 'warning', text: 'Not yet checked' }, { icon: 'hands', text: 'Two hands' }] }),
      demoSpeeds: { slow: 0.5, normal: 1 },
      lessonNotes: ['One note.'],
      levels: [{ id: 'L1', items: ['a'], unavailable: 'Not yet available' }],
    };
    const r = parse(doc);
    expect(r.ok, JSON.stringify(r.ok ? '' : r.errors)).toBe(true);
  });

  const invalid: [string, Doc, string][] = [
    ['empty prompt', withItem({ prompt: '  ' }), 'items[0].prompt'],
    ['over-long prompt', withItem({ prompt: 'x'.repeat(NOTE_MAX_CHARS + 1) }), 'items[0].prompt'],
    ['notices not a list', withItem({ notices: 'x' }), 'items[0].notices'],
    ['too many notices', withItem({ notices: Array.from({ length: MAX_ITEM_NOTICES + 1 }, () => ({ icon: 'check', text: 't' })) }), 'items[0].notices'],
    ['unknown icon', withItem({ notices: [{ icon: 'skull', text: 't' }] }), 'items[0].notices[0].icon'],
    ['empty notice text', withItem({ notices: [{ icon: 'check', text: '' }] }), 'items[0].notices[0].text'],
    ['extra notice field', withItem({ notices: [{ icon: 'check', text: 't', x: 1 }] }), 'items[0].notices[0].x'],
    ['empty unavailable', { ...base(), levels: [{ id: 'L1', items: ['a'], unavailable: '' }] }, 'levels[0].unavailable'],
    ['demo speed for an undeclared level', { ...base(), demoSpeeds: { fast: 1 } }, 'demoSpeeds.fast'],
    ['demo speed too slow', { ...base(), demoSpeeds: { slow: PLAYBACK_SPEED_MIN / 2 } }, 'demoSpeeds.slow'],
    ['demo speed too fast', { ...base(), demoSpeeds: { slow: PLAYBACK_SPEED_MAX + 1 } }, 'demoSpeeds.slow'],
    ['demoSpeeds not an object', { ...base(), demoSpeeds: [1] }, 'demoSpeeds'],
    ['lessonNotes not a list', { ...base(), lessonNotes: 'x' }, 'lessonNotes'],
    ['too many notes', { ...base(), lessonNotes: Array.from({ length: MAX_LESSON_NOTES + 1 }, () => 'n') }, 'lessonNotes'],
    ['empty note', { ...base(), lessonNotes: ['ok', ' '] }, 'lessonNotes[1]'],
  ];
  it.each(invalid)('rejects: %s', (_name, doc, path) => {
    expect(errorsOf(doc).some((e) => e.path === path), JSON.stringify(errorsOf(doc))).toBe(true);
  });
});

const word = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s.trim() === s && s.length > 0);
const text = fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0 && s.trim() === s);
const icon = fc.constantFrom(...ICON_IDS, ...UI_ICON_IDS);

describe('SP1 and SP4: manifest fields and recording meta', () => {
  const takeList = fc.integer({ min: 0, max: MAX_TAKES_PER_ITEM }).map((n) => paths.slice(0, n));

  it('SP1: random manifests with 0 to 5 takes round-trip through parse, print, parse', () => {
    fc.assert(
      fc.property(takeList, (list) => {
        const doc = withItem({ recordings: list });
        const a = parse(doc);
        expect(a.ok).toBe(true);
        if (!a.ok) return;
        const b = parseManifest(printManifest(a.manifest), ctx);
        expect(b.ok).toBe(true);
        if (b.ok) expect(b.manifest).toEqual(a.manifest);
        expect(a.manifest.items[0]?.recordings).toEqual(list);
      }),
    );
  });

  it('SP1: six or more takes, a non-string path, and an item with both fields are rejected naming the path', () => {
    fc.assert(
      fc.property(fc.integer({ min: MAX_TAKES_PER_ITEM + 1, max: 7 }), fc.constantFrom('number', 'both'), (n, kind) => {
        const doc = kind === 'both' ? withItem({ recording: paths[0], recordings: paths.slice(0, 2) }) : withItem({ recordings: paths.slice(0, n) });
        expect(errorsOf(doc).some((e) => e.path === 'items[0].recordings')).toBe(true);
      }),
    );
  });

  it('SP1: manifests without the new fields parse and print exactly as before', () => {
    const doc = { ...base(), items: [{ id: 'a', label: 'a', recording: paths[0], pass: { consecutiveCorrect: 2 } }] };
    const a = parse(doc);
    expect(a.ok).toBe(true);
    if (a.ok) {
      const printed = JSON.parse(printManifest(a.manifest)) as Doc;
      expect(printed['items'][0]).toEqual({ id: 'a', label: 'a', recording: paths[0], pass: { consecutiveCorrect: 2 } });
      expect('demoSpeeds' in printed || 'lessonNotes' in printed).toBe(false);
    }
  });

  const recording = (meta: Recording['meta'] | undefined): Recording => ({
    formatVersion: 1,
    frameRate: 20,
    mode: 'body',
    hasGap: false,
    frames: [{ t: 0, pose: [{ x: 0.1, y: 0.2, z: 0.3 }] }],
    ...(meta ? { meta } : {}),
  });
  const metaArb = fc.option(
    fc.record({ take: fc.option(fc.integer({ min: 1, max: MAX_TAKES_PER_ITEM }), { nil: undefined }), signer: fc.option(word.filter((s) => Array.from(s).length <= SIGNER_LABEL_MAX_CHARS), { nil: undefined }) }).map((m) => ({
      ...(m.take !== undefined ? { take: m.take } : {}),
      ...(m.signer !== undefined ? { signer: m.signer } : {}),
    })),
    { nil: undefined },
  );

  it('SP1: a recording with or without meta round-trips; a bad take number or signer is rejected naming the path', () => {
    fc.assert(
      fc.property(metaArb, (meta) => {
        const r = recording(meta && Object.keys(meta).length > 0 ? meta : undefined);
        const parsed = parseRecording(serializeRecording(r));
        expect(parsed.ok).toBe(true);
        if (parsed.ok) expect(parsed.recording).toEqual(r);
      }),
    );
    const doc = (meta: unknown): string => JSON.stringify({ ...JSON.parse(serializeRecording(recording(undefined))), meta });
    for (const [meta, path] of [[{ take: 0 }, 'meta.take'], [{ take: MAX_TAKES_PER_ITEM + 1 }, 'meta.take'], [{ take: 1.5 }, 'meta.take'], [{ signer: 3 }, 'meta.signer'], [{ signer: 'x'.repeat(SIGNER_LABEL_MAX_CHARS + 1) }, 'meta.signer'], ['x', 'meta']] as const) {
      const r = parseRecording(doc(meta));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.path).toBe(path);
    }
  });

  it('SP1: an old recording without meta still parses, and unknown meta keys are ignored', () => {
    const old = serializeRecording(recording(undefined));
    expect(parseRecording(old).ok).toBe(true);
    const extra = JSON.stringify({ ...JSON.parse(old), meta: { take: 2, colour: 'x' } });
    const r = parseRecording(extra);
    expect(r.ok && r.recording.meta).toEqual({ take: 2 });
  });

  it('SP4: random notes, notices, prompts, unavailable text and speeds round-trip', () => {
    fc.assert(
      fc.property(
        fc.array(text, { maxLength: MAX_LESSON_NOTES }),
        fc.array(fc.record({ icon, text }), { maxLength: MAX_ITEM_NOTICES }),
        fc.option(text, { nil: undefined }),
        fc.option(text, { nil: undefined }),
        fc.record({ slow: fc.double({ min: PLAYBACK_SPEED_MIN, max: PLAYBACK_SPEED_MAX, noNaN: true }), normal: fc.double({ min: PLAYBACK_SPEED_MIN, max: PLAYBACK_SPEED_MAX, noNaN: true }) }),
        (notes, notices, prompt, unavailable, speeds) => {
          const doc = {
            ...withItem({ ...(prompt !== undefined ? { prompt } : {}), notices }),
            demoSpeeds: speeds,
            lessonNotes: notes,
            levels: [{ id: 'L1', items: ['a'], ...(unavailable !== undefined ? { unavailable } : {}) }],
          };
          const a = parse(doc);
          expect(a.ok, JSON.stringify(a.ok ? '' : a.errors)).toBe(true);
          if (!a.ok) return;
          const b = parseManifest(printManifest(a.manifest), ctx);
          expect(b.ok).toBe(true);
          if (b.ok) expect(b.manifest).toEqual(a.manifest);
        },
      ),
    );
  });

  it('SP4: one injected violation per rule is rejected naming its path', () => {
    const cases: [fc.Arbitrary<Doc>, string][] = [
      [fc.integer({ min: MAX_LESSON_NOTES + 1, max: MAX_LESSON_NOTES + 5 }).map((n) => ({ ...base(), lessonNotes: Array.from({ length: n }, () => 'n') })), 'lessonNotes'],
      [fc.integer({ min: NOTE_MAX_CHARS + 1, max: NOTE_MAX_CHARS + 50 }).map((n) => withItem({ prompt: 'p'.repeat(n) })), 'items[0].prompt'],
      [fc.double({ min: PLAYBACK_SPEED_MAX + 0.01, max: 100, noNaN: true }).map((v) => ({ ...base(), demoSpeeds: { slow: v } })), 'demoSpeeds.slow'],
      [fc.double({ min: -100, max: PLAYBACK_SPEED_MIN - 0.01, noNaN: true }).map((v) => ({ ...base(), demoSpeeds: { normal: v } })), 'demoSpeeds.normal'],
      [word.filter((w) => !(ICON_IDS as readonly string[]).includes(w) && !(UI_ICON_IDS as readonly string[]).includes(w)).map((w) => withItem({ notices: [{ icon: w, text: 't' }] })), 'items[0].notices[0].icon'],
      [fc.constantFrom('', '   ', '\n').map((w) => ({ ...base(), levels: [{ id: 'L1', items: ['a'], unavailable: w }] })), 'levels[0].unavailable'],
    ];
    for (const [arb, path] of cases) {
      fc.assert(
        fc.property(arb, (doc) => {
          expect(errorsOf(doc).some((e) => e.path === path)).toBe(true);
        }),
      );
    }
  });
});

describe('initialSupport (the lesson starts at a chosen support level)', () => {
  it('accepts a declared level, round-trips, and rejects one that is not declared', () => {
    const ok = parse({ ...base(), initialSupport: 'normal' });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.manifest.initialSupport).toBe('normal');
      const again = parseManifest(printManifest(ok.manifest), ctx);
      expect(again.ok && again.manifest).toEqual(ok.manifest);
    }
    expect(errorsOf({ ...base(), initialSupport: 'fast' }).some((e) => e.path === 'initialSupport')).toBe(true);
    expect(errorsOf({ ...base(), initialSupport: 3 }).some((e) => e.path === 'initialSupport')).toBe(true);
  });
});
