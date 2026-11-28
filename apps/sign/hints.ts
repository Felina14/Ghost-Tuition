// What Bones says about a mistake: one table, keyed by the closed set of mistake codes (design.md "Hints", Req 4.3, 5.5).
// Each entry turns a small structured detail into a Mistake_Event with fixed, plain, kind text. Nothing here says how a sign looks beyond the words a signer
// confirmed (`say`) and the comparison with the closest take. The Voice_Coach may rephrase a Mistake_Event; it never decides whether an attempt was right.
import type { MistakeEvent, PartContribution } from '../../skeleton/index';
import { MAX_HINT_CHARS } from './constants';
import type { Direction } from './handshape';
import type { HandUse, Zone } from './types';

export const MISTAKE_CODES = ['sign.hand', 'sign.location', 'sign.handshape', 'sign.movement', 'sign.face', 'answer.wrong'] as const;
export type MistakeCode = (typeof MISTAKE_CODES)[number];

/** Cuts a text to at most `max` characters (counted as code points), at a word end where it can, with an ellipsis. Text that fits is returned as it is. */
export function fit(text: string, max: number = MAX_HINT_CHARS): string {
  const chars = Array.from(text.trim());
  if (chars.length <= max) return chars.join('');
  const head = chars.slice(0, max - 1).join('');
  const space = head.lastIndexOf(' ');
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`;
}

const HANDS_WORD: Readonly<Record<HandUse, string>> = { one: 'one hand', two: 'both hands' };
const ZONE_PLACE: Readonly<Record<Zone, string>> = { forehead: 'at your forehead', chin: 'at your chin', chest: 'at your chest', neutral: 'in front of you' };
const ZONE_TO: Readonly<Record<Zone, string>> = { forehead: 'to your forehead', chin: 'to your chin', chest: 'to your chest', neutral: 'out in front of you' };
const DIRECTION_WORD: Readonly<Record<Direction, string>> = { open: 'more open', curled: 'more curled', apart: 'further apart', together: 'closer together' };
const OPPOSITE: Readonly<Record<Direction, Direction>> = { open: 'curled', curled: 'open', apart: 'together', together: 'apart' };

export interface HandHint {
  readonly expected: HandUse;
  readonly actual: HandUse;
}
export type LocationHint =
  | { readonly kind: 'zone'; readonly expected: Zone; readonly actual: Zone }
  /** The two hands should touch and were apart. */
  | { readonly kind: 'contact' };
export interface HandshapeHint {
  /** The body part with the largest difference, for example "index finger". */
  readonly finger: string;
  /** How the closest take differs from the attempt. */
  readonly direction: Direction;
  /** What a signer confirmed about the handshape, when present. */
  readonly say?: string;
}
export interface MovementHint {
  /** The part that moved least like the take, for example "right hand". */
  readonly part: string;
  readonly say?: string;
}
export interface FaceHint {
  readonly say: string;
}
export interface AnswerHint {
  readonly gloss: string;
  readonly heard: string;
}

/** The table: one entry per code, each building a complete Mistake_Event from its own detail. Every field is non-empty and every hint is at most MAX_HINT_CHARS characters. */
export const HINTS: {
  readonly 'sign.hand': (d: HandHint) => MistakeEvent;
  readonly 'sign.location': (d: LocationHint) => MistakeEvent;
  readonly 'sign.handshape': (d: HandshapeHint) => MistakeEvent;
  readonly 'sign.movement': (d: MovementHint) => MistakeEvent;
  readonly 'sign.face': (d: FaceHint) => MistakeEvent;
  readonly 'answer.wrong': (d: AnswerHint) => MistakeEvent;
} = {
  'sign.hand': (d) => ({
    code: 'sign.hand',
    bodyPart: 'hands',
    expected: HANDS_WORD[d.expected],
    actual: HANDS_WORD[d.actual],
    hint: `Use ${HANDS_WORD[d.expected]} for this sign.`,
  }),
  'sign.location': (d) =>
    d.kind === 'contact'
      ? { code: 'sign.location', bodyPart: 'hands', expected: 'hands touching', actual: 'hands apart', hint: 'Bring your hands together.' }
      : { code: 'sign.location', bodyPart: 'right hand', expected: ZONE_PLACE[d.expected], actual: ZONE_PLACE[d.actual], hint: `Move your hand ${ZONE_TO[d.expected]}.` },
  'sign.handshape': (d) => {
    const pair = d.finger.includes(' and ');
    return {
      code: 'sign.handshape',
      bodyPart: fit(d.finger, MAX_HINT_CHARS),
      expected: DIRECTION_WORD[d.direction],
      actual: DIRECTION_WORD[OPPOSITE[d.direction]],
      hint: d.say ? fit(`Look at your hand shape: ${d.say}`) : `Watch your ${d.finger}: make ${pair ? 'them' : 'it'} ${DIRECTION_WORD[d.direction]}.`,
    };
  },
  'sign.movement': (d) => ({
    code: 'sign.movement',
    bodyPart: fit(d.part, MAX_HINT_CHARS),
    expected: 'the path Bones showed',
    actual: 'a different path',
    hint: d.say ? fit(`Watch the demonstration again. ${d.say}`) : fit(`Watch the demonstration again, then move your ${d.part} along the same path.`),
  }),
  'sign.face': (d) => ({
    code: 'sign.face',
    bodyPart: 'face',
    expected: fit(d.say, MAX_HINT_CHARS),
    actual: 'a different expression',
    hint: "Look at Bones's face and copy it.",
  }),
  'answer.wrong': (d) => ({
    code: 'answer.wrong',
    bodyPart: 'answer',
    expected: fit(d.gloss, MAX_HINT_CHARS),
    actual: fit(d.heard, MAX_HINT_CHARS),
    hint: 'Not this one. Watch again and have another go.',
  }),
};

/** The part with the largest share of a movement's distance, for the hint. The first one wins a tie; with none, "arm". */
export function movementPartOf(contributions: readonly PartContribution[]): string {
  let best: PartContribution | null = null;
  for (const c of contributions) if (best === null || c.contribution > best.contribution) best = c;
  return best?.part ?? 'arm';
}
