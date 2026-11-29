// An independent reference for the Braille tests: the 26 letters as dot strings, as a Braille chart prints them. Nothing here uses `patterns.ts`.
export const CHART: Readonly<Record<string, string>> = {
  a: '1', b: '12', c: '14', d: '145', e: '15', f: '124', g: '1245', h: '125', i: '24', j: '245',
  k: '13', l: '123', m: '134', n: '1345', o: '135', p: '1234', q: '12345', r: '1235', s: '234', t: '2345',
  u: '136', v: '1236', w: '2456', x: '1346', y: '13456', z: '1356',
};
export const LETTERS = Object.keys(CHART);
export const cellOf = (letter: string): number[] => (CHART[letter] ?? '').split('').map(Number);
export const maskOfDots = (dots: readonly number[]): number => dots.reduce((m, d) => m + 2 ** (d - 1), 0);
/** The fingers of the six dots, written out by hand. */
export const FINGER_WORDS: Readonly<Record<number, string>> = {
  1: 'left index finger', 2: 'left middle finger', 3: 'left ring finger', 4: 'right index finger', 5: 'right middle finger', 6: 'right ring finger',
};
import type { Item } from '../../../skeleton/index';
/** An Item of the lesson for a letter, with its target dots. */
export const itemOf = (letter: string): Item => ({ id: letter, label: letter, pass: { consecutiveCorrect: 2 }, target: { dots: cellOf(letter) } });
