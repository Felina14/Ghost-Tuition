// Test helpers that build Items in the manifest shape of design.md ("Manifest"). Not shipped code.
import type { Item } from '../../../skeleton/index';
import type { Point, SayTarget, Template } from '../types';

export interface StepSpec {
  readonly label: string;
  readonly template: Template;
  readonly alternatives?: readonly Template[];
}

const strokesJson = (t: Template) => t.map((s) => ({ points: s.points.map(([x, y]): [number, number] => [x, y]), ...(s.says === undefined ? {} : { says: s.says }) }));

/** An Item with one stroke step per spec and a final transcript step. */
export function makeItem(steps: readonly StepSpec[], say: SayTarget = { language: 'en-IN', forms: ['apple'] }, id = 'item'): Item {
  return {
    id,
    label: steps.map((s) => s.label).join(''),
    pass: { consecutiveCorrect: 2 },
    target: { language: 'en', glyphs: steps.map((s) => s.label), say: { language: say.language, forms: [...say.forms] } },
    steps: [
      ...steps.map((s) => ({
        slot: 'stroke',
        label: s.label,
        guide: { strokes: strokesJson(s.template) },
        ...(s.alternatives === undefined ? {} : { alternatives: s.alternatives.map(strokesJson) }),
      })),
      { slot: 'transcript', label: 'Say it', language: say.language },
    ],
  } as unknown as Item;
}

/** The same Item with one top-level field replaced (for invalid-shape tests). */
export const withField = (item: Item, key: string, value: unknown): Item => ({ ...(item as object), [key]: value }) as unknown as Item;

export const pts = (...p: readonly Point[]): readonly Point[] => p;
