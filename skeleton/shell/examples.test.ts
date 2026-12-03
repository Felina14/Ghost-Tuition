// P103 of the examples spec: the examples switch is on exactly for `?examples=1`.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { examplesEnabled } from './examples';

/** The independent reference: the platform's own query parser, compared with the exact value. */
const reference = (q: string): boolean => new URLSearchParams(q).get('examples') === '1';

describe('P103: examplesEnabled', () => {
  it('is on for the flag and off for every other value, spelling or missing flag', () => {
    expect(examplesEnabled('?examples=1')).toBe(true);
    expect(examplesEnabled('examples=1')).toBe(true);
    expect(examplesEnabled('?a=b&examples=1&c=d')).toBe(true);
    for (const off of ['', '?', '?examples', '?examples=', '?examples=0', '?examples=true', '?examples=11', '?Examples=1', '?example=1', '?xexamples=1', '?a=examples%3D1']) {
      expect(examplesEnabled(off), off).toBe(false);
    }
  });

  it('equals the reference for arbitrary query strings and never throws', () => {
    const piece = fc.oneof(fc.constantFrom('examples=1', 'examples=0', 'examples=true', 'examples=', 'examples', 'test=1', 'a=b', '%', '%zz', '&', '?', '='), fc.string({ maxLength: 8 }));
    fc.assert(fc.property(fc.array(piece, { maxLength: 6 }), fc.boolean(), (parts, question) => {
      const q = (question ? '?' : '') + parts.join('&');
      expect(examplesEnabled(q)).toBe(reference(q));
    }));
    fc.assert(fc.property(fc.string(), (q) => {
      expect(examplesEnabled(q)).toBe(reference(q));
    }));
  });

  it('uses the first value when the flag is repeated, as the platform does', () => {
    expect(examplesEnabled('?examples=1&examples=0')).toBe(true);
    expect(examplesEnabled('?examples=0&examples=1')).toBe(false);
  });
});
