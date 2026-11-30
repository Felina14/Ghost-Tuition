// Test helpers for the App: synthetic right-hand frames (design.md "Testing Strategy"). Not shipped code.
import type { HandFlag, InterpreterInput, Landmark, LandmarkFrame, NormalisedFrame, Point3, RequiredPartName } from '../../../skeleton/index';
import type { AirInput } from '../airGesture';
import type { Finger } from '../types';

/** Raw image units per palm length. A palm of 9 cm seen from about 40 cm fills about 0.2 of the image height. */
export const RAW_PER_UNIT = 0.2;
/** Frame spacing: 20 fps, the tracker's target rate. */
export const FRAME_MS = 50;

/** Resting wrist-relative positions of the hand (unit: wrist to middle knuckle). Image y grows downward, so fingers point to negative y. */
const REST: readonly Point3[] = (() => {
  const pts: Point3[] = [{ x: 0, y: 0, z: 0 }];
  const tips: Record<number, Point3> = {
    4: { x: -0.6, y: -0.7, z: 0 },
    8: { x: -0.25, y: -1.9, z: 0 },
    12: { x: 0, y: -2, z: 0 },
    16: { x: 0.25, y: -1.9, z: 0 },
    20: { x: 0.5, y: -1.6, z: 0 },
  };
  const base: Record<number, number> = { 1: 4, 2: 4, 3: 4, 5: 8, 6: 8, 7: 8, 9: 12, 10: 12, 11: 12, 13: 16, 14: 16, 15: 16, 17: 20, 18: 20, 19: 20 };
  for (let i = 1; i <= 20; i++) {
    const tip = tips[i] ?? tips[base[i] as number];
    const f = tips[i] ? 1 : (i % 4) / 4 + 0.1;
    pts.push({ x: (tip as Point3).x * f, y: (tip as Point3).y * f, z: 0 });
  }
  return pts;
})();

/** Landmark index of the tip a finger name stands for in these helpers. "other" is the ring finger. */
export const FINGER_TIP: Readonly<Record<Finger, number>> = { thumb: 4, index: 8, other: 16 };
/** Resting wrist-relative y of the tip each finger name stands for. */
export const REST_TIP_Y: Readonly<Record<Finger, number>> = { thumb: -0.7, index: -1.9, other: -1.9 };
/** Resting wrist-relative x of the tip each finger name stands for. */
export const REST_TIP_X: Readonly<Record<Finger, number>> = { thumb: -0.6, index: -0.25, other: 0.25 };
/** Image-x centre of each Air_Zone (rod 0 is the image-left third). */
export const ZONE_X: readonly [number, number, number] = [1 / 6, 1 / 2, 5 / 6];

export interface HandFrameOptions {
  readonly t: number;
  /** Extra displacement (wrist-relative units) per landmark index, added to the resting hand. */
  readonly tips?: Readonly<Record<number, readonly [number, number, number]>>;
  /** Raw image position of the wrist. */
  readonly wristRaw?: readonly [number, number];
  readonly flags?: HandFlag;
  readonly confidence?: number;
}

const PARTS_OK = { detected: true, confidence: 1 } as const;
const PARTS: Record<RequiredPartName, { detected: boolean; confidence: number }> = { leftShoulder: PARTS_OK, rightShoulder: PARTS_OK, head: PARTS_OK, leftHand: PARTS_OK, rightHand: PARTS_OK };

/** A matching Raw_Frame and hand-mode Normalised_Frame of the right hand, built from one set of wrist-relative landmarks. */
export function handFrame(o: HandFrameOptions): { readonly raw: LandmarkFrame; readonly normalised: NormalisedFrame; readonly input: AirInput } {
  const [wx, wy] = o.wristRaw ?? [0.5, 0.7];
  const norm: Point3[] = REST.map((p, i) => {
    const d = o.tips?.[i];
    return d ? { x: p.x + d[0], y: p.y + d[1], z: p.z + d[2] } : p;
  });
  const raw: Landmark[] = norm.map((p) => ({ x: wx + p.x * RAW_PER_UNIT, y: wy + p.y * RAW_PER_UNIT, z: p.z, visibility: 1 }));
  const confidence = o.confidence ?? 1;
  const flags = o.flags !== undefined ? { handFlags: { right: o.flags } } : {};
  return {
    raw: { t: o.t, aspect: 4 / 3, confidence, lowConfidence: confidence < 0.5, hands: { right: raw }, parts: PARTS, ...flags },
    normalised: { mode: 'hand', t: o.t, confidence, hands: { right: norm }, ...flags },
    input: { t: o.t, norm, raw },
  };
}

