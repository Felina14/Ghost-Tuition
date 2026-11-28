import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

// A30: the manifest flags (app-abacus Req 1.11, 21.1, 22.1). `practiceTest` is parsed now. `featured` is added by task 14.1, which adds it to FLAGS below.

const FLAGS = ['practiceTest'] as const;

const base = (): LessonManifest => ({
  id: 'fixture', title: 'Fixture', description: 'd', order: 1, landmarkers: [], supportLevels: ['s'], inputs: ['touch'],
  items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }],
});
const ctx = { recordingPaths: new Set<string>() };
const textWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...JSON.parse(printManifest(base())), ...extra });

describe('A30: manifest flags', () => {
  it('rejects a flag that is not a boolean, naming its path', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FLAGS), fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.constant([]), fc.constant({}), fc.constantFrom('true', 'false', 'yes', 1, 0)), (flag, value) => {
        const r = parseManifest(textWith({ [flag]: value }), ctx);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.map((e) => e.path)).toContain(flag);
      }),
    );
  });

  it('accepts true and false, and a manifest without the flag has none', () => {
    for (const flag of FLAGS) {
      for (const v of [true, false]) {
        const r = parseManifest(textWith({ [flag]: v }), ctx);
        expect(r.ok, `${flag} ${String(v)}`).toBe(true);
        if (r.ok) expect((r.manifest as unknown as Record<string, unknown>)[flag]).toBe(v);
      }
      const none = parseManifest(printManifest(base()), ctx);
      expect(none.ok && flag in none.manifest).toBe(false);
    }
  });

  it('prints the flags and parse then print then parse gives an equal manifest', () => {
    fc.assert(
      fc.property(fc.option(fc.boolean(), { nil: undefined }), (practiceTest) => {
        const m: LessonManifest = { ...base(), ...(practiceTest !== undefined ? { practiceTest } : {}) };
        const text = printManifest(m);
        expect(text.includes('practiceTest')).toBe(practiceTest !== undefined);
        const first = parseManifest(text, ctx);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.manifest).toEqual(m);
        const second = parseManifest(printManifest(first.manifest), ctx);
        expect(second.ok && second.manifest).toEqual(first.manifest);
      }),
    );
  });

  it('prints every flag after `coach` and before `supportLevels`, in a fixed place', () => {
    const text = printManifest({ ...base(), coach: 'ghost', practiceTest: true });
    expect(text.indexOf('"coach"')).toBeLessThan(text.indexOf('"practiceTest"'));
    expect(text.indexOf('"practiceTest"')).toBeLessThan(text.indexOf('"supportLevels"'));
  });

  it.todo('rejects a non-boolean `featured` and prints it (task 14.1 adds `featured` to FLAGS)');
});
