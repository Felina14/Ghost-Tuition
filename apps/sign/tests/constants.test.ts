import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../../../scripts/check-boundaries.mjs';
import * as c from '../constants';

const root = new URL('..', import.meta.url).pathname;
const read = (p: string): string => readFileSync(join(root, p), 'utf8');

/** Lines of `export const` that have no `/**` comment directly above them. */
export function undocumentedConstants(text: string): string[] {
  const lines = text.split('\n');
  return lines.flatMap((line, i) => (line.startsWith('export const ') && !(lines[i - 1] ?? '').startsWith('/**') ? [line] : []));
}

/** Decimal number literals (0.3, 12.5) in code, comments removed. A threshold belongs in constants.ts with a name; integers such as 0, 1 and 2 are not flagged. */
export function decimalLiterals(text: string): string[] {
  return [...stripComments(text).matchAll(/(?<![\w.])\d+\.\d+(?![\w.])/g)].map((m) => m[0]);
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === 'tests' || n === 'recordings' ? [] : walk(p)) : /\.ts$/.test(n) ? [relative(root, p)] : [];
  });
}

describe('P25: constants are explained and thresholds are named', () => {
  it('gives every exported constant a rationale comment directly above it', () => {
    expect(undocumentedConstants(read('constants.ts'))).toEqual([]);
  });

  it('has the design values', () => {
    expect([c.MIN_TAKES, c.MAX_TAKES]).toEqual([3, 5]);
    expect([c.FOREHEAD_ABOVE_NOSE, c.CHIN_BELOW_MOUTH, c.CHEST_BELOW_SHOULDERS, c.LOCATION_ZONE_TOLERANCE, c.LOCATION_MIN_FRACTION]).toEqual([0.2, 0.12, 0.45, 0.2, 0.3]);
    expect([c.HAND_PLAY_ABOVE_HIPS, c.HAND_PLAY_MIN_FRACTION, c.HANDSHAPE_TOLERANCE, c.FACE_TOLERANCE, c.FACE_MARGIN]).toEqual([0.2, 0.3, 0.3, 0.04, 0.02]);
    expect([c.CONFUSION_MAX_DISTANCE, c.SLOW_MOTION_SPEED, c.MAX_ANSWER_WORDS, c.MAX_RECAP_ITEMS]).toEqual([0.2, 0.5, 6, 6]);
    expect(c.CONFUSION_CLOSE_DISTANCE).toBeCloseTo(0.3, 12);
    expect([c.POSE_NOSE, c.POSE_MOUTH_LEFT, c.POSE_MOUTH_RIGHT, c.POSE_LEFT_HIP, c.POSE_RIGHT_HIP]).toEqual([0, 9, 10, 23, 24]);
    expect([...c.HAND_TIPS]).toEqual([4, 8, 12, 16, 20]);
  });

  it('has a close band above the confusable distance', () => {
    expect(c.CONFUSION_CLOSE_DISTANCE).toBeGreaterThan(c.CONFUSION_MAX_DISTANCE);
  });

  it('marks every judging threshold as untuned in its comment', () => {
    const lines = read('constants.ts').split('\n');
    for (const name of ['FOREHEAD_ABOVE_NOSE', 'CHIN_BELOW_MOUTH', 'CHEST_BELOW_SHOULDERS', 'LOCATION_ZONE_TOLERANCE', 'LOCATION_MIN_FRACTION', 'HAND_PLAY_ABOVE_HIPS', 'HAND_PLAY_MIN_FRACTION', 'HANDSHAPE_TOLERANCE', 'FACE_TOLERANCE', 'FACE_MARGIN', 'CONFUSION_MAX_DISTANCE', 'CONFUSION_CLOSE_DISTANCE']) {
      const i = lines.findIndex((l) => l.startsWith(`export const ${name} `));
      expect(i, name).toBeGreaterThan(0);
      expect(lines[i - 1], name).toContain('UNTUNED');
    }
  });

  it('has no decimal threshold literal in any file but constants.ts', () => {
    const files = walk(root).filter((f) => f !== 'constants.ts');
    expect(files).toContain('target.ts');
    for (const f of files) expect(decimalLiterals(read(f)), f).toEqual([]);
  });

  it('the scans fire on synthetic bad files', () => {
    expect(undocumentedConstants('/** ok */\nexport const A = 1;\nexport const B = 2;')).toEqual(['export const B = 2;']);
    expect(undocumentedConstants('// not a doc comment\nexport const C = 3;')).toEqual(['export const C = 3;']);
    expect(decimalLiterals('const near = x < 0.3;\nconst y = a * 12.5;')).toEqual(['0.3', '12.5']);
    expect(decimalLiterals('// 0.3 in a comment\n/* 4.5 */ const z = 1;')).toEqual([]);
    expect(decimalLiterals('const v = a.b.c; const w = 1;')).toEqual([]);
  });
});
