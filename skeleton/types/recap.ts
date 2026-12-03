import type { CoachSkinId } from './coach';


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

/** What an App's recap generator returns: the plain recap text (lean-skeleton removed the relay's creative recap). */
export interface RecapRequest {
  readonly plainText: string;
}

/** Optional, pure: reads no clock, camera, microphone, network or Lesson_Engine. */
export type RecapGenerator = (recap: SessionRecap) => RecapRequest;
