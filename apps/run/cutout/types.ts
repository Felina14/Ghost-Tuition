/** A point in an image, as a share of its width and height (0..1). */
export interface TapPoint {
  readonly x: number;
  readonly y: number;
}

/** Why the Cutter used a rounded crop instead of the mask. */
export type FallbackReason = 'failure' | 'tiny' | 'whole_photo' | 'too_big' | 'ragged';

export type MaskVerdict =
  | { readonly kind: 'use_mask' }
  | { readonly kind: 'rounded_crop'; readonly reason: FallbackReason };

/** How many mask pixels are foreground, out of how many. */
export interface MaskStats {
  readonly foreground: number;
  readonly total: number;
}

/**
 * The shape of a cleaned mask (photo-run-polish Req 10): the share of the photo it covers, the share its bounding box covers, and
 * perimeter squared over area (`raggedRatio`, about 12.6 for a disc and higher the more ragged the edge).
 */
export interface MaskShape {
  readonly coverage: number;
  readonly bboxCoverage: number;
  readonly raggedRatio: number;
}

/** What the segmenter returned: per-pixel values in row-major order, a confidence in 0..1 (or a 0/1 category). */
export interface MaskData {
  readonly width: number;
  readonly height: number;
  readonly values: ArrayLike<number>;
}

/** Straight RGBA pixels, row-major, 4 bytes per pixel. */
export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CutRecord {
  readonly usedFallback: boolean;
  readonly reason: FallbackReason | null;
  /** Share of the photo the mask covered (0..1), or null when the segmenter gave no mask. */
  readonly maskCoverage: number | null;
}

export interface StickerResult<I = ImageBitmap> {
  readonly sticker: I;
  /** The thresholded mask as a grey-scale image, also when it was rejected. Null when the segmenter gave none. */
  readonly mask: I | null;
  readonly record: CutRecord;
  /** The cleaned mask as a grey-scale image, for the dev check page. Absent or null when there was none. */
  readonly cleanedMask?: I | null;
  /** The shape of the cleaned mask the verdict judged. Absent or null when there was none. */
  readonly shape?: MaskShape | null;
}

/** The segmenter as the Cutter sees it. `segment` may return null (no mask) or throw. */
export interface SegmenterLike {
  segment(source: TexImageSource, tap: TapPoint): MaskData | null | Promise<MaskData | null>;
  close(): void;
}

/** The image at cut size, as pixels and as a source the segmenter can read. */
export interface PreparedImage {
  readonly pixels: RgbaImage;
  readonly source: TexImageSource;
}

/** The only browser-bound part of the Cutter, injected so tests need no canvas. */
export interface CutIO<I = ImageBitmap> {
  prepare(image: TexImageSource, maxSide: number): PreparedImage;
  toImage(pixels: RgbaImage): Promise<I>;
}

export interface CutDeps<I = ImageBitmap> {
  readonly segmenter?: SegmenterLike;
  readonly io?: CutIO<I>;
}
