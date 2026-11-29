import type { CoachSkinId } from './coach';

export type { RecapStyle } from '../voice/events';
import type { RecapStyle } from '../voice/events';

/** A read-only summary of one lesson session. It holds labels and counts only. */
export interface SessionRecap {
  readonly lessonId: string;
  readonly coach: CoachSkinId;
  /** Item labels, manifest order. */
  readonly learned: readonly string[];
  /** Item labels attempted but not passed, manifest order. */
  readonly practise: readonly string[];
  readonly totals: { readonly attempts: number; readonly mistakes: number };
  /** The mistake codes of each item to practise, for a recap that names the usual fault. Labels and fixed codes only. */
  readonly practiseDetail?: readonly PractiseDetail[];
}

export interface PractiseDetail {
  readonly label: string;
  readonly codes: readonly string[];
}

/** What an App's recap generator returns. `creativeStyle` asks for a creative text through the relay. */
export interface RecapRequest {
  readonly plainText: string;
  readonly creativeStyle?: RecapStyle;
  /**
   * Optional. A beat to play under the recap when the learner asks, in beats per minute (BEAT_MIN_BPM to BEAT_MAX_BPM). Only the tempo is
   * the App's: the pattern, the volume and the fade are the Skeleton's. A value that is not a number in range is ignored.
   */
  readonly beatBpm?: number;
}

/** Optional, pure: reads no clock, camera, microphone, network or Lesson_Engine. */
export type RecapGenerator = (recap: SessionRecap) => RecapRequest;
