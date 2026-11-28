import type { CoachSkinId } from '../types/coach';
import { drawBones } from './bones';
import { drawGhost } from './ghost';
import type { CoachSkin } from './skin';

const BONES: CoachSkin = { id: 'bones', displayName: 'Bones', draw: drawBones };
const GHOST: CoachSkin = { id: 'ghost', displayName: 'Ghost', draw: drawGhost };

/** Exactly two skins exist. An App cannot add one: it can only name one in its manifest (Req 10.3). */
export const COACH_SKIN_IDS: readonly CoachSkinId[] = ['bones', 'ghost'];

/** Internal. Apps never call this; they set `coach` in lesson.json. */
export function getCoachSkin(id: CoachSkinId): CoachSkin {
  return id === 'ghost' ? GHOST : BONES;
}
