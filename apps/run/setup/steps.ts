import type { TapPoint } from '../../../skeleton/index';
import { CROSSHAIR_SHIFT_FACTOR, CROSSHAIR_STEP } from './constants';

/** What a tap picks out of the photo. */
export type Role = 'hero' | 'monster' | 'treasure';

/** The order of the three taps (Req 2.3). */
export const ROLES: readonly Role[] = ['hero', 'monster', 'treasure'];

/** The role the next tap is for, or null when all three are placed. */
export function currentRole(taps: readonly TapPoint[]): Role | null {
  return ROLES[taps.length] ?? null;
}

export function isComplete(taps: readonly TapPoint[]): boolean {
  return taps.length >= ROLES.length;
}

/** Adds a tap. Ignored (same list) once all three are placed. */
export function addTap(taps: readonly TapPoint[], tap: TapPoint): readonly TapPoint[] {
  return isComplete(taps) ? taps : [...taps, tap];
}

/** Removes the last tap and returns to that step (Req 2.4). An empty list stays empty. */
export function undoLast(taps: readonly TapPoint[]): readonly TapPoint[] {
  return taps.slice(0, -1);
}

/**
 * A new list with the item at `index` replaced and every other item the very same object (photo-run-polish Req 11.2). An index outside the
 * list gives the list unchanged.
 */
export function replaceAt<T>(list: readonly T[], index: number, item: T): readonly T[] {
  if (!Number.isInteger(index) || index < 0 || index >= list.length) return list;
  return list.map((v, i) => (i === index ? item : v));
}

/** The prompt while one sticker is being redone (Req 11.3). */
export function redoPromptFor(role: Role): string {
  return `Tap the ${role} again. Press Escape to keep the old one.`;
}

/** The accessible name of a slot's "Tap again" button, with its role (Req 11.1). */
export function tapAgainLabel(role: Role): string {
  return `Tap again for the ${role}`;
}

/** The text prompt for a step, shown in the speech bubble (Req 2.3). */
export function promptFor(role: Role | null): string {
  switch (role) {
    case 'hero':
      return 'Step 1 of 3. Tap your hero, the one who will run.';
    case 'monster':
      return 'Step 2 of 3. Tap a monster to dodge.';
    case 'treasure':
      return 'Step 3 of 3. Tap a treasure to grab.';
    case null:
      return 'All three are ready.';
  }
}

export function roleLabel(role: Role): string {
  return role === 'hero' ? 'Hero' : role === 'monster' ? 'Monster' : 'Treasure';
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** The arrow-key direction of a `KeyboardEvent.key`, or null. */
export function arrowDirection(key: string): { readonly dx: -1 | 0 | 1; readonly dy: -1 | 0 | 1 } | null {
  switch (key) {
    case 'ArrowLeft':
      return { dx: -1, dy: 0 };
    case 'ArrowRight':
      return { dx: 1, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: -1 };
    case 'ArrowDown':
      return { dx: 0, dy: 1 };
    default:
      return null;
  }
}

/** Moves the crosshair by CROSSHAIR_STEP (times CROSSHAIR_SHIFT_FACTOR with Shift), staying inside the photo (0..1). */
export function moveCrosshair(pos: TapPoint, dir: { readonly dx: number; readonly dy: number }, shift: boolean): TapPoint {
  const step = CROSSHAIR_STEP * (shift ? CROSSHAIR_SHIFT_FACTOR : 1);
  return { x: clamp01(pos.x + dir.dx * step), y: clamp01(pos.y + dir.dy * step) };
}

/** Turns a click position inside a box into a tap (0..1), or null for an empty box. */
export function tapFromClick(clientX: number, clientY: number, box: { readonly left: number; readonly top: number; readonly width: number; readonly height: number }): TapPoint | null {
  if (!(box.width > 0) || !(box.height > 0)) return null;
  return { x: clamp01((clientX - box.left) / box.width), y: clamp01((clientY - box.top) / box.height) };
}
