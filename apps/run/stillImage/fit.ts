/** The size a w by h image is drawn at so its longer side is at most `maxSide` (never enlarged). Pure. */
export function fitSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  const k = Math.min(1, maxSide / Math.max(w, h, 1));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}
