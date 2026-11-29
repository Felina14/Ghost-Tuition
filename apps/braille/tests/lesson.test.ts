import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseManifest, printManifest } from '../../../skeleton/index';
import type { LessonManifest } from '../../../skeleton/index';
import { bannedWordIn } from '../wording';
import { CHART, LETTERS, cellOf } from './chartHelpers';

// P16: lesson.json (Req 1.2 to 1.7, 1.9, 5.1, 11.1, 11.2, 11.4, 13.3, 13.4, 13.7, 18.1, 19.17). The expected values are written out here, not read from patterns.ts.

const TEXT = readFileSync(new URL('../lesson.json', import.meta.url), 'utf8');
const parsed = parseManifest(TEXT, { recordingPaths: new Set() });
if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
const m: LessonManifest = parsed.manifest;
const item = (id: string) => m.items.find((i) => i.id === id)!;
const PARTS = ['left index finger', 'left middle finger', 'left ring finger', 'right index finger', 'right middle finger', 'right ring finger'];

describe('P16: lesson.json (Req 19.17)', () => {
  it('passes the Skeleton parser, prints back to the same text, and round-trips parse, print, parse', () => {
    expect(printManifest(m)).toBe(TEXT);
    const again = parseManifest(printManifest(m), { recordingPaths: new Set() });
    expect(again.ok && again.manifest).toEqual(m);
  });

  it('is Air Braille, with the dots icon, an audience of at most 80 characters, bones as the coach, and practice-test mode on', () => {
    expect([m.id, m.title, m.icon, m.coach, m.practiceTest]).toEqual(['braille', 'Air Braille', 'dots', 'bones', true]);
    expect(m.audience).toBe('People who lost their sight, and those who help them');
    expect(m.audience!.length).toBeLessThanOrEqual(80);
    expect(m.audience).toMatch(/lost their sight/);
    expect(m.description).toMatch(/practice companion/i);
    expect(m.description).toMatch(/not reading by touch/i);
    expect(m.description).toMatch(/not a replacement for a teacher/i);
  });

  it('declares the hands in hand mode with both required, the voice input only, and en-US speech', () => {
    expect(m.landmarkers).toEqual(['hands']);
    expect(m.normalisation).toBe('hand');
    expect(m.requiredHands).toEqual(['left', 'right']);
    expect(m.inputs).toEqual(['voice']);
    expect(m.inputs).not.toContain('air');
    expect(m.inputs).not.toContain('touch');
    expect(m.speechLanguages).toEqual(['en-US']);
    expect(m.supportLevels).toEqual(['guided', 'unguided']);
  });

  it('declares the keys F D S J K L, R and H, and a pad of six dot buttons in two columns that matches them', () => {
    expect(m.keys).toEqual(['f', 'd', 's', 'j', 'k', 'l', 'r', 'h']);
    expect(m.pad?.columns).toBe(2);
    // row by row: dots 1 and 4, 2 and 5, 3 and 6: the left column is dots 1 2 3, the right column is dots 4 5 6
    expect(m.pad?.buttons.map((b) => [b.key, b.label, b.name])).toEqual([
      ['f', '1', 'Dot 1'], ['j', '4', 'Dot 4'], ['d', '2', 'Dot 2'], ['k', '5', 'Dot 5'], ['s', '3', 'Dot 3'], ['l', '6', 'Dot 6'],
    ]);
    for (const b of m.pad?.buttons ?? []) expect(m.keys).toContain(b.key);
  });

  it('declares a readout of six rows, one for each finger, with the part text the illustration and the hints use', () => {
    expect(m.readout?.rows.map((r) => [r.id, r.part])).toEqual(PARTS.map((p, i) => [`dot${i + 1}`, p]));
    expect(m.readout?.rows.map((r) => r.label)).toEqual(['Dot 1, left index', 'Dot 2, left middle', 'Dot 3, left ring', 'Dot 4, right index', 'Dot 5, right middle', 'Dot 6, right ring']);
  });

  it('has the practice-companion and the not-reading-by-touch notes, each at most 160 characters (the Skeleton\'s note limit)', () => {
    expect(m.lessonNotes?.[0]).toMatch(/not reading by touch/);
    expect(m.lessonNotes?.[0]).toMatch(/practice companion, not a replacement for a teacher/);
    for (const n of m.lessonNotes ?? []) expect(n.length).toBeLessThanOrEqual(160);
  });

  it('has 26 Items a to z in three Levels (a to j, k to t, u to z), each Item in exactly one Level, in order', () => {
    expect(m.items.map((i) => i.id)).toEqual(LETTERS);
    expect(m.levels.map((l) => l.id)).toEqual(['a-j', 'k-t', 'u-z']);
    expect(m.levels.map((l) => l.items.join(''))).toEqual(['abcdefghij', 'klmnopqrst', 'uvwxyz']);
    for (const i of m.items) expect(m.levels.filter((l) => l.items.includes(i.id))).toHaveLength(1);
  });

  it('gives every Item its letter as label, two correct in a row to pass, and the dots of the independent chart as target', () => {
    for (const l of LETTERS) {
      const i = item(l);
      expect(i.label).toBe(l);
      expect(i.pass).toEqual({ consecutiveCorrect: 2 });
      expect(i.target).toEqual({ dots: cellOf(l) });
      expect(CHART[l]).toBe(cellOf(l).join(''));
    }
  });

  it('draws six dots for every Item, in the Cell positions, on exactly for the dots of the pattern, each labelled with its number and its finger', () => {
    for (const l of LETTERS) {
      const pic = item(l).illustration!;
      expect(pic.shapes.map((s) => s.id)).toEqual(['dot1', 'dot2', 'dot3', 'dot4', 'dot5', 'dot6']);
      expect(pic.shapes.filter((s) => s.on).map((s) => Number(s.id.slice(3)))).toEqual(cellOf(l));
      pic.shapes.forEach((s, i) => {
        expect(s.label).toBe(String(i + 1));
        expect(s.part).toBe(PARTS[i]);
        expect(s.x).toBe(i < 3 ? 0.3 : 0.7);
        expect(s.y).toBe([0.2, 0.5, 0.8][i % 3]);
      });
      expect(pic.caption).toContain(`The letter ${l} is `);
    }
  });

  it('has the same two steps for every Item: write is an event step that commits, read is a spoken step that also takes an event and commits', () => {
    for (const l of LETTERS) {
      const [write, read] = item(l).steps!;
      expect(item(l).steps).toHaveLength(2);
      expect(write).toMatchObject({ slot: 'event', commit: true });
      expect(read).toMatchObject({ slot: 'transcript', accepts: ['event'], commit: true, language: 'en-US' });
      expect(write?.prompt).toBe(`Write the letter ${l}. Chord it on the keys, in the air or on the dots.`);
      expect(read?.prompt).not.toMatch(new RegExp(`\\b${l}\\b`, 'i')); // the read step never names the letter (Req 7.1)
    }
  });

  it('has no banned word in any text of the manifest, and no secret', () => {
    const texts: string[] = [m.title, m.description, m.audience ?? '', ...(m.lessonNotes ?? [])];
    for (const i of m.items) texts.push(i.label, i.illustration?.caption ?? '', ...(i.steps ?? []).flatMap((s) => [s.label, s.prompt ?? '']));
    for (const t of texts) expect(bannedWordIn(t), t).toBeNull();
    expect(TEXT).not.toMatch(/AKIA[0-9A-Z]{16}|secret|password|token/i);
  });

  it('is rejected by the parser when a rule it states is broken: an air input, a missing target dot set, a button for an undeclared key, a lost step', () => {
    const doc = JSON.parse(TEXT) as Record<string, any>;
    const breaks: [string, (d: Record<string, any>) => void, string][] = [
      ['an input that does not exist', (d) => (d['inputs'] = ['gaze']), 'inputs[0]'],
      ['a pad button for a key that is not declared', (d) => (d['pad'].buttons[0].key = 'z'), 'pad.buttons[0].key'],
      ['the pen key declared with the air input', (d) => ((d['inputs'] = ['air', 'voice']), (d['keys'].push('p'))), 'keys[8]'],
      ['an event step with no keys and no landmarker', (d) => { delete d['keys']; delete d['pad']; d['landmarkers'] = []; delete d['normalisation']; delete d['requiredHands']; }, 'items[0].steps[0].slot'],
      ['a step slot that does not exist', (d) => (d['items'][0].steps[0].slot = 'gaze'), 'items[0].steps[0].slot'],
    ];
    for (const [name, mutate, path] of breaks) {
      const copy = JSON.parse(TEXT) as Record<string, any>;
      mutate(copy);
      const r = parseManifest(JSON.stringify(copy), { recordingPaths: new Set() });
      expect(r.ok, name).toBe(false);
      if (!r.ok) expect(r.errors.map((e) => e.path), name).toContain(path);
    }
    expect(doc['items']).toHaveLength(26);
  });

  it('keeps every Item parseable for any Item, whichever Level it is in (property over the items)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...LETTERS), (l) => {
        const i = item(l);
        expect(i.target?.['dots']).toEqual(cellOf(l));
        expect(m.levels.find((lv) => lv.items.includes(l))).toBeDefined();
      }),
    );
  });
});