export interface GestureOptions {
  /** Raw image y of the moving fingertip at rest. Below 0.5 is the upper region. Default 0.7 (lower region). */
  readonly tipStartY?: number;
  /** Raw image x of the moving fingertip at rest, instead of the middle of the zone (to start a gesture on an edge). */
  readonly tipStartX?: number;
  readonly startT?: number;
  readonly restFrames?: number;
  readonly rampFrames?: number;
  /** Rest frames after the move; enough to settle by default. */
  readonly settleFrames?: number;
  /** Extra displacement of the other fingertips (wrist-relative units, along y). */
  readonly others?: Readonly<Partial<Record<Finger, number>>>;
}

/**
 * The frames of one push or pull: rest, a ramp in which fingertip `finger` moves by (dx, dy) wrist-relative units, then rest again.
 * The hand sits in the Air_Zone `zone` (0 to 2). Other fingers move along y by `others`.
 */
export function gestureFrames(finger: Finger, dx: number, dy: number, zone: 0 | 1 | 2, opts: GestureOptions = {}): AirInput[] {
  const startT = opts.startT ?? 0;
  const restFrames = opts.restFrames ?? 4;
  const ramp = opts.rampFrames ?? 6;
  const settle = opts.settleFrames ?? 6;
  const tipStartY = opts.tipStartY ?? 0.7;
  const tip = FINGER_TIP[finger];
  const restTip = REST[tip] as Point3;
  // Put the wrist where the moving tip's raw y is `tipStartY` at rest.
  const wristRaw: [number, number] = [(opts.tipStartX ?? (ZONE_X[zone] as number)) - restTip.x * RAW_PER_UNIT, tipStartY - restTip.y * RAW_PER_UNIT];
  const out: AirInput[] = [];
  const total = restFrames + ramp + settle;
  for (let k = 0; k < total; k++) {
    const f = k < restFrames ? 0 : Math.min(1, (k - restFrames + 1) / ramp);
    const tips: Record<number, readonly [number, number, number]> = {};
    for (const name of ['thumb', 'index', 'other'] as const) {
      const extra = opts.others?.[name];
      if (name === finger) tips[FINGER_TIP[name]] = [dx * f, dy * f, 0];
      else if (extra !== undefined) tips[FINGER_TIP[name]] = [0, extra * f, 0];
    }
    out.push(handFrame({ t: startT + k * FRAME_MS, tips, wristRaw }).input);
  }
  return out;
}

/** An Interpreter frame input made from a detector input (the same right-hand landmarks, a good frame). */
export function toFrameInput(a: AirInput, o: { readonly flags?: HandFlag; readonly lowConfidence?: boolean; readonly noRightHand?: boolean } = {}): Extract<InterpreterInput, { kind: 'frame' }> {
  const flags = o.flags !== undefined ? { handFlags: { right: o.flags } } : {};
  const lowConfidence = o.lowConfidence === true;
  const hands = o.noRightHand === true ? { left: a.raw } : { right: a.raw };
  const nhands = o.noRightHand === true ? { left: a.norm } : { right: a.norm };
  const confidence = lowConfidence ? 0.2 : 1;
  return {
    kind: 'frame',
    t: a.t,
    raw: { t: a.t, aspect: 4 / 3, confidence, lowConfidence, hands, parts: PARTS, ...flags },
    normalised: { mode: 'hand', t: a.t, confidence, hands: nhands, ...flags },
  };
}
