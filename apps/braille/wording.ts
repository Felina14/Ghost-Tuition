// Every spoken and captioned line of Air Braille (design.md "Wording"; Req 6.4, 7.1, 9, 10). Fixed templates built from a structured input: the language
// model, if connected, may only rephrase them and never decides a verdict. The text spoken and the caption are the same string. English only.
import type { AppEvent, Item, StepContext } from '../../skeleton/index';
import { REPEAT_MISTAKES_FOR_SLOW, REPEAT_SLOW_PAUSE_MS } from './constants';
import { DOTS, fromMask, partOf, spelledBy, toMask, type Dot } from './patterns';

/** Words that are never used about the learner (Req 10.3). Matched as whole words, in any case. */
export const BANNED_WORDS: readonly string[] = ['wrong', 'bad', 'stupid', 'slow', 'fail', 'failed', "can't", 'cannot'];

/** The first warm line of a session, said before the first prompt (Req 10.5). */
export const GREETING = 'Hello, I am Bones.';
/** What the first hint of a session begins with, in place of a correction (Req 10.5). */
export const FIRST_HINT_OPENER = 'Good try.';

/** What every prompt ends with: the ways to write a letter (Req 9.8). */
const HOW_TO_WRITE = 'Chord it on the keys, in the air or on the dots.';

/** The hand guide (Req 9.2). The camera sees the hands from the front, so the guide says palms to the camera and fingers up (Decision 9 of the design). */
export const HAND_GUIDE =
  'Hold both hands up in front of the camera, palms to the camera and fingers up. ' +
  'Left index finger is dot 1, left middle finger is dot 2, left ring finger is dot 3. ' +
  'Right index finger is dot 4, right middle finger is dot 5, right ring finger is dot 6. ' +
  'Tap fingers down together, then lift them all. ' +
  'On the keys, F D S are dots 1 2 3, and J K L are dots 4 5 6.';

/** The text of a notice for a chord that was thrown away because it was held too long (Req 3.10). */
export const DISCARDED_NOTICE = 'I did not read a letter. Lift all your fingers, then try again.';

const capital = (s: string): string => (s.length === 0 ? s : `${s.charAt(0).toUpperCase()}${s.slice(1)}`);

/** "dot 1", "dots 1 and 4", "dots 1, 2 and 5": the dots in ascending order, never the letter (Req 7.1). */
export function dotsPhrase(dots: readonly number[]): string {
  const list = DOTS.filter((d) => dots.includes(d));
  if (list.length === 0) return 'no dots';
  if (list.length === 1) return `dot ${list[0]}`;
  return `dots ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** The dots said one at a time, each with the pause that follows it (Req 10.6). The pause is data for a voice that can use it; the text reads fine without. */
export function slowDots(dots: readonly number[]): readonly { readonly text: string; readonly pauseMs: number }[] {
  return DOTS.filter((d) => dots.includes(d)).map((d) => ({ text: `dot ${d}`, pauseMs: REPEAT_SLOW_PAUSE_MS }));
}

/** "Let's go one dot at a time: dot 1. Dot 4." The full stops give the pauses in a voice and in a caption. */
export function slowLine(dots: readonly number[]): string {
  const parts = slowDots(dots).map((p, i) => (i === 0 ? p.text : capital(p.text)));
  return `Let's go one dot at a time: ${parts.join('. ')}.`;
}

/** "The letter a is dot 1": what the demonstration says first. The letter is named here because the demonstration is shown, not asked (the read quiz never says it). */
export function letterDotsLine(letter: string, dots: readonly number[]): string {
  return `The letter ${letter} is ${dotsPhrase(dots)}`;
}

/** "Dot 1: left index finger. Dot 4: right index finger.": which finger presses each dot, in ascending order. */
export function fingerLine(dots: readonly number[]): string {
  const parts = DOTS.filter((d) => dots.includes(d)).map((d) => `Dot ${d}: ${partOf(d)}`);
  return parts.length === 0 ? 'No fingers press anything' : `${parts.join('. ')}.`;
}

export type MistakeCode = 'dot-missing' | 'dot-extra' | 'dot-wrong';

export interface HintInput {
  readonly code: MistakeCode;
  /** The Item's pattern and what was chorded, as masks. */
  readonly target: number;
  readonly chord: number;
  /** Mistakes so far in this session, before this attempt (read only). */
  readonly sessionMistakes: number;
}

const lowest = (mask: number): Dot => (fromMask(mask)[0] as Dot);
const finger = (d: Dot): string => `your ${partOf(d)}`;

