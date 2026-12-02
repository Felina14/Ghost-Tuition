import { PHOTO_MAX_SIDE_PX } from '../constants';
import { diagnostic } from '../diagnostic';
import { fitSize } from '../cutout/browserIO';

export type StillImageSource = 'camera' | 'file';

/** A chosen picture, already decoded and no larger than PHOTO_MAX_SIDE_PX. The file itself is not kept. */
export interface StillImageChoice {
  readonly source: StillImageSource;
  readonly bitmap: ImageBitmap;
}

export interface PickDeps {
  readonly doc?: Document;
  /** Decodes a file, honouring its orientation, and shrinks it to PHOTO_MAX_SIDE_PX. Tests replace it. */
  readonly decode?: (file: Blob) => Promise<ImageBitmap>;
  /** Receives a short plain-text message for the learner when a picture cannot be used. */
  readonly onMessage?: (text: string) => void;
}

/** Shown when a file cannot be opened as a picture. */
export const STILL_IMAGE_ERROR_TEXT = "I couldn't open that picture. Please try another one.";

/** Decodes with `createImageBitmap` (EXIF orientation applied) and shrinks to PHOTO_MAX_SIDE_PX. Never enlarges. */
export async function decodeStillImage(file: Blob, doc: Document = document): Promise<ImageBitmap> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const size = fitSize(bitmap.width, bitmap.height, PHOTO_MAX_SIDE_PX);
  if (size.width === bitmap.width && size.height === bitmap.height) return bitmap;
  const c = doc.createElement('canvas');
  c.width = size.width;
  c.height = size.height;
  const ctx = c.getContext('2d');
  if (!ctx) return bitmap;
  ctx.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return createImageBitmap(c);
}

/**
 * Opens the system picture chooser and returns the chosen picture, or null when the learner cancels or the file cannot be
 * decoded (a message goes to `onMessage`). `camera` asks a phone to take a photo (`capture`); `file` opens the normal
 * file dialog. This is a plain file input: it never starts the tracking camera, never uses a landmarker and sends nothing
 * anywhere (Req 2.2). Call it from a click handler so the browser allows the dialog.
 */
export function pickStillImage(source: StillImageSource, deps: PickDeps = {}): Promise<StillImageChoice | null> {
  const doc = deps.doc ?? document;
  const decode = deps.decode ?? ((f: Blob) => decodeStillImage(f, doc));
  return new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (source === 'camera') input.setAttribute('capture', 'environment');
    input.hidden = true;
    doc.body.append(input);
    const finish = (value: StillImageChoice | null): void => {
      input.remove();
      resolve(value);
    };
    input.addEventListener('cancel', () => finish(null));
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return finish(null);
      decode(file).then(
        (bitmap) => finish({ source, bitmap }),
        (error: unknown) => {
          diagnostic('stillImage', 'decode', error instanceof Error ? error.message : String(error));
          deps.onMessage?.(STILL_IMAGE_ERROR_TEXT);
          finish(null);
        },
      );
    });
    input.click();
  });
}

export interface StillImageButtons {
  readonly element: HTMLElement;
  /** Shows or clears the status line (also used for the error text). */
  say(text: string): void;
}

/**
 * Two real buttons, "Take a photo" and "Upload a photo", and a polite status line. `onPick` receives each chosen picture.
 * Both are keyboard-operable (they are buttons) and say in text what they do.
 */
export function stillImageButtons(doc: Document, onPick: (choice: StillImageChoice) => void, deps: Omit<PickDeps, 'doc' | 'onMessage'> = {}): StillImageButtons {
  const box = doc.createElement('div');
  box.className = 'still-image-picker';
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const say = (text: string): void => {
    status.textContent = text;
  };
  const make = (label: string, source: StillImageSource): HTMLButtonElement => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => {
      say('');
      void pickStillImage(source, { ...deps, doc, onMessage: say }).then((choice) => {
        if (choice) onPick(choice);
      });
    });
    return b;
  };
  box.append(make('Take a photo', 'camera'), make('Upload a photo', 'file'), status);
  return { element: box, say };
}

/**
 * Draws a bitmap into a new element that stands for it on the page (an image with a text label). Apps use this to show a
 * photo or a sticker without touching a drawing context. The element is a plain `HTMLElement` to the caller.
 */
export function showBitmap(doc: Document, bitmap: ImageBitmap, label: string, className?: string): HTMLElement {
  const c = doc.createElement('canvas');
  c.width = bitmap.width;
  c.height = bitmap.height;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', label);
  if (className) c.className = className;
  c.getContext('2d')?.drawImage(bitmap, 0, 0);
  return c;
}

/**
 * Draws markup that describes an image (for example an SVG drawing) into a bitmap of the given size. It uses an `Image` and
 * a drawing surface and never the network: the markup is turned into a `blob:` address that lives only for the load.
 */
export function bitmapFromMarkup(doc: Document, markup: string, width: number, height: number): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const c = doc.createElement('canvas');
      c.width = width;
      c.height = height;
      c.getContext('2d')?.drawImage(img, 0, 0, width, height);
      createImageBitmap(c).then(resolve, reject);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('the picture could not be drawn'));
    };
    img.src = url;
  });
}
