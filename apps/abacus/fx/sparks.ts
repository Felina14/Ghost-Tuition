// The sparks of a correct answer (screens-look). Pure and seeded, so a test gets the same sparks every time.
import { seeded } from '../../../skeleton/index';
import { LOOK_SPARK_COUNT } from '../board/constants';
import type { Rect } from '../../../skeleton/index';

export interface Spark {
  readonly x: number;
  readonly y: number;
}

/** `LOOK_SPARK_COUNT` positions inside `rect` (edges included). The same seed gives the same sparks. */
export function sparkPositions(seed: number, rect: Rect): readonly Spark[] {
  const rnd = seeded(seed);
  const out: Spark[] = [];
  for (let i = 0; i < LOOK_SPARK_COUNT; i++) out.push({ x: rect.x + rnd() * rect.w, y: rect.y + rnd() * rect.h });
  return out;
}
