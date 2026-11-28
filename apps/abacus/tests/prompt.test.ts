import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROMPT_MAX_CHARS } from '../../../skeleton/index';
import type { Item } from '../../../skeleton/index';
import { interpreter } from '../interpreter';
import type { ContextInput } from '../types';

// Task 16.5: the ghost number the Skeleton draws is the `prompt.text` this App commits for each Item.
interface Manifest {
  readonly items: ReadonlyArray<Item & { readonly target: Record<string, unknown> }>;
}
const manifest = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as Manifest;

/** The committed state the Skeleton sees when it starts an Item: the lesson context for that Item, then `committed`. */
function promptOf(item: Item): unknown {
  const ctx: ContextInput = { kind: 'context', t: 0, itemId: item.id, target: item.target ?? {}, supportLevel: 'visible', reason: 'start' };
  const state = interpreter.step(interpreter.initial(), ctx as never).state;
  return (interpreter.committed(state) as { prompt: unknown }).prompt;
}

describe('the ghost numbers (Req 15.1, 15.5)', () => {
  it('commits a prompt with text, at most PROMPT_MAX_CHARS characters, for every Item of lesson.json', () => {
    expect(manifest.items).toHaveLength(28);
    for (const item of manifest.items) {
      const prompt = promptOf(item) as { text: unknown };
      expect(typeof prompt.text, item.id).toBe('string');
      const text = prompt.text as string;
      expect(text.trim().length, item.id).toBeGreaterThan(0);
      expect(Array.from(text).length, item.id).toBeLessThanOrEqual(PROMPT_MAX_CHARS);
      expect(Object.keys(prompt as object), item.id).toEqual(['text']);
    }
  });

  it('is the Problem as the learner reads it: "12 + 13" for an addition, "Show 7" for a digit, and it matches the Item label', () => {
    const byId = new Map(manifest.items.map((i) => [i.id, i]));
    expect((promptOf(byId.get('p-11-plus-22') as Item) as { text: string }).text).toBe('11 + 22');
    expect((promptOf(byId.get('p-33-minus-21') as Item) as { text: string }).text).toBe('33 - 21');
    expect((promptOf(byId.get('digit-7') as Item) as { text: string }).text).toBe('Show 7');
    expect((promptOf(byId.get('c-3-plus-4') as Item) as { text: string }).text).toBe('3 + 4');
    for (const item of manifest.items) {
      const text = (promptOf(item) as { text: string }).text;
      if (item.target['kind'] !== 'show') expect(text, item.id).toBe(item.label);
    }
  });

  it('gives each Item of a level its own text, so the next Problem brings a new ghost', () => {
    const texts = manifest.items.map((i) => (promptOf(i) as { text: string }).text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});
