// Tap-to-cut (photo-run Req 1). Starting values from design.md; the coverage and pixel thresholds are fixed after the dev-only check page is judged by eye.

/** A mask pixel counts as foreground when its confidence is at least this. One half is the natural boundary of a binary choice; raise it if masks look fat on the check page. */
export const MASK_PIXEL_THRESHOLD = 0.5;
/** A mask covering less than this share of the photo is a speck. 1% of a 512 px cut is about 2,600 pixels, a patch near 50 by 50 px, too small to be recognisable as a character. */
export const MASK_MIN_COVERAGE = 0.01;
/** A mask covering more than this share means the model took the background or the whole scene, so a sticker would just be the photo. 85% still allows a close-up subject that fills much of the frame. */
export const MASK_MAX_COVERAGE = 0.85;
/** Mask clean-up (photo-run-polish Req 9): radius of the smoothing step, in mask pixels: a (2r+1) square opened then closed. 1 (a 3 by 3 square) removes hairs and specks of 1 to 2 px without eating a 20 px object, and the mask grid is the segmenter's own (about 512 px), so 1 px is a small share. */
export const MASK_SMOOTH_RADIUS_PX = 1;
/** Largest hole that is filled, in mask pixels: an enclosed gap of fewer pixels than this becomes part of the cut-out. 24 is about a 5 by 5 gap (a button or a highlight on a toy), far smaller than a real gap such as the space inside a handle. */
export const MASK_HOLE_FILL_MAX_PX = 24;
/** Most clean-up passes before giving up. Masks settle in 1 or 2 passes; 4 bounds the work and turns a mask that keeps changing into a clear failure (a rounded crop) instead of a loop. */
export const MASK_CLEAN_MAX_PASSES = 4;
/** Stricter fallback (photo-run-polish Req 10.2): a cleaned mask whose bounding box covers more than this share of the photo is a scene, not one thing, so a rounded crop is used. From the brief (about 40%). Tuned on synthetic masks only (after clean-up, on a 128 grid): the 90 by 80 "house" block (44%) falls back; the ragged blob (38%) and the disc, ghost and pumpkin pile (9% to 17%) do not. */
export const MASK_MAX_BBOX_COVERAGE = 0.4;
/** Stricter fallback (photo-run-polish Req 10.1): a cleaned mask whose perimeter squared over area is above this is too ragged to be one clean thing. A disc scores 4*pi (about 12.6), a square pi^2 (about 9.9); after clean-up the synthetic disc scores 12.0, the ghost 15.4 and the pumpkin pile 16.3, and the synthetic ragged blob (a spider-like body with teeth and legs) 100.2. 40 sits well between. Tuned on synthetic masks only; real photos are checked by a person on the dev check page. */
export const MASK_MAX_RAGGED_RATIO = 40;
/** Longest side, in pixels, of the image the segmenter sees. Not far above the model's own input size (the magic-touch model works near 512 px), and small enough for a low-end phone to cut in about a second. */
export const CUT_MAX_SIDE_PX = 512;
/** Longest side, in pixels, of a finished sticker without its outline. A sticker is drawn at most about 200 px tall on the near end of the road, so 256 stays sharp and keeps three bitmaps small. */
export const STICKER_MAX_SIDE_PX = 256;
/** Transparent margin, in pixels, around a sticker so the outline is never clipped by the sticker's edge. It must be at least the outline width. */
export const STICKER_PAD_PX = 8;
/** Width of the white outline in pixels. 4 px stays visible when a sticker is drawn at about a third of its size, and white on a dark photo is well above 3:1 contrast. */
export const OUTLINE_PX = 4;
/** Number of offsets in the outline ring. Sixteen offsets around a 4 px radius leave no gaps in the outline of a solid shape. */
export const OUTLINE_STEPS = 16;
/** Side of the rounded crop as a share of the photo's shorter side. 28% is big enough to hold a typical subject held at arm's length and small enough to stay a single thing. */
export const CROP_FRACTION = 0.28;
/** Corner radius of the rounded crop as a share of its side. A quarter of the side is clearly rounded and friendly, with no sharp corners. */
export const CROP_RADIUS_FRACTION = 0.25;
