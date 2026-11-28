// Bones Sign types (design.md "Types"). Everything here is plain, readonly data.
import type { NormalisedFrame } from '../../skeleton/index';

/** The four places a sign may be made, as regions of the body frame (Req 1, glossary "Location_Zone"). */
export type Zone = 'forehead' | 'chin' | 'chest' | 'neutral';
export const ZONES: readonly Zone[] = ['forehead', 'chin', 'chest', 'neutral'];

/** Where a sign is in its path to release (Req 3, glossary "Pending_Status"). Only a person sets `reviewed`. */
export type SignStatus = 'pending-recording' | 'pending-review' | 'reviewed';
export const SIGN_STATUSES: readonly SignStatus[] = ['pending-recording', 'pending-review', 'reviewed'];

/** How many hands carry the meaning of a sign. */
export type HandUse = 'one' | 'two';

/** What a signer confirmed about a sign. Every field is optional and absent until a person has reviewed the sign (Req 2.4, 2.5). */
export interface SignFeatures {
  readonly location?: { readonly zone: Zone };
  readonly handshape?: { readonly say?: string };
  readonly movement?: { readonly say?: string };
  readonly face?: { readonly indices: readonly number[]; readonly say: string };
}

/** One reference recording. `id` is its manifest path, a stable name that makes the choice of the closest take independent of list order. */
export interface Take {
  readonly id: string;
  readonly frames: readonly NormalisedFrame[];
}

/** What the frame Checker judges an attempt against. */
export interface SignTarget {
  /** The id of the sign (for a question item, the sign it asks about). */
  readonly sign: string;
  /** The English gloss the learner sees and says. */
  readonly gloss: string;
  readonly status: SignStatus;
  readonly hands: HandUse;
  readonly touches: boolean;
  readonly features: SignFeatures;
  /** Sorted by `id`. */
  readonly takes: readonly Take[];
}

/** What the transcript Checker judges a spoken or typed answer against. */
export interface AnswerTarget {
  readonly sign: string;
  /** For every sign of the vocabulary: the phrases that name it (its gloss and a small fixed list of synonyms). */
  readonly answers: Readonly<Record<string, readonly string[]>>;
}

/** Which hands the learner used (Req 4.4, 8). */
export type Orientation = 'right' | 'left' | 'both' | 'none';
