import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildHomeModel } from '../shell/home';
import { buildRegistry, knownRouteIds } from '../shell/registry';
import { parseRoute } from '../shell/router';
import { DOOR_ART_IDS, type DoorArt, type LessonManifest } from '../types/lesson';
import { parseManifest } from './parse';
import { printManifest } from './print';

const base = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 'demo', title: 'Demo', description: 'A demo', order: 1, landmarkers: [], inputs: ['touch'], supportLevels: ['full'],
  items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }], ...extra,
});
const parse = (doc: unknown) => parseManifest(JSON.stringify(doc), { recordingPaths: new Set() });

describe('doorArt in the manifest (screens-look 2.7)', () => {
  it('accepts exactly board and road, or nothing', () => {
    expect([...DOOR_ART_IDS]).toEqual(['board', 'road']);
    for (const art of DOOR_ART_IDS) {
      const r = parse(base({ doorArt: art }));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.manifest.doorArt).toBe(art);
    }
    const none = parse(base());
    expect(none.ok).toBe(true);
    if (none.ok) expect(none.manifest.doorArt).toBeUndefined();
  });

  it('rejects any other value with an error that names the field and the value', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.boolean(), fc.constant(null)), (v) => {
        fc.pre(v !== 'board' && v !== 'road');
        const r = parse(base({ doorArt: v }));
        expect(r.ok).toBe(false);
        if (!r.ok) {
          const e = r.errors.find((x) => x.path === 'doorArt');
          expect(e, JSON.stringify(v)).toBeDefined();
          expect(e?.message).toContain('doorArt');
          expect(e?.message).toContain(JSON.stringify(v));
        }
      }),
    );
  });

  it('round trips through the printer for every manifest, with or without the field', () => {
    fc.assert(
      fc.property(fc.option(fc.constantFrom<DoorArt>('board', 'road'), { nil: undefined }), (art) => {
        const first = parse(base(art ? { doorArt: art } : {}));
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        const again = parse(JSON.parse(printManifest(first.manifest)));
        expect(again.ok).toBe(true);
        if (again.ok) expect(again.manifest).toEqual(first.manifest);
      }),
    );
  });
});

describe('doors follow the manifests, doorArt included (screens-look P26, manifest part)', () => {
  const spec = fc.record({ order: fc.integer({ min: -5, max: 5 }), featured: fc.boolean(), hidden: fc.boolean(), art: fc.option(fc.constantFrom<DoorArt>('board', 'road'), { nil: undefined }) });

  it('lists exactly the non-hidden Apps, the featured one first, then by (order, id), with doorArt passed through', () => {
    fc.assert(
      fc.property(fc.array(spec, { minLength: 0, maxLength: 7 }), (list) => {
        const entries = list.map((s, i) => ({ id: `app${i}`, ...s }));
        const texts = Object.fromEntries(
          entries.map((e) => {
            const m: LessonManifest = {
              id: e.id, title: `T ${e.id}`, description: `D ${e.id}`, order: e.order, landmarkers: [], inputs: ['touch'], supportLevels: ['full'],
              ...(e.featured ? { featured: true } : {}), ...(e.hidden ? { hidden: true } : {}), ...(e.art ? { doorArt: e.art } : {}),
              items: [{ id: 'i1', label: 'One', pass: { consecutiveCorrect: 1 } }], levels: [{ id: 'L1', items: ['i1'] }],
            };
            return [`/apps/${e.id}/lesson.json`, printManifest(m)];
          }),
        );
        const reg = buildRegistry(texts, { recordingPaths: new Set() });
        expect(reg.failures).toEqual([]);
        // Independent reference.
        const byKey = [...entries].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
        const lead = byKey.find((e) => e.featured);
        const ordered = (lead ? [lead, ...byKey.filter((e) => e !== lead)] : byKey).filter((e) => !e.hidden);
        const doors = buildHomeModel(reg, () => false).apps;
        expect(doors.map((d) => d.id)).toEqual(ordered.map((e) => e.id));
        for (const d of doors) expect(d.doorArt).toBe(entries.find((e) => e.id === d.id)?.art);
        for (const e of entries.filter((x) => x.hidden)) {
          expect(doors.some((d) => d.id === e.id)).toBe(false);
          expect(parseRoute(`#/${e.id}`, knownRouteIds(reg))).toEqual({ kind: 'app', id: e.id });
        }
      }),
    );
  });
});
