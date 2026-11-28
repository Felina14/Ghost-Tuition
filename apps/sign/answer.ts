// The answer Checker for "What did I say?" (design.md "Answer Checker", Req 11.1, 11.2, 11.5). Pure: the same words always give the same result.
// A spoken or typed Transcript is only an input. It is read through `matchGloss`, an exact whole-word match against the glosses and a small fixed list of
// synonyms of the 12 signs, never through a fuzzy match (a mis-heard word must not become a mistake) and never through a model's reply (Req 11.5).
import { normaliseTranscript } from '../../skeleton/index';
import type { Checker, CheckResult, Transcript } from '../../skeleton/index';
import { MAX_ANSWER_WORDS } from './constants';
import { HINTS } from './hints';
import type { AnswerTarget } from './types';

/**
 * The words of an answer: the Skeleton's normalisation (NFC, trimmed, length-capped), then lower case, with every run of anything that is not a letter or a
 * number (spaces, hyphens, punctuation) read as one space. "Thank-you!" and "thank you" are the same words.
 */
export function wordsOf(text: string): string[] {
  return normaliseTranscript(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
}

/** True when `phrase` appears in `words` as a run of whole words ("thank you" in "i think thank you", not "no" in "know"). */
function containsRun(words: readonly string[], phrase: readonly string[]): boolean {
  if (phrase.length === 0 || phrase.length > words.length) return false;
  for (let i = 0; i + phrase.length <= words.length; i++) if (phrase.every((p, k) => words[i + k] === p)) return true;
  return false;
}

/**
 * The id of the one sign an answer names, or null. `answers` maps each sign id to the phrases that name it (its gloss first). The answer has to be one to
 * MAX_ANSWER_WORDS words; every sign whose phrase appears as whole words is found; exactly one sign gives its id, and none or two or more give null
 * (an answer that names two signs, such as "yes please", is not an answer to a question about one).
 */
export function matchGloss(text: string, answers: Readonly<Record<string, readonly string[]>>): string | null {
  const words = wordsOf(text);
  if (words.length === 0 || words.length > MAX_ANSWER_WORDS) return null;
  const found = Object.keys(answers).filter((id) => (answers[id] ?? []).some((phrase) => containsRun(words, wordsOf(phrase))));
  return found.length === 1 ? (found[0] as string) : null;
}

/** The gloss of a sign: the first of its phrases. */
const glossOf = (answers: Readonly<Record<string, readonly string[]>>, id: string): string | undefined => answers[id]?.[0];

/**
 * `correct` when the answer names the sign that was shown, `mistake` `answer.wrong` (with the heard gloss) when it names another of the 12, and `uncertain`
 * for no target, an empty or unparsable answer, an over-long one, one that names no sign or two signs, or a target that does not know its own sign.
 * Only the text is read: the same words, spoken or typed, in any language setting and at any time, give the same result.
 */
export const answerChecker: Checker<AnswerTarget | null, 'transcript'> = {
  check(transcript: Transcript, target: AnswerTarget | null): CheckResult {
    if (!target) return { status: 'uncertain' };
    const expected = glossOf(target.answers, target.sign);
    if (expected === undefined) return { status: 'uncertain' };
    const heard = matchGloss(transcript.text, target.answers);
    if (heard === null) return { status: 'uncertain' };
    if (heard === target.sign) return { status: 'correct' };
    return { status: 'mistake', mistake: HINTS['answer.wrong']({ gloss: expected, heard: glossOf(target.answers, heard) as string }) };
  },
};
