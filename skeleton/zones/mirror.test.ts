// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderZoneGuide } from './render';

// camera-mirror-fix, task 1.4 (bug 3, defect 1.7): the drawn zone bands are fractions of the preview box, but the video is cropped by `object-fit: cover` inside an
// 8:7 box, while the tracker judges fractions of the whole raw frame. Expected failure until task 4.3 (the box takes the stream's aspect and the video is contained).

const css = readFileSync(join(import.meta.dirname, '../ui/components.css'), 'utf8');
const rule = (selector: string): string => new RegExp(`(?:^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';
const objectFit = /object-fit:\s*(\w+)/.exec(rule('.bones-preview'))?.[1] ?? 'fill';
const ratio = /aspect-ratio:\s*([\d.]+)\s*\/\s*([\d.]+)/.exec(rule('.bones-you-stack'));
const boxAspect = ratio ? Number(ratio[1]) / Number(ratio[2]) : 8 / 7;

/** Where a raw-frame x lands in the preview box (fraction of the box width), for the video as the CSS draws it. */
function rawXInBox(x: number, streamAspect: number): number {
  if (objectFit === 'cover') {
    const visible = Math.min(1, boxAspect / streamAspect); // the part of the frame width that stays inside the box
    return (x - (1 - visible) / 2) / visible;
  }
  if (objectFit === 'contain') {
    const width = Math.min(1, streamAspect / boxAspect); // the frame's width inside the box
    return (1 - width) / 2 + x * width;
  }
  return x;
}

describe('camera-mirror-fix: a drawn zone edge is where the tracker judges it', () => {
  for (const [name, streamAspect] of [['4:3', 4 / 3], ['16:9', 16 / 9]] as const) {
    // repro of camera-mirror-fix 1.7 (P-M8)
    it.fails(`the edges between three bands sit at the raw thirds of a ${name} camera frame, as drawn in the box`, () => {
      const g = renderZoneGuide(document, { bands: ['Ones', 'Tens', 'Hundreds'] }, false);
      const bands = [...g.element.querySelectorAll<HTMLElement>('.bones-zone')];
      const drawnEdges = [parseFloat(bands[1]!.style.left) / 100, parseFloat(bands[2]!.style.left) / 100];
      const judgedEdges = [1 / 3, 2 / 3].map((x) => rawXInBox(x, streamAspect));
      expect(drawnEdges[0]).toBeCloseTo(judgedEdges[0]!, 6);
      expect(drawnEdges[1]).toBeCloseTo(judgedEdges[1]!, 6);
    });
  }
});
