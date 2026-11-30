import {
  HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT,
  HAND_ASSIGN_MARGIN,
  HAND_CONTINUITY_MAX_AGE_MS,
  HAND_CONTINUITY_MAX_DX,
  HAND_LABEL_MIN_SCORE,
  HAND_OVERLAP_IOU,
  HAND_POSE_WRIST_MAX_DIST,
  HAND_WRIST,
} from '../constants';
import type { HandFlag, HandFlags, HandsOf, Landmark, Point3, Side } from '../types/frame';

/** MediaPipe's handedness label ("Left" or "Right") for one detected hand. */
export type HandednessLabel = 'Left' | 'Right';

/**
 * The learner's own side for a MediaPipe label. This is the only place the label is converted, and it follows the one constant
 * HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT (camera-mirror-fix). With the constant false the label names the subject's own hand
 * ("Left" is the learner's left), which is the literal reading of the MediaPipe documentation and what Felina's first real camera
 * test showed: the old swap made a real right hand arrive as `left`. The two-hand position rule below (the larger wrist x is the
 * left hand in the un-mirrored image) agrees with this orientation. The preview mirror never touches it. (needs human) Re-check on a
 * real camera; flip the constant if a retest disagrees.
 */
export function toAnatomicalSide(label: HandednessLabel): Side {
  const left: Side = HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT ? 'right' : 'left';
  const right: Side = HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT ? 'left' : 'right';
  return label === 'Left' ? left : right;
}

export interface DetectedHand {
  readonly label: HandednessLabel;
  /** Handedness score, 0..1. */
  readonly score: number;
  readonly landmarks: readonly Point3[];
}

/** A point in image coordinates (x and y in 0..1, before aspect correction). */
export interface ImagePoint {
  readonly x: number;
  readonly y: number;
}

/** Where a side's hand was at its last live frame. */
export interface PreviousHand {
  readonly wrist: ImagePoint;
  readonly t: number;
}

export interface HandResolveContext {
  /** Camera image width / height. */
  readonly aspect: number;
  /** Timestamp of this frame, in the same time base as `previous`. */
  readonly t: number;
  /** Pose wrists, only those with visibility at or above CONFIDENCE_THRESHOLD. */
  readonly poseWrists?: { readonly left?: ImagePoint; readonly right?: ImagePoint };
  /** Last live wrist position per side. */
  readonly previous?: { readonly left?: PreviousHand; readonly right?: PreviousHand };
}

export interface ResolvedHands {
  readonly hands: HandsOf<Landmark>;
  /** Sides that are duplicate-label or overlapping. Held sides are added later by the hold step. */
  readonly flags: HandFlags;
  /** True when this frame itself has overlapping hands (IoU at or above HAND_OVERLAP_IOU, or two sides too close to call). */
  readonly overlap: boolean;
}

function clamp01(x: number): number {
  if (!(x > 0)) return 0;
  return x > 1 ? 1 : x;
}

const SIDES: readonly Side[] = ['left', 'right'];

function wristOf(h: DetectedHand): ImagePoint {
  const p = h.landmarks[HAND_WRIST];
  return { x: p?.x ?? Number.NaN, y: p?.y ?? Number.NaN };
}

interface Candidate {
  readonly pairs: readonly (readonly [number, Side])[];
  readonly total: number;
}

/**
 * The injective assignment of hands to sides with the most pairs and, among those, the smallest total cost. `cost` returns
 * undefined for a pair that is not allowed. `ambiguous` is true when another assignment with the same number of pairs costs less
 * than HAND_ASSIGN_MARGIN more. Hands and sides are at most two each, so every assignment is enumerated.
 */
