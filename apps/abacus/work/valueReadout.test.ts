// @vitest-environment jsdom
// screens-look task 5: the value above the board. Moved here with the readout (true-skeleton task 4).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { valueReadout } from './valueReadout';

describe('valueReadout', () => {
  it('shows exactly the number it is given, with a name in words, and nothing for null', () => {
    fc.assert(
      fc.property(fc.option(fc.integer({ min: 0, max: 99999 }), { nil: null }), (v) => {
        const r = valueReadout(document);
        r.set(v);
        expect(r.element.querySelector('.bones-value-number')?.textContent).toBe(v === null ? '' : String(v));
        expect(r.element.getAttribute('aria-label')).toBe(v === null ? 'No value' : `Board shows ${v}`);
        expect(r.element.getAttribute('role')).toBe('status');
        expect(r.element.getAttribute('aria-live')).toBe('off'); // the board announces its own changes
      }),
    );
  });
});

