import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { DOTS, FINGER_OF_DOT, KEY_OF_DOT, LETTER_IDS, LETTER_PATTERNS, SPOKEN_FORMS, dotOfKey, fromMask, isLetterId, partOf, patternOf, sortedDots, spelledBy, toMask, type Dot } from '../patterns';

// The independent reference: the 26 letters written out by hand as dot strings, the way a Braille chart prints them. Nothing here uses the masks of
// `patterns.ts`. The 64 cells are enumerated here as arrays of dots, and a cell that is not in this table is not a letter.
const CHART: Readonly<Record<string, string>> = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245',
  k: '13', l: '123', m: '134', n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345',
  u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356',
};
const LETTER_OF_CELL = new Map(Object.entries(CHART).map(([letter, cell]) => [cell, letter]));

/** All 64 subsets of the six dots as ascending dot lists, built by plain recursion. */
function allCells(): number[][] {
  const out: number[][] = [[]];
  for (let d = 1; d <= 6; d++) for (const s of [...out]) out.push([...s, d]);
  return out;
}
const CELLS = allCells();
const maskOfCell = (cell: readonly number[]): number => cell.reduce((acc, d) => acc + 2 ** (d - 1), 0); // plain arithmetic, no shifts

describe('P1: letter table against the independent 64-cell reference (Req 2.1, 2.2, 2.3, 2.5, 19.2)', () => {
  it('enumerates 64 cells, 26 letters and 38 non-empty cells that are not letters', () => {
    expect(CELLS).toHaveLength(64);
    expect(LETTER_OF_CELL.size).toBe(26);
    expect(CELLS.filter((c) => c.length > 0 && !LETTER_OF_CELL.has(c.join('')))).toHaveLength(37); // 63 non-empty cells minus 26 letters
  });

  it('spelledBy agrees with the reference for every one of the 64 cells', () => {
    for (const cell of CELLS) {
      const expected = LETTER_OF_CELL.get(cell.join('')) ?? null;
      expect(spelledBy(maskOfCell(cell)), `cell ${cell.join('') || 'empty'}`).toBe(expected);
    }
  });

  it('has the reference mask for every letter, and the 26 patterns are non-empty and pairwise different', () => {
    expect(Object.keys(LETTER_PATTERNS)).toEqual([...LETTER_IDS]);
    const seen = new Set<number>();
    for (const letter of LETTER_IDS) {
      const cell = (CHART[letter] ?? '').split('').map(Number);
      expect(LETTER_PATTERNS[letter], letter).toBe(maskOfCell(cell));
      expect(LETTER_PATTERNS[letter]).toBeGreaterThan(0);
      seen.add(LETTER_PATTERNS[letter]);
      expect(patternOf(letter)).toBe(LETTER_PATTERNS[letter]);
    }
    expect(seen.size).toBe(26);
  });

  it('is a letter for exactly the masks of the reference (property over all masks)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 63 }), (mask) => {
        const cell = DOTS.filter((d) => Math.floor(mask / 2 ** (d - 1)) % 2 === 1).join('');
        const expected = LETTER_OF_CELL.get(cell) ?? null;
        expect(spelledBy(mask)).toBe(expected);
        if (expected !== null) expect(patternOf(expected as (typeof LETTER_IDS)[number])).toBe(mask);
      }),
    );
  });

  it('gives no letter for the empty cell, for masks above six dots and for values that are not masks', () => {
    expect(spelledBy(0)).toBeNull();
    expect(spelledBy(64)).toBeNull();
    expect(spelledBy(-1)).toBeNull();
    expect(spelledBy(1.5)).toBeNull();
    expect(spelledBy(Number.NaN)).toBeNull();
  });

  it('matches lesson.json targets and illustrations when the manifest exists (task 11)', () => {
    const file = new URL('../lesson.json', import.meta.url);
    if (!existsSync(file)) return; // written in task 11; the check starts to bite then
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as { items: { id: string; target: { dots: number[] }; illustration: { shapes: { id: string; on: boolean }[] } }[] };
    for (const item of manifest.items) {
      const cell = (CHART[item.id] ?? '').split('').map(Number);
      expect(item.target.dots, item.id).toEqual(cell);
      const on = item.illustration.shapes.filter((s) => s.on).map((s) => Number(s.id.replace('dot', '')));
      expect(on, item.id).toEqual(cell);
    }
  });
});

