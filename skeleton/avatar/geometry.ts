import type { NormalisedFrame, NormalisationMode, Point3 } from '../types/frame';

export interface Segment {
  readonly a: Point3;
  readonly b: Point3;
}

export interface Geometry {
  readonly segments: readonly Segment[];
  readonly joints: readonly Point3[];
  /** A round head, drawn as a circle. */
  readonly head: { readonly x: number; readonly y: number; readonly r: number } | null;
}

/** MediaPipe pose connections for the body without face points (the head is a circle instead). */
const POSE_LINES: readonly (readonly [number, number])[] = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [17, 19], [16, 18], [16, 20], [16, 22], [18, 20],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

/** MediaPipe hand connections: thumb, four fingers and the palm. */
export const HAND_LINES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

/** Where each hand's wrist sits in hand mode, in wrist-to-knuckle units, because hand mode removes position. */
const HAND_SLOT = { left: { x: -2.4, y: 1.6 }, right: { x: 2.4, y: 1.6 } } as const;

function lines(points: readonly Point3[], pairs: readonly (readonly [number, number])[], dx = 0, dy = 0): { segments: Segment[]; joints: Point3[] } {
  const segments: Segment[] = [];
  const used = new Set<number>();
  for (const [i, j] of pairs) {
    const a = points[i];
    const b = points[j];
    if (!a || !b) continue;
    segments.push({ a: { x: a.x + dx, y: a.y + dy, z: a.z }, b: { x: b.x + dx, y: b.y + dy, z: b.z } });
    used.add(i);
    used.add(j);
  }
  const joints = [...used].map((i) => points[i] as Point3).map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z }));
  return { segments, joints };
}

function headOf(pose: readonly Point3[]): Geometry['head'] {
  const pts = pose.slice(0, 11).filter(Boolean);
  if (pts.length === 0) return null;
  const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  const ears = pose[7] && pose[8] ? Math.hypot(pose[7].x - pose[8].x, pose[7].y - pose[8].y) : 0;
  // A friendly, slightly large round skull. Falls back to 0.45 shoulder widths without ears.
  return { x, y, r: ears > 0 ? ears * 0.8 : 0.45 };
}

/**
 * Where each hand's wrist is drawn horizontally, in view units. Hand mode removes position, so without an anchor a hand is drawn in a fixed slot chosen by
 * its side; with one it is drawn where the hand is in the picture (camera-mirror-fix). Body mode ignores anchors because the pose already carries position.
 */
export interface HandAnchors {
  readonly left?: number;
  readonly right?: number;
}

/**
 * The hands of a frame as they are drawn: in `body` mode where the landmarks are, in `hand` mode moved into their
 * own slot (hand mode removes position). Used by skins that draw hands in their own way.
 */
export function placedHands(frame: NormalisedFrame, anchors?: HandAnchors): (readonly Point3[])[] {
  const out: (readonly Point3[])[] = [];
  for (const side of ['left', 'right'] as const) {
    const h = frame.hands?.[side];
    if (!h) continue;
    if (frame.mode === 'body') out.push(h);
    else out.push(h.map((p) => ({ x: p.x + (anchors?.[side] ?? HAND_SLOT[side].x), y: p.y + HAND_SLOT[side].y, z: p.z })));
  }
  return out;
}

/**
 * Turns a normalised frame into lines, joints and a head circle (pure, so it can be tested). Body
 * mode uses the pose, plus hands when present. Hand mode places each hand in its own slot.
 */
export function skeletonGeometry(frame: NormalisedFrame, anchors?: HandAnchors): Geometry {
  const segments: Segment[] = [];
  const joints: Point3[] = [];
  let head: Geometry['head'] = null;
  if (frame.mode === 'body') {
    const body = lines(frame.pose, POSE_LINES);
    segments.push(...body.segments);
    joints.push(...body.joints);
    head = headOf(frame.pose);
    for (const side of ['left', 'right'] as const) {
      const h = frame.hands?.[side];
      if (h) {
        const l = lines(h, HAND_LINES);
        segments.push(...l.segments);
        joints.push(...l.joints);
      }
    }
  } else {
    for (const side of ['left', 'right'] as const) {
      const h = frame.hands[side];
      if (h) {
        const l = lines(h, HAND_LINES, anchors?.[side] ?? HAND_SLOT[side].x, HAND_SLOT[side].y);
        segments.push(...l.segments);
        joints.push(...l.joints);
      }
    }
  }
  return { segments, joints, head };
}

/** The part of the normalised space that one half of the canvas shows, in shoulder or knuckle units. */
export interface View {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export function viewFor(mode: NormalisationMode): View {
  return mode === 'body' ? { minX: -2.6, maxX: 2.6, minY: -2, maxY: 3.6 } : { minX: -4.4, maxX: 4.4, minY: -3.2, maxY: 3.4 };
}

export interface Projection {
  readonly scale: number;
  /** Pixel position of a normalised point inside the half whose top-left is (ox, oy). */
  project(p: { readonly x: number; readonly y: number }): { x: number; y: number };
}

/** Fits a view into a rectangle, keeping the aspect ratio and centring it. Both halves use the same view, so sizes match. */
export function fitView(view: View, ox: number, oy: number, w: number, h: number): Projection {
  const vw = view.maxX - view.minX;
  const vh = view.maxY - view.minY;
  const scale = Math.min(w / vw, h / vh);
  const left = ox + (w - vw * scale) / 2;
  const top = oy + (h - vh * scale) / 2;
  return { scale, project: (p) => ({ x: left + (p.x - view.minX) * scale, y: top + (p.y - view.minY) * scale }) };
}

/** Canvas backing-store size: CSS size times min(devicePixelRatio, maxDpr), rounded (design.md). */
export function backingSize(cssWidth: number, cssHeight: number, devicePixelRatio: number, maxDpr: number): { width: number; height: number; dpr: number } {
  const dpr = Math.max(1, Math.min(devicePixelRatio || 1, maxDpr));
  return { width: Math.round(cssWidth * dpr), height: Math.round(cssHeight * dpr), dpr };
}
