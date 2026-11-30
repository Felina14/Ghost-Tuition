// Reads a sum from text (abacus-solver design.md "Sum parser", Req 4). Pure and total: the same text always gives the same result, it never throws, and it
// calls no network, relay or language model. It does not decide whether the sum fits the abacus; the solver does (Req 4.8).
import { MAX_ANSWER, MAX_SUM_TEXT_CHARS } from './constants';
import { PARSE_MESSAGES } from './messages';
import type { ParseErrorCode, ParseResult, Sum } from './types';

const error = (code: ParseErrorCode): ParseResult => ({ ok: false, code, message: PARSE_MESSAGES[code] });

/**
 * White space and one optional tail as they come from typing or from speech to text: "=", "= ?", "?" and a full stop (Req 4.3). Digits are ASCII `[0-9]` only,
 * never `\d`, so digits of other scripts do not match (Req 4.4).
 */
const TAIL = /\s*(?:=\s*\??|\?)?\s*\.?$/u;
/** "47 + 38": a symbol operator may touch the numbers (Req 4.2). U+2212 is the minus sign and U+2013 the en dash. */
const SYMBOL_FORM = /^([0-9]+)\s*(\+|-|\u2212|\u2013)\s*([0-9]+)$/u;
/**
 * "47 plus 38": the word operators need white space on both sides. They are written as letter classes and not with the `i` flag, because case folding with the
 * `u` flag would also accept look-alike letters such as U+017F for "s".
 */
const WORD_FORM = /^([0-9]+)\s+([pP][lL][uU][sS]|[mM][iI][nN][uU][sS])\s+([0-9]+)$/u;
/** Number, one run of characters that is not a digit or white space, number: an operator the abacus does not know, such as * x / or the multiplication sign. */
const OTHER_OPERATOR = /^[0-9]+\s*([^0-9\s]+)\s*[0-9]+$/u;
const LONG_NUMBER = /[0-9]{4,}/u;
const KNOWN_WORDS = /^(?:[pP][lL][uU][sS]|[mM][iI][nN][uU][sS])$/u;

const isMinus = (op: string): boolean => op === '-' || op === '\u2212' || op === '\u2013' || op.toLowerCase() === 'minus';

/** The text a learner would type for a sum, for example "47 + 38". `parseSum(formatSum(s))` gives `s` back for every in-scope sum. */
export function formatSum(sum: Sum): string {
  return `${sum.start} ${sum.operator} ${sum.operand}`;
}

/** Parse Sum_Text. Returns the sum, or an error code and a short message that names what to type (Req 4.5). */
export function parseSum(text: string): ParseResult {
  if (typeof text !== 'string' || text.length > MAX_SUM_TEXT_CHARS) return error('not-a-sum');
  const body = text.normalize('NFC').trim().replace(TAIL, '');
  const m = SYMBOL_FORM.exec(body) ?? WORD_FORM.exec(body);
  if (m !== null) {
    const start = Number(m[1]);
    const operand = Number(m[3]);
    // Three digits or fewer are guaranteed below by the length of each run, so both values are at most MAX_ANSWER.
    if ((m[1] as string).length <= 3 && (m[3] as string).length <= 3 && start <= MAX_ANSWER && operand <= MAX_ANSWER) {
      return { ok: true, sum: { start, operator: isMinus(m[2] as string) ? '-' : '+', operand } };
    }
    return error('too-many-digits');
  }
  if (LONG_NUMBER.test(body)) return error('too-many-digits');
  const other = OTHER_OPERATOR.exec(body);
  if (other !== null && !KNOWN_WORDS.test(other[1] as string)) return error('unsupported-operator');
  return error('not-a-sum');
}
