// Plain words for what the camera lost, and a hint when two hands are too close to tell apart. Pure: no clock, no DOM, no camera. Output only: nothing here changes
// the gate, a pause, a result or the lesson, and a notice is never a mistake. Generic: it names no App.
import { HAND_NOTICE_MS } from '../constants';
import type { HandFlags, PartStatus, RequiredPartName } from '../types/frame';

/** What each Required_Part is called to a learner. Left and right are the learner's own sides. */
export const PART_WORDS: Readonly<Record<RequiredPartName, string>> = {
  leftShoulder: 'left shoulder',
  rightShoulder: 'right shoulder',
  head: 'head',
  leftHand: 'left hand',
  rightHand: 'right hand',
};

const ORDER: readonly RequiredPartName[] = ['leftHand', 'rightHand', 'leftShoulder', 'rightShoulder', 'head'];
const HANDS: readonly RequiredPartName[] = ['leftHand', 'rightHand'];

/** The Required_Parts that the frame did not detect, in a fixed order. A part that is not required is never listed. */
export function lostRequiredParts(required: readonly RequiredPartName[], parts: Readonly<Record<RequiredPartName, PartStatus>>): RequiredPartName[] {
  return ORDER.filter((p) => required.includes(p) && parts[p]?.detected !== true);
}

const list = (words: readonly string[]): string => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/**
 * "I lost your left hand. Hold it up in front of the camera." The sentence names what was lost and says what to do about it. For hands only it says to hold them up;
 * for anything else it says to come back into view. `null` when nothing was lost.
 */
export function lostPartsText(lost: readonly RequiredPartName[]): string | null {
  if (lost.length === 0) return null;
  const names = list(lost.map((p) => `your ${PART_WORDS[p]}`));
  const it = lost.length === 1 ? 'it' : 'them';
  const onlyHands = lost.every((p) => HANDS.includes(p));
  return onlyHands ? `I lost ${names}. Hold ${it} up in front of the camera.` : `I lost ${names}. Come back into view so I can see ${it}.`;
}

/** What the coach says when two hands have been too close together for HAND_NOTICE_MS. */
export const OVERLAP_NOTICE_TEXT = 'Your hands are too close together. Move them apart a little.';

/** Whether a side is flagged because the two hands cannot be told apart (not merely held from an earlier frame). */
export function handsTooClose(flags: HandFlags | undefined): boolean {
  return flags !== undefined && (['left', 'right'] as const).some((s) => flags[s] === 'overlap' || flags[s] === 'duplicate-label');
}

/** How long the hands have been too close, and whether the hint has been given for this stretch. */
export interface OverlapNoticeState {
  readonly since: number | null;
  readonly said: boolean;
}

export const NO_OVERLAP: OverlapNoticeState = { since: null, said: false };

/**
 * One frame. The hint is due once, when the hands have been flagged as too close for at least HAND_NOTICE_MS without a clear frame in between, and again only
 * after a clear frame and a new stretch. A clear frame is a frame with no overlap or duplicate-label flag. Frames must come in time order.
 */
export function overlapNoticeStep(state: OverlapNoticeState, flags: HandFlags | undefined, t: number): { readonly state: OverlapNoticeState; readonly say: boolean } {
  if (!handsTooClose(flags)) return { state: state.since === null && !state.said ? state : NO_OVERLAP, say: false };
  const since = state.since ?? t;
  if (!state.said && t - since >= HAND_NOTICE_MS) return { state: { since, said: true }, say: true };
  return { state: state.since === since ? state : { since, said: state.said }, say: false };
}
