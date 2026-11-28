import type { CoachSkinId } from '../types/coach';
import type { CoachSkin } from './skin';

/** Drawing arrives in task 12 (rendering). Until then neither skin draws anything through this interface. */
const noDraw: CoachSkin['draw'] = () => undefined;

const BONES: CoachSkin = { id: 'bones', displayName: 'Bones', draw: noDraw };
const GHOST: CoachSkin = { id: 'ghost', displayName: 'Ghost', draw: noDraw };

/** Exactly two skins exist. An App cannot add one: it can only name one in its manifest (Req 10.3). */
export const COACH_SKIN_IDS: readonly CoachSkinId[] = ['bones', 'ghost'];

/** Internal. Apps never call this; they set `coach` in lesson.json. */
export function getCoachSkin(id: CoachSkinId): CoachSkin {
  return id === 'ghost' ? GHOST : BONES;
}
