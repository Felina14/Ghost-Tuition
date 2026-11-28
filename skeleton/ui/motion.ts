import { watchReducedMotion, type MatchMediaHost, type ReducedMotionWatch } from '../a11y/reducedMotion';

/**
 * Elements that may loop (a bob, a blink, a wave) carry the animation class they use in this attribute, whether or
 * not motion is allowed when they are built. The class itself is present only while motion is allowed, so a change
 * of `prefers-reduced-motion` can take every loop away, or give it back, without rebuilding anything (Req 6.6).
 */
export const ANIM_ATTR = 'data-anim';

/** Puts every loop class under `root` on or off to match the motion setting. Idempotent. */
export function applyMotion(root: ParentNode, reduced: boolean): void {
  for (const el of root.querySelectorAll(`[${ANIM_ATTR}]`)) {
    for (const cls of (el.getAttribute(ANIM_ATTR) ?? '').split(/\s+/).filter(Boolean)) el.classList.toggle(cls, !reduced);
  }
}

/**
 * Follows `prefers-reduced-motion` for the whole page: marks `<html data-reduced-motion>` and puts every loop class
 * on or off when the setting changes, with no reload. The stylesheet already stops animations under the media query;
 * this keeps the DOM honest too, so characters built earlier match the setting.
 */
export function watchMotion(doc: Document, host: MatchMediaHost): ReducedMotionWatch {
  const mark = (reduced: boolean): void => {
    doc.documentElement.dataset['reducedMotion'] = String(reduced);
    applyMotion(doc, reduced);
  };
  const watch = watchReducedMotion(host, mark);
  mark(watch.current());
  return watch;
}
