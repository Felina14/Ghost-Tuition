// The one coordinate convention (camera-mirror-fix design, "The convention"). Pure functions, no DOM. Every consumer that needs to know which side a point is
// on, which zone it falls in, or where it is drawn goes through this module. Nothing else in the skeleton or in an app flips x for a landmark, a band or a zone.
//
//   Raw frame        What the tracker sees. Not mirrored. `xRaw` runs 0 to 1, left to right in the image. The learner's RIGHT hand is on the image's LEFT
//                    (small x), because the camera faces the learner.
//   Displayed frame  What the learner sees (the preview). Mirrored like a mirror: `xDisplay = 1 - xRaw` when `mirrored` is true. The learner's right hand
//                    appears on the right of the preview (xDisplay above 0.5).
//   Side             The learner's own `left` or `right` hand, whatever the preview does. Mirroring is a drawing choice and never changes a side.
//   Zone index       Zone 0 is the learner's right: the image-left third of the raw frame, the right third of the mirrored preview. A manifest lists its
//                    bands from zone 0, the learner's right (a counting app may call it the ones place).
//   Border           A point within SIDE_BORDER_TOLERANCE of a side edge (0.5) or a zone edge is undecided and gives `null`. Callers treat `null` as "not
//                    decided": no zone, no event, `uncertain` where a result is needed (correctness.md). It is never a mistake.
import { HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT, MIRRORED_PREVIEW, SIDE_BORDER_TOLERANCE, STREAM_ASPECT_FALLBACK, STREAM_ASPECT_MAX, STREAM_ASPECT_MIN } from '../constants';
import type { Side } from '../types/frame';

export { HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT, MIRRORED_PREVIEW };

/** Where the raw frame sits inside the preview box, as fractions of the box. The whole box when the box has the stream's shape. */
export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The zones of a guide: how many bands, and the part of the frame height they cover (fractions, default the whole height). */
export interface ZoneRange {
  readonly bands: number;
  readonly from?: number;
  readonly to?: number;
}

/** Whether the preview the learner sees is mirrored (MIRRORED_PREVIEW), for an app that words a hint by what the learner sees. */
export function displayIsMirrored(): boolean {
  return MIRRORED_PREVIEW;
}

/** The x a raw-frame x has on the preview. The only flip in the skeleton. */
export function toDisplayX(xRaw: number, mirrored: boolean): number {
  return mirrored ? 1 - xRaw : xRaw;
}

/** The learner's side of a raw-frame x: the image's left is the learner's right. `null` for a non-finite x or one within the border of the middle. */
export function sideOfRawX(xRaw: number): Side | null {
  if (!Number.isFinite(xRaw) || Math.abs(xRaw - 0.5) < SIDE_BORDER_TOLERANCE) return null;
  return xRaw < 0.5 ? 'right' : 'left';
}

/** The learner's side of a point on the preview. The flip is its own inverse, so this is `sideOfRawX` of the raw x behind the displayed one. */
export function sideOfDisplayX(xDisplay: number, mirrored: boolean): Side | null {
  return sideOfRawX(toDisplayX(xDisplay, mirrored));
}

/** The zone a raw-frame x falls in, `0` for the learner's right. `null` for a bad input or a point within the border of an edge between two zones. */
export function zoneIndexAtRawX(xRaw: number, zoneCount: number): number | null {
  if (!Number.isFinite(xRaw) || !Number.isInteger(zoneCount) || zoneCount < 1) return null;
  const x = Math.min(1, Math.max(0, xRaw));
  for (let k = 1; k < zoneCount; k++) if (Math.abs(x - k / zoneCount) < SIDE_BORDER_TOLERANCE) return null;
  return Math.min(zoneCount - 1, Math.floor(x * zoneCount));
}

/** Where band `zoneIndex` of `zoneCount` is drawn on the preview, as `[left, right]` fractions of the width. Band 0 is the rightmost when mirrored. */
export function displayBand(zoneIndex: number, zoneCount: number, mirrored: boolean): readonly [number, number] {
  const lo = toDisplayX(zoneIndex / zoneCount, mirrored);
  const hi = toDisplayX((zoneIndex + 1) / zoneCount, mirrored);
  return lo <= hi ? [lo, hi] : [hi, lo];
}

/**
 * Where the raw frame sits inside a box of `boxAspect` (width over height) when the frame is contained, not cropped: the whole box when the shapes match,
 * otherwise centred with bars at the sides or at the top and bottom. A missing stream aspect uses STREAM_ASPECT_FALLBACK; a stream aspect is held between
 * STREAM_ASPECT_MIN and STREAM_ASPECT_MAX. A bad box aspect gives the whole box.
 */
export function frameRect(streamAspect: number | null, boxAspect: number): FrameRect {
  const whole: FrameRect = { x: 0, y: 0, w: 1, h: 1 };
  if (!Number.isFinite(boxAspect) || boxAspect <= 0) return whole;
  const raw = streamAspect !== null && Number.isFinite(streamAspect) && streamAspect > 0 ? streamAspect : STREAM_ASPECT_FALLBACK;
  const a = Math.min(STREAM_ASPECT_MAX, Math.max(STREAM_ASPECT_MIN, raw));
  if (a >= boxAspect) {
    const h = boxAspect / a;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
  }
  const w = a / boxAspect;
  return { x: (1 - w) / 2, y: 0, w, h: 1 };
}

/** Where a raw-frame x lands in the preview box, as a fraction of the box width: flipped inside the frame when mirrored, then placed by the frame rect. */
export function rawXToBoxX(xRaw: number, rect: FrameRect, mirrored: boolean): number {
  return rect.x + toDisplayX(xRaw, mirrored) * rect.w;
}

/** The zone at a raw point, or `null` when the point is outside the vertical range of the guide or within the border of a zone edge. */
export function zoneAt(xRaw: number, yRaw: number, zones: ZoneRange): number | null {
  const from = zones.from ?? 0;
  const to = zones.to ?? 1;
  if (!Number.isFinite(yRaw) || yRaw < from || yRaw > to) return null;
  return zoneIndexAtRawX(xRaw, zones.bands);
}
