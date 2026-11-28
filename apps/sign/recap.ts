// The recap generator (design.md "Recap", Req 13.1, 13.4, 17.1 to 17.6). Pure: it reads only the Session_Recap (labels, counts and the fixed mistake codes), never a
// transcript, a landmark, a clock or a network, and it never asks for a creative style, so no text leaves the browser.
// It makes no claim about the signs: it never says a sign is "verified", "reviewed" or "correct", and nothing about sentences or fluency (Req 3.3, 13.4).
import { MAX_RECAP_CHARS } from '../../skeleton/index';
import type { RecapGenerator, SessionRecap } from '../../skeleton/index';
import { MAX_RECAP_ITEMS, PRACTICE_COMPANION_TEXT, RECAP_LABEL_CHARS } from './constants';

/** What a recap says when nothing was passed: warm, and true (Req 17.1). */
export const NOTHING_YET = 'Nothing yet. That is fine, signs take practice.';

/** The faults a recap can name, in the order that breaks a tie (the same order as the Checker's priority, Req 4.2). */
const FAULT_ORDER = ['hand', 'location', 'handshape', 'movement', 'face'] as const;
type Fault = (typeof FAULT_ORDER)[number];

/** The plain words for each fault, to follow a sign's name in brackets. */
const FAULT_WORDS: Readonly<Record<Fault, string>> = {
  hand: 'you used the wrong number of hands',
  location: 'your hand was often in the wrong place',
  handshape: 'the shape of your hand often differed',
  movement: 'your movement often differed',
  face: 'your face often differed',
};

/** The label of a question item is "What did I say? (hello)": the recap calls it "hello question", so it is not mistaken for the sign itself. */
const QUESTION_LABEL = /^What did I say\? \((.+)\)$/u;

const chars = (s: string): string[] => Array.from(s);

/** A label as printed: spaces collapsed, a question item named as a question, cut to RECAP_LABEL_CHARS characters with an ellipsis. */
export function shownLabel(label: string): string {
  const clean = label.replace(/\s+/gu, ' ').trim();
  const q = QUESTION_LABEL.exec(clean);
  const text = q ? `${q[1]} question` : clean;
  const c = chars(text);
  return c.length <= RECAP_LABEL_CHARS ? text : `${c.slice(0, RECAP_LABEL_CHARS - 1).join('')}…`;
}

/**
 * The fault a sign was most often marked with, from its mistake codes (`sign.hand`, `sign.location`, ...), or null. The most frequent wins and a tie goes to the
 * earlier fault in the order hand, location, handshape, movement, face. Other codes (such as `answer.wrong`) name no fault and are ignored.
 */
export function faultOf(codes: readonly string[]): Fault | null {
  let best: Fault | null = null;
  let bestCount = 0;
  for (const f of FAULT_ORDER) {
    const n = codes.filter((c) => c === `sign.${f}`).length;
    if (n > bestCount) {
      best = f;
      bestCount = n;
    }
  }
  return best;
}

const sentence = (items: readonly string[], cut: boolean): string => `${items.join(', ')}${cut ? ', and more' : ''}.`;
const signs = (n: number): string => `${n} sign${n === 1 ? '' : 's'}`;

/** The text with at most `k` names in each list; with k = 0 each list is only counted, which is always short enough. */
function textWith(learned: readonly string[], practise: readonly { readonly name: string; readonly fault: Fault | null }[], k: number): string {
  const lines: string[] = [];
  if (learned.length === 0) lines.push(NOTHING_YET);
  else if (k === 0) lines.push(`You practised ${signs(learned.length)}.`);
  else lines.push(`You practised: ${sentence(learned.slice(0, k), learned.length > k)}`);
  if (practise.length > 0) {
    if (k === 0) lines.push(`Keep practising ${signs(practise.length)}.`);
    else lines.push(`Keep practising: ${sentence(practise.slice(0, k).map((p) => (p.fault ? `${p.name} (${FAULT_WORDS[p.fault]})` : p.name)), practise.length > k)}`);
  }
  lines.push(PRACTICE_COMPANION_TEXT);
  return lines.join('\n');
}

/**
 * The recap as plain text: what was passed ("You practised"), what to keep on with ("Keep practising", each with its most common fault in plain words), and
 * always, last and never cut, the sentence that says Bones Sign is a practice companion. At most MAX_RECAP_ITEMS names in each list, in manifest order, and fewer
 * (down to a count) when the text would pass MAX_RECAP_CHARS; a cut list ends "and more". A sign that was passed is never in the second list.
 */
export function recapText(recap: SessionRecap): string {
  const learned = recap.learned.map(shownLabel).filter((l) => l.length > 0);
  const passed = new Set(recap.learned);
  const detail = recap.practiseDetail ?? [];
  const practise = recap.practise
    .filter((label) => !passed.has(label))
    .map((label) => ({ name: shownLabel(label), fault: faultOf(detail.find((d) => d.label === label)?.codes ?? []) }))
    .filter((p) => p.name.length > 0);
  for (let k = MAX_RECAP_ITEMS; k > 0; k--) {
    const text = textWith(learned, practise, k);
    if (chars(text).length <= MAX_RECAP_CHARS) return text;
  }
  return textWith(learned, practise, 0);
}

/** The registered recap generator: plain text only, no creative style (Req 17.4). */
export const recapGenerator: RecapGenerator = (recap) => ({ plainText: recapText(recap) });