describe('mask helpers', () => {
  it('toMask and fromMask round trip every valid dot list, ascending and without duplicates', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...DOTS)), (dots) => {
        const mask = toMask(dots);
        expect(mask).not.toBeNull();
        const expected = [...new Set(dots)].sort((a, b) => a - b);
        expect(fromMask(mask as number)).toEqual(expected);
        expect(sortedDots(dots)).toEqual(expected);
        expect(toMask(fromMask(mask as number))).toBe(mask);
      }),
    );
  });

  it('toMask gives null for any entry that is not a whole number from 1 to 6', () => {
    for (const bad of [0, 7, -1, 1.5, Number.NaN, '1', null, undefined]) expect(toMask([1, bad])).toBeNull();
    expect(toMask([])).toBe(0);
  });

  it('fromMask ignores bits above dot 6 and values that are not whole numbers', () => {
    expect(fromMask(64 + 1)).toEqual([1]);
    expect(fromMask(1.5)).toEqual([]);
    expect(fromMask(Number.NaN)).toEqual([]);
    expect(sortedDots([4, 'x', 1, 9, 4])).toEqual([1, 4]);
  });
});

describe('finger, key and part maps (Req 3.1, 4.1)', () => {
  it('maps dots 1 to 3 to the left hand and dots 4 to 6 to the right hand, index then middle then ring', () => {
    expect(DOTS.map((d) => `${FINGER_OF_DOT[d].hand} ${FINGER_OF_DOT[d].finger}`)).toEqual([
      'left index', 'left middle', 'left ring', 'right index', 'right middle', 'right ring',
    ]);
    expect(DOTS.map(partOf)).toEqual([
      'left index finger', 'left middle finger', 'left ring finger', 'right index finger', 'right middle finger', 'right ring finger',
    ]);
  });

  it('maps F D S J K L to dots 1 to 6 in either case and ignores every other key', () => {
    expect(DOTS.map((d) => KEY_OF_DOT[d]).join('')).toBe('fdsjkl');
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 3 }), (key) => {
        const expected = ['f', 'd', 's', 'j', 'k', 'l'].indexOf(key.toLowerCase());
        expect(dotOfKey(key)).toBe(expected >= 0 ? ((expected + 1) as Dot) : null);
      }),
    );
    expect(dotOfKey('F')).toBe(1);
    expect(dotOfKey('L')).toBe(6);
    expect(dotOfKey('r')).toBeNull();
  });

  it('recognises exactly the 26 letter ids', () => {
    for (const l of LETTER_IDS) expect(isLetterId(l)).toBe(true);
    for (const bad of ['', 'aa', 'A', '1', null, 3]) expect(isLetterId(bad)).toBe(false);
  });
});

describe('P26: spoken forms are unambiguous (Req 7.3)', () => {
  const entries = LETTER_IDS.flatMap((letter) => SPOKEN_FORMS[letter].map((form) => [letter, form] as const));

  it('lists every letter and gives each its own name as a form', () => {
    expect(Object.keys(SPOKEN_FORMS)).toEqual([...LETTER_IDS]);
    for (const letter of LETTER_IDS) expect(SPOKEN_FORMS[letter]).toContain(letter);
  });

  it('has no form that belongs to two letters, or twice to one', () => {
    const owner = new Map<string, string>();
    for (const [letter, form] of entries) {
      expect(owner.has(form), `form "${form}" of ${letter} is also a form of ${owner.get(form)}`).toBe(false);
      owner.set(form, letter);
    }
  });

  it('has only lower case forms made of letters and single spaces, with no punctuation', () => {
    for (const [letter, form] of entries) expect(form, `${letter}: "${form}"`).toMatch(/^[a-z]+( [a-z]+)*$/);
  });

  it('holds for random picks of the table (every form maps back to its letter)', () => {
    fc.assert(
      fc.property(fc.constantFrom(...entries), ([letter, form]) => {
        const owners = LETTER_IDS.filter((l) => SPOKEN_FORMS[l].includes(form));
        expect(owners).toEqual([letter]);
      }),
    );
  });
});
