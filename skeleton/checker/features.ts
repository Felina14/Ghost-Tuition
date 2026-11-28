// Occlusion-aware feature helpers (hand-overlap-tracking, design.md "Feature helpers"). Generic: the skeleton knows "feature", "pose"
// and "hand", never an App or a sign. A checker that judges through these helpers can declare `occlusionAware: true`, so a window with
// an overlapping hand is not blanket-`uncertain`: each feature is judged only from frames in which it was really visible.
import { MIN_FEATURE_VISIBLE_FRAMES, POSE_CONTACT_DISTANCE, UNCERTAIN_MARGIN } from '../constants';
import type { NormalisedFrame, Point3 } from '../types/frame';
import type { CheckResult, MistakeEvent, UnseenFeature } from '../types/judging';
import { dist, isPartVisible, partPoints, type PartSpec } from './landmarks';

/** One thing a checker judges, as a named group of parts. */
export interface FeatureSpec {
  readonly name: string;
  /** What the learner would call it, for the "I couldn't see your ..." notice. */
  readonly bodyPart: string;
  readonly parts: readonly PartSpec[];
}

export type FeatureKind = 'pose' | 'hand' | 'face' | 'mixed';

export type FeatureVerdict =
  | { readonly status: 'match' }
  | { readonly status: 'uncertain' }
  | { readonly status: 'mismatch'; readonly mistake: MistakeEvent };

export type ContactState = 'contact' | 'apart' | 'unknown';

/** How well an item can be graded from its recording. */
export interface Gradeability {
  /** `full`: every feature was visible in the recording. `partial`: some were not. `demo-only`: none were. */
  readonly level: 'full' | 'partial' | 'demo-only';
  /** The features that were not visible in the recording, and so are never judged. */
  readonly ungradable: readonly UnseenFeature[];
}

const kindOfSource = (source: PartSpec['source']): Exclude<FeatureKind, 'mixed'> => (source === 'pose' ? 'pose' : source === 'face' ? 'face' : 'hand');

/** `pose` when every part is a pose part, `hand` for hand parts, `face` for face parts, `mixed` for any combination (or no parts). */
export function featureKind(feature: FeatureSpec): FeatureKind {
  const kinds = new Set(feature.parts.map((p) => kindOfSource(p.source)));
  if (kinds.size !== 1) return 'mixed';
  return [...kinds][0] as Exclude<FeatureKind, 'mixed'>;
}

/**
 * Whether the feature was really visible in this frame: every one of its parts was (`isPartVisible`). Pose parts ignore hand flags;
 * hand parts need an unflagged hand. A feature with no parts is never visible.
 */
export function isFeatureVisible(frame: NormalisedFrame, feature: FeatureSpec): boolean {
  return feature.parts.length > 0 && feature.parts.every((part) => isPartVisible(frame, part));
}

/** The frames, in order, in which the feature was visible. */
export function visibleFrames(frames: readonly NormalisedFrame[], feature: FeatureSpec): readonly NormalisedFrame[] {
  return frames.filter((frame) => isFeatureVisible(frame, feature));
}

/**
 * Judges the features of one attempt (requirements 2.7 to 2.9).
 * 1. A feature visible in fewer than MIN_FEATURE_VISIBLE_FRAMES frames is unseen.
 * 2. If any feature is unseen the result is `uncertain` with `unseen` listing them, in feature order. No other feature can produce a
 *    mistake or `correct` then.
 * 3. Otherwise `judge` is called for each feature with only the frames in which that feature was visible, so it can never see an
 *    occluded or held frame. The first `mismatch` (in feature order) is the mistake; else all `match` is `correct`; else `uncertain`.
 * With no features the result is `uncertain`: nothing was judged.
 */
export function judgeFeatures(
  frames: readonly NormalisedFrame[],
  features: readonly FeatureSpec[],
  judge: (visible: readonly NormalisedFrame[], feature: FeatureSpec) => FeatureVerdict,
): CheckResult {
  if (features.length === 0) return { status: 'uncertain' };
  const visible = features.map((feature) => visibleFrames(frames, feature));
  const unseen = features.filter((_f, i) => (visible[i] as readonly NormalisedFrame[]).length < MIN_FEATURE_VISIBLE_FRAMES).map((f) => ({ feature: f.name, bodyPart: f.bodyPart }));
  if (unseen.length > 0) return { status: 'uncertain', unseen };
  let sawUncertain = false;
  for (const [i, feature] of features.entries()) {
    const verdict = judge(visible[i] as readonly NormalisedFrame[], feature);
    if (verdict.status === 'mismatch') return { status: 'mistake', mistake: verdict.mistake };
    if (verdict.status === 'uncertain') sawUncertain = true;
  }
  return sawUncertain ? { status: 'uncertain' } : { status: 'correct' };
}

function centroid(points: readonly Point3[]): Point3 {
  const n = points.length;
  return points.reduce((c, p) => ({ x: c.x + p.x / n, y: c.y + p.y / n, z: c.z + p.z / n }), { x: 0, y: 0, z: 0 });
}

/**
 * Contact between two groups of pose landmarks (for example the two wrists), from the pose only, so it works while the hands overlap.
 * Distance (in the frame's normalised units) at or under `maxDist` is `contact`; up to `maxDist + UNCERTAIN_MARGIN` is `unknown`; beyond
 * is `apart`. `unknown` also when either part is not a visible pose part in this frame.
 */
export function contactFromPose(frame: NormalisedFrame, pair: { readonly a: PartSpec; readonly b: PartSpec }, maxDist: number = POSE_CONTACT_DISTANCE): ContactState {
  const { a, b } = pair;
  if (a.source !== 'pose' || b.source !== 'pose' || !isPartVisible(frame, a) || !isPartVisible(frame, b)) return 'unknown';
  const pa = partPoints(frame, a);
  const pb = partPoints(frame, b);
  if (!pa || !pb) return 'unknown';
  const d = dist(centroid(pa), centroid(pb));
  if (!Number.isFinite(d)) return 'unknown';
  return d <= maxDist ? 'contact' : d <= maxDist + UNCERTAIN_MARGIN ? 'unknown' : 'apart';
}

/**
 * How well an item can be graded, from its recording (requirement 2.10): the visibility rules run over the recording. A feature that
 * was not visible in the recording cannot be compared against it, so it is never judged. No features means `demo-only`.
 */
export function gradeability(recording: readonly NormalisedFrame[], features: readonly FeatureSpec[]): Gradeability {
  const ungradable = features
    .filter((f) => visibleFrames(recording, f).length < MIN_FEATURE_VISIBLE_FRAMES)
    .map((f) => ({ feature: f.name, bodyPart: f.bodyPart }));
  const level = features.length === 0 || ungradable.length === features.length ? 'demo-only' : ungradable.length === 0 ? 'full' : 'partial';
  return { level, ungradable };
}