function bestAssignment(
  hands: readonly number[],
  sides: readonly Side[],
  cost: (hand: number, side: Side) => number | undefined,
): { readonly pairs: readonly (readonly [number, Side])[]; readonly ambiguous: boolean } {
  const all: Candidate[] = [];
  const used = new Set<Side>();
  const pairs: [number, Side][] = [];
  const walk = (i: number, total: number): void => {
    if (i === hands.length) {
      all.push({ pairs: pairs.slice(), total });
      return;
    }
    const hand = hands[i] as number;
    for (const side of sides) {
      if (used.has(side)) continue;
      const c = cost(hand, side);
      if (c === undefined || !Number.isFinite(c)) continue;
      used.add(side);
      pairs.push([hand, side]);
      walk(i + 1, total + c);
      pairs.pop();
      used.delete(side);
    }
    walk(i + 1, total); // this hand stays unassigned
  };
  walk(0, 0);
  let best: Candidate | undefined;
  for (const c of all) {
    if (!best || c.pairs.length > best.pairs.length || (c.pairs.length === best.pairs.length && c.total < best.total)) best = c;
  }
  if (!best || best.pairs.length === 0) return { pairs: [], ambiguous: false };
  let second: number | undefined;
  for (const c of all) {
    if (c === best || c.pairs.length !== best.pairs.length) continue;
    if (second === undefined || c.total < second) second = c.total;
  }
  return { pairs: best.pairs, ambiguous: second !== undefined && second - best.total < HAND_ASSIGN_MARGIN };
}

/** Intersection over union of the aspect-corrected bounding boxes of two landmark sets. 0 when either box or the union is empty. */
export function boxIou(a: readonly Point3[], b: readonly Point3[], aspect: number): number {
  const box = (pts: readonly Point3[]) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of pts) {
      const x = p.x * aspect;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return { x0, x1, y0, y1 };
  };
  const A = box(a);
  const B = box(b);
  const w = Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0);
  const h = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
  if (!(w > 0) || !(h > 0)) return 0;
  const inter = w * h;
  const union = (A.x1 - A.x0) * (A.y1 - A.y0) + (B.x1 - B.x0) * (B.y1 - B.y0) - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Assigns anatomical sides to the detected hands (design.md, "Label resolution"). Pure and deterministic. A hand is never dropped
 * because of a duplicate label. Tiers, each using only hands and sides still free:
 *
 * 1. Pose wrists: nearest visible pose wrist within HAND_POSE_WRIST_MAX_DIST, injective, smallest total distance. Label and score
 *    are not used. If another assignment is within HAND_ASSIGN_MARGIN the hands are too close to call and get the `overlap` flag.
 * 2. Previous frame: the last live wrist of a side, younger than HAND_CONTINUITY_MAX_AGE_MS, within HAND_CONTINUITY_MAX_DX
 *    horizontally.
 * 3. Two hands nothing else could place: the larger wrist x is the anatomical left hand (un-mirrored image). A single hand: the
 *    label's own side (`toAnatomicalSide`), only when its score is at least HAND_LABEL_MIN_SCORE and the side is free; otherwise it is omitted.
 *
 * Two hands with the same label are both flagged `duplicate-label`; two live hands whose boxes have IoU of at least
 * HAND_OVERLAP_IOU are both flagged `overlap` (which wins over `duplicate-label`). More than two detections keep the two with the
 * highest scores. Each landmark's visibility is the hand's score, clamped to 0..1.
 */
