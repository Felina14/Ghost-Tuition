import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../skeleton/manifest/parse';
import type { Item, LessonManifest, PassCriteria } from '../skeleton/types/lesson';

// lean-skeleton P65 (Req 1.7, 2.1 to 2.5, 2.8) and P66 (Req 1.1, 4.1): the dead manifest fields are gone. Both real manifests still parse; a manifest built only from kept fields
// parses to exactly the value it was built from (an independent reference: the generator writes the expected object, not the parser); and every removed field
// is now treated exactly like any other unknown field.

const appsDir = join(import.meta.dirname, '../apps');
const read = (app: string): string => readFileSync(join(appsDir, app, 'lesson.json'), 'utf8');

/** Fields removed by lean-skeleton tasks 2 to 4, at the root and on an item. Each must now be an "Unknown field" error at its own path. */
const REMOVED_ROOT = [
  'pad', 'readout', 'stepNoun', 'requiresCitation', // task 2
  'landmarkers', 'normalisation', 'requiredHands', 'penHand', 'zones', 'airOptIn', 'cameraFreePath', // task 3: hand tracking and Author Mode
  'speechLanguages', // task 4: voice
] as const;
const REMOVED_ITEM = ['steps', 'citation', 'recording', 'recordings', 'requiredHands'] as const;

const word = fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/);
const text = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s.trim().length > 0 && s === s.trim());
const pass: fc.Arbitrary<PassCriteria> = fc.oneof(
  fc.integer({ min: 1, max: 9 }).map((n) => ({ consecutiveCorrect: n })),
  fc.tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: 1, max: 9 })).map(([a, b]) => ({ correctOf: { correct: Math.min(a, b), attempts: Math.max(a, b) } })),
);

/** A touch-only manifest from the kept fields: no landmarker, items with `demo` text, optional keys, key hints, prompts and an illustration. */
const keptManifest: fc.Arbitrary<LessonManifest> = fc
  .record({
    id: word,
    title: text,
    description: text,
    order: fc.integer({ min: 0, max: 20 }),
    ids: fc.uniqueArray(word, { minLength: 1, maxLength: 4 }),
    supportLevels: fc.uniqueArray(word, { minLength: 1, maxLength: 3 }),
    keys: fc.option(fc.uniqueArray(fc.constantFrom(...'abcdefghijklmnoqrsuvwxyz'.split('')), { minLength: 1, maxLength: 6 }), { nil: undefined }),
    keyHints: fc.option(fc.array(text, { minLength: 1, maxLength: 3 }), { nil: undefined }),
    rows: fc.array(fc.record({ label: text, pass, prompt: fc.option(text, { nil: undefined }), demo: fc.array(text, { minLength: 1, maxLength: 3 }), dotOn: fc.option(fc.boolean(), { nil: undefined }) }), { minLength: 4, maxLength: 4 }),
  })
  .map((b): LessonManifest => {
    const items: Item[] = b.ids.map((id, i) => {
      const r = b.rows[i] as (typeof b.rows)[number];
      return {
        id,
        label: r.label,
        ...(r.prompt !== undefined ? { prompt: r.prompt } : {}),
        pass: r.pass,
        demo: r.demo,
        ...(r.dotOn !== undefined ? { illustration: { caption: r.label, shapes: [{ id: 'd1', kind: 'dot' as const, x: 0.5, y: 0.5, label: '1', part: 'dot 1', on: r.dotOn }] } } : {}),
      };
    });
    return {
      id: b.id,
      title: b.title,
      description: b.description,
      order: b.order,
      inputs: ['touch'],
      ...(b.keys ? { keys: b.keys } : {}),
      ...(b.keyHints ? { keyHints: b.keyHints } : {}),
      supportLevels: b.supportLevels,
      items,
      levels: [{ id: 'L1', items: b.ids }],
    };
  });

