/** The part of an image (`sx`, `sy`, `sw`, `sh`, in image pixels) that fills a w by h box without stretching. Pure. */
export function coverRect(imgW: number, imgH: number, w: number, h: number): { readonly sx: number; readonly sy: number; readonly sw: number; readonly sh: number } {
  if (!(imgW > 0) || !(imgH > 0) || !(w > 0) || !(h > 0)) return { sx: 0, sy: 0, sw: Math.max(0, imgW), sh: Math.max(0, imgH) };
  const target = w / h;
  const source = imgW / imgH;
  if (source > target) {
    const sw = imgH * target;
    return { sx: (imgW - sw) / 2, sy: 0, sw, sh: imgH };
  }
  const sh = imgW / target;
  return { sx: 0, sy: (imgH - sh) / 2, sw: imgW, sh };
}
