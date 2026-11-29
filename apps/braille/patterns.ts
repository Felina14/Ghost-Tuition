// The Braille letter table and small pure helpers (design.md "Letter table and helpers"; Req 2, 7.3). This file is the single source of truth for
// which dots make which letter. No clock, DOM, camera or Skeleton internal. A Dot_Set is a 6-bit mask in code: bit (d - 1) is dot d.
//
//   dot 1 . . dot 4        Perkins finger map (Req 3.1): left index/middle/ring are dots 1/2/3, right index/middle/ring are dots 4/5/6.
//   dot 2 . . dot 5        Keyboard fallback (Req 4.1): F D S are dots 1 2 3, and J K L are dots 4 5 6.
//   dot 3 . . dot 6

export type Dot = 1 | 2 | 3 | 4 | 5 | 6;
export const DOTS: readonly Dot[] = [1, 2, 3, 4, 5, 6];

export const LETTER_IDS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z'] as const;
export type LetterId = (typeof LETTER_IDS)[number];

const isDot = (v: unknown): v is Dot => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6;

/**
 * The mask of a list of dots (duplicates collapse), or `null` when any entry is not a whole number from 1 to 6. The empty list gives 0.
 * `null` and not a throw, so a Checker can turn bad Item data into `uncertain` without a try.
 */
export function toMask(dots: readonly unknown[]): number | null {
  let mask = 0;
  for (const d of dots) {
    if (!isDot(d)) return null;
    mask |= 1 << (d - 1);
  }
  return mask;
}

/** The dots of a mask, ascending. A value that is not a whole number gives no dots, and bits above dot 6 are ignored. */
export function fromMask(mask: number): Dot[] {
  if (!Number.isInteger(mask)) return [];
  return DOTS.filter((d) => (mask & (1 << (d - 1))) !== 0);
}

/** The valid dots of a list, ascending and without duplicates. Entries that are not a dot are dropped. */
export function sortedDots(dots: readonly unknown[]): Dot[] {
  return DOTS.filter((d) => dots.includes(d));
}

const m = (...dots: Dot[]): number => dots.reduce((acc, d) => acc | (1 << (d - 1)), 0);

/** Uncontracted English Braille, letters a to z (Req 2.2). */
export const LETTER_PATTERNS: Readonly<Record<LetterId, number>> = {
  a: m(1),
  b: m(1, 2),
  c: m(1, 4),
  d: m(1, 4, 5),
  e: m(1, 5),
  f: m(1, 2, 4),
  g: m(1, 2, 4, 5),
  h: m(1, 2, 5),
  i: m(2, 4),
  j: m(2, 4, 5),
  k: m(1, 3),
  l: m(1, 2, 3),
  m: m(1, 3, 4),
  n: m(1, 3, 4, 5),
  o: m(1, 3, 5),
  p: m(1, 2, 3, 4),
  q: m(1, 2, 3, 4, 5),
  r: m(1, 2, 3, 5),
  s: m(2, 3, 4),
  t: m(2, 3, 4, 5),
  u: m(1, 3, 6),
  v: m(1, 2, 3, 6),
  w: m(2, 4, 5, 6),
  x: m(1, 3, 4, 6),
  y: m(1, 3, 4, 5, 6),
  z: m(1, 3, 5, 6),
};

const LETTER_OF_MASK: ReadonlyMap<number, LetterId> = new Map(LETTER_IDS.map((l) => [LETTER_PATTERNS[l], l]));

/** The letter a mask spells, or `null` (37 of the 63 non-empty masks are not letters, 38 with the empty cell). */
export function spelledBy(mask: number): LetterId | null {
  return LETTER_OF_MASK.get(mask) ?? null;
}

/** True when `v` is one of the 26 letter ids. */
export function isLetterId(v: unknown): v is LetterId {
  return typeof v === 'string' && (LETTER_IDS as readonly string[]).includes(v);
}

/** The mask of a letter. */
export function patternOf(letter: LetterId): number {
  return LETTER_PATTERNS[letter];
}

export type Hand = 'left' | 'right';
export type FingerName = 'index' | 'middle' | 'ring';

/** The Perkins mapping from dots to fingers (Req 3.1). */
export const FINGER_OF_DOT: Readonly<Record<Dot, { readonly hand: Hand; readonly finger: FingerName }>> = {
  1: { hand: 'left', finger: 'index' },
  2: { hand: 'left', finger: 'middle' },
  3: { hand: 'left', finger: 'ring' },
  4: { hand: 'right', finger: 'index' },
  5: { hand: 'right', finger: 'middle' },
  6: { hand: 'right', finger: 'ring' },
};

/** The keyboard fallback (Req 4.1), lower case. */
export const KEY_OF_DOT: Readonly<Record<Dot, string>> = { 1: 'f', 2: 'd', 3: 's', 4: 'j', 5: 'k', 6: 'l' };

/** The dot of a key in either case, or `null` for any other key (Req 4.1). */
export function dotOfKey(key: string): Dot | null {
  const k = key.toLowerCase();
  return DOTS.find((d) => KEY_OF_DOT[d] === k) ?? null;
}

/** The words for a dot's finger, such as "right index finger". These are the `part` strings of the manifest readout, illustration and Mistake_Event `bodyPart`. */
export function partOf(dot: Dot): string {
  const f = FINGER_OF_DOT[dot];
  return `${f.hand} ${f.finger} finger`;
}

/**
 * Accepted spoken or typed forms of each letter name, lower case with no punctuation, for the read quiz (Req 7.3). The forms "letter x" are added by the
 * Checker, not listed here. This table is authored, and a Braille teacher or speech check should review it (needs human). No form belongs to two letters.
 */
export const SPOKEN_FORMS: Readonly<Record<LetterId, readonly string[]>> = {
  a: ['a', 'ay'],
  b: ['b', 'be', 'bee'],
  c: ['c', 'see', 'sea'],
  d: ['d', 'dee'],
  e: ['e', 'ee'],
  f: ['f', 'eff'],
  g: ['g', 'gee'],
  h: ['h', 'aitch'],
  i: ['i', 'eye'],
  j: ['j', 'jay'],
  k: ['k', 'kay'],
  l: ['l', 'el'],
  m: ['m', 'em'],
  n: ['n', 'en'],
  o: ['o', 'oh'],
  p: ['p', 'pee', 'pea'],
  q: ['q', 'queue', 'cue'],
  r: ['r', 'are'],
  s: ['s', 'ess'],
  t: ['t', 'tea', 'tee'],
  u: ['u', 'you'],
  v: ['v', 'vee'],
  w: ['w', 'double u'],
  x: ['x', 'ex'],
  y: ['y', 'why'],
  z: ['z', 'zee', 'zed'],
};