describe('lean-skeleton P65: the manifest without the dead fields', () => {
  it('parses both real manifests', () => {
    for (const app of ['abacus', 'run']) {
      const r = parseManifest(read(app));
      expect(r.ok, `${app}: ${r.ok ? '' : JSON.stringify(r.errors)}`).toBe(true);
    }
  });

  it('neither real manifest uses a removed field', () => {
    for (const app of ['abacus', 'run']) {
      const doc = JSON.parse(read(app)) as Record<string, unknown> & { items: Record<string, unknown>[] };
      for (const k of REMOVED_ROOT) expect(k in doc, `${app}.${k}`).toBe(false);
      for (const item of doc.items) for (const k of REMOVED_ITEM) expect(k in item, `${app} item ${String(item['id'])}.${k}`).toBe(false);
    }
  });

  // P66 (lean-skeleton Req 1.1, 4.1): no camera or voice input is declared any more, and `air` and `voice` are unknown inputs.
  it('P66: neither real manifest declares the air or voice input or speechLanguages, and a manifest that does is refused at that input', () => {
    for (const app of ['abacus', 'run']) {
      const doc = JSON.parse(read(app)) as Record<string, unknown>;
      const inputs = Array.isArray(doc['inputs']) ? (doc['inputs'] as unknown[]) : [];
      expect(inputs, app).not.toContain('air');
      expect(inputs, app).not.toContain('voice');
      expect('speechLanguages' in doc, app).toBe(false);
    }
    fc.assert(
      fc.property(keptManifest, fc.nat(), fc.constantFrom('air', 'voice'), (m, at, removed) => {
        const inputs: string[] = [...(m.inputs ?? [])];
        inputs.splice(at % (inputs.length + 1), 0, removed);
        const r = parseManifest(JSON.stringify({ ...m, inputs }));
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.errors.map((e) => e.path)).toContain(`inputs[${inputs.indexOf(removed)}]`);
      }),
    );
  });

  it('a manifest built from the kept fields parses to exactly the value it was built from', () => {
    fc.assert(
      fc.property(keptManifest, (m) => {
        const r = parseManifest(JSON.stringify(m));
        expect(r.ok, r.ok ? '' : JSON.stringify(r.errors)).toBe(true);
        if (r.ok) expect(r.manifest).toEqual(m);
      }),
    );
  });

  it('a removed field is an "Unknown field" error at its own path, exactly like a made-up field', () => {
    const where = fc.oneof(
      fc.constantFrom(...REMOVED_ROOT).map((k) => ({ k, onItem: false })),
      fc.constantFrom(...REMOVED_ITEM).map((k) => ({ k, onItem: true })),
    );
    fc.assert(
      fc.property(keptManifest, where, fc.jsonValue({ maxDepth: 2 }), (m, { k, onItem }, value) => {
        const removed = JSON.parse(JSON.stringify(m)) as Record<string, unknown> & { items: Record<string, unknown>[] };
        const madeUp = JSON.parse(JSON.stringify(m)) as Record<string, unknown> & { items: Record<string, unknown>[] };
        if (onItem) {
          (removed.items[0] as Record<string, unknown>)[k] = value;
          (madeUp.items[0] as Record<string, unknown>)['zzMadeUp'] = value;
        } else {
          removed[k] = value;
          madeUp['zzMadeUp'] = value;
        }
        const a = parseManifest(JSON.stringify(removed));
        const b = parseManifest(JSON.stringify(madeUp));
        expect(a.ok).toBe(false);
        expect(b.ok).toBe(false);
        if (a.ok || b.ok) return;
        const path = onItem ? `items[0].${k}` : k;
        const madePath = onItem ? 'items[0].zzMadeUp' : 'zzMadeUp';
        expect(a.errors.map((e) => (e.path === path ? madePath : e.path))).toEqual(b.errors.map((e) => e.path));
        expect(a.errors.find((e) => e.path === path)?.message).toBe(`Unknown field "${k}"`);
      }),
    );
  });
});
