import { CUT_MAX_SIDE_PX, MASK_PIXEL_THRESHOLD, OUTLINE_PX, OUTLINE_STEPS, STICKER_MAX_SIDE_PX, STICKER_PAD_PX } from './constants';
import { diagnostic } from '../../../skeleton/index';
import { createBrowserIO } from './browserIO';
import { bitsToMask, cleanMask, countOn } from './clean';
import { addOutline, alphaBounds, alphaToGrey, clampTap, cropRect, cutOut, maskShape, maskToAlpha, outlineOffsets, roundedRectAlpha, scaleToFit } from './geometry';
import { closeSharedSegmenter, sharedSegmenter } from './segmenter';
import type { CutDeps, CutIO, FallbackReason, MaskData, Rect, RgbaImage, SegmenterLike, StickerResult, TapPoint } from './types';
import { maskVerdict } from './verdict';

/** Runs the segmenter, turning a throw or a bad result into null (Req 1.4). */
async function tryMask(seg: () => Promise<SegmenterLike>, source: TexImageSource, tap: TapPoint): Promise<MaskData | null> {
  try {
    const mask = await (await seg()).segment(source, tap);
    return mask && mask.width > 0 && mask.height > 0 ? mask : null;
  } catch (error) {
    diagnostic('cutout', 'segmenter', `cut failed, using a rounded crop: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * Cuts the thing under `tap` out of `image` as a white-outlined sticker (Req 1.1, 1.3). The segmenter runs in the browser;
 * nothing is uploaded. Its mask is cleaned first (`cleanMask`), and the verdict and the sticker use the cleaned mask; a mask that cleans
 * to nothing counts as no mask (reason `failure`). When it fails, the mask is tiny, or it covers nearly the whole photo, a rounded crop around the tap
 * is used instead, with the same outline (1.4 to 1.7, 1.9). So is a cleaned mask whose bounding box is too big or whose edge is too
 * ragged (photo-run-polish Req 10).
 */
export async function cutSticker<I = ImageBitmap>(image: TexImageSource, tap: TapPoint, deps: CutDeps<I> = {}): Promise<StickerResult<I>> {
  const io = (deps.io ?? (createBrowserIO() as unknown as CutIO<I>)) as CutIO<I>;
  const t = clampTap(tap);
  const prepared = io.prepare(image, CUT_MAX_SIDE_PX);
  const { pixels } = prepared;
  const seg = deps.segmenter ? async () => deps.segmenter as SegmenterLike : sharedSegmenter;
  const mask = await tryMask(seg, prepared.source, t);

  // Clean the mask first (photo-run-polish Req 9): one region by the tap, smooth edge, small holes filled. An empty result is no mask.
  const cleaned = mask ? cleanMask(mask, t) : null;
  const usable = cleaned && countOn(cleaned) > 0 ? cleaned : null;
  // The verdict judges the cleaned mask's shape: its coverage, its bounding box and how ragged its edge is (photo-run-polish Req 10).
  const shape = usable ? maskShape(usable) : null;
  let verdict = maskVerdict(shape);
  let alpha: Uint8Array | null = null;
  let bounds: Rect | null = null;
  const maskAlpha = mask ? maskToAlpha(mask, pixels.width, pixels.height, MASK_PIXEL_THRESHOLD) : null;
  const cleanAlpha = usable ? maskToAlpha(bitsToMask(usable), pixels.width, pixels.height, MASK_PIXEL_THRESHOLD) : null;
  if (verdict.kind === 'use_mask' && cleanAlpha) {
    bounds = alphaBounds(cleanAlpha, pixels.width, pixels.height);
    if (bounds) alpha = cleanAlpha;
    else verdict = { kind: 'rounded_crop', reason: 'tiny' };
  }
  if (!alpha || !bounds) {
    bounds = cropRect(pixels.width, pixels.height, t);
    alpha = roundedRectAlpha(pixels.width, pixels.height, bounds);
  }

  const cut: RgbaImage = scaleToFit(cutOut(pixels, alpha, bounds), STICKER_MAX_SIDE_PX);
  const finished = addOutline(cut, STICKER_PAD_PX, outlineOffsets(OUTLINE_PX, OUTLINE_STEPS));
  const reason: FallbackReason | null = verdict.kind === 'rounded_crop' ? verdict.reason : null;
  return {
    sticker: await io.toImage(finished),
    mask: maskAlpha ? await io.toImage(alphaToGrey(maskAlpha, pixels.width, pixels.height)) : null,
    record: { usedFallback: verdict.kind === 'rounded_crop', reason, maskCoverage: shape ? shape.coverage : null },
    cleanedMask: cleanAlpha ? await io.toImage(alphaToGrey(cleanAlpha, pixels.width, pixels.height)) : null,
    shape,
  };
}

/** Releases the segmenter (Req 1.10). The caller closes the sticker bitmaps it holds when the scene ends. */
export function closeCutter(): void {
  closeSharedSegmenter();
}
