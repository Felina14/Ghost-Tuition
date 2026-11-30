// STUB (camera-mirror-fix task 1.1). The real module is written in task 3.2; every function throws until then, so a test that
// reaches it fails with "not implemented" and not by accident. Do not import this from `skeleton/index.ts` yet.
import type { Side } from '../types/frame';

/** Where the raw frame sits inside the preview box, as fractions of the box. */
export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A vertical range of the frame, as fractions of its height. */
export interface ZoneRange {
  readonly bands: number;
  readonly from?: number;
  readonly to?: number;
}

const notImplemented = (name: string): never => {
  throw new Error(`not implemented: ${name} (camera-mirror-fix task 3.2)`);
};

/** The preview is mirrored by default. Moves to `skeleton/constants.ts` in task 3.1. */
export const MIRRORED_PREVIEW = true;
/** Moves to `skeleton/constants.ts` in task 3.1. */
export const HANDEDNESS_SWAPPED_FOR_UNMIRRORED_INPUT = false;

export const toDisplayX = (_xRaw: number, _mirrored: boolean): number => notImplemented('toDisplayX');
export const sideOfRawX = (_xRaw: number): Side | null => notImplemented('sideOfRawX');
export const sideOfDisplayX = (_xDisplay: number, _mirrored: boolean): Side | null => notImplemented('sideOfDisplayX');
export const zoneIndexAtRawX = (_xRaw: number, _zoneCount: number): number | null => notImplemented('zoneIndexAtRawX');
export const displayBand = (_zoneIndex: number, _zoneCount: number, _mirrored: boolean): readonly [number, number] => notImplemented('displayBand');
export const frameRect = (_streamAspect: number | null, _boxAspect: number): FrameRect => notImplemented('frameRect');
export const rawXToBoxX = (_xRaw: number, _rect: FrameRect, _mirrored: boolean): number => notImplemented('rawXToBoxX');
export const zoneAt = (_xRaw: number, _yRaw: number, _zones: ZoneRange): number | null => notImplemented('zoneAt');
