import { REDUCED_MOTION_QUERY } from '../a11y/reducedMotion';

/**
 * True when motion should be left out: the page marks `<html data-reduced-motion="true">` (the setting the shell follows, from
 * `prefers-reduced-motion` and the Motion switch), or the browser itself asks for reduced motion. Never turns motion on against
 * the operating system's setting.
 */
export function isMotionReduced(doc: Document): boolean {
  if (doc.documentElement.dataset['reducedMotion'] === 'true') return true;
  return doc.defaultView?.matchMedia?.(REDUCED_MOTION_QUERY)?.matches === true;
}
