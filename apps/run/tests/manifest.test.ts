import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../../skeleton/index';
import { RUN_GOAL_ROWS } from '../game/constants';
import { LEVEL_SETTINGS, RUN_LEVELS } from '../game/levels';

const root = join(process.cwd(), 'apps');
const raw = (id: string): string => readFileSync(join(root, id, 'lesson.json'), 'utf8');
const json = (id: string): Record<string, unknown> => JSON.parse(raw(id)) as Record<string, unknown>;

describe('Photo Run manifest (task 7.1, Req 5.1, 5.3, 5.9)', () => {
  const parsed = parseManifest(raw("run"), { recordingPaths: new Set() });

  it('parses with the skeleton parser, with no errors', () => {
    expect(parsed.ok, JSON.stringify(parsed.ok ? [] : parsed.errors)).toBe(true);
  });

  it('is the second app on the hub: order 2, not hidden, no landmarkers, touch input, no recordings', () => {
    const m = json('run');
    expect(m['id']).toBe('run');
    expect(m['title']).toBe('Photo Run');
    expect(m['order']).toBe(2);
    expect(m['hidden']).toBeUndefined();
    expect(m['landmarkers']).toEqual([]);
    expect(m['inputs']).toEqual(['touch']);
    expect(m['normalisation']).toBeUndefined();
    for (const item of m['items'] as Record<string, unknown>[]) {
      expect(item['recording']).toBeUndefined();
      expect(item['recordings']).toBeUndefined();
    }
  });

  it('has four support levels L1 to L4 starting at L1, with a guide mode each that matches the level settings', () => {
    const m = json('run');
    expect(m['supportLevels']).toEqual(['L1', 'L2', 'L3', 'L4']);
    expect(m['initialSupport']).toBe('L1');
    expect(m['guideModes']).toEqual({ L1: 'full', L2: 'dotted', L3: 'none', L4: 'none' });
    // full = the glowing arrow, dotted = the faint arrow, none = no arrow.
    const asMode = { glowing: 'full', faint: 'dotted', none: 'none' } as const;
    for (const level of RUN_LEVELS) expect((m['guideModes'] as Record<string, string>)[level]).toBe(asMode[LEVEL_SETTINGS[level].guide]);
  });

  it('has four runs of RUN_GOAL_ROWS rows each, each with its own seed, in one level', () => {
    const m = json('run');
    const items = m['items'] as { id: string; target: { seed: number; rows: number }; pass: { consecutiveCorrect: number } }[];
    expect(items).toHaveLength(4);
    expect(new Set(items.map((i) => i.target.seed)).size).toBe(4);
    for (const i of items) {
      expect(i.target.rows).toBe(RUN_GOAL_ROWS);
      expect(i.pass.consecutiveCorrect).toBe(1);
    }
    expect((m['levels'] as { items: string[] }[])[0]?.items).toEqual(items.map((i) => i.id));
  });

  it('keeps the practice-companion statement and key hints as visible text', () => {
    const m = json('run');
    expect(JSON.stringify(m['lessonNotes'])).toMatch(/practice companion/i);
    expect((m['keyHints'] as string[]).join(' ')).toMatch(/left/i);
    expect((m['keyHints'] as string[]).join(' ')).toMatch(/right/i);
  });

  it('declares no `keys`: arrow keys are not single characters, so the lesson delivers every key and the Interpreter picks the lane keys', () => {
    expect(json('run')['keys']).toBeUndefined();
  });
});

describe('the hidden apps (Req 5.9)', () => {
  it('keeps Bones Sign, Ghost Writer and Air Braille off the hub, and Phantom Abacus and Photo Run on it', () => {
    for (const id of ['sign', 'ghostwriter', 'braille']) expect(json(id)['hidden'], id).toBe(true);
    for (const id of ['abacus', 'run']) expect(json(id)['hidden'], id).toBeUndefined();
  });

  it('puts Photo Run after Phantom Abacus', () => {
    expect(json('abacus')['order'] as number).toBeLessThan(json('run')['order'] as number);
  });
});
