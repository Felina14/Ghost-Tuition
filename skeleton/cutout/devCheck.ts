import { MASK_MAX_BBOX_COVERAGE, MASK_MAX_COVERAGE, MASK_MAX_RAGGED_RATIO, MASK_MIN_COVERAGE } from '../constants';
import { CHECK_FIXTURES } from './devFixtures';
import { cutSticker, closeCutter } from './sticker';
import type { StickerResult, TapPoint } from './types';

/**
 * The dev-only check page (photo-run Req 1.11). It is mounted by `src/main.ts` at `#/dev/cutout` only when
 * `import.meta.env.DEV` is true, so it is not linked from the hub, not in the app registry and not in a production build.
 * It shows, for a few images and fixed taps, the photo with the tap marked, the mask, the sticker and whether the fallback
 * was used, so the cut-outs can be judged by eye.
 */

export interface CutCheckDeps {
  readonly cut?: (image: ImageBitmap, tap: TapPoint) => Promise<StickerResult>;
  /** Turns a fixture's SVG into a bitmap. Tests replace it because Node has no image decoder. */
  readonly load?: (svg: string) => Promise<ImageBitmap>;
}

const STYLE = `
.cutcheck{max-width:1280px;margin:0 auto;padding:var(--bones-space-4);color:var(--bones-text);font-family:var(--bones-font-body,system-ui,sans-serif);line-height:1.5}
.cutcheck h1,.cutcheck h2{font-family:var(--bones-font-display,system-ui,sans-serif)}
.cutcheck .row{background:var(--bones-surface);border-radius:var(--bones-radius-lg);box-shadow:var(--bones-shadow-soft);padding:var(--bones-space-4);margin:var(--bones-space-4) 0}
.cutcheck .figs{display:flex;flex-wrap:wrap;gap:var(--bones-space-3);align-items:flex-start}
.cutcheck figure{margin:0;max-width:100%}
.cutcheck canvas{max-width:100%;height:auto;border:2px solid var(--bones-border-control);border-radius:var(--bones-radius-sm);background:var(--bones-bg)}
.cutcheck .checker{background-image:linear-gradient(45deg,#555 25%,transparent 25%,transparent 75%,#555 75%),linear-gradient(45deg,#555 25%,transparent 25%,transparent 75%,#555 75%);background-size:16px 16px;background-position:0 0,8px 8px;background-color:#777}
.cutcheck button,.cutcheck label.btn{display:inline-block;min-height:var(--bones-control-height);padding:0 var(--bones-space-4);border-radius:var(--bones-radius-pill);border:2px solid var(--bones-bone);background:transparent;color:var(--bones-bone);font:inherit;font-weight:700;cursor:pointer;line-height:44px;margin-right:var(--bones-space-2)}
.cutcheck .primary{background:var(--bones-accent-warm);color:var(--bones-on-warm);border-color:var(--bones-accent-warm)}
.cutcheck button:focus-visible,.cutcheck input:focus-visible+label{outline:var(--bones-focus-width) solid var(--bones-focus-color);outline-offset:var(--bones-focus-offset)}
.cutcheck .verdict{font-weight:700}
`;

function el<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string, cls?: string): HTMLElementTagNameMap[K] {
  const e = doc.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

/** Rasterises an SVG string to a bitmap. An `Image` is used because `createImageBitmap` on an SVG blob is not reliable in every browser. */
export function loadSvgBitmap(doc: Document, svg: string): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const c = doc.createElement('canvas');
      c.width = img.naturalWidth || 640;
      c.height = img.naturalHeight || 480;
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      createImageBitmap(c).then(resolve, reject);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('the image could not be drawn'));
    };
    img.src = url;
  });
}

function canvasOf(doc: Document, bitmap: ImageBitmap, label: string, cls?: string): HTMLCanvasElement {
  const c = el(doc, 'canvas', undefined, cls);
  c.width = bitmap.width;
  c.height = bitmap.height;
  c.setAttribute('role', 'img');
  c.setAttribute('aria-label', label);
  c.getContext('2d')?.drawImage(bitmap, 0, 0);
  return c;
}

function photoWithTap(doc: Document, bitmap: ImageBitmap, tap: TapPoint): HTMLCanvasElement {
  const c = canvasOf(doc, bitmap, `Photo with the tap at ${tap.x.toFixed(2)}, ${tap.y.toFixed(2)}`);
  const ctx = c.getContext('2d');
  if (ctx) {
    const x = tap.x * c.width;
    const y = tap.y * c.height;
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#000';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, Math.PI * 2);
    ctx.moveTo(x - 24, y);
    ctx.lineTo(x + 24, y);
    ctx.moveTo(x, y - 24);
    ctx.lineTo(x, y + 24);
    ctx.stroke();
  }
  return c;
}

function figure(doc: Document, node: HTMLElement, caption: string): HTMLElement {
  const f = el(doc, 'figure');
  f.append(node, el(doc, 'figcaption', caption));
  return f;
}

