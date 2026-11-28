// The frame Checker (design.md "Frame Checker", Req 3.4, 4.1 to 4.11, 5.1 to 5.5, 6.1 to 6.5, 7.1 to 7.5, 8.1 to 8.3).
// It judges one isolated sign from a window of Normalised_Frames against the sign's takes, and names the first thing that is wrong. It is pure: the same
// frames and target give the same result, and it reads no clock, no random number, no network and no model output.
// It declares itself `occlusionAware`: it judges through the Skeleton's feature helpers, which hand each judge only the frames in which that feature
// was really seen, so a held, overlapping or duplicate-label hand can never decide a handshape (Req 6.1 to 6.3). It never reads `frame.hands` itself.
import { CONFIDENCE_THRESHOLD, POSE_LEFT_WRIST, POSE_RIGHT_WRIST, closestTake, judgeFeatures } from '../../skeleton/index';
import type { Checker, CheckResult, FeatureSpec, FeatureVerdict, NormalisedFrame } from '../../skeleton/index';
import { MIN_TAKES } from './constants';
import { faceVerdict } from './face';
import { featureSpecs, movementParts, movementVerdict } from './features';
import { handshapeVerdict } from './handshape';
import { HINTS } from './hints';
import { contactVerdict, locationVerdict } from './location';
import { mirrorFrame } from './mirror';
import { orientationOf } from './orientation';
import type { SignTarget } from './types';

const UNCERTAIN: CheckResult = { status: 'uncertain' };
const MATCH: FeatureVerdict = { status: 'match' };
const MAYBE: FeatureVerdict = { status: 'uncertain' };

/** What a judge saw: for the tests only. The Checker calls the hook, if given, and ignores what it does. */
export interface JudgeEvent {
  readonly feature: string;
  /** The id of the closest take the judgement used, or null when there was none (`hand` does not use one). */
  readonly take: string | null;
  /** The frames the feature was seen in, which are the only ones the judge got. */
  readonly visible: readonly NormalisedFrame[];
  readonly verdict: FeatureVerdict;
}

/** The location feature when a sign has no confirmed zone but its hands must touch: it rests on the two wrists only. */
const CONTACT_ONLY: FeatureSpec = {
  name: 'location',
  bodyPart: 'hands',
  parts: [
    { name: 'right wrist', source: 'pose', indices: [POSE_RIGHT_WRIST] },
    { name: 'left wrist', source: 'pose', indices: [POSE_LEFT_WRIST] },
  ],
};

/**
 * The specs the Checker judges with: the feature list of the design, except that a one-handed sign needs only the signing wrist for `hand` (the other hand may
 * be out of view without hiding the sign), and a two-handed touching sign with no confirmed zone still gets a `location` feature, so that contact is judged.
 */
function specsFor(target: SignTarget): readonly FeatureSpec[] {
  const base = featureSpecs(target, 'right');
  const out: FeatureSpec[] = [];
  for (const spec of base) {
    if (spec.name === 'hand' && target.hands === 'one') out.push({ ...spec, parts: spec.parts.slice(0, 1) });
    else out.push(spec);
    if (spec.name === 'hand' && target.touches && target.hands === 'two' && !target.features.location) out.push(CONTACT_ONLY);
  }
  return out;
}