export function resolveHands(detected: readonly DetectedHand[], context: HandResolveContext): ResolvedHands {
  // Keep the two best-scoring detections, in their original order.
  let kept = detected.map((hand, order) => ({ hand, order }));
  if (kept.length > 2) {
    kept = kept
      .slice()
      .sort((a, b) => (b.hand.score === a.hand.score ? a.order - b.order : b.hand.score - a.hand.score))
      .slice(0, 2)
      .sort((a, b) => a.order - b.order);
  }
  const hs = kept.map((k) => k.hand);
  const { aspect } = context;
  const wrists = hs.map(wristOf);
  const assigned = new Map<number, Side>();
  const overlapping = new Set<number>();
  const free = (): Side[] => SIDES.filter((s) => ![...assigned.values()].includes(s));
  const unassigned = (): number[] => hs.map((_, i) => i).filter((i) => !assigned.has(i));

  // Tier 1: pose wrists.
  const poseSides = SIDES.filter((s) => context.poseWrists?.[s] !== undefined);
  if (poseSides.length > 0) {
    const r = bestAssignment(unassigned(), poseSides, (h, s) => {
      const w = wrists[h] as ImagePoint;
      const p = context.poseWrists?.[s] as ImagePoint;
      const d = Math.hypot((w.x - p.x) * aspect, w.y - p.y);
      return d <= HAND_POSE_WRIST_MAX_DIST ? d : undefined;
    });
    for (const [h, s] of r.pairs) {
      assigned.set(h, s);
      if (r.ambiguous) overlapping.add(h);
    }
  }

  // Tier 2: continuity with the previous frame.
  const continuous = free().filter((s) => {
    const prev = context.previous?.[s];
    return prev !== undefined && context.t - prev.t >= 0 && context.t - prev.t < HAND_CONTINUITY_MAX_AGE_MS;
  });
  if (continuous.length > 0 && unassigned().length > 0) {
    const r = bestAssignment(unassigned(), continuous, (h, s) => {
      const dx = Math.abs(((wrists[h] as ImagePoint).x - (context.previous?.[s] as PreviousHand).wrist.x) * aspect);
      return dx <= HAND_CONTINUITY_MAX_DX ? dx : undefined;
    });
    for (const [h, s] of r.pairs) assigned.set(h, s);
  }

  // Tier 3: horizontal order for two hands, the label's own side for one.
  const rest = unassigned();
  if (rest.length === 2 && free().length === 2) {
    const [a, b] = rest as [number, number];
    const ax = (wrists[a] as ImagePoint).x;
    const bx = (wrists[b] as ImagePoint).x;
    // Equal x (identical wrists): the first hand keeps the side its own label says.
    const aIsLeft = ax === bx || Number.isNaN(ax) || Number.isNaN(bx) ? toAnatomicalSide((hs[a] as DetectedHand).label) === 'left' : ax > bx;
    assigned.set(a, aIsLeft ? 'left' : 'right');
    assigned.set(b, aIsLeft ? 'right' : 'left');
  } else {
    for (const i of rest) {
      const h = hs[i] as DetectedHand;
      const side = toAnatomicalSide(h.label);
      if (h.score >= HAND_LABEL_MIN_SCORE && free().includes(side)) assigned.set(i, side);
    }
  }

  const hands: { left?: readonly Landmark[]; right?: readonly Landmark[] } = {};
  const flags: { left?: HandFlag; right?: HandFlag } = {};
  for (const [i, side] of assigned) {
    const h = hs[i] as DetectedHand;
    const visibility = clamp01(h.score);
    hands[side] = h.landmarks.map((p) => ({ x: p.x, y: p.y, z: p.z, visibility }));
  }

  // Duplicate label: both hands of the pair are flagged. The resolved side of each is flagged.
  if (hs.length === 2 && (hs[0] as DetectedHand).label === (hs[1] as DetectedHand).label) {
    for (const side of assigned.values()) flags[side] = 'duplicate-label';
  }

  // Overlap: too close to call in tier 1, or the two boxes overlap.
  let overlap = false;
  for (const i of overlapping) {
    const side = assigned.get(i);
    if (side) flags[side] = 'overlap';
    overlap = true;
  }
  if (hands.left && hands.right && boxIou(hands.left, hands.right, aspect) >= HAND_OVERLAP_IOU) {
    flags.left = 'overlap';
    flags.right = 'overlap';
    overlap = true;
  }
  return { hands, flags, overlap };
}

/**
 * Assigns anatomical sides with no pose and no previous frame. A thin wrapper over `resolveHands`; kept for callers and tests that
 * only need the hands. Hands are no longer dropped for a duplicate label (hand-overlap-tracking).
 */
export function labelHands(detected: readonly DetectedHand[]): HandsOf<Landmark> {
  return resolveHands(detected, { aspect: 1, t: 0 }).hands;
}
