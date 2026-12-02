import type { DrawSurface } from '../../../skeleton/index';
import type { RunState } from '../game/types';
import { arrowFor, paintArrow } from './arrow';
import { paintHud, paintOverlay, paintSparksAndPops } from './hud';
import { fillBackground, paintBands, paintGround, paintHero, paintLines, paintMelt, paintPhoto, paintRoad, paintRows } from './scene';
import type { Palette, RunAssets, RunView } from './types';

export type { OverlayPhase, Palette, Pop, RunAssets, RunView, Spark } from './types';

/**
 * Paints the run, back to front (photo-run-polish Req 5): the background, the photo, the melt into the ground, the ground, the
 * road, the speed bands, the road edges and lane dividers, the safe-lane arrow, the rows far to near, the hero, the sparks and pop
 * texts, then (unshaken) the hearts, score and speed bar and the overlay before or after the run. A hit may add a
 * shake and a flash (`view.effect`, empty under reduced motion). Pure: it reads only its arguments (the clock value is `view.timeS`),
 * draws, and returns nothing, so equal inputs give equal drawing calls.
 */
export function paintRun(s: DrawSurface, w: number, h: number, state: RunState, a: RunAssets, p: Palette, view: RunView): void {
  const { effect } = view;
  // Under reduced motion the bands and dashes stand still: a fixed distance.
  const slide = view.reducedMotion ? 0 : state.distance;
  s.save();
  if (effect.shakeX !== 0 || effect.shakeY !== 0) s.translate(effect.shakeX, effect.shakeY);
  fillBackground(s, w, h, p);
  paintPhoto(s, w, h, a.photo, view);
  paintMelt(s, w, h, p);
  paintGround(s, w, h, p);
  paintRoad(s, w, h, p);
  paintBands(s, w, h, p, slide);
  paintLines(s, w, h, p, slide);
  // The arrow, only from the levels that have one; from the third level nothing is drawn at all.
  const arrow = arrowFor(view.guide, state);
  if (arrow) paintArrow(s, w, h, arrow, { fill: p.arrow ?? p.line, outline: p.line, font: `700 16px ${p.font ?? 'sans-serif'}` });
  paintRows(s, w, h, state.rows, a, p, view);
  paintHero(s, w, h, state, a, p, view);
  paintSparksAndPops(s, p, view);
  if (effect.flash > 0) {
    s.globalAlpha = effect.flash;
    s.fillStyle = p.flash;
    s.fillRect(0, 0, w, h);
    s.globalAlpha = 1;
  }
  s.restore();
  // The heads-up display and the overlay do not shake, so they stay readable.
  if (view.hud) paintHud(s, w, state, p);
  paintOverlay(s, w, h, state, p, view.phase, view.canRetry === true);
}
