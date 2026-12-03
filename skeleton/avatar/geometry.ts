/** Canvas backing-store size: CSS size times min(devicePixelRatio, maxDpr), rounded (design.md). */
export function backingSize(cssWidth: number, cssHeight: number, devicePixelRatio: number, maxDpr: number): { width: number; height: number; dpr: number } {
  const dpr = Math.max(1, Math.min(devicePixelRatio || 1, maxDpr));
  return { width: Math.round(cssWidth * dpr), height: Math.round(cssHeight * dpr), dpr };
}
