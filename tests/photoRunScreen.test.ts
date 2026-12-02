import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leanLayout } from '../skeleton/stage/leanLayout';
import { playfieldWidth } from '../skeleton/stage/playfield';

// photo-run-polish task 9.3 (T39, T40, Req 13.6, 14.2 to 14.4, 14.7). These check structure and sizes from the same pure layout the screen
// uses; they do not prove pixels. How the screen looks is a human check.

const ASPECT = 16 / 10;
const MAX_W = 1120;
const room = Number(/--bones-chrome-h:\s*(\d+)px/.exec(readFileSync(join(process.cwd(), 'skeleton/ui/tokens.css'), 'utf8'))?.[1]);

/** The playfield's box at a viewport: it lives in the lean work slot, which is its size container, and keeps `room` under it. */
function playfieldAt(vw: number, vh: number) {
  const l = leanLayout({ vw, vh, airOn: false });
  const w = playfieldWidth({ maxWidth: MAX_W, aspect: ASPECT, viewportW: l.work.w, viewportH: l.work.h, chromeH: room, fitHeight: true });
  return { l, w, h: w / ASPECT, share: (w * (w / ASPECT)) / (vw * vh) };
}

describe('the Photo Run screen sizes (T39)', () => {
  it('fits the playfield inside its work slot with its room, at 1280x720, 1366x768, 360x640 and 320x568: no scrolling, no clipping', () => {
    for (const [vw, vh] of [[1280, 720], [1366, 768], [360, 640], [320, 568]] as const) {
      const { l, w, h } = playfieldAt(vw, vh);
      expect(w, `${vw}x${vh}`).toBeGreaterThan(0);
      expect(w).toBeLessThanOrEqual(l.work.w);
      expect(h + room).toBeLessThanOrEqual(l.work.h + 1e-9);
      expect(l.work.x + l.work.w).toBeLessThanOrEqual(vw);
    }
  });

  it('is the largest thing in the work slot at 1280x720 (about 700 by 440 px)', () => {
    const { w, h, share } = playfieldAt(1280, 720);
    expect(w).toBeCloseTo((560 - room) * ASPECT, 6);
    expect(h).toBeCloseTo(560 - room, 6);
    expect(share).toBeGreaterThan(0.3);
  });

  // Req 14.2 asks for 55% of the screen at 1280x720. With the lean screen's Bones column (282 px), the top bar (56 px), the bottom row (72 px)
  // and the room under the road (120 px), a 16:10 road reaches about a third. That is a known gap, reported, not asserted as met.
});

describe('what is on the Photo Run screen (T39, T40)', () => {
  const manifest = JSON.parse(readFileSync(join(process.cwd(), 'apps/run/lesson.json'), 'utf8')) as Record<string, unknown>;
  it('turns the generic clean-up on', () => {
    expect(manifest['minimalChrome']).toBe(true);
  });

  it('keeps the ghosts off the road: the work slot, which holds the playfield, is a keep-out rectangle of the lean screen', () => {
    const src = readFileSync(join(process.cwd(), 'skeleton/shell/lessonScreen.ts'), 'utf8');
    expect(src).toMatch(/const rects: Rect\[\] = \[l\.work, l\.teacher, l\.bubble/);
    const { l, w, h } = playfieldAt(1280, 720);
    expect(w).toBeLessThanOrEqual(l.work.w);
    expect(h).toBeLessThanOrEqual(l.work.h);
  });
});
