// The lesson file of rib-xylophone: P113. Read with the Skeleton's own parser (the public API).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../../skeleton/index';
import { BAR_COUNT, FIRST_LEVEL_SUPPORT, HINT_LEVEL_COUNT, MAX_TUNE_NOTES, MIN_TUNE_NOTES, TUNE_COUNT } from '../constants';

const text = readFileSync(join(import.meta.dirname, '..', 'lesson.json'), 'utf8');
const raw = JSON.parse(text) as Record<string, unknown> & { items: { id: string; target: { kind: string; notes: number[]; longer?: boolean } }[]; levels: { id: string; items: string[] }[] };
// The Skeleton's limits, copied here because they are not in the public API. tests/ribXylophoneLesson.test.ts checks them against the Skeleton's constants.
const MAX_INFO_CHARS = 600;
const MAX_AUDIENCE_CHARS = 80;
const SPEED_MIN = 0.25;
const SPEED_MAX = 2;

const strictlyMonotone = (n: number[]): boolean => n.length > 1 && (n.every((v, i) => i === 0 || v > (n[i - 1] as number)) || n.every((v, i) => i === 0 || v < (n[i - 1] as number)));

describe('P113: the lesson file', () => {
  it('parses with the Skeleton parser', () => {
    const r = parseManifest(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.manifest.id).toBe('rib-xylophone');
      expect(r.manifest.initialSupport).toBe('all-lit');
    }
  });

  it('has five tunes of 4 to 8 bars in 1 to 8, all different, none a straight run up or down the scale, none another one reversed', () => {
    expect(raw.items).toHaveLength(TUNE_COUNT);
    const notes = raw.items.map((i) => i.target.notes);
    for (const item of raw.items) {
      expect(item.target.kind).toBe('tune');
      expect(item.target.notes.length).toBeGreaterThanOrEqual(MIN_TUNE_NOTES);
      expect(item.target.notes.length).toBeLessThanOrEqual(MAX_TUNE_NOTES);
      for (const n of item.target.notes) expect(Number.isInteger(n) && n >= 1 && n <= BAR_COUNT).toBe(true);
      expect(strictlyMonotone(item.target.notes), item.id).toBe(false);
    }
    const keys = new Set(notes.map((n) => n.join(',')));
    expect(keys.size).toBe(TUNE_COUNT);
    for (const n of notes) expect(keys.has([...n].reverse().join(',')) && n.join(',') !== [...n].reverse().join(',')).toBe(false);
    expect(new Set(raw.items.map((i) => i.id)).size).toBe(TUNE_COUNT);
  });

  it('puts each item in exactly one level, and marks as longer exactly the tunes of 7 and 8 bars, which are exactly the items of longer-tunes', () => {
    const all = raw.levels.flatMap((l) => l.items);
    expect([...all].sort()).toEqual(raw.items.map((i) => i.id).sort());
    expect(new Set(all).size).toBe(all.length);
    expect(raw.levels.map((l) => l.id)).toEqual(['short-tunes', 'longer-tunes']);
    const longerIds = raw.levels.find((l) => l.id === 'longer-tunes')?.items ?? [];
    const marked = raw.items.filter((i) => i.target.longer === true).map((i) => i.id);
    const byLength = raw.items.filter((i) => i.target.notes.length >= 7).map((i) => i.id);
    expect([...marked].sort()).toEqual([...longerIds].sort());
    expect([...marked].sort()).toEqual([...byLength].sort());
    for (const i of raw.items) if (i.target.longer !== undefined) expect(i.target.longer).toBe(true);
  });

  it('has the three support levels, with demonstration speeds that rise as help falls, inside the Skeleton range', () => {
    expect(raw['supportLevels']).toEqual([...FIRST_LEVEL_SUPPORT]);
    expect(HINT_LEVEL_COUNT).toBe(FIRST_LEVEL_SUPPORT.length + 1);
    const speeds = raw['demoSpeeds'] as Record<string, number>;
    expect(Object.keys(speeds).sort()).toEqual([...FIRST_LEVEL_SUPPORT].sort());
    const ordered = FIRST_LEVEL_SUPPORT.map((n) => speeds[n] as number);
    for (let i = 0; i < ordered.length; i++) {
      expect(ordered[i]).toBeGreaterThanOrEqual(SPEED_MIN);
      expect(ordered[i]).toBeLessThanOrEqual(SPEED_MAX);
      if (i > 0) expect(ordered[i]).toBeGreaterThan(ordered[i - 1] as number);
    }
  });

  it('keeps the audience short, has no keyHints, lessonNotes or demo text, and puts the keys and the practice-companion line in the info sheet only', () => {
    expect((raw['audience'] as string).length).toBeLessThanOrEqual(MAX_AUDIENCE_CHARS);
    expect(raw['keyHints']).toBeUndefined();
    expect(raw['lessonNotes']).toBeUndefined();
    for (const item of raw.items) expect((item as Record<string, unknown>)['demo']).toBeUndefined();
    const info = raw['infoSheet'] as string;
    expect(info.trim().length).toBeLessThanOrEqual(MAX_INFO_CHARS);
    expect(info).toContain('1 to 8');
    expect(info.toLowerCase()).toContain('practice companion');
    expect(info.toLowerCase()).toContain('original');
    expect(raw['inputs']).toEqual(['touch']);
    expect(raw['coach']).toBe('bones');
  });
});
