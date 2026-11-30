// Pins the output of the existing `demonstrate` hook for every lesson item, so that the abacus-solver change to `demonstrate` cannot alter it (S13, Req 5.6).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Item } from '../../../skeleton/index';
import { demonstrate } from '../demonstration';

const raw = JSON.parse(readFileSync(new URL('../lesson.json', import.meta.url), 'utf8')) as { items: Item[] };

describe('existing lesson items: demonstrate output is unchanged', () => {
  it('matches the stored snapshot for every item', () => {
    const out = raw.items.map((item) => ({ id: item.id, steps: demonstrate(item) }));
    expect(out.length).toBeGreaterThan(10);
    expect(out).toMatchSnapshot();
  });
});
