// How big the speech bubble's words can be so the whole caption shows (Felina's review after task 6: a long demonstration caption was cut off). Pure: an
// estimate from the text length and the box, so it is the same in every browser and in tests. Generous on purpose (LOOK_CHAR_EM), so it never overflows.
import { LOOK_BUBBLE_FONTS_PX, LOOK_BUBBLE_LINE_HEIGHT, LOOK_CHAR_EM } from '../../constants';

export interface BubbleFit {
  readonly fontPx: number;
  readonly lines: number;
  /** Height of the text block in px. */
  readonly heightPx: number;
  /** False when even the smallest font does not fit: the bubble then scrolls inside itself, never the page. */
  readonly fits: boolean;
}

/** How many lines `text` takes when about `perLine` characters fit on a line, wrapping at spaces (a word longer than a line takes its own lines). */
export function estimateLines(text: string, perLine: number): number {
  const n = Math.max(1, Math.floor(perLine));
  const words = text.trim().split(/\s+/).filter((w) => w !== '');
  if (words.length === 0) return 1;
  let lines = 1;
  let used = 0;
  for (const w of words) {
    const len = Array.from(w).length;
    if (used === 0) {
      lines += Math.ceil(len / n) - 1;
      used = len % n === 0 ? n : len % n;
    } else if (used + 1 + len <= n) used += 1 + len;
    else {
      lines += Math.ceil(len / n);
      used = len % n === 0 ? n : len % n;
    }
  }
  return lines;
}

/** The largest font of `LOOK_BUBBLE_FONTS_PX` at which `text` fits in `widthPx` by `maxHeightPx`, or the smallest when none does. */
export function bubbleFit(text: string, widthPx: number, maxHeightPx: number): BubbleFit {
  let last: BubbleFit | null = null;
  for (const fontPx of LOOK_BUBBLE_FONTS_PX) {
    const lines = estimateLines(text, widthPx / (fontPx * LOOK_CHAR_EM));
    const heightPx = Math.ceil(lines * fontPx * LOOK_BUBBLE_LINE_HEIGHT);
    last = { fontPx, lines, heightPx, fits: heightPx <= maxHeightPx };
    if (last.fits) return last;
  }
  return last as BubbleFit;
}
