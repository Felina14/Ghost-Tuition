// Which pose Bones takes after a result (screens-look). Chosen from the structured status only, never from model text (correctness.md).
import type { CheckStatus } from '../../types/judging';

export type CoachPose = 'nod' | 'tilt' | 'none';

/** What the coach reacts to: a check status, or a tracking loss. */
export type PoseEvent = CheckStatus | 'tracking-loss';

/** `correct` nods, `mistake` tilts the head, `uncertain` and a tracking loss do nothing (they are never a mistake). Total over the union. */
export function poseFor(event: PoseEvent): CoachPose {
  switch (event) {
    case 'correct':
      return 'nod';
    case 'mistake':
      return 'tilt';
    case 'uncertain':
    case 'tracking-loss':
      return 'none';
  }
}
