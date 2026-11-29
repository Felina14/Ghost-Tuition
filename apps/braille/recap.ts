// The recap generator (design.md "Recap"; Req 12). Pure: it reads only the Session_Recap's letters, never a transcript, a clock, the network or a model, and it
// never asks for a creative style, so no text leaves the browser and a screen reader reads it as written.
import { MAX_RECAP_CHARS } from '../../skeleton/index';
import type { RecapGenerator, RecapRequest, SessionRecap } from '../../skeleton/index';
import { LETTER_IDS, LETTER_PATTERNS, fromMask, isLetterId, type LetterId } from './patterns';
import { dotsPhrase } from './wording';

/** The letters of a list of labels: known letters only, once each, in alphabetical order. A label that is not one of the 26 letters is skipped. */
export function lettersOf(labels: readonly string[]): LetterId[] {
  const seen = new Set<LetterId>();
  for (const label of labels) {
    const l = label.trim().toLowerCase();
    if (isLetterId(l)) seen.add(l);
  }
  return LETTER_IDS.filter((l) => seen.has(l));
}

const entry = (l: LetterId): string => `${l}: ${dotsPhrase(fromMask(LETTER_PATTERNS[l]))}`;
const chars = (s: string): string[] => Array.from(s);

function build(learned: readonly LetterId[], practise: readonly LetterId[], moreLearned: boolean, morePractise: boolean): string {
  const list = (items: readonly LetterId[], more: boolean): string => `${items.map(entry).join('; ')}${more ? '; and more' : ''}`;
  if (learned.length === 0 && !moreLearned) {
    const first = practise[0] ?? 'a';
    return `Nothing learned yet, and that is fine. Try ${entry(first)}.`;
  }
  const parts = [`You learned ${list(learned, moreLearned)}.`];
  if (practise.length > 0 || morePractise) parts.push(`Practise ${list(practise, morePractise)}.`);
  return parts.join(' ');
}

/**
 * "You learned a: dot 1; c: dots 1 and 4. Practise b: dots 1 and 2." Letters come from `learned` and `practise` only, alphabetical, each with the dots of its
 * Letter_Pattern. With nothing learned it says so kindly and names the first letter to practise (or `a`). The text is cut on a whole-letter boundary, with
 * "and more", so it never passes MAX_RECAP_CHARS.
 */
export const recapGenerator: RecapGenerator = (recap: SessionRecap): RecapRequest => {
  const learned = lettersOf(recap.learned);
  const practise = lettersOf(recap.practise).filter((l) => !learned.includes(l));
  let l = learned;
  let p = practise;
  let text = build(l, p, false, false);
  while (chars(text).length > MAX_RECAP_CHARS && (l.length > 0 || p.length > 0)) {
    if (p.length > 0) p = p.slice(0, -1);
    else l = l.slice(0, -1);
    text = build(l, p, l.length < learned.length, p.length < practise.length);
  }
  return { plainText: chars(text).length <= MAX_RECAP_CHARS ? text : chars(text).slice(0, MAX_RECAP_CHARS).join('') };
};