/** Makes a Checker. `onJudge` is a hook for tests; production code uses `checker` below. */
export function createSignChecker(onJudge?: (event: JudgeEvent) => void): Checker<SignTarget | null> {
  return {
    occlusionAware: true,
    check(input: readonly NormalisedFrame[], target: SignTarget | null): CheckResult {
      // 1. Nothing to judge against: no target, or fewer takes than MIN_TAKES. Never a verdict (Req 3.4, 5.3).
      if (!target || target.takes.length < MIN_TAKES) return UNCERTAIN;
      // Frames below CONFIDENCE_THRESHOLD are not delivered by the gate; if one gets here it is left out, never judged (Req 7.5).
      const frames = input.filter((f) => f.confidence >= CONFIDENCE_THRESHOLD);

      // 2. Which hands were used (pose only). A window with no raised hand, or a needed hand not seen, is `uncertain`; the wrong number of hands is a mistake.
      const hands = orientationOf(frames, target.hands).decision;
      if (hands.kind === 'uncertain') return hands.unseen ? { status: 'uncertain', unseen: hands.unseen } : UNCERTAIN;
      // The wrong number of hands is decided from the pose wrists, which were seen, so it is certain even when the other features could not be seen
      // (a two-handed sign made with one hand has no second hand to see). `hand` is also the first feature in the priority order (Req 4.2).
      if (hands.kind === 'hand-count') return { status: 'mistake', mistake: HINTS['sign.hand']({ expected: hands.expected, actual: hands.actual }) };

      // 3. A sign made with the left hand is judged mirrored, against the same takes (Req 8.1).
      const used = hands.mirrored ? frames.map(mirrorFrame) : frames;

      // 4. The closest take, chosen once and only when a feature needs it, so the unseen decision comes first. It serves every feature and every hint (Req 5.2, 5.5).
      type Chosen = { readonly id: string; readonly frames: readonly NormalisedFrame[] } | null;
      let chosen: Chosen | undefined;
      const closest = (): Chosen => {
        if (chosen === undefined) {
          const found = closestTake(used, target.takes.map((t) => ({ key: t.id, frames: t.frames })), { parts: movementParts(target.hands) });
          const take = found.best ? target.takes.find((t) => t.id === found.best?.key) : undefined;
          chosen = take ? { id: take.id, frames: take.frames } : null;
        }
        return chosen;
      };

      const judge = (visible: readonly NormalisedFrame[], spec: FeatureSpec): FeatureVerdict => {
        const verdict = judgeOne(visible, spec);
        onJudge?.({ feature: spec.name, take: spec.name === 'hand' ? null : (chosen?.id ?? null), visible, verdict });
        return verdict;
      };
      const judgeOne = (visible: readonly NormalisedFrame[], spec: FeatureSpec): FeatureVerdict => {
        if (spec.name === 'hand') return MATCH; // decided above, from the pose wrists
        const take = closest();
        if (!take) return MAYBE; // no take gave a distance (too short, a landmark missing): uncertain, never a mistake
        switch (spec.name) {
          case 'location':
            return judgeLocation(visible, target);
          case 'handshape': {
            const sides = target.hands === 'two' ? (['right', 'left'] as const) : (['right'] as const);
            let unsure = false;
            for (const side of sides) {
              const v = handshapeVerdict(visible, take.frames, side);
              if (v.status === 'mismatch') return { status: 'mismatch', mistake: HINTS['sign.handshape']({ finger: v.finger, direction: v.direction, ...(target.features.handshape?.say ? { say: target.features.handshape.say } : {}) }) };
              if (v.status === 'uncertain') unsure = true;
            }
            return unsure ? MAYBE : MATCH;
          }
          case 'movement': {
            const v = movementVerdict(visible, take.frames, target.hands);
            if (v.status === 'mismatch') return { status: 'mismatch', mistake: HINTS['sign.movement']({ part: v.part, ...(target.features.movement?.say ? { say: target.features.movement.say } : {}) }) };
            return v.status === 'match' ? MATCH : MAYBE;
          }
          case 'face': {
            const face = target.features.face;
            if (!face) return MATCH;
            const v = faceVerdict(visible, take.frames, face.indices);
            if (v.status === 'mismatch') return { status: 'mismatch', mistake: HINTS['sign.face']({ say: face.say }) };
            return v.status === 'match' ? MATCH : MAYBE;
          }
          default:
            return MAYBE;
        }
      };

      // 5. The Skeleton decides which frames each feature was seen in, makes the `unseen` decision first, and returns the first mismatch in spec order.
      return judgeFeatures(used, specsFor(target), judge);
    },
  };
}

/** The zone of the signing hand, and contact between the hands for a sign that needs it (Req 4.5, 6.6). */
function judgeLocation(visible: readonly NormalisedFrame[], target: SignTarget): FeatureVerdict {
  let unsure = false;
  const zone = target.features.location?.zone;
  if (zone) {
    const v = locationVerdict(visible, zone);
    if (v.status === 'mismatch') return { status: 'mismatch', mistake: HINTS['sign.location']({ kind: 'zone', expected: v.expected, actual: v.actual }) };
    if (v.status === 'uncertain') unsure = true;
  }
  if (target.touches && target.hands === 'two') {
    const c = contactVerdict(visible);
    if (c.status === 'mismatch') return { status: 'mismatch', mistake: HINTS['sign.location']({ kind: 'contact' }) };
    if (c.status === 'uncertain') unsure = true;
  }
  return unsure ? MAYBE : MATCH;
}

/** The registered Checker. */
export const checker: Checker<SignTarget | null> = createSignChecker();
