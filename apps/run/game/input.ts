/** A lane request for one step: -1 left, 1 right. */
export type Move = -1 | 1;

/** Keys that move left: the left arrow, A and a. */
const LEFT_KEYS: readonly string[] = ['ArrowLeft', 'a', 'A'];
/** Keys that move right: the right arrow, D and d. */
const RIGHT_KEYS: readonly string[] = ['ArrowRight', 'd', 'D'];

/**
 * The lane move for a key press, or null. A held key (`repeat`) is ignored, so one press moves one lane and holding a key
 * never skips lanes (Req 4.1).
 */
export function moveFromKey(key: string, repeat: boolean): Move | null {
  if (repeat) return null;
  if (LEFT_KEYS.includes(key)) return -1;
  if (RIGHT_KEYS.includes(key)) return 1;
  return null;
}

/** True for keys the game uses, held or not, so the page does not scroll while a key is held. */
export function isGameKey(key: string): boolean {
  return LEFT_KEYS.includes(key) || RIGHT_KEYS.includes(key);
}

/**
 * The lane move for a tap at `x` (0 is the left edge of the stage, 1 the right): the left half moves left and the right half
 * moves right, as the player sees it (Req 4.2). Exactly the middle, or a value that is not a number, moves nothing.
 */
export function moveFromTap(x: number): Move | null {
  if (!Number.isFinite(x) || x === 0.5) return null;
  return x < 0.5 ? -1 : 1;
}

/** Turns a tap position inside a box (client coordinates) into a share of its width, or null for an empty box. */
export function shareAcross(clientX: number, box: { readonly left: number; readonly width: number }): number | null {
  if (!(box.width > 0)) return null;
  return Math.min(1, Math.max(0, (clientX - box.left) / box.width));
}
