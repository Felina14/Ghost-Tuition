// STUB created by task 1.8 of the hand-overlap-tracking spec so that the bug-condition tests have a module to call.
// Every function throws until task 5.1 replaces this file with the real occlusion-aware feature helpers
// (see .kiro/specs/hand-overlap-tracking/design.md, "Feature helpers"). Not exported from skeleton/index.ts yet.
import type { NormalisedFrame } from '../types/frame';
import type { CheckResult, MistakeEvent } from '../types/judging';
import type { PartSpec } from './landmarks';

/** One thing a checker judges, as a named group of parts. */
export interface FeatureSpec {
  readonly name: string;
  /** Used when the feature could not be seen, for the coach notice. */
  readonly bodyPart: string;
  readonly parts: readonly PartSpec[];
}

export type FeatureKind = 'pose' | 'hand' | 'face' | 'mixed';

export type FeatureVerdict =
  | { readonly status: 'match' }
  | { readonly status: 'uncertain' }
  | { readonly status: 'mismatch'; readonly mistake: MistakeEvent };

export type ContactState = 'contact' | 'apart' | 'unknown';

const notImplemented = (name: string): never => {
  throw new Error(`${name} is not implemented yet (hand-overlap-tracking task 5.1)`);
};

export function featureKind(_feature: FeatureSpec): FeatureKind {
  return notImplemented('featureKind');
}

export function isFeatureVisible(_frame: NormalisedFrame, _feature: FeatureSpec): boolean {
  return notImplemented('isFeatureVisible');
}

export function visibleFrames(_frames: readonly NormalisedFrame[], _feature: FeatureSpec): readonly NormalisedFrame[] {
  return notImplemented('visibleFrames');
}

export function judgeFeatures(
  _frames: readonly NormalisedFrame[],
  _features: readonly FeatureSpec[],
  _judge: (visible: readonly NormalisedFrame[], feature: FeatureSpec) => FeatureVerdict,
): CheckResult {
  return notImplemented('judgeFeatures');
}

export function contactFromPose(_frame: NormalisedFrame, _pair: { readonly a: PartSpec; readonly b: PartSpec }, _maxDist?: number): ContactState {
  return notImplemented('contactFromPose');
}
