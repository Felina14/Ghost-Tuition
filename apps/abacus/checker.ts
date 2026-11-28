// The answer Checker (design.md "Answer Checker", Req 14). Pure: the same text and the same answer always give the same result.
// A spoken or typed Transcript is only an input here. The verdict is decided by exact comparison of a parsed whole number.
import { normaliseTranscript } from '../../skeleton/index';
import type { Checker, CheckResult, Item, Transcript } from '../../skeleton/index';
import { MAX_ANSWER_WORDS } from './constants';
import { HINTS } from './hints';
import { readTarget } from './target';
import type { AnswerTarget } from './types';

const UNITS: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const TEENS: Readonly<Record<string, number>> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS: Readonly<Record<string, number>> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const has = (table: Readonly<Record<string, number>>, word: string): boolean => Object.prototype.hasOwnProperty.call(table, word);

/** Reads `[tens [unit] | teen | unit]` from the whole token list. A value from 1 to 99, or null. */
function tail(tokens: readonly string[]): number | null {
  const [a, b, ...rest] = tokens;
  if (a === undefined || rest.length > 0) return null;
  if (b === undefined) return has(UNITS, a) ? (UNITS[a] as number) : has(TEENS, a) ? (TEENS[a] as number) : has(TENS, a) ? (TENS[a] as number) : null;
  return has(TENS, a) && has(UNITS, b) ? (TENS[a] as number) + (UNITS[b] as number) : null;
}

/** English number words: `zero` alone, or `[unit "hundred" ["and"]] [tens [unit] | teen | unit]`, with at least one part. */
function parseWords(text: string): number | null {
  // A hyphen joins two words ("ninety-nine"). Any other hyphen stays in its token and so fails as an unknown word.
  const tokens = text.replace(/(?<=[a-z])-(?=[a-z])/g, ' ').split(/\s+/).filter((t) => t.length > 0);
  if (tokens.length === 0 || tokens.length > MAX_ANSWER_WORDS) return null;
  if (tokens.length === 1 && tokens[0] === 'zero') return 0;
  let hundreds = 0;
  let rest = tokens;
  const [first, second] = tokens;
  if (first !== undefined && has(UNITS, first) && second === 'hundred') {
    hundreds = UNITS[first] as number;
    rest = tokens.slice(2);
    // "and" is allowed only straight after "hundred", and then a tens-and-units part must follow.
    if (rest[0] === 'and') {
      rest = rest.slice(1);
      if (rest.length === 0) return null;
    }
  }
  if (rest.length === 0) return hundreds > 0 ? hundreds * 100 : null;
  const t = tail(rest);
  return t === null ? null : hundreds * 100 + t;
}

/**
 * Reads a whole number from 0 to 999 out of a spoken or typed answer, or returns null (no guessing, no fuzzy match).
 * Case is folded, surrounding spaces and trailing `. , ! ?` are dropped. The text is digits (up to three) or English number words.
 */
export function parseAnswer(text: string): number | null {
  const t = normaliseTranscript(text).toLowerCase().replace(/[\s.,!?]+$/u, '');
  if (/^[0-9]{1,3}$/.test(t)) return Number(t);
  return parseWords(t);
}

/**
 * Judges a final Transcript. An answer that is not a number is `uncertain` and does not count (Req 14.4). The result depends only on the
 * text and the target: never on `source`, `language` or `timestamp` (Req 14.7). It reads no frames, so it declares no `occlusionAware`.
 */
export const checker: Checker<AnswerTarget, 'transcript'> = {
  check(transcript: Transcript, target: AnswerTarget): CheckResult {
    const answer = target.answer;
    if (answer === null || !Number.isInteger(answer) || answer < 0 || answer > 999) return { status: 'uncertain' };
    const said = parseAnswer(transcript.text);
    if (said === null) return { status: 'uncertain' };
    if (said === answer) return { status: 'correct' };
    return { status: 'mistake', mistake: { code: 'wrong-answer', bodyPart: 'answer', expected: String(answer), actual: String(said), hint: HINTS['wrong-answer'] } };
  },
};

/** What the Checker compares with: the Item's answer, or null when the Item's target is not valid. */
export function targetFor(item: Item): AnswerTarget {
  return { answer: readTarget(item)?.answer ?? null };
}
