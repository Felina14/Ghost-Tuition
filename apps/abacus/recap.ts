// The recap generator (design.md "Recap", Req 16). Pure: it reads only the Session_Recap (lesson id, coach, labels, totals),
// never a transcript, stroke, landmark, clock or network, and it never asks for a creative style, so no text leaves the browser.
import { MAX_RECAP_CHARS } from '../../skeleton/index';
import type { RecapGenerator, RecapRequest, SessionRecap } from '../../skeleton/index';
import { RECAP_LABEL_CHARS, RECAP_LISTED_LABELS } from './constants';

const chars = (s: string): string[] => Array.from(s);

/** One label as printed: spaces and line breaks collapsed, cut to RECAP_LABEL_CHARS characters with an ellipsis. Empty after cleaning gives ''. */
export function shownLabel(label: string): string {
  const clean = label.replace(/\s+/gu, ' ').trim();
  const c = chars(clean);
  return c.length <= RECAP_LABEL_CHARS ? clean : `${c.slice(0, RECAP_LABEL_CHARS - 1).join('')}…`;
}

/** "a", "a and b", "a, b and c", and with `more` "a, b, c and more". */
function listText(items: readonly string[], more: boolean): string {
  if (more) return `${items.join(', ')} and more`;
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const count = (n: number): number => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

function plural(n: number, one: string, many: string): string {
  return n === 0 ? `no ${many}` : n === 1 ? `1 ${one}` : `${n} ${many}`;
}

/** The sentence about the totals, in plain words. */
function totalsText(attempts: number, mistakes: number): string {
  const a = plural(attempts, 'attempt', 'attempts');
  const m = plural(mistakes, 'slip', 'slips');
  return mistakes > 0 ? `You made ${a} and ${m}, and slips are how we learn.` : `You made ${a} and ${m}.`;
}

/** Builds the text with at most `k` labels per list. With k = 0 the lists are told as counts. */
function build(recap: SessionRecap, learned: readonly string[], practise: readonly string[], k: number): string {
  const coach = recap.coach === 'ghost' ? 'The ghost' : 'Bones';
  const parts: string[] = [];
  const part = (all: readonly string[], one: string, many: string): string => {
    if (k === 0) return `${all.length} ${all.length === 1 ? one : many}`;
    return listText(all.slice(0, k), all.length > k);
  };
  if (learned.length > 0) parts.push(`You practised ${part(learned, 'problem', 'problems')} today. ${coach} says well done!`);
  else parts.push('You gave the abacus a good try today.');
  if (practise.length > 0) parts.push(k === 0 ? `Next time, try ${part(practise, 'problem', 'problems')} again.` : `Next time, try: ${part(practise, 'problem', 'problems')}.`);
  parts.push(totalsText(count(recap.totals.attempts), count(recap.totals.mistakes)));
  return parts.join(' ');
}

/**
 * The plain recap: what was practised, what to try next, and the totals. At most RECAP_LISTED_LABELS labels are named per list, then
 * "and more". If the text would still pass MAX_RECAP_CHARS (very long labels), fewer labels are named, down to counts only.
 */
export const recapGenerator: RecapGenerator = (recap: SessionRecap): RecapRequest => {
  const learned = recap.learned.map(shownLabel).filter((l) => l.length > 0);
  const practise = recap.practise.map(shownLabel).filter((l) => l.length > 0);
  for (let k = RECAP_LISTED_LABELS; k >= 0; k--) {
    const text = build(recap, learned, practise, k);
    if (chars(text).length <= MAX_RECAP_CHARS) return { plainText: text };
  }
  return { plainText: chars(build(recap, learned, practise, 0)).slice(0, MAX_RECAP_CHARS).join('') };
};
