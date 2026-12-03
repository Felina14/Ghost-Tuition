// The demonstration of an item: one step per note, in order. Built from the tune alone and output only: it is never read by the checker or the Interpreter.
import type { DemoStep, Item } from '../../skeleton/index';
import { tuneOf } from './checker';

/** The words of one step: the bar Bones plays. */
export const stepCaption = (bar: number): string => `Bar ${bar}`;

/** The steps of a generated demonstration for the item, or null when its target is not a tune the checker can read. */
export function demonstrate(item: Item): readonly DemoStep[] | null {
  const tune = tuneOf(item);
  if (tune === null) return null;
  return tune.map((bar) => ({ caption: stepCaption(bar), visual: { bar } }));
}

/** The bar a step shows, or null when its visual is not a bar number. */
export function barOfStep(step: DemoStep | null): number | null {
  const v = step?.visual;
  if (v === undefined || v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const bar = (v as { readonly bar?: unknown }).bar;
  return typeof bar === 'number' && Number.isInteger(bar) && bar >= 1 && bar <= 8 ? bar : null;
}