/** The text lines that report one cut (pure, so the wording is tested). */
export function describeCut(r: StickerResult<unknown>, tap: TapPoint): readonly string[] {
  const cov = r.record.maskCoverage === null ? 'no mask' : `${(r.record.maskCoverage * 100).toFixed(1)}% of the photo`;
  return [
    `Tap: x ${tap.x.toFixed(2)}, y ${tap.y.toFixed(2)}`,
    r.record.usedFallback ? `Fallback used: rounded crop${r.record.reason ? ` (${r.record.reason})` : ''}` : 'Fallback used: none, the mask was used',
    `Mask coverage: ${cov} (keeps ${(MASK_MIN_COVERAGE * 100).toFixed(1)}% to ${(MASK_MAX_COVERAGE * 100).toFixed(1)}%)`,
    r.shape
      ? `Cleaned shape: box ${(r.shape.bboxCoverage * 100).toFixed(1)}% of the photo (keeps up to ${(MASK_MAX_BBOX_COVERAGE * 100).toFixed(1)}%), raggedness ${r.shape.raggedRatio.toFixed(1)} (keeps up to ${MASK_MAX_RAGGED_RATIO}; a disc is 12.6)`
      : 'Cleaned shape: none',
  ];
}

export interface CutCheckPage {
  destroy(): void;
}

/** Mounts the check page into `root`. */
export function mountCutoutCheck(doc: Document, root: HTMLElement, deps: CutCheckDeps = {}): CutCheckPage {
  const cut = deps.cut ?? ((image, tap) => cutSticker(image, tap));
  const load = deps.load ?? ((svg: string) => loadSvgBitmap(doc, svg));
  const wrap = el(doc, 'main', undefined, 'cutcheck');
  const style = el(doc, 'style', STYLE);
  wrap.append(style, el(doc, 'h1', 'Cut-out check (dev only)'));
  wrap.append(el(doc, 'p', 'Each row cuts the thing at the marked tap. Judge the sticker by eye. Nothing leaves this device except the model download.'));
  const controls = el(doc, 'p');
  const again = el(doc, 'button', 'Run again', 'primary');
  again.type = 'button';
  const fileId = 'cutcheck-file';
  const file = el(doc, 'input');
  file.type = 'file';
  file.accept = 'image/*';
  file.id = fileId;
  file.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px';
  const fileLabel = el(doc, 'label', 'Use my image', 'btn');
  fileLabel.htmlFor = fileId;
  controls.append(again, file, fileLabel);
  const status = el(doc, 'p');
  status.setAttribute('role', 'status');
  const rows = el(doc, 'div');
  wrap.append(controls, status, rows);
  root.replaceChildren(wrap);

  let run = 0;
  const addRow = async (title: string, note: string, bitmap: ImageBitmap, tap: TapPoint, mine: number): Promise<void> => {
    const row = el(doc, 'section', undefined, 'row');
    row.append(el(doc, 'h2', title), el(doc, 'p', note));
    try {
      const r = await cut(bitmap, tap);
      if (mine !== run) return;
      const figs = el(doc, 'div', undefined, 'figs');
      figs.append(figure(doc, photoWithTap(doc, bitmap, tap), 'Photo, tap marked'));
      figs.append(figure(doc, r.mask ? canvasOf(doc, r.mask, 'Mask, white is cut out') : el(doc, 'p', 'No mask'), 'Mask (white = cut out)'));
      if (r.cleanedMask) figs.append(figure(doc, canvasOf(doc, r.cleanedMask, 'Cleaned mask, white is cut out'), 'Cleaned mask (what the verdict judged)'));
      figs.append(figure(doc, canvasOf(doc, r.sticker, 'Resulting sticker', 'checker'), 'Sticker on a checkerboard'));
      row.append(figs);
      const lines = describeCut(r, tap);
      const verdict = el(doc, 'p', lines[1], 'verdict');
      row.append(el(doc, 'p', lines[0]), verdict, el(doc, 'p', lines[2]), el(doc, 'p', lines[3]));
    } catch (error) {
      row.append(el(doc, 'p', `This row failed: ${error instanceof Error ? error.message : String(error)}`));
    }
    if (mine === run) rows.append(row);
  };

  const runAll = async (): Promise<void> => {
    const mine = ++run;
    rows.replaceChildren();
    status.textContent = 'Working. The first cut also downloads the model.';
    for (const f of CHECK_FIXTURES) {
      try {
        const bitmap = await load(f.svg);
        await addRow(f.title, f.note, bitmap, f.tap, mine);
      } catch (error) {
        rows.append(el(doc, 'p', `${f.title}: ${error instanceof Error ? error.message : String(error)}`));
      }
    }
    if (mine === run) status.textContent = 'Done.';
  };

  again.addEventListener('click', () => void runAll());
  file.addEventListener('change', () => {
    const f = file.files?.[0];
    if (!f) return;
    const mine = ++run;
    createImageBitmap(f, { imageOrientation: 'from-image' }).then(
      async (bitmap) => {
        rows.replaceChildren();
        status.textContent = 'Cutting your image at its centre.';
        await addRow('Your image', 'Tap fixed at the centre. The image stays on this device.', bitmap, { x: 0.5, y: 0.5 }, mine);
        if (mine === run) status.textContent = 'Done.';
      },
      () => {
        status.textContent = 'That file could not be opened as a picture.';
      },
    );
  });
  void runAll();

  return {
    destroy: () => {
      run++;
      closeCutter();
      root.replaceChildren();
    },
  };
}
