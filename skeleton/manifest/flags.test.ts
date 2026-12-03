import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';

// A30: the manifest flag `featured` (Req 22.1 of the featured-app spec). `practiceTest` is not a manifest field any more: the practice-test switch is the App's own.

const FLAGS = ['featured'] as const;

const base = (): LessonManifest => ({
  id: 'fixture', title: 'Fixture', description: 'd', order: 1, supportLevels: ['s'], inputs: ['touch'],
  items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }],
});
const textWith = (extra: Record<string, unknown>): string => JSON.stringify({ ...JSON.parse(JSON.stringify(base())), ...extra });

describe('A30: manifest flags', () => {
  it('rejects a flag that is not a boolean, naming its path', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FLAGS), fc.oneof(fc.string(), fc.integer(), fc.constant(null), fc.constant([]), fc.constant({}), fc.constantFrom('true', 'false', 'yes', 1, 0)), (flag, value) => {
        const r = parseManifest(textWith({ [flag]: value }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.map((e) => e.path)).toContain(flag);
      }),
    );
  });

  it('accepts true and false, and a manifest without the flag has none', () => {
    for (const flag of FLAGS) {
      for (const v of [true, false]) {
        const r = parseManifest(textWith({ [flag]: v }));
        expect(r.ok, `${flag} ${String(v)}`).toBe(true);
        if (r.ok) expect((r.manifest as unknown as Record<string, unknown>)[flag]).toBe(v);
      }
      const none = parseManifest(JSON.stringify(base()));
      expect(none.ok && flag in none.manifest).toBe(false);
    }
  });

  it('prints the flags and parse then print then parse gives an equal manifest', () => {
    fc.assert(
      fc.property(fc.option(fc.boolean(), { nil: undefined }), (featured) => {
        const m: LessonManifest = { ...base(), ...(featured !== undefined ? { featured } : {}) };
        const text = JSON.stringify(m);
        expect(text.includes('"featured"')).toBe(featured !== undefined);
        const first = parseManifest(text);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.manifest).toEqual(m);
        const second = parseManifest(JSON.stringify(first.manifest));
        expect(second.ok && second.manifest).toEqual(first.manifest);
      }),
    );
  });

  it('rejects `practiceTest` as an unknown field: the Skeleton has no practice-test flag', () => {
    const r = parseManifest(textWith({ practiceTest: true }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.path)).toContain('practiceTest');
  });
});
