import type { HandsOf, Point3 } from '../types/frame';
import type { Recording, RecordingFrame } from '../types/lesson';

const point = (p: Point3): Point3 => ({ x: p.x, y: p.y, z: p.z });
const points = (ps: readonly Point3[]): Point3[] => ps.map(point);

function hands(h: HandsOf<Point3>): Record<string, Point3[]> {
  return { ...(h.left ? { left: points(h.left) } : {}), ...(h.right ? { right: points(h.right) } : {}) };
}

function frame(f: RecordingFrame): Record<string, unknown> {
  return {
    t: f.t,
    ...(f.pose ? { pose: points(f.pose) } : {}),
    ...(f.hands ? { hands: hands(f.hands) } : {}),
    ...(f.face ? { face: points(f.face) } : {}),
    ...(f.handFlags ? { handFlags: { ...(f.handFlags.left ? { left: f.handFlags.left } : {}), ...(f.handFlags.right ? { right: f.handFlags.right } : {}) } } : {}),
  };
}

/**
 * Canonical Recording JSON (Req 9.1): keys in a fixed order (the optional `meta` last), numbers at full double precision,
 * compact text with a trailing newline. Equal Recordings always give equal text (Req 9.5).
 */
export function serializeRecording(r: Recording): string {
  return `${JSON.stringify({
    formatVersion: r.formatVersion,
    frameRate: r.frameRate,
    mode: r.mode,
    hasGap: r.hasGap,
    frames: r.frames.map(frame),
    ...(r.meta && (r.meta.take !== undefined || r.meta.signer !== undefined) ? { meta: { ...(r.meta.take !== undefined ? { take: r.meta.take } : {}), ...(r.meta.signer !== undefined ? { signer: r.meta.signer } : {}) } } : {}),
  })}\n`;
}
