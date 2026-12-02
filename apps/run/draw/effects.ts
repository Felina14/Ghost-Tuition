import { FLASH_ALPHA, HIT_EFFECT_MS, SHAKE_PX } from './constants';

/** What the painter adds for a hit: a shake of the stage and one flash. All zero when there is nothing to show. */
export interface HitEffect {
  readonly shakeX: number;
  readonly shakeY: number;
  /** Opacity of the flash, 0 to FLASH_ALPHA. */
  readonly flash: number;
}

export const NO_EFFECT: HitEffect = { shakeX: 0, shakeY: 0, flash: 0 };

/**
 * The hit effect `elapsedMs` after a hit (Req 4.8). Under reduced motion, or Motion off, it is always nothing: the hit is shown
 * by a static "Ouch!" caption and the hearts changing instead. Otherwise one shake and one flash that fade out over HIT_EFFECT_MS.
 * Pure: the same time gives the same effect.
 */
export function hitEffect(elapsedMs: number, reduced: boolean): HitEffect {
  if (reduced || !Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= HIT_EFFECT_MS) return NO_EFFECT;
  const decay = 1 - elapsedMs / HIT_EFFECT_MS;
  const phase = elapsedMs / 25;
  return { shakeX: SHAKE_PX * decay * Math.cos(phase), shakeY: SHAKE_PX * 0.5 * decay * Math.sin(phase), flash: FLASH_ALPHA * decay };
}
