// Ghost Writer types (design.md "Template matching", "Stroke Checker", "Say Checker", "Data Models"). All readonly and serialisable, no `any`.
import type { Item, NormalisedStrokes, SessionRecap, RecapRequest, SpeechLanguage } from '../../skeleton/index';

export type { Item, NormalisedStrokes, SessionRecap, RecapRequest, SpeechLanguage };

/** A point of a Template stroke, in the unit square (x, y), the longer side of the whole Glyph being 1. */
export type Point = readonly [number, number];

/** One authored stroke: its points in drawing order, and the caption for the guide and the hint ("Start at the dot and go down"). */
export interface TemplateStroke {
  readonly points: readonly Point[];
  readonly says?: string;
}

/** The strokes of one Glyph, in the order they are written. */
export type Template = readonly TemplateStroke[];

export type DirectionClass = 'symmetric' | 'directional' | 'weak';

export type UncertainReason = 'empty' | 'too-small' | 'too-many' | 'unclear' | 'direction-unclear';
export type MistakeDetail = 'reversed' | 'swapped' | 'extra' | 'missing' | 'other';
export type MistakeCode = 'stroke-order' | 'stroke-count' | 'shape';

/** What `matchCell` returns for one Cell. The Checker turns it into a Check_Result. */
export type MatchOutcome =
  | { readonly status: 'correct' }
  | { readonly status: 'uncertain'; readonly reason: UncertainReason }
  | { readonly status: 'mistake'; readonly code: MistakeCode; readonly stroke?: number; readonly detail: MistakeDetail };

/**
 * What the Skeleton's ordered steps (G1) pass as the second argument of `targetFor`. Defined here until task 6 adds the Skeleton's own
 * exported type; then this alias is replaced by the Skeleton's export.
 */
export interface StepContext {
  /** 0-based index of the current step. */
  readonly step: number;
  /** Number of steps of the Item. */
  readonly steps: number;
  readonly slot: 'stroke' | 'transcript';
  /** Mistakes recorded in the Lesson_State before this attempt, summed over the Items. Read only. */
  readonly sessionMistakes: number;
}

/** What the stroke Checker judges one Cell against. */
export interface WriteTarget {
  readonly glyph: string;
  /** Normalised Templates: the primary first, then any alternatives. */
  readonly templates: readonly Template[];
  /** The primary Template's stroke captions, by stroke index. */
  readonly says: readonly string[];
  /** True when the Lesson_State has no mistake yet in this session (the greeting hint). */
  readonly firstMistake: boolean;
}

/** What the transcript Checker judges the say-back against. */
export interface SayTarget {
  readonly forms: readonly string[];
  readonly language: SpeechLanguage;
}

/** One stroke step of an Item, validated. */
export interface StrokeStep {
  readonly label: string;
  readonly templates: readonly Template[];
}

/** An Item's validated data: its Glyph steps and its say-back target. Built by `target.ts`; `null` is returned for invalid data. */
export interface Cells {
  readonly glyphs: readonly string[];
  readonly steps: readonly StrokeStep[];
  readonly say: SayTarget;
}
