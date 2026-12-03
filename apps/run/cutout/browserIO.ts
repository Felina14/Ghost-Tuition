import { fitSize } from '../../../skeleton/index';
import type { CutIO, PreparedImage, RgbaImage } from './types';

function sourceSize(image: TexImageSource): { w: number; h: number } {
  const a = image as unknown as { width?: number; height?: number; videoWidth?: number; videoHeight?: number; naturalWidth?: number; naturalHeight?: number };
  return { w: a.naturalWidth ?? a.videoWidth ?? a.width ?? 1, h: a.naturalHeight ?? a.videoHeight ?? a.height ?? 1 };
}

/** The canvas-backed CutIO used in the browser. The decoded pixels stay in memory and are never sent anywhere. */
export function createBrowserIO(doc: Document = document): CutIO<ImageBitmap> {
  return {
    prepare(image: TexImageSource, maxSide: number): PreparedImage {
      const { w, h } = sourceSize(image);
      const size = fitSize(w, h, maxSide);
      const canvas = doc.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('2d canvas unavailable');
      ctx.drawImage(image as CanvasImageSource, 0, 0, size.width, size.height);
      const id = ctx.getImageData(0, 0, size.width, size.height);
      return { pixels: { width: id.width, height: id.height, data: id.data }, source: canvas };
    },
    toImage(pixels: RgbaImage): Promise<ImageBitmap> {
      const copy = new Uint8ClampedArray(pixels.data);
      return createImageBitmap(new ImageData(copy, pixels.width, pixels.height));
    },
  };
}