/**
 * The hint for a mistake (Req 6.4, 6.5, 10.1, 10.6): which dot, which finger, in one or two short sentences. `dot-wrong` is an internal code and is never spoken.
 * The first mistake of a session starts with a good-try opener, and a repeated mistake adds the dots one at a time. A chord that is another letter says which.
 */
export function mistakeHint(input: HintInput): string {
  const missing = input.target & ~input.chord;
  const extra = input.chord & ~input.target;
  const parts: string[] = [];
  if (input.sessionMistakes === 0) parts.push(FIRST_HINT_OPENER);
  if (extra === 0) parts.push(`Dot ${lowest(missing)} is missing. That is ${finger(lowest(missing))}.`);
  else if (missing === 0) parts.push(`Dot ${lowest(extra)} is extra. That is ${finger(lowest(extra))}.`);
  else {
    const m = lowest(missing);
    const e = lowest(extra);
    parts.push(`Dot ${m} is missing and dot ${e} is extra. Check ${finger(m)} and ${finger(e)}.`);
  }
  const other = spelledBy(input.chord);
  if (other !== null) parts.push(`That was the letter ${other}.`);
  if (input.sessionMistakes >= REPEAT_MISTAKES_FOR_SLOW) parts.push(slowLine(fromMask(input.target)));
  return parts.join(' ');
}

/** The pattern an Item teaches, from its `target.dots`, or null when it is missing or not a valid cell. */
function dotsOfItem(item: Item): number[] | null {
  const raw = item.target?.['dots'];
  if (!Array.isArray(raw)) return null;
  const mask = toMask(raw);
  return mask === null || mask === 0 ? null : fromMask(mask);
}

/**
 * The line said at the start of a step, on a retry, and when the learner asks to hear it again (Req 7.1, 9.1, 9.8, 11.2). The write step names the letter and,
 * when guided, its dots. The read step says the dots and never the letter. `null` when the Item has no valid pattern, so the manifest text is used.
 */
export function promptFor(item: Item, ctx: StepContext): string | null {
  const dots = dotsOfItem(item);
  if (dots === null) return null;
  if (ctx.step >= 1) return `Listen. ${capital(dotsPhrase(dots))}. Say the letter, type it, or chord it again.`;
  const body = ctx.support === 'unguided' ? `Write the letter ${item.label}. ${HOW_TO_WRITE}` : `${item.label.toUpperCase()} is ${dotsPhrase(dots)}. Write it. ${HOW_TO_WRITE}`;
  return ctx.sessionMistakes === 0 && item.id === 'a' ? `${GREETING} ${body}` : body;
}

const isDotList = (v: unknown): v is number[] => Array.isArray(v) && v.every((d) => typeof d === 'number');

/** The line for an App_Event (Req 3.10, 9.2, 9.4), or null for an event that says nothing. Output only: it never decides a result. */
export function noticeFor(event: AppEvent, item: Item | null, ctx?: StepContext): string | null {
  switch (event.type) {
    case 'chord-complete': {
      const raw = event.payload['dots'];
      const mask = isDotList(raw) ? toMask(raw) : null;
      if (mask === null || mask === 0) return null;
      const read = dotsPhrase(fromMask(mask));
      if (event.payload['flagged'] === true) return `I read ${read}, but I did not see your hands clearly. Please try again.`;
      const letter = spelledBy(mask);
      return letter === null ? `I read ${read}.` : `I read ${read}, the letter ${letter}.`;
    }
    case 'chord-discarded':
      return DISCARDED_NOTICE;
    case 'repeat':
      return item === null || ctx === undefined ? null : promptFor(item, ctx);
    case 'hand-guide':
      return HAND_GUIDE;
    default:
      return null;
  }
}

/** The line for a spoken letter that was not the Item's letter, or that was not understood (Req 7.5). Output only. */
export function heardLine(heard: string | null): string {
  return heard === null ? "I did not catch a letter. Let's listen to the dots again." : `I heard ${heard}. Let's listen to the dots again.`;
}

/** The first banned word found in a text as a whole word (any case), or null. A letter or an apostrophe next to it makes it part of a longer word. */
export function bannedWordIn(text: string): string | null {
  const lower = text.toLowerCase();
  for (const word of BANNED_WORDS) {
    const re = new RegExp(`(^|[^a-z'])${word}($|[^a-z'])`, 'u');
    if (re.test(lower)) return word;
  }
  return null;
}
