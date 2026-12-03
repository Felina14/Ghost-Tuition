import type { CoachSkinId } from '../types/coach';

/**
 * A coach character (design.md, "Coach skin"). A skin changes what the coach is called. It changes nothing else: Check_Result handling,
 * captions and the Lesson_Engine take no skin argument (Req 10.4).
 */
export interface CoachSkin {
  readonly id: CoachSkinId;
  /** What captions, labels and ARIA text call the coach, for example "Bones" or "Ghost" (Req 10.5). */
  readonly displayName: string;
}
