// The rib-xylophone lesson run through the Skeleton's real lesson engine (P111, engine part), and the limits that the example's own tests copy from the Skeleton.
// This file sits in tests/ because the engine and the constants are not in the public API, which the example's own files may use.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { guidedPositions, hintLevel } from '../examples/rib-xylophone/checker';
import { DEMO_SPEED_MAX, DEMO_SPEED_MIN, MAX_AUDIENCE_CHARS, MAX_DEMO_STEPS, MAX_INFO_CHARS } from '../skeleton/constants';
import { initialLessonState, reduceLesson } from '../skeleton/lesson/engine';
import { parseManifest } from '../skeleton/manifest/parse';
import type { CheckResult } from '../skeleton/types/judging';
import { MAX_TUNE_NOTES } from '../examples/rib-xylophone/constants';

const text = readFileSync(join(import.meta.dirname, '..', 'examples/rib-xylophone/lesson.json'), 'utf8');
const parsed = parseManifest(text);
if (!parsed.ok) throw new Error('rib-xylophone lesson.json does not parse');
const manifest = parsed.manifest;

describe('limits copied by the example tests', () => {
  it('match the Skeleton constants', () => {
    expect([MAX_INFO_CHARS, MAX_AUDIENCE_CHARS, DEMO_SPEED_MIN, DEMO_SPEED_MAX]).toEqual([600, 80, 0.25, 2]);
    expect(MAX_TUNE_NOTES).toBeLessThanOrEqual(MAX_DEMO_STEPS);
  });
});

describe('P111 (engine part): a streak of correct tunes only reduces the help', () => {
  const correct: CheckResult = { status: 'correct' };

  it('through the real lesson engine, the guided positions for the item on show never increase from one tune to the next of the same kind', () => {
    let state = initialLessonState(manifest);
    const seen: { longer: boolean; level: number; guided: number; length: number }[] = [];
    for (let guard = 0; guard < 100 && !state.complete && state.currentItem !== null; guard++) {
      const item = manifest.items.find((i) => i.id === state.currentItem)!;
      const level = hintLevel(manifest.supportLevels[state.supportLevel] as string, item);
      const length = (item.target?.['notes'] as number[]).length;
      seen.push({ longer: item.target?.['longer'] === true, level, guided: guidedPositions(level, length).length, length });
      state = reduceLesson(state, { type: 'result', item: item.id, result: correct }, manifest).state;
    }
    expect(state.complete).toBe(true);
    // The support level index only goes up with a streak, so the help level of the short tunes never goes down...
    const shortLevels = seen.filter((s) => !s.longer).map((s) => s.level);
    for (let i = 1; i < shortLevels.length; i++) expect(shortLevels[i]).toBeGreaterThanOrEqual(shortLevels[i - 1] as number);
    // ...and a longer tune is always level 4 with no light.
    for (const s of seen.filter((x) => x.longer)) expect([s.level, s.guided]).toEqual([4, 0]);
  });

  it('for any run of correct results the support level index never goes down, so the help level of one tune never goes up', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 12 }), (runs) => {
      let state = initialLessonState(manifest);
      let last = state.supportLevel;
      for (let i = 0; i < runs && !state.complete && state.currentItem !== null; i++) {
        state = reduceLesson(state, { type: 'result', item: state.currentItem, result: correct }, manifest).state;
        expect(state.supportLevel).toBeGreaterThanOrEqual(last);
        last = state.supportLevel;
      }
    }));
  });
});
